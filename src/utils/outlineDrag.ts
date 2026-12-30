import type {
  EnclosureComponentInstance,
  OutlinePoint,
  OutlineSelection,
} from '../types/pack';
import { isSimplePolygon } from './outline';
import {
  EnclosureSurface,
  clampOnSurface,
  pointOnSurface,
  surfaceToLegacyFace,
} from './surfaces';
import { COMPONENT_SPECS, getEffectiveSizeMm } from './enclosureComponents';

/**
 * 3D 箱体拖拽几何（纯函数）
 * --------------------------
 * outline 仍是唯一真相：顶点/边拖拽只产出新的 outline 数组，
 * 面片/箱体/盖板/校验走现有派生链。边长下限钳制防止面片退化；
 * 自交由 isSimplePolygon 判定，调用方负责红线预览与松手回退。
 */

export const MIN_EDGE_MM = 40;
export const OUTLINE_SNAP_MM = 5;

export function snapOutlineValue(v: number, snapOn: boolean): number {
  return snapOn ? Math.round(v / OUTLINE_SNAP_MM) * OUTLINE_SNAP_MM : Math.round(v * 10) / 10;
}

export function edgeLength(outline: OutlinePoint[], index: number): number {
  const a = outline[index];
  const b = outline[(index + 1) % outline.length];
  return Math.hypot(b.x - a.x, b.z - a.z);
}

export function minEdgeLength(outline: OutlinePoint[]): number {
  if (outline.length < 2) return 0;
  let min = Infinity;
  for (let i = 0; i < outline.length; i++) min = Math.min(min, edgeLength(outline, i));
  return min;
}

function signedArea2(poly: OutlinePoint[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    a += p.x * q.z - q.x * p.z;
  }
  return a;
}

/** 边外法线（单位向量，x/z 平面），与 surfaces 派生口径一致。 */
export function edgeOutwardNormal(
  outline: OutlinePoint[],
  index: number,
): { x: number; z: number } {
  const a = outline[index];
  const b = outline[(index + 1) % outline.length];
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const sign = signedArea2(outline) >= 0 ? 1 : -1;
  return { x: (sign * (b.z - a.z)) / len, z: (-sign * (b.x - a.x)) / len };
}

/**
 * 边长下限钳制：若 next 有边 < minMm，沿 orig→next 线性回缩到
 * 恰好满足下限的最大步长（二分）。orig 本身不合法时原样返回 next，
 * 交给自交/体检报警，不在这里掩盖。
 */
export function clampOutlineEdit(
  orig: OutlinePoint[],
  next: OutlinePoint[],
  minMm = MIN_EDGE_MM,
): OutlinePoint[] {
  if (orig.length !== next.length) return next;
  if (minEdgeLength(next) >= minMm - 1e-9) return next;
  if (minEdgeLength(orig) < minMm - 1e-9) return next;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const cand = orig.map((p, j) => ({
      x: p.x + (next[j].x - p.x) * mid,
      z: p.z + (next[j].z - p.z) * mid,
    }));
    if (minEdgeLength(cand) >= minMm - 1e-9) lo = mid;
    else hi = mid;
  }
  return orig.map((p, j) => ({
    x: Math.round((p.x + (next[j].x - p.x) * lo) * 10) / 10,
    z: Math.round((p.z + (next[j].z - p.z) * lo) * 10) / 10,
  }));
}

/** 拖顶点：移动单点（吸附 + 边长钳制）。 */
export function moveVertex(
  outline: OutlinePoint[],
  index: number,
  target: OutlinePoint,
  snapOn: boolean,
): OutlinePoint[] {
  const pt = {
    x: snapOutlineValue(target.x, snapOn),
    z: snapOutlineValue(target.z, snapOn),
  };
  const next = outline.map((p, i) => (i === index ? pt : { ...p }));
  return clampOutlineEdit(outline, next);
}

/**
 * 拖边：整边沿外法线平移 deltaMm（正=外扩）。
 * 返回实际应用的偏移（吸附/钳制后），供读数显示。
 */
export function translateEdge(
  outline: OutlinePoint[],
  index: number,
  deltaMm: number,
  snapOn: boolean,
): { outline: OutlinePoint[]; appliedDeltaMm: number } {
  const delta = snapOutlineValue(deltaMm, snapOn);
  const n = edgeOutwardNormal(outline, index);
  const next = outline.map((p, i) =>
    i === index || i === (index + 1) % outline.length
      ? { x: Math.round((p.x + n.x * delta) * 10) / 10, z: Math.round((p.z + n.z * delta) * 10) / 10 }
      : { ...p },
  );
  const clamped = clampOutlineEdit(outline, next);
  const a0 = outline[index];
  const a1 = clamped[index];
  const applied = (a1.x - a0.x) * n.x + (a1.z - a0.z) * n.z;
  return { outline: clamped, appliedDeltaMm: Math.round(applied * 10) / 10 };
}

/** 数值改边长：两端点沿边方向绕中点对称缩放，再钳制相邻边。 */
export function resizeEdgeLength(
  outline: OutlinePoint[],
  index: number,
  targetLenMm: number,
): OutlinePoint[] {
  const a = outline[index];
  const b = outline[(index + 1) % outline.length];
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  if (len <= 1e-9) return outline;
  const target = Math.max(MIN_EDGE_MM, targetLenMm);
  const ux = (b.x - a.x) / len;
  const uz = (b.z - a.z) / len;
  const mx = (a.x + b.x) / 2;
  const mz = (a.z + b.z) / 2;
  const half = target / 2;
  const next = outline.map((p, i) => {
    if (i === index) return { x: Math.round((mx - ux * half) * 10) / 10, z: Math.round((mz - uz * half) * 10) / 10 };
    if (i === (index + 1) % outline.length)
      return { x: Math.round((mx + ux * half) * 10) / 10, z: Math.round((mz + uz * half) * 10) / 10 };
    return { ...p };
  });
  return clampOutlineEdit(outline, next);
}

/**
 * 在边上加顶点（默认中点）。切出的两段都须 >= MIN_EDGE_MM，
 * 否则返回 null（调用方提示边太短）。
 */
export function insertVertexAtEdge(
  outline: OutlinePoint[],
  edgeIndex: number,
  at?: OutlinePoint,
): OutlinePoint[] | null {
  const a = outline[edgeIndex];
  const b = outline[(edgeIndex + 1) % outline.length];
  const pt = at ?? { x: Math.round((a.x + b.x) / 2), z: Math.round((a.z + b.z) / 2) };
  if (Math.hypot(pt.x - a.x, pt.z - a.z) < MIN_EDGE_MM) return null;
  if (Math.hypot(b.x - pt.x, b.z - pt.z) < MIN_EDGE_MM) return null;
  const next = [...outline.slice(0, edgeIndex + 1), pt, ...outline.slice(edgeIndex + 1)];
  return isSimplePolygon(next) ? next : null;
}

/**
 * 删顶点：最少保留 3 点；删后新边须 >= MIN_EDGE_MM 且仍简单，
 * 否则返回 null。
 */
export function deleteVertex(
  outline: OutlinePoint[],
  index: number,
): OutlinePoint[] | null {
  if (outline.length <= 3) return null;
  const next = outline.filter((_, i) => i !== index);
  if (minEdgeLength(next) < MIN_EDGE_MM - 1e-9) return null;
  return isSimplePolygon(next) ? next : null;
}

/** 拖拽候选轮廓是否可落盘：简单多边形 + 边长下限。 */
export function isValidDragOutline(outline: OutlinePoint[]): boolean {
  return isSimplePolygon(outline) && minEdgeLength(outline) >= MIN_EDGE_MM - 1e-9;
}

/**
 * 轮廓变化后组件跟随：
 * - 面片仍在：u/v 按新面片边界钳制（面变短组件自动收进来）；
 * - 面片消失（删顶点/加顶点导致段号变化时按旧面片中心找最近新面片）：
 *   迁移到最近面片并钳制，返回迁移的组件名供状态栏提示，不静默丢失。
 * 顶盖类面片（TOP/TOP2/DOME/RISER）id 稳定，只钳制不迁移。
 */
export function remapComponentsForOutline(
  components: EnclosureComponentInstance[],
  oldSurfaces: EnclosureSurface[],
  newSurfaces: EnclosureSurface[],
): { components: EnclosureComponentInstance[]; migratedNames: string[] } {
  const migratedNames: string[] = [];
  const next = components.map((comp) => {
    const size = getEffectiveSizeMm(comp);
    const rotated = (comp.rotDeg ?? 0) % 180 !== 0;
    const footprint = rotated ? { w: size.h, h: size.w } : size;
    let surf = newSurfaces.find((s) => s.id === comp.surfaceId);
    let migrated = false;
    if (!surf) {
      const old = oldSurfaces.find((s) => s.id === comp.surfaceId);
      const anchor = old ? pointOnSurface(old, comp.u, comp.v) : { x: 0, y: 0, z: 0 };
      let best: EnclosureSurface | undefined;
      let bestDist = Infinity;
      for (const s of newSurfaces) {
        if (s.kind === 'bottom') continue;
        // 同类优先：侧壁迁侧壁、顶面迁顶面，避免组件莫名上顶盖
        const kindPenalty = old && s.kind !== old.kind ? 100000 : 0;
        const d =
          Math.hypot(s.origin.x - anchor.x, s.origin.y - anchor.y, s.origin.z - anchor.z) +
          kindPenalty;
        if (d < bestDist) {
          bestDist = d;
          best = s;
        }
      }
      surf = best ?? newSurfaces[0];
      migrated = true;
    }
    const clamped = clampOnSurface(surf, comp.u, comp.v, footprint, {
      marginMm: 8,
      snapMm: 0,
    });
    if (migrated) migratedNames.push(COMPONENT_SPECS[comp.type]?.shortName ?? comp.type);
    if (!migrated && clamped.u === comp.u && clamped.v === comp.v && comp.surfaceId === surf.id) {
      return comp;
    }
    return {
      ...comp,
      surfaceId: surf.id,
      face: surfaceToLegacyFace(surf),
      u: Math.round(clamped.u * 10) / 10,
      v: Math.round(clamped.v * 10) / 10,
    };
  });
  return { components: next, migratedNames };
}

/** 选中项读数文案（拖动反馈/属性面板共用）。 */
export function outlineSelectionLabel(
  outline: OutlinePoint[],
  sel: OutlineSelection,
  innerH: number,
): string {
  if (!sel) return '';
  if (sel.kind === 'height') return `箱体内高 H = ${Math.round(innerH)} mm`;
  if (sel.kind === 'vertex') {
    const p = outline[sel.index];
    if (!p) return '';
    const prev = edgeLength(outline, (sel.index - 1 + outline.length) % outline.length);
    const next = edgeLength(outline, sel.index);
    return `顶点 ${sel.index + 1}（${Math.round(p.x)}, ${Math.round(p.z)}）· 相邻边 ${Math.round(prev)}/${Math.round(next)} mm`;
  }
  return `侧壁 S${sel.index + 1} · 边长 ${Math.round(edgeLength(outline, sel.index))} mm`;
}
