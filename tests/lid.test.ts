// @ts-expect-error bun:test types not installed
import { describe, expect, test } from 'bun:test';
import { buildUnfoldDxf } from '../src/export/unfoldDxf';
import { parsePackSnapshot } from '../src/io/schema';
import type { CellInstance, CellSpec, EnclosureDims, LidConfig, PackStats } from '../src/types/pack';
import {
  clipPolygonAxis,
  lidExtraAreaMm2,
  lidHeightAt,
  normalizeLid,
  validateLid,
} from '../src/utils/lid';
import { computeBom, runDfmAudit } from '../src/utils/packEngineering';
import { evaluateClearances } from '../src/utils/packMath';
import { deriveSurfaces, fitsOnSurface, surfaceById } from '../src/utils/surfaces';

const enc: EnclosureDims = { innerW: 430, innerD: 300, innerH: 200, wallT: 2 };
const spec: CellSpec = {
  id: 'test',
  name: 'test',
  shortName: 'test',
  chemistry: 'LFP',
  form: 'cylindrical',
  diameterMm: 32,
  heightMm: 190,
  nominalVoltage: 3.2,
  capacityAh: 15,
  weightG: 300,
  internalResistanceMohm: 2,
  defaultGapMm: 2,
  oemSleeveColor: '#000',
  oemSleeveLabel: 'test',
};
const stepped: LidConfig = { type: 'stepped', stepAxis: 'x', stepSplitMm: 0, stepHeightMm: 50 };
const dome: LidConfig = {
  type: 'dome',
  domeCenterXMm: 0,
  domeCenterZMm: 0,
  domeWidthMm: 220,
  domeDepthMm: 180,
  domeHeightMm: 45,
};

describe('盖型几何', () => {
  test('旧工程无 lid = 平盖，高度恒 0', () => {
    expect(normalizeLid(undefined).type).toBe('flat');
    expect(lidHeightAt(undefined, 100, 100)).toBe(0);
  });

  test('阶梯高度函数：分割线两侧', () => {
    expect(lidHeightAt(stepped, -10, 0)).toBe(0);
    expect(lidHeightAt(stepped, 10, 0)).toBe(50);
    expect(lidHeightAt({ ...stepped, stepHeightMm: -30 }, 10, 0)).toBe(-30);
  });

  test('凸盖高度函数：凸包内/外', () => {
    expect(lidHeightAt(dome, 0, 0)).toBe(45);
    expect(lidHeightAt(dome, 200, 0)).toBe(0);
  });

  test('多边形轴向裁剪', () => {
    const rect = [
      { x: -100, z: -50 },
      { x: 100, z: -50 },
      { x: 100, z: 50 },
      { x: -100, z: 50 },
    ];
    const left = clipPolygonAxis(rect, 'x', 0, 'le');
    expect(Math.max(...left.map((p) => p.x))).toBe(0);
    const right = clipPolygonAxis(rect, 'x', 0, 'ge');
    expect(Math.min(...right.map((p) => p.x))).toBe(0);
  });

  test('盖板面积增量 = 竖面面积', () => {
    const outer = [
      { x: -217, z: -152 },
      { x: 217, z: -152 },
      { x: 217, z: 152 },
      { x: -217, z: 152 },
    ];
    expect(lidExtraAreaMm2(stepped, outer)).toBe(304 * 50);
    expect(lidExtraAreaMm2(dome, outer)).toBe(2 * (220 + 180) * 45);
    expect(lidExtraAreaMm2(undefined, outer)).toBe(0);
  });

  test('参数合法性：分割线太靠边 / 凸包出轮廓', () => {
    const inner = [
      { x: -215, z: -150 },
      { x: 215, z: -150 },
      { x: 215, z: 150 },
      { x: -215, z: 150 },
    ];
    expect(validateLid({ ...stepped, stepSplitMm: 210 }, inner, 200)[0]?.level).toBe('fail');
    expect(validateLid({ ...dome, domeCenterXMm: 200 }, inner, 200)[0]?.level).toBe('fail');
    expect(validateLid(stepped, inner, 200)).toEqual([]);
  });
});

describe('盖型面片', () => {
  test('阶梯盖拆 TOP/TOP2/RISER，高度正确', () => {
    const surfaces = deriveSurfaces(enc, undefined, stepped);
    const top = surfaceById(surfaces, 'TOP')!;
    const top2 = surfaceById(surfaces, 'TOP2')!;
    const riser = surfaceById(surfaces, 'RISER')!;
    expect(top2.origin.y - top.origin.y).toBe(50);
    expect(top.uMax).toBe(0);
    expect(top2.uMin).toBe(0);
    expect(riser.normal.x).toBe(-1);
    expect(riser.vMax - riser.vMin).toBe(50);
    // 组件落在阶梯区顶面 / 主区越界判定
    expect(fitsOnSurface(top2, 100, 0, { w: 80, h: 40 })).toBe(true);
    expect(fitsOnSurface(top, 100, 0, { w: 80, h: 40 })).toBe(false);
  });

  test('凸盖拆 TOP（凸包禁布）/ DOME', () => {
    const surfaces = deriveSurfaces(enc, undefined, dome);
    const top = surfaceById(surfaces, 'TOP')!;
    const domeSurf = surfaceById(surfaces, 'DOME')!;
    expect(domeSurf.origin.y - top.origin.y).toBe(45);
    expect(fitsOnSurface(domeSurf, 0, 0, { w: 100, h: 60 })).toBe(true);
    // 平盖区组件压凸包 = 不合
    expect(fitsOnSurface(top, 0, 0, { w: 100, h: 60 })).toBe(false);
    expect(fitsOnSurface(top, -170, 0, { w: 60, h: 60 })).toBe(true);
  });

  test('平盖面片与旧版一致', () => {
    const surfaces = deriveSurfaces(enc, undefined, { type: 'flat' });
    expect(surfaces.map((s) => s.id)).toEqual(['S1', 'S2', 'S3', 'S4', 'TOP', 'BOTTOM']);
  });
});

describe('区域净高', () => {
  const cellAt = (id: string, x: number): CellInstance => ({
    id,
    x,
    z: 0,
    seriesGroup: 1,
    polarity: 'pos_up',
  });

  test('高电芯在阶梯低区报警、高区通过', () => {
    // innerH 200 - (190+12) = -2 平盖已不足；阶梯高区 +50 后余量 48
    const low = evaluateClearances([cellAt('a', -100)], spec, enc, undefined, [], stepped);
    expect(low.top).toBeLessThan(0);
    expect(low.outOfBoundsCellIds.has('a')).toBe(true);
    const high = evaluateClearances([cellAt('b', 100)], spec, enc, undefined, [], stepped);
    expect(high.top).toBe(48);
    expect(high.outOfBoundsCellIds.has('b')).toBe(false);
  });

  test('DFM 盖型项：低区净高不足 fail 并定位电芯', () => {
    const stats: PackStats = {
      cellCount: 1,
      layerCount: 1,
      seriesCount: 1,
      avgParallel: 1,
      minParallel: 1,
      maxParallel: 1,
      nominalVoltage: 3.2,
      capacityAh: 15,
      energyKwh: 0.05,
      cellWeightKg: 0.3,
      totalWeightKg: 5,
      busbarAreaMm2: 20,
      cellBounds: { minX: -116, maxX: -84, minZ: -16, maxZ: 16, width: 32, depth: 32 },
      outerDims: { w: 434, d: 304, h: 204 },
    };
    const clearance = evaluateClearances([cellAt('a', -100)], spec, enc, undefined, [], stepped);
    const items = runDfmAudit({
      cells: [cellAt('a', -100)],
      spec,
      gapMm: 2,
      enclosure: enc,
      clearance,
      busbarConfig: { material: 'nickel', thicknessMm: 0.2, showWelds: true },
      loadCurrentA: 30,
      components: [],
      componentValidations: {},
      stats,
      lid: stepped,
    });
    const item = items.find((i) => i.id === 'lid_geometry');
    expect(item?.status).toBe('fail');
    expect(item?.cellIds).toContain('a');
  });
});

describe('展开与 BOM', () => {
  test('阶梯盖 DXF 附参考展开 + 立面孔落条带', () => {
    const dxf = buildUnfoldDxf(
      enc,
      [
        {
          id: 'r1',
          label: '立面孔',
          face: 'left',
          surfaceId: 'RISER',
          shape: 'circle',
          widthMm: 22.5,
          heightMm: 22.5,
          u: 0,
          v: 0,
        },
      ],
      { lid: stepped },
    );
    expect(dxf).toContain('STEPPED LID');
    expect(dxf).toContain('RISER');
    expect(dxf).toContain('LID REFERENCE ONLY');
    expect(dxf).toContain('CIRCLE');
  });

  test('凸盖 DXF 附围边条', () => {
    const dxf = buildUnfoldDxf(enc, [], { lid: dome });
    expect(dxf).toContain('DOME LID');
    expect(dxf).toContain('DOME SKIRT');
  });

  test('BOM 箱体计入盖板增量', () => {
    const stats: PackStats = {
      cellCount: 1,
      layerCount: 1,
      seriesCount: 1,
      avgParallel: 1,
      minParallel: 1,
      maxParallel: 1,
      nominalVoltage: 3.2,
      capacityAh: 15,
      energyKwh: 0.05,
      cellWeightKg: 0.3,
      totalWeightKg: 5,
      busbarAreaMm2: 20,
      cellBounds: { minX: -16, maxX: 16, minZ: -16, maxZ: 16, width: 32, depth: 32 },
      outerDims: { w: 434, d: 304, h: 204 },
    };
    const base = {
      cells: [{ id: 'a', x: 0, z: 0, seriesGroup: 1, polarity: 'pos_up' as const }],
      spec,
      enclosure: enc,
      busbarConfig: { material: 'nickel' as const, thicknessMm: 0.2, showWelds: true },
      components: [],
      stats,
      loadCurrentA: 30,
    };
    const flat = computeBom(base).items.find((i) => i.id === 'bom_shell')!;
    const steppedBom = computeBom({ ...base, lid: stepped }).items.find((i) => i.id === 'bom_shell')!;
    expect(steppedBom.weightKg).toBeGreaterThan(flat.weightKg);
    expect(steppedBom.spec).toContain('阶梯盖');
  });
});

describe('导入兼容', () => {
  const baseSnap = {
    cellModelId: '32140',
    gridPattern: 'rect',
    gapMm: 2,
    cells: [{ id: 'a', x: 0, z: 0, seriesGroup: 1, polarity: 'pos_up' }],
    enclosure: enc,
  };

  test('旧工程无 lid 正常解析', () => {
    const r = parsePackSnapshot(baseSnap);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.snapshot.lid).toBeUndefined();
  });

  test('带 lid 解析并保留，未知子字段剥离', () => {
    const r = parsePackSnapshot({ ...baseSnap, lid: { ...stepped, evil: 1 } });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.snapshot.lid?.type).toBe('stepped');
      expect((r.snapshot.lid as Record<string, unknown>).evil).toBeUndefined();
    }
  });

  test('坏 lid 枚举拒绝', () => {
    const r = parsePackSnapshot({ ...baseSnap, lid: { type: 'pyramid' } });
    expect(r.ok).toBe(false);
  });
});
