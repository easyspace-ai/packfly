// @ts-expect-error bun:test types not installed
import { describe, expect, test } from 'bun:test';
import { estimateBusbarThermal, runDfmAudit } from '../src/utils/packEngineering';
import type { CellInstance, CellSpec, PackStats } from '../src/types/pack';

const spec: CellSpec = {
  id: 'eve280',
  name: 'EVE 280Ah 方形铝壳',
  shortName: '280Ah 方形',
  chemistry: 'LiFePO₄',
  form: 'prismatic',
  diameterMm: 72,
  widthMm: 174,
  depthMm: 72,
  heightMm: 207,
  nominalVoltage: 3.2,
  capacityAh: 280,
  weightG: 5420,
  internalResistanceMohm: 0.25,
  defaultGapMm: 3,
  oemSleeveColor: '#2a6bb0',
  oemSleeveLabel: 'EVE LF280K',
  unitPriceCny: 265,
};

function cell(id: string, seriesGroup: number, polarity: CellInstance['polarity'] = 'pos_up'): CellInstance {
  return { id, x: 0, z: 0, seriesGroup, polarity };
}

function stats(patch: Partial<PackStats> = {}): PackStats {
  return {
    cellCount: 4,
    layerCount: 1,
    seriesCount: 2,
    avgParallel: 2,
    minParallel: 2,
    maxParallel: 2,
    nominalVoltage: 6.4,
    capacityAh: 560,
    energyKwh: 3.58,
    cellWeightKg: 21.68,
    totalWeightKg: 25,
    busbarAreaMm2: 60,
    cellBounds: { minX: -180, maxX: 180, minZ: -75, maxZ: 75, width: 360, depth: 150 },
    outerDims: { w: 420, d: 210, h: 240 },
    ...patch,
  };
}

function audit(patch: Record<string, unknown> = {}) {
  return runDfmAudit({
    cells: [cell('a', 1), cell('b', 1), cell('c', 2), cell('d', 2)],
    spec,
    gapMm: 3,
    enclosure: { innerW: 400, innerD: 190, innerH: 240, wallT: 2 },
    clearance: {
      left: 20,
      right: 20,
      front: 20,
      back: 20,
      top: 20,
      minHorizontal: 20,
      collidingCellIds: new Set<string>(),
      outOfBoundsCellIds: new Set<string>(),
      status: 'ok',
    },
    busbarConfig: { material: 'copper', thicknessMm: 1.5, showWelds: true },
    loadCurrentA: 80,
    components: [],
    componentValidations: {},
    stats: stats(),
    ...patch,
  } as Parameters<typeof runDfmAudit>[0]);
}

describe('P0 DFM 体检扩展', () => {
  test('polarity_short 填充混装串电芯 id', () => {
    const items = audit({ cells: [cell('a', 1), cell('b', 1, 'neg_up'), cell('c', 2), cell('d', 2)] });
    const item = items.find((i) => i.id === 'polarity_short');
    expect(item?.status).toBe('fail');
    expect(item?.cellIds?.sort()).toEqual(['a', 'b']);
  });

  test('sp_balance 填充支数异常串电芯 id', () => {
    const items = audit({
      cells: [cell('a', 1), cell('b', 1), cell('c', 2)],
      stats: stats({ cellCount: 3, avgParallel: 1.5, minParallel: 1, maxParallel: 2 }),
    });
    const item = items.find((i) => i.id === 'sp_balance');
    expect(item?.status).toBe('fail');
    expect(item?.cellIds).toEqual(['c']);
  });

  test('cell_enclosure_clearance 填充碰撞+越界 id（去重）', () => {
    const items = audit({
      clearance: {
        left: 0,
        right: 0,
        front: 0,
        back: 0,
        top: 10,
        minHorizontal: 0,
        collidingCellIds: new Set(['a', 'b']),
        outOfBoundsCellIds: new Set(['b', 'c']),
        status: 'collision',
      },
    });
    const item = items.find((i) => i.id === 'cell_enclosure_clearance');
    expect(item?.status).toBe('fail');
    expect(item?.cellIds?.sort()).toEqual(['a', 'b', 'c']);
  });

  test('膨胀余量 pass（默认方壳 3%）', () => {
    const item = audit().find((i) => i.id === 'swelling_clearance');
    expect(item?.status).toBe('pass');
    expect(item?.detail).toContain('口径');
  });

  test('膨胀余量 fail（内腔过小）', () => {
    const item = audit({ enclosure: { innerW: 365, innerD: 152, innerH: 210, wallT: 2 } }).find(
      (i) => i.id === 'swelling_clearance',
    );
    expect(item?.status).toBe('fail');
  });

  test('膨胀率可覆盖：0% 时紧贴也 pass', () => {
    const item = audit({
      swellingPct: 0,
      enclosure: { innerW: 370, innerD: 160, innerH: 220, wallT: 2 },
    }).find((i) => i.id === 'swelling_clearance');
    expect(item?.status).toBe('pass');
  });

  test('采样串数不匹配 fail、匹配 pass 并写 B0–Bn', () => {
    const bad = audit({ bmsSeries: 16 }).find((i) => i.id === 'sampling_order');
    expect(bad?.status).toBe('fail');
    expect(bad?.detail).toContain('错位');
    const good = audit({ bmsSeries: 2 }).find((i) => i.id === 'sampling_order');
    expect(good?.status).toBe('pass');
    expect(good?.detail).toContain('B0–B2');
    expect(good?.detail).toContain('3 根');
  });

  test('未提供 bmsSeries 时无采样检查项', () => {
    expect(audit().find((i) => i.id === 'sampling_order')).toBeUndefined();
  });

  test('温升口径字段存在且原字段不变', () => {
    const th = estimateBusbarThermal(80, spec, { material: 'nickel', thicknessMm: 0.3, showWelds: true }, 16);
    expect(th.resistivityOhmMm2M).toBe(0.069);
    expect(th.formulaNote).toContain('口径');
    expect(th.formulaNote).toContain('1.45');
    expect(typeof th.currentDensityAmm2).toBe('number');
    expect(typeof th.estTempRiseC).toBe('number');
  });
});
