// @ts-expect-error bun:test types not installed
import { describe, expect, test } from 'bun:test';
import { parsePackSnapshot } from '../src/io/schema';
import { runDfmAudit } from '../src/utils/packEngineering';
import { evaluateClearances } from '../src/utils/packMath';
import {
  cellFitsOutline,
  distToPolygonEdge,
  fillOutlineCells,
  isSimplePolygon,
  outlinePresets,
  pointInPolygon,
  polygonArea,
  polygonBBox,
  rectOutline,
} from '../src/utils/outline';
import type { CellInstance, CellSpec, EnclosureDims, PackStats } from '../src/types/pack';

const enc: EnclosureDims = { innerW: 200, innerD: 120, innerH: 180, wallT: 2 };

const cylSpec: CellSpec = {
  id: '32140',
  name: '32140 磷酸铁锂 15Ah',
  shortName: '32140 LFP',
  chemistry: 'LiFePO₄',
  form: 'cylindrical',
  diameterMm: 32,
  heightMm: 140,
  nominalVoltage: 3.2,
  capacityAh: 15,
  weightG: 298,
  internalResistanceMohm: 2.2,
  defaultGapMm: 2,
  oemSleeveColor: '#3f769c',
  oemSleeveLabel: 'LFP 15Ah',
  unitPriceCny: 26,
};

const prismaticSpec: CellSpec = {
  ...cylSpec,
  id: 'prismatic-test',
  form: 'prismatic',
  diameterMm: 40,
  widthMm: 100,
  depthMm: 40,
};

function stats(): PackStats {
  return {
    cellCount: 1,
    layerCount: 1,
    seriesCount: 1,
    avgParallel: 1,
    minParallel: 1,
    maxParallel: 1,
    nominalVoltage: 3.2,
    capacityAh: 15,
    energyKwh: 0.048,
    cellWeightKg: 0.298,
    totalWeightKg: 1,
    busbarAreaMm2: 20,
    cellBounds: { minX: -16, maxX: 16, minZ: -16, maxZ: 16, width: 32, depth: 32 },
    outerDims: { w: 204, d: 124, h: 184 },
  };
}

describe('outline geometry', () => {
  test('rectOutline / area / bbox / presets 均为简单多边形', () => {
    const rect = rectOutline(enc);
    expect(rect).toEqual([
      { x: -100, z: -60 },
      { x: 100, z: -60 },
      { x: 100, z: 60 },
      { x: -100, z: 60 },
    ]);
    expect(polygonArea(rect)).toBe(24000);
    expect(polygonBBox(rect)).toEqual({
      minX: -100,
      maxX: 100,
      minZ: -60,
      maxZ: 60,
      width: 200,
      depth: 120,
    });

    const presets = outlinePresets(enc);
    expect(Object.keys(presets).sort()).toEqual(['chamfer', 'l', 't', 'u']);
    for (const preset of Object.values(presets)) {
      expect(isSimplePolygon(preset)).toBe(true);
      expect(polygonArea(preset)).toBeLessThan(polygonArea(rect));
      expect(polygonArea(preset)).toBeGreaterThan(0);
    }
    expect(polygonArea(presets.l)).toBe(18000);
  });

  test('L 形点内/外、边界与边距', () => {
    const l = outlinePresets(enc).l; // 右上象限为缺口
    expect(pointInPolygon({ x: -50, z: 30 }, l)).toBe(true);
    expect(pointInPolygon({ x: 50, z: -30 }, l)).toBe(true);
    expect(pointInPolygon({ x: 50, z: 30 }, l)).toBe(false);
    expect(pointInPolygon({ x: 0, z: 30 }, l)).toBe(true); // 边界视为内
    expect(distToPolygonEdge({ x: -50, z: 0 }, l)).toBe(50);
    expect(distToPolygonEdge({ x: 50, z: 30 }, l)).toBe(30);
  });

  test('自交、重复点与退化多边形被拒绝', () => {
    expect(
      isSimplePolygon([
        { x: -50, z: -50 },
        { x: 50, z: 50 },
        { x: 50, z: -50 },
        { x: -50, z: 50 },
      ]),
    ).toBe(false);
    expect(
      isSimplePolygon([
        { x: 0, z: 0 },
        { x: 10, z: 0 },
        { x: 10, z: 0 },
        { x: 0, z: 10 },
      ]),
    ).toBe(false);
    expect(
      isSimplePolygon([
        { x: 0, z: 0 },
        { x: 10, z: 0 },
        { x: 20, z: 0 },
      ]),
    ).toBe(false);
  });
});

describe('cellFitsOutline', () => {
  test('圆柱按半径和 margin 判断，贴边允许', () => {
    const rect = rectOutline(enc);
    expect(cellFitsOutline({ x: -84, z: 0 }, cylSpec, rect, [], 0)).toBe(true);
    expect(cellFitsOutline({ x: -84, z: 0 }, cylSpec, rect, [], 0.1)).toBe(false);
    expect(cellFitsOutline({ x: -84.1, z: 0 }, cylSpec, rect, [], 0)).toBe(false);
  });

  test('方壳按 footprint 四角与边距判断', () => {
    const rect = rectOutline(enc);
    expect(cellFitsOutline({ x: -50, z: -40 }, prismaticSpec, rect, [], 0)).toBe(true);
    expect(cellFitsOutline({ x: -50, z: -40 }, prismaticSpec, rect, [], 0.1)).toBe(false);
    expect(cellFitsOutline({ x: 60, z: 0 }, prismaticSpec, rect, [], 0)).toBe(false);
  });

  test('rect/circle 禁布区均能拦截圆柱和方壳', () => {
    const rect = rectOutline(enc);
    const rectZone = [{ id: 'rib', shape: 'rect' as const, x: 0, z: 0, w: 40, d: 40 }];
    const circleZone = [{ id: 'arch', shape: 'circle' as const, x: 0, z: 0, w: 40, d: 40 }];

    expect(cellFitsOutline({ x: 0, z: 0 }, cylSpec, rect, rectZone, 0)).toBe(false);
    expect(cellFitsOutline({ x: 36, z: 0 }, cylSpec, rect, rectZone, 0)).toBe(true); // 20+16 相切
    expect(cellFitsOutline({ x: 35.9, z: 0 }, cylSpec, rect, rectZone, 0)).toBe(false);
    expect(cellFitsOutline({ x: 0, z: 0 }, cylSpec, rect, circleZone, 0)).toBe(false);
    expect(cellFitsOutline({ x: 36, z: 0 }, cylSpec, rect, circleZone, 0)).toBe(true);

    expect(cellFitsOutline({ x: 0, z: 0 }, prismaticSpec, rect, rectZone, 0)).toBe(false);
    expect(cellFitsOutline({ x: 0, z: 0 }, prismaticSpec, rect, circleZone, 0)).toBe(false);
  });
});

describe('fillOutlineCells', () => {
  test('L 形行扫描数量、编号、串组、极性与全部 fits', () => {
    const bigEnc: EnclosureDims = { innerW: 340, innerD: 240, innerH: 180, wallT: 2 };
    const outline = outlinePresets(bigEnc).l;
    const cells = fillOutlineCells({
      outline,
      keepOuts: [{ id: 'channel', shape: 'rect', x: -120, z: -80, w: 50, d: 50 }],
      spec: cylSpec,
      gapMm: 2,
      series: 4,
      parallel: 3,
      layers: 2,
    });

    expect(cells).toHaveLength(24);
    expect(cells[0].id).toBe('cell_outline_1');
    expect(cells[23].id).toBe('cell_outline_24');
    expect(cells.slice(0, 12).map((c) => c.seriesGroup)).toEqual([
      1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4,
    ]);
    expect(cells.slice(0, 12).map((c) => c.polarity)).toEqual([
      'pos_up', 'pos_up', 'pos_up',
      'neg_up', 'neg_up', 'neg_up',
      'pos_up', 'pos_up', 'pos_up',
      'neg_up', 'neg_up', 'neg_up',
    ]);
    expect(cells.slice(12).every((c) => c.layerIndex === 1)).toBe(true);
    expect(
      cells.every((c) =>
        cellFitsOutline(c, cylSpec, outline, [
          { id: 'channel', shape: 'rect', x: -120, z: -80, w: 50, d: 50 },
        ], 0),
      ),
    ).toBe(true);
  });

  test('空间不足时只返回能放下的电芯', () => {
    const cells = fillOutlineCells({
      outline: rectOutline({ innerW: 70, innerD: 40, innerH: 180, wallT: 2 }),
      spec: cylSpec,
      gapMm: 2,
      series: 10,
      parallel: 2,
    });
    expect(cells.length).toBeGreaterThan(0);
    expect(cells.length).toBeLessThan(20);
  });
});

describe('clearance / DFM outline 集成', () => {
  const inNotch: CellInstance = {
    id: 'notch-cell',
    x: 50,
    z: 30,
    layerIndex: 0,
    seriesGroup: 1,
    polarity: 'pos_up',
  };

  test('有 outline 时缺口内电芯 oob；无 outline 保持矩形行为', () => {
    const outline = outlinePresets(enc).l;
    expect(evaluateClearances([inNotch], cylSpec, enc).outOfBoundsCellIds.has('notch-cell')).toBe(false);
    expect(
      evaluateClearances([inNotch], cylSpec, enc, outline, []).outOfBoundsCellIds.has('notch-cell'),
    ).toBe(true);
  });

  test('DFM outline_clearance：越界 fail 带 cellIds，合法 pass 写利用率，自交 fail', () => {
    const outline = outlinePresets(enc).l;
    const base = {
      spec: cylSpec,
      gapMm: 2,
      enclosure: enc,
      clearance: evaluateClearances([inNotch], cylSpec, enc, outline, []),
      busbarConfig: { material: 'copper' as const, thicknessMm: 1, showWelds: true },
      loadCurrentA: 20,
      components: [],
      componentValidations: {},
      stats: stats(),
      outline,
      keepOuts: [],
    };

    const bad = runDfmAudit({ ...base, cells: [inNotch] }).find((i) => i.id === 'outline_clearance');
    expect(bad?.status).toBe('fail');
    expect(bad?.category).toBe('箱体与开孔');
    expect(bad?.cellIds).toEqual(['notch-cell']);

    const goodCell = { ...inNotch, id: 'good-cell', x: -50, z: 0 };
    const good = runDfmAudit({
      ...base,
      cells: [goodCell],
      clearance: evaluateClearances([goodCell], cylSpec, enc, outline, []),
    }).find((i) => i.id === 'outline_clearance');
    expect(good?.status).toBe('pass');
    expect(good?.detail).toContain('面积利用率');

    const bowtie = [
      { x: -50, z: -50 },
      { x: 50, z: 50 },
      { x: 50, z: -50 },
      { x: -50, z: 50 },
    ];
    const invalid = runDfmAudit({ ...base, cells: [goodCell], outline: bowtie }).find(
      (i) => i.id === 'outline_clearance',
    );
    expect(invalid?.status).toBe('fail');
    expect(invalid?.detail).toContain('自交');
  });
});

describe('schema outline / keepOuts', () => {
  const valid = () => ({
    cellModelId: '32140',
    gridPattern: 'rect',
    gapMm: 2,
    cells: [{ id: 'c1', x: -50, z: 0, seriesGroup: 1, polarity: 'pos_up' }],
    enclosure: enc,
    outline: outlinePresets(enc).l,
    keepOuts: [{ id: 'arch', shape: 'circle', x: 30, z: -20, w: 50, d: 50, label: '轮拱' }],
  });

  test('合法 outline/keepOuts 通过并保留字段', () => {
    const result = parsePackSnapshot(valid());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.snapshot.outline).toHaveLength(6);
    expect(result.snapshot.keepOuts?.[0]).toEqual({
      id: 'arch',
      shape: 'circle',
      x: 30,
      z: -20,
      w: 50,
      d: 50,
      label: '轮拱',
    });
  });

  test('坏 outline 拒绝：少于 3 点、NaN、坐标超 5000、非数组', () => {
    expect(parsePackSnapshot({ ...valid(), outline: valid().outline.slice(0, 2) }).ok).toBe(false);
    const nan = valid();
    nan.outline[0] = { x: Number.NaN, z: 0 };
    expect(parsePackSnapshot(nan).ok).toBe(false);
    const tooFar = valid();
    tooFar.outline[0] = { x: 5000.1, z: 0 };
    const farResult = parsePackSnapshot(tooFar);
    expect(farResult.ok).toBe(false);
    if (!farResult.ok) expect(farResult.errors.join()).toContain('outline[0].x');
    expect(parsePackSnapshot({ ...valid(), outline: 'l-shape' }).ok).toBe(false);
  });

  test('坏 keepOuts 拒绝：非法 shape、非正尺寸、坐标非法', () => {
    expect(
      parsePackSnapshot({
        ...valid(),
        keepOuts: [{ id: 'x', shape: 'triangle', x: 0, z: 0, w: 10, d: 10 }],
      }).ok,
    ).toBe(false);
    expect(
      parsePackSnapshot({
        ...valid(),
        keepOuts: [{ id: 'x', shape: 'rect', x: 0, z: 0, w: 0, d: 10 }],
      }).ok,
    ).toBe(false);
    expect(
      parsePackSnapshot({
        ...valid(),
        keepOuts: [{ id: 'x', shape: 'rect', x: Number.POSITIVE_INFINITY, z: 0, w: 10, d: 10 }],
      }).ok,
    ).toBe(false);
  });
});

import { holderOutlinePoints, pointInOutlineMm, createCellHolderGeometry } from '../src/three/geometry';
describe('holder outline clip', () => {
  const L = [{x:-100,z:-100},{x:100,z:-100},{x:100,z:0},{x:0,z:0},{x:0,z:100},{x:-100,z:100}];
  test('holder inset inside outline, notch excluded', () => {
    const pts = holderOutlinePoints(L, 2)!;
    expect(pts).not.toBeNull();
    expect(pointInOutlineMm({x:50,z:50}, pts)).toBe(false);
    expect(pointInOutlineMm({x:-50,z:50}, pts)).toBe(true);
    expect(Math.max(...pts.map(p=>p.x))).toBeLessThan(100);
  });
  test('holder geometry bbox does not exceed outline', () => {
    const cells=[{x:-50,z:-50},{x:50,z:-50},{x:-50,z:50}];
    const geo=createCellHolderGeometry(cells,10,12,4.5,L)!;
    geo.computeBoundingBox();
    const bb=geo.boundingBox!;
    expect(bb.max.x).toBeLessThanOrEqual(0.99);
    expect(bb.min.x).toBeGreaterThanOrEqual(-0.99);
  });
  test('no outline returns null', () => {
    expect(holderOutlinePoints(undefined)).toBeNull();
  });
});
