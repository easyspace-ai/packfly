import type {
  EnclosureComponentInstance,
  KeepOutZone,
  LidConfig,
  OutlinePoint,
  OutlineSelection,
} from '../types/pack';
import { distToPolygonEdge, isSimplePolygon, pointInPolygon, polygonBBox } from './outline';
import { domeRect, normalizeLid } from './lid';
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

export interface OutlineLockOptions {
  /** 直角锁定：拖动时相邻边方向保持不变（正交轮廓保持直角） */
  rightAngle?: boolean;
  /** 对称锁定：左右镜像（x=0 轴）同步拖动 */
  symmetry?: boolean;
}

const r1 = (v: number) => Math.round(v * 10) / 10;

/** 找左右镜像顶点下标（x 取反、z 相同，容差 1mm）；轴上点返回自身。 */
export function mirrorVertexIndex(outline: OutlinePoint[], index: number): number {
  const p = outline[index];
  if (Math.abs(p.x) <= 1) return index;
  let best = -1;
  let bestD = Infinity;
  outline.forEach((q, i) => {
    if (i === index) return;
    const d = Math.hypot(q.x + p.x, q.z - p.z);
    if (d < bestD) { bestD = d; best = i; }
  });
  return bestD <= 2 ? best : -1;
}

/**
 * 直角锁定邻点调整：邻点沿「垂直于入射边」方向滑动，
 * 使入射边方向保持不变（正交轮廓即保持直角，正方形拖角不变形为斜边）。
 */
function rightAngleNeighbor(
  neighbor: OutlinePoint,
  vertexOld: OutlinePoint,
  vertexNew: OutlinePoint,
): OutlinePoint {
  const dx = vertexOld.x - neighbor.x;
  const dz = vertexOld.z - neighbor.z;
  const len = Math.hypot(dx, dz);
  if (len <= 1e-9) return { ...neighbor };
  const ux = dx / len;
  const uz = dz / len;
  const s = (vertexNew.x - neighbor.x) * ux + (vertexNew.z - neighbor.z) * uz;
  return { x: r1(vertexNew.x - ux * s), z: r1(vertexNew.z - uz * s) };
}

/** 拖顶点：移动单点（吸附 + 边长钳制 + 可选直角/对称锁定）。 */
export function moveVertex(
  outline: OutlinePoint[],
  index: number,
  target: OutlinePoint,
  snapOn: boolean,
  locks: OutlineLockOptions = {},
): OutlinePoint[] {
  const n = outline.length;
  let pt = {
    x: snapOutlineValue(target.x, snapOn),
    z: snapOutlineValue(target.z, snapOn),
  };
  if (locks.symmetry && Math.abs(outline[index].x) <= 1) pt = { ...pt, x: 0 };
  const next = outline.map((p) => ({ ...p }));
  next[index] = pt;
  if (locks.rightAngle) {
    const prev = (index - 1 + n) % n;
    const nxt = (index + 1) % n;
    next[prev] = rightAngleNeighbor(outline[prev], outline[index], pt);
    next[nxt] = rightAngleNeighbor(outline[nxt], outline[index], pt);
  }
  if (locks.symmetry) {
    const mi = mirrorVertexIndex(outline, index);
    if (mi >= 0 && mi !== index) {
      const mpt = { x: -pt.x, z: pt.z };
      next[mi] = mpt;
      if (locks.rightAngle) {
        const prev = (mi - 1 + n) % n;
        const nxt = (mi + 1) % n;
        if (prev !== index) next[prev] = rightAngleNeighbor(outline[prev], outline[mi], mpt);
        if (nxt !== index) next[nxt] = rightAngleNeighbor(outline[nxt], outline[mi], mpt);
      }
    }
  }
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
  locks: OutlineLockOptions = {},
): { outline: OutlinePoint[]; appliedDeltaMm: number } {
  const delta = snapOutlineValue(deltaMm, snapOn);
  const n = edgeOutwardNormal(outline, index);
  const total = outline.length;
  const a = index;
  const b = (index + 1) % total;
  const next = outline.map((p) => ({ ...p }));
  const shift = (i: number, dx: number, dz: number) => {
    next[i] = { x: r1(outline[i].x + dx), z: r1(outline[i].z + dz) };
  };
  shift(a, n.x * delta, n.z * delta);
  shift(b, n.x * delta, n.z * delta);
  if (locks.rightAngle) {
    // 相邻边方向保持不变：邻点沿垂直入射边方向滑动（矩形拖边邻点不动）
    const prev = (a - 1 + total) % total;
    const nxt = (b + 1) % total;
    if (prev !== b) next[prev] = rightAngleNeighbor(outline[prev], outline[a], next[a]);
    if (nxt !== a) next[nxt] = rightAngleNeighbor(outline[nxt], outline[b], next[b]);
  }
  if (locks.symmetry) {
    const ma = mirrorVertexIndex(outline, a);
    const mb = mirrorVertexIndex(outline, b);
    // 镜像边：两端点镜像后沿镜像法线同量平移
    if (ma >= 0 && mb >= 0 && ma !== a) {
      shift(ma, -n.x * delta, n.z * delta);
      shift(mb, -n.x * delta, n.z * delta);
      if (locks.rightAngle) {
        const prev = (ma - 1 + total) % total;
        const nxt = (mb + 1) % total;
        if (prev !== mb && prev !== a && prev !== b)
          next[prev] = rightAngleNeighbor(outline[prev], outline[ma], next[ma]);
        if (nxt !== ma && nxt !== a && nxt !== b)
          next[nxt] = rightAngleNeighbor(outline[nxt], outline[mb], next[mb]);
      }
    }
  }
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
  extra?: { keepOuts?: KeepOutZone[]; lid?: LidConfig },
): string {
  if (!sel) return '';
  if (sel.kind === 'height') return `箱体内高 H = ${Math.round(innerH)} mm`;
  if (sel.kind === 'keepout') {
    const z = extra?.keepOuts?.find((k) => k.id === sel.id);
    if (!z) return '禁布区';
    return z.shape === 'circle'
      ? `禁布区 Ø${Math.round(z.w)} · 中心 (${Math.round(z.x)}, ${Math.round(z.z)})`
      : `禁布区 ${Math.round(z.w)}×${Math.round(z.d)} · 中心 (${Math.round(z.x)}, ${Math.round(z.z)})`;
  }
  if (sel.kind === 'stepSplit' || sel.kind === 'stepHeight') {
    const lid = normalizeLid(extra?.lid);
    return `阶梯盖 · 分割 ${(lid.stepAxis ?? 'x').toUpperCase()} ${Math.round(lid.stepSplitMm ?? 0)}mm · 高度差 ${Math.round(lid.stepHeightMm ?? 0)}mm`;
  }
  if (sel.kind === 'dome' || sel.kind === 'domeHeight') {
    const lid = normalizeLid(extra?.lid);
    return `凸盖 ${Math.round(lid.domeWidthMm ?? 0)}×${Math.round(lid.domeDepthMm ?? 0)} · 中心 (${Math.round(lid.domeCenterXMm ?? 0)}, ${Math.round(lid.domeCenterZMm ?? 0)}) · 凸起 ${Math.round(lid.domeHeightMm ?? 0)}mm`;
  }
  if (sel.kind === 'vertex') {
    const p = outline[sel.index];
    if (!p) return '';
    const prev = edgeLength(outline, (sel.index - 1 + outline.length) % outline.length);
    const next = edgeLength(outline, sel.index);
    return `顶点 ${sel.index + 1}（${Math.round(p.x)}, ${Math.round(p.z)}）· 相邻边 ${Math.round(prev)}/${Math.round(next)} mm`;
  }
  return `侧壁 S${sel.index + 1} · 边长 ${Math.round(edgeLength(outline, sel.index))} mm`;
}

/* ================= 禁布区拖拽（二期） ================= */

export const MIN_KEEPOUT_MM = 20;

function keepOutInside(zone: KeepOutZone, outline: OutlinePoint[]): boolean {
  if (zone.shape === 'circle') {
    const c = { x: zone.x, z: zone.z };
    return pointInPolygon(c, outline) && distToPolygonEdge(c, outline) >= zone.w / 2 - 1e-9;
  }
  const hw = zone.w / 2;
  const hd = zone.d / 2;
  return [
    { x: zone.x - hw, z: zone.z - hd },
    { x: zone.x + hw, z: zone.z - hd },
    { x: zone.x + hw, z: zone.z + hd },
    { x: zone.x - hw, z: zone.z + hd },
  ].every((c) => pointInPolygon(c, outline));
}

/**
 * 禁布区边界钳制：尺寸下限 + 整体落在轮廓内。
 * 先按 bbox 内缩钳中心；凹多边形下仍越界时朝轮廓质心二分回缩，
 * 实在放不下则等比缩小尺寸，保证结果合法（不静默越界落盘）。
 */
export function clampKeepOut(
  zone: KeepOutZone,
  outline: OutlinePoint[],
  anchor?: KeepOutZone,
): KeepOutZone {
  let z: KeepOutZone = {
    ...zone,
    w: Math.max(MIN_KEEPOUT_MM, zone.w),
    d: zone.shape === 'circle' ? Math.max(MIN_KEEPOUT_MM, zone.w) : Math.max(MIN_KEEPOUT_MM, zone.d),
  };
  if (z.shape === 'circle') z = { ...z, d: z.w };
  const bb = polygonBBox(outline);
  const hw = z.w / 2;
  const hd = z.d / 2;
  const clampC = (v: number, lo: number, hi: number) =>
    lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v));
  z = {
    ...z,
    x: r1(clampC(z.x, bb.minX + hw, bb.maxX - hw)),
    z: r1(clampC(z.z, bb.minZ + hd, bb.maxZ - hd)),
  };
  if (keepOutInside(z, outline)) return z;
  // 锚点回缩：沿 原状态→目标 找最远合法点（拖动贴边停住，不缩尺寸）
  if (anchor && keepOutInside(anchor, outline)) {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      const cand: KeepOutZone = {
        ...z,
        x: anchor.x + (z.x - anchor.x) * mid,
        z: anchor.z + (z.z - anchor.z) * mid,
        w: anchor.w + (z.w - anchor.w) * mid,
        d: anchor.d + (z.d - anchor.d) * mid,
      };
      if (keepOutInside(cand, outline)) lo = mid;
      else hi = mid;
    }
    return {
      ...z,
      x: r1(anchor.x + (z.x - anchor.x) * lo),
      z: r1(anchor.z + (z.z - anchor.z) * lo),
      w: r1(Math.max(MIN_KEEPOUT_MM, anchor.w + (z.w - anchor.w) * lo)),
      d: r1(Math.max(MIN_KEEPOUT_MM, anchor.d + (z.d - anchor.d) * lo)),
    };
  }
  const cx = outline.reduce((s, p) => s + p.x, 0) / outline.length;
  const cz = outline.reduce((s, p) => s + p.z, 0) / outline.length;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const cand = { ...z, x: z.x + (cx - z.x) * mid, z: z.z + (cz - z.z) * mid };
    if (keepOutInside(cand, outline)) hi = mid;
    else lo = mid;
  }
  z = { ...z, x: r1(z.x + (cx - z.x) * hi), z: r1(z.z + (cz - z.z) * hi) };
  if (keepOutInside(z, outline)) return z;
  let slo = 0;
  let shi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (slo + shi) / 2;
    const cand = {
      ...z,
      w: Math.max(MIN_KEEPOUT_MM, z.w * (1 - mid)),
      d: Math.max(MIN_KEEPOUT_MM, z.d * (1 - mid)),
    };
    if (keepOutInside(cand, outline)) shi = mid;
    else slo = mid;
  }
  return {
    ...z,
    w: r1(Math.max(MIN_KEEPOUT_MM, z.w * (1 - shi))),
    d: r1(Math.max(MIN_KEEPOUT_MM, z.d * (1 - shi))),
  };
}

/** 拖禁布区整体定位（吸附 + 轮廓内钳制）。 */
export function moveKeepOut(
  zone: KeepOutZone,
  target: OutlinePoint,
  snapOn: boolean,
  outline: OutlinePoint[],
): KeepOutZone {
  return clampKeepOut(
    {
      ...zone,
      x: snapOutlineValue(target.x, snapOn),
      z: snapOutlineValue(target.z, snapOn),
    },
    outline,
    zone,
  );
}

/**
 * 拖角改尺寸：矩形对角固定、拖动角跟随指针（corner 0..3 顺时针，
 * 0=(-,-) 1=(+,-) 2=(+,+) 3=(-,+)）；圆形拖边改直径（中心固定）。
 */
export function resizeKeepOut(
  zone: KeepOutZone,
  corner: number,
  target: OutlinePoint,
  snapOn: boolean,
  outline: OutlinePoint[],
): KeepOutZone {
  const tx = snapOutlineValue(target.x, snapOn);
  const tz = snapOutlineValue(target.z, snapOn);
  if (zone.shape === 'circle') {
    const dia = Math.max(MIN_KEEPOUT_MM, Math.hypot(tx - zone.x, tz - zone.z) * 2);
    return clampKeepOut({ ...zone, w: snapOutlineValue(dia, snapOn), d: snapOutlineValue(dia, snapOn) }, outline, zone);
  }
  const sx = corner === 1 || corner === 2 ? 1 : -1;
  const sz = corner >= 2 ? 1 : -1;
  const fixedX = zone.x - (sx * zone.w) / 2;
  const fixedZ = zone.z - (sz * zone.d) / 2;
  const w = Math.max(MIN_KEEPOUT_MM, Math.abs(tx - fixedX));
  const d = Math.max(MIN_KEEPOUT_MM, Math.abs(tz - fixedZ));
  return clampKeepOut(
    { ...zone, w: r1(w), d: r1(d), x: r1(fixedX + (sx * w) / 2), z: r1(fixedZ + (sz * d) / 2) },
    outline,
    zone,
  );
}

export function createKeepOut(
  shape: 'rect' | 'circle',
  outline: OutlinePoint[],
  existing: KeepOutZone[],
): KeepOutZone {
  const bb = polygonBBox(outline);
  const base: KeepOutZone = {
    id: `ko_${Date.now().toString(36)}_${existing.length + 1}`,
    shape,
    x: r1((bb.minX + bb.maxX) / 2),
    z: r1((bb.minZ + bb.maxZ) / 2),
    w: shape === 'circle' ? 80 : 100,
    d: shape === 'circle' ? 80 : 70,
    label: shape === 'circle' ? '圆形禁布区' : '矩形禁布区',
  };
  return clampKeepOut(base, outline);
}

/* ================= 盖型拖拽（二期） ================= */

/** 拖阶梯分割线：沿分割轴钳制在内腔范围（两侧各留 ≥30mm）。 */
export function dragStepSplit(
  lid: LidConfig,
  coordMm: number,
  snapOn: boolean,
  outline: OutlinePoint[],
): LidConfig {
  const cfg = normalizeLid(lid);
  if (cfg.type !== 'stepped') return cfg;
  const bb = polygonBBox(outline);
  const lo = (cfg.stepAxis === 'z' ? bb.minZ : bb.minX) + 30;
  const hi = (cfg.stepAxis === 'z' ? bb.maxZ : bb.maxX) - 30;
  const split = Math.max(lo, Math.min(hi, snapOutlineValue(coordMm, snapOn)));
  return { ...cfg, stepSplitMm: r1(split) };
}

export function dragStepHeight(lid: LidConfig, heightMm: number, snapOn: boolean): LidConfig {
  const cfg = normalizeLid(lid);
  if (cfg.type !== 'stepped') return cfg;
  const h = Math.max(-160, Math.min(160, snapOutlineValue(heightMm, snapOn)));
  return { ...cfg, stepHeightMm: r1(h) };
}

function clampDome(lid: LidConfig, outline: OutlinePoint[]): LidConfig {
  const cfg = normalizeLid(lid);
  if (cfg.type !== 'dome') return cfg;
  const bb = polygonBBox(outline);
  const w = Math.max(60, Math.min(cfg.domeWidthMm ?? 220, bb.width - 50));
  const d = Math.max(60, Math.min(cfg.domeDepthMm ?? 160, bb.depth - 50));
  const cx = Math.max(bb.minX + w / 2 + 5, Math.min(bb.maxX - w / 2 - 5, cfg.domeCenterXMm ?? 0));
  const cz = Math.max(bb.minZ + d / 2 + 5, Math.min(bb.maxZ - d / 2 - 5, cfg.domeCenterZMm ?? 0));
  let next: LidConfig = {
    ...cfg,
    domeWidthMm: r1(w),
    domeDepthMm: r1(d),
    domeCenterXMm: r1(cx),
    domeCenterZMm: r1(cz),
  };
  // 凹轮廓下四角仍可能出界：朝质心回缩中心
  const rect = domeRect(next);
  const cornersOk = (c: LidConfig) => {
    const r = domeRect(c);
    if (!r) return true;
    return [
      { x: r.xMin, z: r.zMin },
      { x: r.xMax, z: r.zMin },
      { x: r.xMin, z: r.zMax },
      { x: r.xMax, z: r.zMax },
    ].every((p) => pointInPolygon(p, outline));
  };
  if (rect && !cornersOk(next)) {
    const gx = outline.reduce((s, p) => s + p.x, 0) / outline.length;
    const gz = outline.reduce((s, p) => s + p.z, 0) / outline.length;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      const cand = {
        ...next,
        domeCenterXMm: (next.domeCenterXMm ?? 0) + (gx - (next.domeCenterXMm ?? 0)) * mid,
        domeCenterZMm: (next.domeCenterZMm ?? 0) + (gz - (next.domeCenterZMm ?? 0)) * mid,
      };
      if (cornersOk(cand)) hi = mid;
      else lo = mid;
    }
    next = {
      ...next,
      domeCenterXMm: r1((next.domeCenterXMm ?? 0) + (gx - (next.domeCenterXMm ?? 0)) * hi),
      domeCenterZMm: r1((next.domeCenterZMm ?? 0) + (gz - (next.domeCenterZMm ?? 0)) * hi),
    };
  }
  return next;
}

/** 拖凸盖整体移中心 U/V。 */
export function dragDomeMove(
  lid: LidConfig,
  target: OutlinePoint,
  snapOn: boolean,
  outline: OutlinePoint[],
): LidConfig {
  const cfg = normalizeLid(lid);
  if (cfg.type !== 'dome') return cfg;
  return clampDome(
    {
      ...cfg,
      domeCenterXMm: snapOutlineValue(target.x, snapOn),
      domeCenterZMm: snapOutlineValue(target.z, snapOn),
    },
    outline,
  );
}

/** 拖凸盖边框改宽/深（对边固定）。 */
export function dragDomeEdge(
  lid: LidConfig,
  edge: 'x+' | 'x-' | 'z+' | 'z-',
  coordMm: number,
  snapOn: boolean,
  outline: OutlinePoint[],
): LidConfig {
  const cfg = normalizeLid(lid);
  if (cfg.type !== 'dome') return cfg;
  const rect = domeRect(cfg);
  if (!rect) return cfg;
  const c = snapOutlineValue(coordMm, snapOn);
  let next = { ...cfg };
  if (edge === 'x+') {
    const w = Math.max(60, c - rect.xMin);
    next = { ...next, domeWidthMm: r1(w), domeCenterXMm: r1(rect.xMin + w / 2) };
  } else if (edge === 'x-') {
    const w = Math.max(60, rect.xMax - c);
    next = { ...next, domeWidthMm: r1(w), domeCenterXMm: r1(rect.xMax - w / 2) };
  } else if (edge === 'z+') {
    const d = Math.max(60, c - rect.zMin);
    next = { ...next, domeDepthMm: r1(d), domeCenterZMm: r1(rect.zMin + d / 2) };
  } else {
    const d = Math.max(60, rect.zMax - c);
    next = { ...next, domeDepthMm: r1(d), domeCenterZMm: r1(rect.zMax - d / 2) };
  }
  return clampDome(next, outline);
}

export function dragDomeHeight(lid: LidConfig, heightMm: number, snapOn: boolean): LidConfig {
  const cfg = normalizeLid(lid);
  if (cfg.type !== 'dome') return cfg;
  const h = Math.max(5, Math.min(180, snapOutlineValue(heightMm, snapOn)));
  return { ...cfg, domeHeightMm: r1(h) };
}
