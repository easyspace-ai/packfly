import { describe, expect, test } from 'bun:test';
import { parseInquiryText } from '../src/utils/inquiryParse';
import { generatePlan, rankCandidates } from '../src/utils/inquiryPlan';
import {
  advanceStatus,
  createInquiry,
  exportInquiriesJson,
  importInquiriesJson,
  mergeInquiries,
  sanitizeInquiry,
} from '../src/utils/inquiryStore';
import { parsePackSnapshot } from '../src/io/schema';

describe('询盘拆单解析器', () => {
  test('72V50Ah 两轮车典型询盘', () => {
    const r = parseInquiryText(
      '老板你好，我电动车想换锂电，72V50Ah的，要带显示屏和提手，防水好一点，先做10套看看，多少钱？',
    );
    expect(r.voltageV).toBe(72);
    expect(r.capacityAh).toBe(50);
    expect(r.energyWh).toBe(3600);
    expect(r.quantity).toBe(10);
    expect(r.useCase).toBe('两轮车');
    expect(r.features).toContain('soc_display');
    expect(r.features).toContain('handle');
    expect(r.features).toContain('waterproof');
    expect(r.confidence.voltageV).toBe('high');
  });

  test('48V 储能限尺寸 + 度电推导容量', () => {
    const r = parseInquiryText('家里储能用，48V，5度电，柜子空间长600宽450高300mm，不能超，要蓝牙看电量');
    expect(r.voltageV).toBe(48);
    expect(r.energyWh).toBe(5000);
    expect(r.capacityAh).toBeCloseTo(104.2, 0);
    expect(r.maxDimsMm).toEqual({ w: 600, d: 450, h: 300 });
    expect(r.useCase).toBe('储能');
    expect(r.features).toContain('bluetooth');
  });

  test('尺寸三元组 cm 与 mm 两种写法', () => {
    expect(parseInquiryText('仓体43x30x26cm，60V40Ah').maxDimsMm).toEqual({ w: 430, d: 300, h: 260 });
    expect(parseInquiryText('尺寸 430x300x260，60V40Ah').maxDimsMm).toEqual({ w: 430, d: 300, h: 260 });
    expect(parseInquiryText('长43厘米宽30厘米高26厘米').maxDimsMm).toEqual({ w: 430, d: 300, h: 260 });
  });

  test('异形仓描述 + 串数 + 型号线索', () => {
    const r = parseInquiryText('叉车用的，24串磷酸铁锂，仓是L形的有个缺口，想用33140圆柱，持续放电100A');
    expect(r.series).toBe(24);
    expect(r.chemistry).toBe('lfp');
    expect(r.cellModelHint).toBe('33140');
    expect(r.cellForm).toBe('cylindrical');
    expect(r.irregularNote).toContain('L');
    expect(r.dischargeA).toBe(100);
    expect(r.useCase).toBe('叉车');
  });

  test('品牌+方块+中文数量', () => {
    const r = parseInquiryText('要宁德时代方块电芯，72伏100安，先来两套，带安德森插头和充电口');
    expect(r.voltageV).toBe(72);
    expect(r.capacityAh).toBe(100);
    expect(r.cellBrand).toBe('宁德时代');
    expect(r.cellForm).toBe('prismatic');
    expect(r.quantity).toBe(2);
    expect(r.features).toContain('anderson');
    expect(r.features).toContain('charge_port');
  });

  test('模糊需求不猜、给警告', () => {
    const r = parseInquiryText('你好，想做个电池，多少钱一台？');
    expect(r.voltageV).toBeUndefined();
    expect(r.capacityAh).toBeUndefined();
    expect(r.warnings.length).toBeGreaterThanOrEqual(2);
  });

  test('安全/安装不误读为容量', () => {
    const r = parseInquiryText('安全第一，安装方便就行，48V20Ah');
    expect(r.capacityAh).toBe(20);
  });
});

describe('一键生成方案', () => {
  test('72V50Ah 两轮车：选型合理、组件预置、体检口径完整', () => {
    const req = parseInquiryText('电动车72V50Ah，带显示屏和提手，防水');
    const plan = generatePlan(req, { customerName: '张师傅', inquiryId: 'inq_test', version: 1 });
    expect(plan.candidate.nominalVoltage).toBeGreaterThan(64);
    expect(plan.candidate.nominalVoltage).toBeLessThan(80);
    expect(plan.candidate.capacityAh).toBeGreaterThanOrEqual(50);
    expect(plan.snapshot.cells.length).toBe(plan.candidate.series * plan.candidate.parallel);
    expect(plan.snapshot.inquiryRef?.inquiryId).toBe('inq_test');
    const types = (plan.snapshot.components ?? []).map((c) => c.type);
    expect(types).toContain('soc_display');
    expect(types).toContain('handle');
    expect(types).toContain('waterproof_gland');
    expect(types).toContain('label');
    // 串组完整：每组 parallel 支
    const groups = new Map<number, number>();
    for (const c of plan.snapshot.cells) groups.set(c.seriesGroup, (groups.get(c.seriesGroup) ?? 0) + 1);
    expect(groups.size).toBe(plan.candidate.series);
    for (const n of groups.values()) expect(n).toBe(plan.candidate.parallel);
  });

  test('48V 储能限尺寸：装得下或明确报差多少', () => {
    const req = parseInquiryText('储能48V，5度电，长600宽450高300mm');
    const plan = generatePlan(req);
    expect(plan.constraintReport.length).toBe(4); // 外宽/外深/外高 + BMS 选型说明
    if (!plan.candidate.fitsConstraint) {
      expect(plan.warnings.join('')).toContain('超出客户尺寸约束');
      expect(plan.constraintReport.join('')).toContain('差');
    } else {
      expect(plan.candidate.outerDims.w).toBeLessThanOrEqual(600);
      expect(plan.candidate.outerDims.d).toBeLessThanOrEqual(450);
      expect(plan.candidate.outerDims.h).toBeLessThanOrEqual(300);
    }
  });

  test('极小尺寸约束不静默失败', () => {
    const req = parseInquiryText('72V100Ah，尺寸200x200x150mm');
    const plan = generatePlan(req);
    expect(plan.candidate.fitsConstraint).toBe(false);
    expect(plan.warnings.join('')).toContain('差');
  });

  test('型号线索强过滤', () => {
    const req = parseInquiryText('24串，33140圆柱，45Ah左右');
    const ranked = rankCandidates(req);
    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked[0].spec.name).toContain('33140');
    expect(ranked[0].series).toBe(24);
  });

  test('模糊需求用默认值并警告', () => {
    const plan = generatePlan(parseInquiryText('想做个电池'));
    expect(plan.warnings.join('')).toContain('48V');
    expect(plan.snapshot.cells.length).toBeGreaterThan(0);
  });
});

describe('询盘存储与状态', () => {
  test('状态只向前推进，终态不回退', () => {
    let inq = createInquiry({ customerName: '李老板' }, 1000);
    inq = advanceStatus(inq, 'planned', 2000);
    expect(inq.status).toBe('planned');
    inq = advanceStatus(inq, 'pending', 3000);
    expect(inq.status).toBe('planned');
    inq = advanceStatus(inq, 'quoted', 4000);
    inq = advanceStatus(inq, 'confirmed', 5000);
    inq = advanceStatus(inq, 'lost', 6000);
    expect(inq.status).toBe('confirmed');
    expect(inq.timeline.length).toBeGreaterThan(3);
  });

  test('导出导入往返 + 合并', () => {
    const a = createInquiry({ customerName: '甲', rawText: '72V50Ah' }, 1000);
    const json = exportInquiriesJson([a]);
    const back = importInquiriesJson(json);
    expect(back).toHaveLength(1);
    expect(back[0].customerName).toBe('甲');
    const merged = mergeInquiries(back, [createInquiry({ customerName: '乙' }, 2000)]);
    expect(merged).toHaveLength(2);
  });

  test('坏数据逐项清洗不整表丢', () => {
    expect(sanitizeInquiry(null)).toBeNull();
    expect(sanitizeInquiry({})).toBeNull();
    const ok = sanitizeInquiry({ id: 'x1', status: 'bogus', requirement: { voltageV: '72' } });
    expect(ok?.status).toBe('pending');
    expect(ok?.requirement.voltageV).toBeUndefined();
  });

  test('旧工程无 inquiryRef 正常解析，新工程保留回挂', () => {
    const req = parseInquiryText('72V50Ah');
    const plan = generatePlan(req, { inquiryId: 'inq_abc', version: 2, customerName: '王总' });
    const parsed = parsePackSnapshot(JSON.parse(JSON.stringify(plan.snapshot)));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.snapshot.inquiryRef).toEqual({
      inquiryId: 'inq_abc',
      version: 2,
      customerName: '王总',
    });
    const legacy = { ...plan.snapshot } as Record<string, unknown>;
    delete legacy.inquiryRef;
    expect(parsePackSnapshot(legacy).ok).toBe(true);
  });
});
