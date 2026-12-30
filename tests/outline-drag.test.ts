import { describe, expect, test } from 'bun:test';
import type { EnclosureComponentInstance, OutlinePoint } from '../src/types/pack';
import {
  MIN_EDGE_MM,
  deleteVertex,
  edgeLength,
  edgeOutwardNormal,
  insertVertexAtEdge,
  isValidDragOutline,
  minEdgeLength,
  moveVertex,
  remapComponentsForOutline,
  resizeEdgeLength,
  translateEdge,
} from '../src/utils/outlineDrag';
import { deriveSurfaces } from '../src/utils/surfaces';

// L 形：右上缺口，顶点逆时针
const L: OutlinePoint[] = [
  { x: -200, z: -150 },
  { x: 200, z: -150 },
  { x: 200, z: 0 },
  { x: 0, z: 0 },
  { x: 0, z: 150 },
  { x: -200, z: 150 },
];
const ENC = { innerW: 400, innerD: 300, innerH: 172, wallT: 2 };

describe('outline drag geometry', () => {
  test('moveVertex snaps to 5mm and keeps other points', () => {
    const next = moveVertex(L, 3, { x: 63, z: -42 }, true);
    expect(next[3]).toEqual({ x: 65, z: -40 });
    expect(next[0]).toEqual(L[0]);
    expect(isValidDragOutline(next)).toBe(true);
  });

  test('moveVertex without snap keeps 0.1mm precision', () => {
    const next = moveVertex(L, 3, { x: 63.26, z: -42.04 }, false);
    expect(next[3]).toEqual({ x: 63.3, z: -42 });
  });

  test('moveVertex clamps adjacent edge to MIN_EDGE_MM', () => {
    // 把凹口顶点拖到几乎贴上邻点 (200,0)
    const next = moveVertex(L, 3, { x: 195, z: 0 }, false);
    expect(minEdgeLength(next)).toBeGreaterThanOrEqual(MIN_EDGE_MM - 0.11);
    expect(next[3].x).toBeLessThan(195);
  });

  test('translateEdge moves both endpoints along outward normal', () => {
    // S5 前边 (0,150)->(-200,150)，外法线 +z
    const n = edgeOutwardNormal(L, 4);
    expect(n.z).toBeCloseTo(1);
    const { outline: next, appliedDeltaMm } = translateEdge(L, 4, 50, true);
    expect(appliedDeltaMm).toBe(50);
    expect(next[4]).toEqual({ x: 0, z: 200 });
    expect(next[5]).toEqual({ x: -200, z: 200 });
    expect(next[3]).toEqual(L[3]);
  });

  test('translateEdge inward clamps when adjacent edge would vanish', () => {
    // 前边 S5 向内推 130mm 会把相邻竖边 S4(150) 压到 20mm
    const { outline: next, appliedDeltaMm } = translateEdge(L, 4, -130, false);
    expect(minEdgeLength(next)).toBeGreaterThanOrEqual(MIN_EDGE_MM - 0.11);
    expect(Math.abs(appliedDeltaMm)).toBeLessThan(130);
    expect(appliedDeltaMm).toBeCloseTo(-110, 0);
  });

  test('resizeEdgeLength scales around midpoint with floor', () => {
    const next = resizeEdgeLength(L, 0, 500); // 后边 400 -> 500
    expect(edgeLength(next, 0)).toBeCloseTo(500, 0);
    const floored = resizeEdgeLength(L, 0, 10);
    expect(edgeLength(floored, 0)).toBeGreaterThanOrEqual(MIN_EDGE_MM - 0.11);
  });

  test('insertVertexAtEdge midpoint splits edge; short edge refused', () => {
    const next = insertVertexAtEdge(L, 0);
    expect(next).not.toBeNull();
    expect(next!.length).toBe(7);
    expect(next![1]).toEqual({ x: 0, z: -150 });
    const short: OutlinePoint[] = [
      { x: 0, z: 0 },
      { x: 70, z: 0 },
      { x: 70, z: 100 },
      { x: 0, z: 100 },
    ];
    expect(insertVertexAtEdge(short, 0)).toBeNull(); // 70/2=35 < 40
  });

  test('deleteVertex removes notch point; refuses below 3 points', () => {
    const next = deleteVertex(L, 3);
    expect(next).not.toBeNull();
    expect(next!.length).toBe(5);
    expect(isValidDragOutline(next!)).toBe(true);
    const tri: OutlinePoint[] = [
      { x: 0, z: 0 },
      { x: 200, z: 0 },
      { x: 0, z: 200 },
    ];
    expect(deleteVertex(tri, 0)).toBeNull();
  });

  test('self-intersecting candidate is invalid (revert path)', () => {
    const rect: OutlinePoint[] = [
      { x: -200, z: -150 }, { x: 200, z: -150 }, { x: 200, z: 150 }, { x: -200, z: 150 },
    ];
    const bowtie = moveVertex(rect, 2, { x: 0, z: -260 }, false);
    expect(isValidDragOutline(bowtie)).toBe(false);
  });
});

describe('component follow on outline change', () => {
  const comp = (patch: Partial<EnclosureComponentInstance>): EnclosureComponentInstance => ({
    id: 'c1',
    type: 'voltmeter',
    face: 'front',
    surfaceId: 'S5',
    u: 0,
    v: 0,
    rotDeg: 0,
    autoCutout: true,
    ...patch,
  });

  test('surface shrinks: u clamps inside new bounds', () => {
    const oldSurfaces = deriveSurfaces(ENC, L);
    // 前边 S5 从 200 长缩到 80：把顶点 4/5 内收
    const shrunk: OutlinePoint[] = [
      { x: -200, z: -150 },
      { x: 200, z: -150 },
      { x: 200, z: 0 },
      { x: -120, z: 0 },
      { x: -120, z: 150 },
      { x: -200, z: 150 },
    ];
    const newSurfaces = deriveSurfaces(ENC, shrunk);
    const { components, migratedNames } = remapComponentsForOutline(
      [comp({ u: 80 })],
      oldSurfaces,
      newSurfaces,
    );
    expect(migratedNames).toEqual([]);
    const s5 = newSurfaces.find((s) => s.id === 'S5')!;
    expect(components[0].u).toBeLessThanOrEqual(s5.uMax);
    expect(components[0].surfaceId).toBe('S5');
  });

  test('surface disappears after vertex delete: migrates to nearest side', () => {
    const oldSurfaces = deriveSurfaces(ENC, L);
    const afterDelete = deleteVertex(L, 3)!; // 6 -> 5 段，S6 消失
    const newSurfaces = deriveSurfaces(ENC, afterDelete);
    const onS6 = comp({ id: 'c2', surfaceId: 'S6', face: 'left', u: 0, v: 0 });
    const { components, migratedNames } = remapComponentsForOutline(
      [onS6],
      oldSurfaces,
      newSurfaces,
    );
    expect(migratedNames.length).toBe(1);
    expect(components[0].surfaceId).not.toBe('S6');
    const target = newSurfaces.find((s) => s.id === components[0].surfaceId)!;
    expect(target.kind).toBe('side');
  });

  test('top component only clamps, never migrates', () => {
    const oldSurfaces = deriveSurfaces(ENC, L);
    const smaller: OutlinePoint[] = L.map((p) => ({ x: p.x * 0.6, z: p.z * 0.6 }));
    const newSurfaces = deriveSurfaces(ENC, smaller);
    const top = comp({ id: 'c3', surfaceId: 'TOP', face: 'top', u: 150, v: 100 });
    const { components, migratedNames } = remapComponentsForOutline(
      [top],
      oldSurfaces,
      newSurfaces,
    );
    expect(migratedNames).toEqual([]);
    expect(components[0].surfaceId).toBe('TOP');
    expect(Math.abs(components[0].u)).toBeLessThan(150);
  });
});

import {
  clampKeepOut,
  createKeepOut,
  dragDomeEdge,
  dragDomeHeight,
  dragDomeMove,
  dragStepHeight,
  dragStepSplit,
  mirrorVertexIndex,
  moveKeepOut,
  resizeKeepOut,
} from '../src/utils/outlineDrag';
import type { KeepOutZone, LidConfig } from '../src/types/pack';

describe('keepout drag geometry', () => {
  const rect: KeepOutZone = { id: 'k1', shape: 'rect', x: 0, z: 0, w: 100, d: 70 };
  test('moveKeepOut snaps and clamps inside outline', () => {
    const moved = moveKeepOut(rect, { x: 63, z: -42 }, true, L);
    expect(moved.x).toBe(65);
    expect(moved.z).toBe(-40);
    const clamped = moveKeepOut(rect, { x: 999, z: 999 }, true, L);
    expect(clamped.x + clamped.w / 2).toBeLessThanOrEqual(200);
    expect(clamped.z + clamped.d / 2).toBeLessThanOrEqual(150);
  });
  test('keepout dragged into L notch is pulled back inside', () => {
    // 凹口区 x>0,z>0 不在轮廓内
    const z = moveKeepOut(rect, { x: 120, z: 80 }, false, L);
    const corners = [
      [z.x - z.w / 2, z.z - z.d / 2],
      [z.x + z.w / 2, z.z + z.d / 2],
    ];
    // 至少整体不落在凹口深处：右下角不得同时 x>0 且 z>0 太多
    expect(corners[1][0] <= 0 || corners[1][1] <= 0 || z.x < 60).toBe(true);
  });
  test('resizeKeepOut rect keeps opposite corner fixed', () => {
    const RECT: OutlinePoint[] = [{x:-200,z:-150},{x:200,z:-150},{x:200,z:150},{x:-200,z:150}];
    const r = resizeKeepOut(rect, 2, { x: 90, z: 60 }, true, RECT);
    expect(r.x - r.w / 2).toBe(-50);
    expect(r.z - r.d / 2).toBe(-35);
    expect(r.w).toBe(140);
    expect(r.d).toBe(95);
  });
  test('resizeKeepOut circle changes diameter, min size enforced', () => {
    const c: KeepOutZone = { id: 'k2', shape: 'circle', x: 0, z: 0, w: 80, d: 80 };
    const RECT2: OutlinePoint[] = [{x:-200,z:-150},{x:200,z:-150},{x:200,z:150},{x:-200,z:150}];
    const r = resizeKeepOut(c, 0, { x: 60, z: 0 }, true, RECT2);
    expect(r.w).toBe(120);
    const tiny = resizeKeepOut(c, 0, { x: 1, z: 0 }, true, RECT2);
    expect(tiny.w).toBeGreaterThanOrEqual(20);
  });
  test('createKeepOut lands inside outline', () => {
    const z = createKeepOut('rect', L, []);
    expect(clampKeepOut(z, L)).toEqual(z);
  });
});

describe('lid drag geometry', () => {
  const stepped: LidConfig = { type: 'stepped', stepAxis: 'x', stepSplitMm: 0, stepHeightMm: 45 };
  test('dragStepSplit snaps and clamps away from walls', () => {
    expect(dragStepSplit(stepped, 63, true, L).stepSplitMm).toBe(65);
    expect(dragStepSplit(stepped, 999, true, L).stepSplitMm).toBe(170);
    expect(dragStepSplit(stepped, -999, true, L).stepSplitMm).toBe(-170);
  });
  test('dragStepHeight clamps range', () => {
    expect(dragStepHeight(stepped, 999, true).stepHeightMm).toBe(160);
    expect(dragStepHeight(stepped, -999, true).stepHeightMm).toBe(-160);
  });
  const dome: LidConfig = {
    type: 'dome', domeCenterXMm: 0, domeCenterZMm: 0,
    domeWidthMm: 200, domeDepthMm: 150, domeHeightMm: 45,
  };
  test('dragDomeMove clamps inside outline', () => {
    const moved = dragDomeMove(dome, { x: 999, z: 999 }, true, L);
    expect((moved.domeCenterXMm ?? 0) + (moved.domeWidthMm ?? 0) / 2).toBeLessThanOrEqual(200);
    expect((moved.domeCenterZMm ?? 0) + (moved.domeDepthMm ?? 0) / 2).toBeLessThanOrEqual(150);
  });
  test('dragDomeEdge keeps opposite edge fixed', () => {
    const RECT3: OutlinePoint[] = [{x:-200,z:-150},{x:200,z:-150},{x:200,z:150},{x:-200,z:150}];
    const r = dragDomeEdge(dome, 'x+', 150, true, RECT3);
    expect((r.domeCenterXMm ?? 0) - (r.domeWidthMm ?? 0) / 2).toBe(-100);
    expect(r.domeWidthMm).toBe(250);
  });
  test('dragDomeHeight clamps', () => {
    expect(dragDomeHeight(dome, 999, true).domeHeightMm).toBe(180);
    expect(dragDomeHeight(dome, 0, true).domeHeightMm).toBe(5);
  });
});

describe('right-angle and symmetry locks', () => {
  const rect: OutlinePoint[] = [
    { x: -200, z: -150 }, { x: 200, z: -150 }, { x: 200, z: 150 }, { x: -200, z: 150 },
  ];
  test('right-angle vertex drag keeps orthogonal shape', () => {
    const next = moveVertex(rect, 2, { x: 260, z: 190 }, true, { rightAngle: true });
    expect(next[2]).toEqual({ x: 260, z: 190 });
    // 邻点沿轴滑动：右上与左下保持直角
    expect(next[1]).toEqual({ x: 260, z: -150 });
    expect(next[3]).toEqual({ x: -200, z: 190 });
    expect(isValidDragOutline(next)).toBe(true);
  });
  test('symmetry vertex drag mirrors opposite side', () => {
    const next = moveVertex(rect, 2, { x: 260, z: 190 }, true, { symmetry: true });
    expect(next[2]).toEqual({ x: 260, z: 190 });
    expect(next[3]).toEqual({ x: -260, z: 190 });
  });
  test('symmetry+rightAngle combined stays orthogonal and symmetric', () => {
    const next = moveVertex(rect, 2, { x: 260, z: 190 }, true, { symmetry: true, rightAngle: true });
    expect(next[1].x).toBe(260);
    expect(next[0].x).toBe(-260);
    expect(next[3]).toEqual({ x: -260, z: 190 });
    expect(isValidDragOutline(next)).toBe(true);
  });
  test('mirrorVertexIndex finds counterpart', () => {
    expect(mirrorVertexIndex(rect, 2)).toBe(3);
    expect(mirrorVertexIndex(rect, 0)).toBe(1);
  });
  test('symmetry edge drag mirrors opposite edge', () => {
    // 右边 S2 外扩 50，左边 S4 应镜像外扩
    const { outline: next } = translateEdge(rect, 1, 50, true, { symmetry: true });
    expect(next[1].x).toBe(250);
    expect(next[2].x).toBe(250);
    expect(next[0].x).toBe(-250);
    expect(next[3].x).toBe(-250);
  });
  test('right-angle edge drag on rectangle does not move far corners', () => {
    const { outline: next } = translateEdge(rect, 2, 50, true, { rightAngle: true });
    expect(next[2].z).toBe(200);
    expect(next[3].z).toBe(200);
    expect(next[0]).toEqual(rect[0]);
    expect(next[1]).toEqual(rect[1]);
  });
});

describe('keepout clamp anchor regression', () => {
  test('dragging into notch stops at edge without shrinking', () => {
    const zone: KeepOutZone = { id: 'k9', shape: 'rect', x: -120, z: -40, w: 100, d: 60 };
    const moved = moveKeepOut(zone, { x: 150, z: 60 }, true, L);
    expect(moved.w).toBe(100);
    expect(moved.d).toBe(60);
    expect(moved.x).toBeGreaterThan(-120);
  });
});
