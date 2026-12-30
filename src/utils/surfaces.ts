import type {
  EnclosureComponentInstance,
  EnclosureDims,
  EnclosureFace,
  LidConfig,
  OutlinePoint,
} from '../types/pack';
import { clipPolygonAxis, domeRect, normalizeLid, stepRiserSpan } from './lid';
import { isSimplePolygon, pointInPolygon, rectOutline } from './outline';

/**
 * 面片模型（surface model）
 * --------------------------
 * 箱体 = 多边形轮廓 × 等高棱柱。每个面片有自己的局部坐标系：
 *   world = origin + uAxis*u + vAxis*v + normal*offset   （单位 mm）
 * 组件只存 { surfaceId, u, v, rotDeg }，与具体形状解耦：
 * 矩形仓是四段侧壁 + 顶盖的特例，异形仓每条轮廓边就是一段侧壁面片，
 * 凹口壁、斜壁与顶盖都可挂组件。旧工程的 face 枚举按极值段迁移
 * （front = 朝 +Z 且位于 z 最大处的段，余类推），u/v 口径不变。
 */

export interface Vec3Mm {
  x: number;
  y: number;
  z: number;
}

export type SurfaceKind = 'side' | 'top' | 'bottom';

export interface EnclosureSurface {
  /** 'S1'..'Sn' 侧壁段（与展开图段号一致）/ 'TOP' / 'BOTTOM' */
  id: string;
  kind: SurfaceKind;
  /** 侧壁段序号（1-based），顶/底为 0 */
  segmentIndex: number;
  origin: Vec3Mm;
  uAxis: Vec3Mm;
  vAxis: Vec3Mm;
  normal: Vec3Mm;
  uMin: number;
  uMax: number;
  vMin: number;
  vMax: number;
  /** 侧壁段长（mm）；顶/底为 0 */
  lengthMm: number;
  /** 与旧五面枚举的对应（轴向极值段才有），供兼容字段与 UI 标注 */
  legacyFace?: EnclosureFace | 'bottom';
  /** 顶/底多边形（外轮廓，x/z mm），供点内判定 */
  polygon?: OutlinePoint[];
  /** 面片内禁布矩形（u/v 坐标），如凸盖下方的平盖区 */
  holes?: Array<{ uMin: number; uMax: number; vMin: number; vMax: number }>;
  /** 侧壁段外轮廓端点（x/z mm） */
  from?: OutlinePoint;
  to?: OutlinePoint;
}

const EPS = 1e-9;

function signedArea2(poly: OutlinePoint[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    a += p.x * q.z - q.x * p.z;
  }
  return a;
}

/** 精确斜接外扩：相邻外扩边线求交（与展开图同一口径）。 */
export function offsetOutlineMm(poly: OutlinePoint[], d: number): OutlinePoint[] {
  const count = poly.length;
  if (count < 3 || d === 0) return poly.map((p) => ({ ...p }));
  const sign = signedArea2(poly) >= 0 ? 1 : -1;
  const normals: OutlinePoint[] = [];
  for (let i = 0; i < count; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % count];
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    normals.push({ x: (sign * (b.z - a.z)) / len, z: (-sign * (b.x - a.x)) / len });
  }
  return poly.map((p, i) => {
    const prev = (i - 1 + count) % count;
    const n1 = normals[prev];
    const n2 = normals[i];
    const e1 = { x: -sign * n1.z, z: sign * n1.x };
    const e2 = { x: -sign * n2.z, z: sign * n2.x };
    const a = { x: p.x + n1.x * d, z: p.z + n1.z * d };
    const b = { x: p.x + n2.x * d, z: p.z + n2.z * d };
    const denom = e1.x * e2.z - e1.z * e2.x;
    if (Math.abs(denom) < 1e-12) return b; // 共线顶点
    const s = ((b.x - a.x) * e2.z - (b.z - a.z) * e2.x) / denom;
    return { x: a.x + s * e1.x, z: a.z + s * e1.z };
  });
}

/** 当前生效的内轮廓：合法异形轮廓优先，否则矩形内腔。 */
export function effectiveOutline(
  enclosure: EnclosureDims,
  outline?: OutlinePoint[],
): OutlinePoint[] {
  return outline && isSimplePolygon(outline) ? outline : rectOutline(enclosure);
}

/**
 * 由箱体尺寸 + 轮廓派生全部面片。
 * 坐标口径与旧 face/u/v 完全一致：侧壁 v 相对壁面中心高，
 * 顶盖 u=x、v=-z；矩形仓旧组件迁移后位置不变。
 */
export function deriveSurfaces(
  enclosure: EnclosureDims,
  outline?: OutlinePoint[],
  lid?: LidConfig,
): EnclosureSurface[] {
  const wall = Math.max(2, enclosure.wallT);
  const inner = effectiveOutline(enclosure, outline);
  const outer = offsetOutlineMm(inner, wall);
  const sign = signedArea2(outer) >= 0 ? 1 : -1;
  const centerY = wall + enclosure.innerH / 2;

  const xs = outer.map((p) => p.x);
  const zs = outer.map((p) => p.z);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);

  const surfaces: EnclosureSurface[] = [];
  for (let i = 0; i < outer.length; i++) {
    const from = outer[i];
    const to = outer[(i + 1) % outer.length];
    const lengthMm = Math.hypot(to.x - from.x, to.z - from.z);
    if (lengthMm <= EPS) continue;
    const normal: Vec3Mm = {
      x: (sign * (to.z - from.z)) / lengthMm,
      y: 0,
      z: (-sign * (to.x - from.x)) / lengthMm,
    };
    // uAxis = up × normal，保证 uAxis × vAxis = normal（右手系），
    // 且与旧口径一致：front u=+x、back u=-x、right u=-z、left u=+z。
    const uAxis: Vec3Mm = { x: normal.z, y: 0, z: -normal.x };

    let legacyFace: EnclosureFace | undefined;
    if (Math.abs(normal.z - 1) < 1e-6 && Math.abs(from.z - maxZ) < 1e-6) legacyFace = 'front';
    else if (Math.abs(normal.z + 1) < 1e-6 && Math.abs(from.z - minZ) < 1e-6) legacyFace = 'back';
    else if (Math.abs(normal.x - 1) < 1e-6 && Math.abs(from.x - maxX) < 1e-6) legacyFace = 'right';
    else if (Math.abs(normal.x + 1) < 1e-6 && Math.abs(from.x - minX) < 1e-6) legacyFace = 'left';

    surfaces.push({
      id: `S${i + 1}`,
      kind: 'side',
      segmentIndex: i + 1,
      origin: { x: (from.x + to.x) / 2, y: centerY, z: (from.z + to.z) / 2 },
      uAxis,
      vAxis: { x: 0, y: 1, z: 0 },
      normal,
      uMin: -lengthMm / 2,
      uMax: lengthMm / 2,
      vMin: -enclosure.innerH / 2,
      vMax: enclosure.innerH / 2,
      lengthMm,
      legacyFace,
      from,
      to,
    });
  }

  // 顶盖面片随盖型拆分：平盖 TOP；阶梯盖 TOP（主区）+ TOP2（阶梯区）
  // + RISER（立面）；凸盖 TOP（平盖区，凸包为禁布）+ DOME（凸包顶）。
  // 旧 TOP 组件留在主区/平盖区，u/v 口径不变（u=x、v=-z）。
  const lidCfg = normalizeLid(lid);
  const topBaseY = wall + enclosure.innerH + 8;
  const topSurface = (
    id: string,
    polygon: OutlinePoint[],
    y: number,
    holes?: EnclosureSurface['holes'],
  ): EnclosureSurface => {
    const pxs = polygon.map((p) => p.x);
    const pzs = polygon.map((p) => p.z);
    return {
      id,
      kind: 'top',
      segmentIndex: 0,
      origin: { x: 0, y, z: 0 },
      uAxis: { x: 1, y: 0, z: 0 },
      vAxis: { x: 0, y: 0, z: -1 },
      normal: { x: 0, y: 1, z: 0 },
      uMin: Math.min(...pxs),
      uMax: Math.max(...pxs),
      vMin: -Math.max(...pzs),
      vMax: -Math.min(...pzs),
      lengthMm: 0,
      legacyFace: 'top',
      polygon,
      holes,
    };
  };
  if (lidCfg.type === 'stepped') {
    const axis = lidCfg.stepAxis ?? 'x';
    const split = lidCfg.stepSplitMm ?? 0;
    const stepH = lidCfg.stepHeightMm ?? 0;
    const mainPoly = clipPolygonAxis(outer, axis, split, 'le');
    const stepPoly = clipPolygonAxis(outer, axis, split, 'ge');
    surfaces.push(topSurface('TOP', mainPoly.length >= 3 ? mainPoly : outer, topBaseY));
    if (stepPoly.length >= 3) {
      surfaces.push(topSurface('TOP2', stepPoly, topBaseY + stepH));
    }
    const span = stepRiserSpan(outer, axis, split);
    if (span && Math.abs(stepH) >= 10) {
      // 立面朝向主区（低侧视角）：stepH>0 时法线指向 -axis。
      const dir = stepH >= 0 ? -1 : 1;
      const normal: Vec3Mm =
        axis === 'x' ? { x: dir, y: 0, z: 0 } : { x: 0, y: 0, z: dir };
      const uAxis: Vec3Mm = { x: normal.z, y: 0, z: -normal.x };
      const mid = (span.min + span.max) / 2;
      surfaces.push({
        id: 'RISER',
        kind: 'side',
        segmentIndex: 0,
        origin:
          axis === 'x'
            ? { x: split, y: topBaseY - 4 + stepH / 2, z: mid }
            : { x: mid, y: topBaseY - 4 + stepH / 2, z: split },
        uAxis,
        vAxis: { x: 0, y: 1, z: 0 },
        normal,
        uMin: -(span.max - span.min) / 2,
        uMax: (span.max - span.min) / 2,
        vMin: -Math.abs(stepH) / 2,
        vMax: Math.abs(stepH) / 2,
        lengthMm: span.max - span.min,
      });
    }
  } else if (lidCfg.type === 'dome') {
    const rect = domeRect(lidCfg)!;
    surfaces.push(
      topSurface('TOP', outer, topBaseY, [
        { uMin: rect.xMin, uMax: rect.xMax, vMin: -rect.zMax, vMax: -rect.zMin },
      ]),
    );
    surfaces.push(
      topSurface(
        'DOME',
        [
          { x: rect.xMin, z: rect.zMin },
          { x: rect.xMax, z: rect.zMin },
          { x: rect.xMax, z: rect.zMax },
          { x: rect.xMin, z: rect.zMax },
        ],
        topBaseY + rect.heightMm,
      ),
    );
  } else {
    surfaces.push(topSurface('TOP', outer, topBaseY));
  }
  surfaces.push({
    id: 'BOTTOM',
    kind: 'bottom',
    segmentIndex: 0,
    origin: { x: 0, y: 0, z: 0 },
    uAxis: { x: 1, y: 0, z: 0 },
    vAxis: { x: 0, y: 0, z: 1 },
    normal: { x: 0, y: -1, z: 0 },
    uMin: minX,
    uMax: maxX,
    vMin: minZ,
    vMax: maxZ,
    lengthMm: 0,
    legacyFace: 'bottom',
    polygon: outer,
  });
  return surfaces;
}

export function surfaceById(
  surfaces: EnclosureSurface[],
  id: string | undefined,
): EnclosureSurface | undefined {
  return id ? surfaces.find((s) => s.id === id) : undefined;
}

/** 旧 face 枚举 → 面片 id（极值段优先，找不到时取法线最接近的段）。 */
export function legacyFaceToSurfaceId(
  surfaces: EnclosureSurface[],
  face: EnclosureFace | 'bottom',
): string {
  const exact = surfaces.find((s) => s.legacyFace === face);
  if (exact) return exact.id;
  const want: Record<string, Vec3Mm> = {
    front: { x: 0, y: 0, z: 1 },
    back: { x: 0, y: 0, z: -1 },
    right: { x: 1, y: 0, z: 0 },
    left: { x: -1, y: 0, z: 0 },
    top: { x: 0, y: 1, z: 0 },
    bottom: { x: 0, y: -1, z: 0 },
  };
  const w = want[face];
  let best = surfaces[0];
  let bestDot = -Infinity;
  for (const s of surfaces) {
    const dot = s.normal.x * w.x + s.normal.y * w.y + s.normal.z * w.z;
    if (dot > bestDot) {
      bestDot = dot;
      best = s;
    }
  }
  return best.id;
}

/** 面片 → 旧 face 兼容值（非轴向段取主导方向，供旧代码/导出兜底）。 */
export function surfaceToLegacyFace(surf: EnclosureSurface): EnclosureFace {
  if (surf.legacyFace && surf.legacyFace !== 'bottom') return surf.legacyFace;
  if (surf.kind === 'top') return 'top';
  const { x, z } = surf.normal;
  if (Math.abs(z) >= Math.abs(x)) return z >= 0 ? 'front' : 'back';
  return x >= 0 ? 'right' : 'left';
}

/** 解析组件所在面片：surfaceId 有效则用之，否则由旧 face 迁移。 */
export function resolveComponentSurface(
  comp: Pick<EnclosureComponentInstance, 'face' | 'surfaceId'>,
  surfaces: EnclosureSurface[],
): EnclosureSurface {
  return (
    surfaceById(surfaces, comp.surfaceId) ??
    surfaceById(surfaces, legacyFaceToSurfaceId(surfaces, comp.face)) ??
    surfaces[0]
  );
}

/**
 * 把组件列表规范化到面片口径：补 surfaceId，并把 face 同步为派生兼容值。
 * 幂等；旧工程/导入数据进状态前过一遍即可，u/v 不动。
 */
export function normalizeComponents(
  components: EnclosureComponentInstance[],
  enclosure: EnclosureDims,
  outline?: OutlinePoint[],
  lid?: LidConfig,
): EnclosureComponentInstance[] {
  const surfaces = deriveSurfaces(enclosure, outline, lid);
  return components.map((c) => {
    const surf = resolveComponentSurface(c, surfaces);
    const face = surfaceToLegacyFace(surf);
    if (c.surfaceId === surf.id && c.face === face) return c;
    return { ...c, surfaceId: surf.id, face };
  });
}

/** 面片局部 (u,v,offset) → 世界坐标 mm。 */
export function pointOnSurface(
  surf: EnclosureSurface,
  u: number,
  v: number,
  offsetMm = 0,
): Vec3Mm {
  return {
    x: surf.origin.x + surf.uAxis.x * u + surf.vAxis.x * v + surf.normal.x * offsetMm,
    y: surf.origin.y + surf.uAxis.y * u + surf.vAxis.y * v + surf.normal.y * offsetMm,
    z: surf.origin.z + surf.uAxis.z * u + surf.vAxis.z * v + surf.normal.z * offsetMm,
  };
}

/** 世界坐标 mm → 面片局部 (u,v)（投影到面片平面）。 */
export function uvFromPoint(surf: EnclosureSurface, pt: Vec3Mm): { u: number; v: number } {
  const dx = pt.x - surf.origin.x;
  const dy = pt.y - surf.origin.y;
  const dz = pt.z - surf.origin.z;
  return {
    u: dx * surf.uAxis.x + dy * surf.uAxis.y + dz * surf.uAxis.z,
    v: dx * surf.vAxis.x + dy * surf.vAxis.y + dz * surf.vAxis.z,
  };
}

/** 吸附 + 边界钳制（组件占面 w×h，margin 为离边最小距离）。 */
export function clampOnSurface(
  surf: EnclosureSurface,
  rawU: number,
  rawV: number,
  sizeMm: { w: number; h: number },
  opts: { marginMm?: number; snapMm?: number } = {},
): { u: number; v: number } {
  const margin = opts.marginMm ?? 8;
  const snap = opts.snapMm ?? 5;
  const su = snap > 0 ? Math.round(rawU / snap) * snap : rawU;
  const sv = snap > 0 ? Math.round(rawV / snap) * snap : rawV;
  const loU = surf.uMin + sizeMm.w / 2 + margin;
  const hiU = surf.uMax - sizeMm.w / 2 - margin;
  const loV = surf.vMin + sizeMm.h / 2 + margin;
  const hiV = surf.vMax - sizeMm.h / 2 - margin;
  return {
    u: loU > hiU ? (surf.uMin + surf.uMax) / 2 : Math.max(loU, Math.min(hiU, su)),
    v: loV > hiV ? (surf.vMin + surf.vMax) / 2 : Math.max(loV, Math.min(hiV, sv)),
  };
}

/** 组件占面矩形是否完整落在面片内（顶/底还要四角在多边形内）。 */
export function fitsOnSurface(
  surf: EnclosureSurface,
  u: number,
  v: number,
  sizeMm: { w: number; h: number },
  marginMm = 5,
): boolean {
  if (
    u - sizeMm.w / 2 < surf.uMin + marginMm ||
    u + sizeMm.w / 2 > surf.uMax - marginMm ||
    v - sizeMm.h / 2 < surf.vMin + marginMm ||
    v + sizeMm.h / 2 > surf.vMax - marginMm
  ) {
    return false;
  }
  if (surf.holes) {
    for (const hole of surf.holes) {
      if (
        u + sizeMm.w / 2 > hole.uMin &&
        u - sizeMm.w / 2 < hole.uMax &&
        v + sizeMm.h / 2 > hole.vMin &&
        v - sizeMm.h / 2 < hole.vMax
      ) {
        return false;
      }
    }
  }
  if (surf.polygon) {
    const corners: Array<[number, number]> = [
      [u - sizeMm.w / 2, v - sizeMm.h / 2],
      [u + sizeMm.w / 2, v - sizeMm.h / 2],
      [u - sizeMm.w / 2, v + sizeMm.h / 2],
      [u + sizeMm.w / 2, v + sizeMm.h / 2],
    ];
    for (const [cu, cv] of corners) {
      const p = pointOnSurface(surf, cu, cv);
      if (!pointInPolygon({ x: p.x, z: p.z }, surf.polygon)) return false;
    }
  }
  return true;
}

const LEGACY_FACE_NAME: Record<string, string> = {
  front: '前面',
  back: '背面',
  left: '左侧',
  right: '右侧',
  top: '顶盖',
  bottom: '底面',
};

/** UI 标注：侧壁 S3 · 前面 · 430mm / 顶盖。 */
export function surfaceLabel(surf: EnclosureSurface): string {
  if (surf.id === 'TOP2') return '阶梯盖·阶梯区顶面';
  if (surf.id === 'DOME') return '凸盖顶面';
  if (surf.id === 'RISER') return '阶梯立面';
  if (surf.kind === 'top') return '顶盖';
  if (surf.kind === 'bottom') return '底面';
  const dir = surf.legacyFace ? ` · ${LEGACY_FACE_NAME[surf.legacyFace]}` : '';
  return `侧壁 ${surf.id}${dir} · ${Math.round(surf.lengthMm)}mm`;
}

/** 可挂组件的面片（侧壁 + 顶盖，不含底面）。 */
export function mountableSurfaces(surfaces: EnclosureSurface[]): EnclosureSurface[] {
  return surfaces.filter((s) => s.kind !== 'bottom');
}
