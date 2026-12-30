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
