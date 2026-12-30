// @ts-expect-error bun:test types not installed
import { describe, expect, test } from 'bun:test';
import {
  BMS_MODELS,
  bmsConfigForModel,
  bmsSeriesInRange,
  getBmsModel,
  recommendBms,
} from '../src/data/bmsLibrary';
import { computeBom, runDfmAudit } from '../src/utils/packEngineering';
import { parseInquiryText } from '../src/utils/inquiryParse';
import { generatePlan } from '../src/utils/inquiryPlan';
import { parsePackSnapshot } from '../src/io/schema';
import { CELL_SPECS, computePackStats } from '../src/utils/packMath';
import type { CellInstance } from '../src/types/pack';

describe('BMS 型号库', () => {
  test('蚂蚁全系 50–420A 七档 + 通用板，字段完整', () => {
    const ant = BMS_MODELS.filter((m) => m.brand === '蚂蚁 ANT');
    expect(ant.map((m) => m.currentA)).toEqual([50, 80, 100, 150, 200, 300, 420]);
    expect(ant.every((m) => m.activeBalance && m.bluetooth && m.seriesMax === 24)).toBe(true);
    expect(BMS_MODELS.some((m) => m.portType === 'separate')).toBe(true);
    expect(BMS_MODELS.every((m) => m.priceCny > 0 && m.dimsMm.l > 0 && m.weightG > 0)).toBe(true);
  });

  test('串数范围判定', () => {
    const ant = getBmsModel('ant-24zh-200')!;
    expect(bmsSeriesInRange(ant, 7)).toBe(true);
    expect(bmsSeriesInRange(ant, 24)).toBe(true);
    expect(bmsSeriesInRange(ant, 25)).toBe(false);
    expect(bmsSeriesInRange(getBmsModel('gen-13s40-common')!, 16)).toBe(false);
  });

  test('推荐：要蓝牙+主动均衡选蚂蚁够用最小档', () => {
    const rec = recommendBms({ series: 20, currentA: 125, features: ['bluetooth', 'balance'] })!;
    expect(rec.model.id).toBe('ant-24zh-150');
    expect(rec.reason).toContain('蓝牙');
  });

  test('推荐：无智能要求优先通用板', () => {
    const rec = recommendBms({ series: 16, currentA: 50, features: [] })!;
    expect(rec.model.brand).toBe('通用');
    expect(rec.model.currentA).toBeGreaterThanOrEqual(50);
  });

  test('推荐：通讯要求只选带 CAN/485', () => {
    const rec = recommendBms({ series: 16, currentA: 90, features: ['comm'] })!;
    expect(rec.model.comm).toBeTruthy();
  });

  test('推荐：串数超出库范围返回 null', () => {
    expect(recommendBms({ series: 32, currentA: 100 })).toBeNull();
  });

  test('bmsConfigForModel 落字段且串数保持方案串数', () => {
    const cfg = bmsConfigForModel(getBmsModel('ant-24zh-100')!, 20);
    expect(cfg).toEqual({
      modelId: 'ant-24zh-100',
      series: 20,
      currentA: 100,
      balanceMa: 1000,
      tempProbes: 2,
    });
  });
});

function cells16s(): CellInstance[] {
  return Array.from({ length: 16 }, (_, i) => ({
    id: `c${i + 1}`,
    x: (i % 8) * 36 - 126,
    z: Math.floor(i / 8) * 36 - 18,
    seriesGroup: i + 1,
    polarity: i % 2 ? 'neg_up' : 'pos_up',
  }));
}

describe('BMS 型号进 DFM / BOM', () => {
  const spec = CELL_SPECS['32140'];
  const enclosure = { innerW: 420, innerD: 260, innerH: 200, wallT: 3 };
  const cells = cells16s();
  const stats = computePackStats(cells, spec, enclosure, 1.5);

  test('DFM：型号匹配通过，串数超范围/电流不足阻断', () => {
    const base = {
      cells,
      spec,
      gapMm: 2,
      enclosure,
      clearance: { left: 10, right: 10, front: 10, back: 10, top: 20, minHorizontal: 10, collidingCellIds: new Set<string>(), outOfBoundsCellIds: new Set<string>(), status: 'ok' as const },
      busbarConfig: { material: 'nickel' as const, thicknessMm: 0.2 },
      loadCurrentA: 80,
      components: [],
      componentValidations: {},
      stats,
      bmsSeries: 16,
    };
    const ok = runDfmAudit({ ...base, bmsModelId: 'ant-24zh-100' });
    expect(ok.find((c) => c.id === 'bms_model_match')?.status).toBe('pass');
    const badSeries = runDfmAudit({ ...base, bmsModelId: 'gen-13s40-common' });
    expect(badSeries.find((c) => c.id === 'bms_model_match')?.status).toBe('fail');
    const badCurrent = runDfmAudit({ ...base, loadCurrentA: 300, bmsModelId: 'ant-24zh-100' });
    expect(badCurrent.find((c) => c.id === 'bms_model_match')?.status).toBe('fail');
    const none = runDfmAudit(base);
    expect(none.find((c) => c.id === 'bms_model_match')).toBeUndefined();
  });

  test('BOM：按型号计价计重，价格覆盖优先', () => {
    const bom = computeBom({
      cells,
      spec,
      enclosure,
      busbarConfig: { material: 'nickel', thicknessMm: 0.2 },
      components: [],
      stats,
      loadCurrentA: 80,
      bmsModelId: 'ant-24zh-200',
    });
    const line = bom.items.find((i) => i.id === 'bom_bms')!;
    expect(line.name).toContain('24ZH-200A');
    expect(line.unitPriceCny).toBe(568);
    expect(line.weightKg).toBe(0.56);
    const overridden = computeBom({
      cells,
      spec,
      enclosure,
      busbarConfig: { material: 'nickel', thicknessMm: 0.2 },
      components: [],
      stats,
      loadCurrentA: 80,
      bmsModelId: 'ant-24zh-200',
      prices: { bmsBaseCny: 999 },
    });
    expect(overridden.items.find((i) => i.id === 'bom_bms')!.unitPriceCny).toBe(999);
  });
});

describe('询盘联动 BMS 选型', () => {
  test('要蓝牙+主动均衡：生成方案默认蚂蚁型号且摘要注明', () => {
    const req = parseInquiryText('72V50Ah电动车，要蓝牙看电量，主动均衡，持续放电80A');
    const plan = generatePlan(req);
    expect(plan.snapshot.bms?.modelId).toStartWith('ant-24zh-');
    expect(plan.snapshot.bms?.series).toBe(plan.candidate.series);
    expect(plan.summary).toContain('BMS 蚂蚁 ANT');
    expect(plan.constraintReport.join('')).toContain('BMS 选型');
  });

  test('无智能要求：优先通用板', () => {
    const req = parseInquiryText('16串磷酸铁锂48V50Ah储能，持续放电40A');
    const plan = generatePlan(req);
    const model = getBmsModel(plan.snapshot.bms?.modelId);
    expect(model?.brand).toBe('通用');
  });
});

describe('导入兼容 modelId', () => {
  const base = () => ({
    cellModelId: '32140',
    gridPattern: 'rect',
    gapMm: 2,
    cells: [{ id: 'c1', x: 0, z: 0, seriesGroup: 1, polarity: 'pos_up' }],
    enclosure: { innerW: 200, innerD: 120, innerH: 170, wallT: 1.5 },
  });
  test('合法 modelId 保留，未知剥离不报错', () => {
    const ok = parsePackSnapshot({
      ...base(),
      bms: { modelId: 'ant-24zh-150', series: 16, currentA: 150, balanceMa: 1000, tempProbes: 2 },
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.snapshot.bms?.modelId).toBe('ant-24zh-150');
    const bad = parsePackSnapshot({
      ...base(),
      bms: { modelId: 'no-such-model', series: 16, currentA: 100, balanceMa: 50, tempProbes: 2 },
    });
    expect(bad.ok).toBe(true);
    if (bad.ok) expect(bad.snapshot.bms?.modelId).toBeUndefined();
  });
});
