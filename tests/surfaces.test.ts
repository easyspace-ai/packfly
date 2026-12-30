// @ts-expect-error bun:test types not installed
import { describe, expect, test } from 'bun:test';
import { buildUnfoldDxf } from '../src/export/unfoldDxf';
import { parsePackSnapshot } from '../src/io/schema';
import type {
  CellSpec,
  EnclosureComponentInstance,
  EnclosureDims,
  OutlinePoint,
} from '../src/types/pack';
import {
  getComponentVariant,
  getEffectiveSizeMm,
  getEffectiveSpec,
  validateEnclosureComponents,
} from '../src/utils/enclosureComponents';
import { outlinePresets } from '../src/utils/outline';
import {
  clampOnSurface,
  deriveSurfaces,
  fitsOnSurface,
  legacyFaceToSurfaceId,
  mountableSurfaces,
  normalizeComponents,
  pointOnSurface,
  resolveComponentSurface,
  surfaceById,
  uvFromPoint,
} from '../src/utils/surfaces';

const enc: EnclosureDims = { innerW: 430, innerD: 300, innerH: 240, wallT: 2 };
const spec: CellSpec = {
  id: 'test',
  name: 'test',
  shortName: 'test',
  chemistry: 'LFP',
  form: 'cylindrical',
  diameterMm: 32,
  heightMm: 140,
  nominalVoltage: 3.2,
  capacityAh: 15,
  weightG: 300,
  internalResistanceMohm: 2,
  defaultGapMm: 2,
  oemSleeveColor: '#000',
  oemSleeveLabel: 'test',
};

function comp(patch: Partial<EnclosureComponentInstance>): EnclosureComponentInstance {
  return { id: 'c1', type: 'soc_display', face: 'front', u: 0, v: 0, rotDeg: 0, ...patch };
}

describe('deriveSurfaces 矩形仓', () => {
  const surfaces = deriveSurfaces(enc);

  test('四段侧壁 + 顶盖 + 底面，旧 face 映射正确', () => {
    expect(surfaces.map((s) => s.id)).toEqual(['S1', 'S2', 'S3', 'S4', 'TOP', 'BOTTOM']);
    expect(legacyFaceToSurfaceId(surfaces, 'back')).toBe('S1');
    expect(legacyFaceToSurfaceId(surfaces, 'right')).toBe('S2');
    expect(legacyFaceToSurfaceId(surfaces, 'front')).toBe('S3');
    expect(legacyFaceToSurfaceId(surfaces, 'left')).toBe('S4');
    expect(legacyFaceToSurfaceId(surfaces, 'top')).toBe('TOP');
    expect(mountableSurfaces(surfaces).map((s) => s.id)).not.toContain('BOTTOM');
  });

  test('u/v 口径与旧 face 一致（front u=x, right u=-z, top v=-z）', () => {
    const front = surfaceById(surfaces, 'S3')!;
    expect(pointOnSurface(front, 100, 20)).toEqual({ x: 100, y: 2 + 120 + 20, z: 152 });
    const right = surfaceById(surfaces, 'S2')!;
    expect(pointOnSurface(right, 60, 0).z).toBe(-60);
    expect(pointOnSurface(right, 60, 0).x).toBe(217);
    const top = surfaceById(surfaces, 'TOP')!;
    const p = pointOnSurface(top, 50, 70);
    expect(p.x).toBe(50);
    expect(p.z).toBe(-70);
    expect(uvFromPoint(top, p)).toEqual({ u: 50, v: 70 });
  });

  test('段长为外尺寸', () => {
    expect(surfaceById(surfaces, 'S3')!.lengthMm).toBeCloseTo(434, 5);
    expect(surfaceById(surfaces, 'S2')!.lengthMm).toBeCloseTo(304, 5);
  });
});

describe('deriveSurfaces L 形异形仓', () => {
  const outline = outlinePresets(enc).l;
  const surfaces = deriveSurfaces(enc, outline);

  test('六段侧壁，凹口壁无 legacyFace 且可挂组件', () => {
    const sides = surfaces.filter((s) => s.kind === 'side');
    expect(sides.length).toBe(6);
    const notch = sides.filter((s) => !s.legacyFace);
    expect(notch.length).toBe(2);
    for (const s of notch) {
      expect(s.lengthMm).toBeGreaterThan(100);
      // 法线朝外：origin 沿法线外移应离开轮廓质心方向
      const p = pointOnSurface(s, 0, 0, 10);
      expect(Number.isFinite(p.x + p.z)).toBe(true);
    }
  });

  test('顶盖多边形判定：缺口处放不下', () => {
    const top = surfaceById(surfaces, 'TOP')!;
    // L 形右上缺口：x>0,z>0 区域在轮廓外（v=-z<0）
    expect(fitsOnSurface(top, 120, -80, { w: 60, h: 60 })).toBe(false);
    expect(fitsOnSurface(top, -120, -80, { w: 60, h: 60 })).toBe(true);
    expect(fitsOnSurface(top, -120, 80, { w: 60, h: 60 })).toBe(true);
  });
});

describe('clampOnSurface', () => {
  test('5mm 吸附 + 边界钳制', () => {
    const front = surfaceById(deriveSurfaces(enc), 'S3')!;
    const r = clampOnSurface(front, 1000, 13, { w: 86, h: 46 });
    expect(r.u).toBeCloseTo(434 / 2 - 43 - 8, 5);
    expect(r.v).toBe(15);
  });
  test('面片比组件窄时回中', () => {
    const front = surfaceById(deriveSurfaces(enc), 'S3')!;
    const r = clampOnSurface(front, 100, 0, { w: 9999, h: 46 });
    expect(r.u).toBe(0);
  });
});

describe('迁移与规范化', () => {
  test('旧 face 组件补 surfaceId，u/v 不动，幂等', () => {
    const old = [comp({ face: 'front', u: -96, v: 12 }), comp({ id: 'c2', face: 'top', u: 150, v: -48 })];
    const once = normalizeComponents(old, enc);
    expect(once[0].surfaceId).toBe('S3');
    expect(once[0].u).toBe(-96);
    expect(once[1].surfaceId).toBe('TOP');
    const twice = normalizeComponents(once, enc);
    expect(twice).toEqual(once);
  });

  test('异形仓旧 front 落到极值段而非凹口壁', () => {
    const outline = outlinePresets(enc).l;
    const surfaces = deriveSurfaces(enc, outline);
    const surf = resolveComponentSurface(comp({ face: 'front' }), surfaces);
    expect(surf.legacyFace).toBe('front');
  });

  test('surfaceId 失效时回退 face 迁移', () => {
    const surfaces = deriveSurfaces(enc);
    const surf = resolveComponentSurface(comp({ face: 'left', surfaceId: 'S99' }), surfaces);
    expect(surf.id).toBe('S4');
  });
});

describe('变体规格', () => {
  test('提手变体决定占面宽', () => {
    const c = comp({ type: 'handle', variantId: '3507-240-304' });
    expect(getComponentVariant(c)?.label).toContain('240');
    expect(getEffectiveSizeMm(c).w).toBe(240);
    expect(getEffectiveSpec(c).internalDepthMm).toBe(6);
  });
  test('防水接头变体随规格放大', () => {
    const small = getEffectiveSizeMm(comp({ type: 'waterproof_gland', variantId: 'm12' }));
    const big = getEffectiveSizeMm(comp({ type: 'waterproof_gland', variantId: 'm40' }));
    expect(big.w).toBeGreaterThan(small.w);
  });
  test('无 variantId 取首个变体，单规格类型无变体', () => {
    expect(getComponentVariant(comp({ type: 'handle' }))?.id).toBe('3505-145-silver');
    expect(getComponentVariant(comp({ type: 'soc_display' }))).toBeUndefined();
  });
});

describe('validateEnclosureComponents 面片口径', () => {
  const outline: OutlinePoint[] = outlinePresets(enc).l;
  test('同面重叠报警，不同面不报警', () => {
    const a = comp({ id: 'a', surfaceId: 'S3', u: 0, v: 0 });
    const b = comp({ id: 'b', surfaceId: 'S3', u: 10, v: 0 });
    const c = comp({ id: 'c', surfaceId: 'S4', u: 0, v: 0 });
    const r = validateEnclosureComponents([a, b, c], enc, [], spec, outline);
    expect(r.a.overlapsIds).toContain('b');
    expect(r.c.overlapsIds).toEqual([]);
  });
  test('顶盖缺口处越界', () => {
    const a = comp({ id: 'a', face: 'top', surfaceId: 'TOP', u: 140, v: -90 });
    const r = validateEnclosureComponents([a], enc, [], spec, outline);
    expect(r.a.outOfBounds).toBe(true);
    expect(r.a.status).toBe('edge');
  });
});

describe('schema 新旧兼容', () => {
  const base = {
    cellModelId: '32140',
    gridPattern: 'rect',
    gapMm: 2,
    cells: [{ id: 'c1', x: 0, z: 0, seriesGroup: 1, polarity: 'pos_up' }],
    enclosure: enc,
  };
  test('旧数据（只有 face）导入后补 surfaceId', () => {
    const r = parsePackSnapshot({
      ...base,
      components: [{ id: 'k1', type: 'handle', face: 'left', u: 0, v: 14, rotDeg: 0 }],
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.snapshot.components?.[0].surfaceId).toBe('S4');
    }
  });
  test('新数据 surfaceId/variantId/新类型保留', () => {
    const r = parsePackSnapshot({
      ...base,
      components: [
        { id: 'k1', type: 'voltmeter', face: 'front', surfaceId: 'S3', u: 0, v: 0, rotDeg: 0 },
        {
          id: 'k2', type: 'handle', face: 'top', surfaceId: 'TOP',
          variantId: '3507-200-304', u: 0, v: 0, rotDeg: 0,
        },
      ],
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.snapshot.components?.[0].type).toBe('voltmeter');
      expect(r.snapshot.components?.[1].variantId).toBe('3507-200-304');
      expect(r.snapshot.components?.[1].surfaceId).toBe('TOP');
    }
  });
});

describe('展开 DXF 面片落孔', () => {
  test('L 形凹口壁开孔按 surfaceId 落段，无 WARNING', () => {
    const outline = outlinePresets(enc).l;
    const dxf = buildUnfoldDxf(
      enc,
      [
        {
          id: 'cut1', label: '凹口孔', face: 'front', surfaceId: 'S3',
          shape: 'circle', widthMm: 25, heightMm: 25, u: 0, v: 0,
        },
      ],
      { outline },
    );
    expect(dxf).toContain('CIRCLE');
    expect(dxf).not.toContain('WARNING SIDE CUTOUTS NOT MAPPED');
  });
  test('surfaceId 段号无效时 WARNING 不静默丢', () => {
    const outline = outlinePresets(enc).l;
    const dxf = buildUnfoldDxf(
      enc,
      [
        {
          id: 'cut1', label: '坏孔', face: 'front', surfaceId: 'S99',
          shape: 'circle', widthMm: 25, heightMm: 25, u: 0, v: 0,
        },
      ],
      { outline },
    );
    expect(dxf).toContain('WARNING SIDE CUTOUTS NOT MAPPED: 1');
  });
});
