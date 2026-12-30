// @ts-expect-error bun:test types not installed
import { describe, expect, test } from 'bun:test';
import {
  complianceBlockers,
  complianceListText,
  generateLabelCode,
  isPlaceholderCode,
  runComplianceChecks,
} from '../src/utils/compliance';
import type { EnclosureComponentInstance } from '../src/types/pack';

function comp(
  type: EnclosureComponentInstance['type'],
  patch: Partial<EnclosureComponentInstance> = {},
): EnclosureComponentInstance {
  return {
    id: `c-${type}-${Math.random().toString(36).slice(2, 7)}`,
    type,
    face: 'front',
    surfaceId: 'S3',
    u: 0,
    v: 0,
    rotDeg: 0,
    ...patch,
  };
}

const baseStats = { seriesCount: 20, nominalVoltage: 72, capacityAh: 50, energyKwh: 3.6 };
const goodWrap = { epoxyMm: 0.5, foamMm: 2, filmMm: 0.2 };
const goodBms = { series: 20, currentA: 100, balanceMa: 1000, tempProbes: 2 };
const goodLabel = { code: 'ABC20261230001', manufacturer: '示例新能源', productionDate: '2026-12-30' };

function run(patch: Parameters<typeof runComplianceChecks>[0] extends never ? never : object = {}) {
  return runComplianceChecks({
    components: [comp('label', { surfaceId: 'TOP', face: 'top' }), comp('charge_port'), comp('anderson')],
    stats: baseStats,
    bms: goodBms,
    wrap: goodWrap,
    labelInfo: goodLabel,
    useCase: '两轮车',
    dfmItems: [
      { id: 'sampling_order', title: 'BMS 采样线序', status: 'pass' },
      { id: 'swelling_clearance', title: '膨胀余量校核', status: 'pass' },
      { id: 'busbar_thermal', title: '汇流排过流温升', status: 'pass' },
      { id: 'enclosure_cutouts', title: '箱体开孔校验', status: 'pass' },
    ],
    ...patch,
  });
}

const byId = (items: ReturnType<typeof run>, id: string) => items.find((i) => i.id === id)!;

describe('合规红线检查', () => {
  test('齐全方案全部通过且每项有依据与整改', () => {
    const items = run();
    // 接口面无贴标（贴标在顶盖、接口在前面）会警告，属预期口径
    expect(byId(items, 'compliance_label').status).toBe('pass');
    expect(byId(items, 'compliance_scenario').status).toBe('pass');
    expect(byId(items, 'compliance_bms').status).toBe('pass');
    expect(byId(items, 'compliance_insulation').status).toBe('pass');
    expect(byId(items, 'compliance_structure_margin').status).toBe('pass');
    for (const it of items) {
      expect(it.basis.length).toBeGreaterThan(0);
      expect(it.advice.length).toBeGreaterThan(0);
    }
  });

  test('缺贴标阻断，字段缺失警告，占位码警告', () => {
    const noLabel = run({ components: [comp('charge_port')] });
    expect(byId(noLabel, 'compliance_label').status).toBe('fail');
    const missing = run({ labelInfo: {} });
    expect(byId(missing, 'compliance_label').status).toBe('warn');
    expect(byId(missing, 'compliance_label').detail).toContain('唯一编码未录入');
    const placeholder = run({ labelInfo: { ...goodLabel, code: generateLabelCode(new Date('2026-12-30')) } });
    expect(byId(placeholder, 'compliance_label').status).toBe('warn');
    expect(byId(placeholder, 'compliance_label').detail).toContain('占位码');
  });

  test('占位码生成与识别', () => {
    const code = generateLabelCode(new Date('2026-12-30T00:00:00Z'), 7);
    expect(code).toBe('OP-20261230-0007');
    expect(isPlaceholderCode(code)).toBe(true);
    expect(isPlaceholderCode('ABC20261230001')).toBe(false);
  });

  test('编码格式异常警告', () => {
    const items = run({ labelInfo: { ...goodLabel, code: 'a b!' } });
    expect(byId(items, 'compliance_label_code').status).toBe('warn');
  });

  test('场景电压不匹配警告，未设场景警告', () => {
    const off = run({ stats: { ...baseStats, nominalVoltage: 36 } });
    expect(byId(off, 'compliance_scenario').status).toBe('warn');
    expect(byId(off, 'compliance_scenario').detail).toContain('偏差较大');
    const none = run({ useCase: undefined });
    expect(byId(none, 'compliance_scenario').status).toBe('warn');
    const bigCap = run({ stats: { ...baseStats, capacityAh: 100, energyKwh: 7.2 } });
    expect(byId(bigCap, 'compliance_scenario').status).toBe('warn');
  });

  test('无 BMS 阻断，无温度探头警告，采样阻断聚合', () => {
    expect(byId(run({ bms: undefined }), 'compliance_bms').status).toBe('fail');
    expect(byId(run({ bms: { ...goodBms, tempProbes: 0 } }), 'compliance_bms').status).toBe('warn');
    const agg = run({
      dfmItems: [{ id: 'sampling_order', title: 'BMS 采样线序', status: 'fail' }],
    });
    expect(byId(agg, 'compliance_bms').status).toBe('fail');
  });

  test('绝缘包覆缺失阻断/警告', () => {
    expect(byId(run({ wrap: undefined }), 'compliance_insulation').status).toBe('fail');
    expect(byId(run({ wrap: { epoxyMm: 0, foamMm: 2, filmMm: 0.2 } }), 'compliance_insulation').status).toBe('fail');
    expect(byId(run({ wrap: { epoxyMm: 0.5, foamMm: 0, filmMm: 0.2 } }), 'compliance_insulation').status).toBe('warn');
  });

  test('结构余量聚合已有检查状态', () => {
    const items = run({
      dfmItems: [
        { id: 'swelling_clearance', title: '膨胀余量校核', status: 'fail' },
        { id: 'busbar_thermal', title: '汇流排过流温升', status: 'warn' },
      ],
    });
    const agg = byId(items, 'compliance_structure_margin');
    expect(agg.status).toBe('fail');
    expect(agg.detail).toContain('膨胀余量校核');
  });

  test('接口防呆：无接口阻断、同面同型重复阻断、无标识警告', () => {
    expect(byId(run({ components: [comp('label')] }), 'compliance_port_foolproof').status).toBe('fail');
    const dup = run({
      components: [comp('label'), comp('charge_port'), comp('charge_port', { u: 80 })],
    });
    expect(byId(dup, 'compliance_port_foolproof').status).toBe('fail');
    const unmarked = run({
      components: [comp('label', { surfaceId: 'TOP', face: 'top' }), comp('charge_port')],
    });
    expect(byId(unmarked, 'compliance_port_foolproof').status).toBe('warn');
    const marked = run({
      components: [comp('label'), comp('charge_port'), comp('anderson', { u: 90 })],
    });
    expect(byId(marked, 'compliance_port_foolproof').status).toBe('pass');
  });

  test('合规清单文本含状态/依据与阻断留痕', () => {
    const items = run({ components: [], bms: undefined });
    expect(complianceBlockers(items).length).toBeGreaterThan(0);
    const text = complianceListText(items, { label: '测试包', labelInfo: {} });
    expect(text).toContain('合规红线清单');
    expect(text).toContain('[阻断]');
    expect(text).toContain('以现行标准原文');
    expect(text).toContain('留痕');
  });
});
