import type {
  CellInstance,
  CellSpec,
  EnclosureDims,
  KeepOutZone,
  OutlinePoint,
  Polarity,
} from '../types/pack';

const EPS = 1e-9;

export interface PolygonBBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  width: number;
  depth: number;
}

function footprintMm(spec: CellSpec): { w: number; d: number } {
  if (spec.form === 'cylindrical') {
    return { w: spec.diameterMm, d: spec.diameterMm };
  }
  return {
    w: spec.widthMm ?? spec.diameterMm,
    d: spec.depthMm ?? spec.diameterMm,
  };
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/** 矩形内腔轮廓，顶点按 x/z 平面逆时针排列，坐标相对箱体中心。 */
export function rectOutline(enc: EnclosureDims): OutlinePoint[] {
  const hw = enc.innerW / 2;
  const hd = enc.innerD / 2;
  return [
    { x: -hw, z: -hd },
    { x: hw, z: -hd },
    { x: hw, z: hd },
    { x: -hw, z: hd },
  ];
}

/** 多边形面积（mm²），与顶点绕向无关；退化多边形返回 0。 */
export function polygonArea(poly: OutlinePoint[]): number {
  if (poly.length < 3) return 0;
  let twiceArea = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    twiceArea += a.x * b.z - b.x * a.z;
  }
  return Math.abs(twiceArea) / 2;
}

export function polygonBBox(poly: OutlinePoint[]): PolygonBBox {
  if (poly.length === 0) {
    return { minX: 0, maxX: 0, minZ: 0, maxZ: 0, width: 0, depth: 0 };
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of poly) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    width: maxX - minX,
    depth: maxZ - minZ,
  };
}

function distancePointToSegment(
  pt: OutlinePoint,
  a: OutlinePoint,
  b: OutlinePoint,
): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  if (len2 <= EPS) return Math.hypot(pt.x - a.x, pt.z - a.z);
  const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.z - a.z) * dz) / len2));
  return Math.hypot(pt.x - (a.x + t * dx), pt.z - (a.z + t * dz));
}

/** 点到多边形各边的最小距离；空多边形返回 Infinity。 */
export function distToPolygonEdge(pt: OutlinePoint, poly: OutlinePoint[]): number {
  if (poly.length === 0) return Infinity;
  if (poly.length === 1) return Math.hypot(pt.x - poly[0].x, pt.z - poly[0].z);
  let min = Infinity;
  for (let i = 0; i < poly.length; i++) {
    min = Math.min(min, distancePointToSegment(pt, poly[i], poly[(i + 1) % poly.length]));
  }
  return min;
}

/** 射线法点内判断，边界上的点视为在多边形内。 */
export function pointInPolygon(pt: OutlinePoint, poly: OutlinePoint[]): boolean {
  if (poly.length < 3) return false;
  if (distToPolygonEdge(pt, poly) <= 1e-7) return true;

  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    const crosses = a.z > pt.z !== b.z > pt.z;
    if (!crosses) continue;
    const xAtZ = a.x + ((pt.z - a.z) * (b.x - a.x)) / (b.z - a.z);
    if (pt.x < xAtZ) inside = !inside;
  }
  return inside;
}

function cross(a: OutlinePoint, b: OutlinePoint, c: OutlinePoint): number {
  return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
}

function onSegment(a: OutlinePoint, b: OutlinePoint, pt: OutlinePoint): boolean {
  return (
    Math.abs(cross(a, b, pt)) <= 1e-7 &&
    pt.x >= Math.min(a.x, b.x) - EPS &&
    pt.x <= Math.max(a.x, b.x) + EPS &&
    pt.z >= Math.min(a.z, b.z) - EPS &&
    pt.z <= Math.max(a.z, b.z) + EPS
  );
}

function segmentsIntersect(
  a: OutlinePoint,
  b: OutlinePoint,
  c: OutlinePoint,
  d: OutlinePoint,
): boolean {
  const c1 = cross(a, b, c);
  const c2 = cross(a, b, d);
  const c3 = cross(c, d, a);
  const c4 = cross(c, d, b);
  const sign = (v: number) => (Math.abs(v) <= 1e-7 ? 0 : Math.sign(v));
  const s1 = sign(c1);
  const s2 = sign(c2);
  const s3 = sign(c3);
  const s4 = sign(c4);
  if (s1 * s2 < 0 && s3 * s4 < 0) return true;
  return (
    (s1 === 0 && onSegment(a, b, c)) ||
    (s2 === 0 && onSegment(a, b, d)) ||
    (s3 === 0 && onSegment(c, d, a)) ||
    (s4 === 0 && onSegment(c, d, b))
  );
}

/**
 * 简单多边形检测：至少 3 点、无重复/零长边、非相邻边不相交或相触，
 * 相邻边不折返重叠。共线连续顶点允许。
 */
export function isSimplePolygon(poly: OutlinePoint[]): boolean {
  if (poly.length < 3) return false;
  if (poly.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.z))) return false;
  if (polygonArea(poly) <= EPS) return false;

  const seen = new Set<string>();
  for (const p of poly) {
    const key = `${p.x}:${p.z}`;
    if (seen.has(key)) return false;
    seen.add(key);
  }

  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    if (Math.hypot(b.x - a.x, b.z - a.z) <= EPS) return false;

    // 相邻边若从公共顶点沿同一方向重叠，即发生折返。
    const prev = poly[(i - 1 + n) % n];
    const v1x = prev.x - a.x;
    const v1z = prev.z - a.z;
    const v2x = b.x - a.x;
    const v2z = b.z - a.z;
    if (Math.abs(v1x * v2z - v1z * v2x) <= 1e-7 && v1x * v2x + v1z * v2z > EPS) {
      return false;
    }

    for (let j = i + 1; j < n; j++) {
      const adjacent = j === i + 1 || (i === 0 && j === n - 1);
      if (adjacent) continue;
      const c = poly[j];
      const d = poly[(j + 1) % n];
      if (segmentsIntersect(a, b, c, d)) return false;
    }
  }
  return true;
}

function segmentDistance(
  a: OutlinePoint,
  b: OutlinePoint,
  c: OutlinePoint,
  d: OutlinePoint,
): number {
  if (segmentsIntersect(a, b, c, d)) return 0;
  return Math.min(
    distancePointToSegment(a, c, d),
    distancePointToSegment(b, c, d),
    distancePointToSegment(c, a, b),
    distancePointToSegment(d, a, b),
  );
}

function rectCorners(cx: number, cz: number, hw: number, hd: number): OutlinePoint[] {
  return [
    { x: cx - hw, z: cz - hd },
    { x: cx + hw, z: cz - hd },
    { x: cx + hw, z: cz + hd },
    { x: cx - hw, z: cz + hd },
  ];
}

function segmentIntersectsOpenRect(
  a: OutlinePoint,
  b: OutlinePoint,
  min: OutlinePoint,
  max: OutlinePoint,
): boolean {
  // Liang-Barsky 裁剪；裁剪后仍有正长度且中点严格在矩形内才算切入。
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const checks: Array<[number, number]> = [
    [-dx, a.x - min.x],
    [dx, max.x - a.x],
    [-dz, a.z - min.z],
    [dz, max.z - a.z],
  ];
  for (const [p, q] of checks) {
    if (Math.abs(p) <= EPS) {
      if (q < -EPS) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  if (t1 - t0 <= EPS) return false;
  const tm = (t0 + t1) / 2;
  const mid = { x: a.x + dx * tm, z: a.z + dz * tm };
  return mid.x > min.x + EPS && mid.x < max.x - EPS && mid.z > min.z + EPS && mid.z < max.z - EPS;
}

function rectToPolygonEdgeDistance(corners: OutlinePoint[], poly: OutlinePoint[]): number {
  let min = Infinity;
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % corners.length];
    for (let j = 0; j < poly.length; j++) {
      min = Math.min(
        min,
        segmentDistance(a, b, poly[j], poly[(j + 1) % poly.length]),
      );
    }
  }
  return min;
}

function overlapsKeepOut(
  cell: Pick<CellInstance, 'x' | 'z'>,
  spec: CellSpec,
  zone: KeepOutZone,
  marginMm: number,
): boolean {
  const fp = footprintMm(spec);
  const hw = fp.w / 2;
  const hd = fp.d / 2;

  if (spec.form === 'cylindrical') {
    const radius = spec.diameterMm / 2;
    if (zone.shape === 'circle') {
      return (
        Math.hypot(cell.x - zone.x, cell.z - zone.z) <
        radius + zone.w / 2 + marginMm - EPS
      );
    }
    const closestX = Math.max(zone.x - zone.w / 2, Math.min(cell.x, zone.x + zone.w / 2));
    const closestZ = Math.max(zone.z - zone.d / 2, Math.min(cell.z, zone.z + zone.d / 2));
    return Math.hypot(cell.x - closestX, cell.z - closestZ) < radius + marginMm - EPS;
  }

  if (zone.shape === 'circle') {
    const closestX = Math.max(cell.x - hw, Math.min(zone.x, cell.x + hw));
    const closestZ = Math.max(cell.z - hd, Math.min(zone.z, cell.z + hd));
    return Math.hypot(zone.x - closestX, zone.z - closestZ) < zone.w / 2 + marginMm - EPS;
  }

  return (
    Math.abs(cell.x - zone.x) < hw + zone.w / 2 + marginMm - EPS &&
    Math.abs(cell.z - zone.z) < hd + zone.d / 2 + marginMm - EPS
  );
}

/**
 * 电芯是否完整落在异形轮廓内且不压禁布区。
 * 圆柱按半径；方壳/软包/刀片按 footprint 矩形保守包络：
 * 四角须在轮廓内，矩形边界到轮廓边距离须 >= marginMm。
 * marginMm 同样作用于禁布区；刚好相切视为可用。
 */
export function cellFitsOutline(
  cell: Pick<CellInstance, 'x' | 'z'>,
  spec: CellSpec,
  outline: OutlinePoint[],
  keepOuts: KeepOutZone[] = [],
  marginMm = 0,
): boolean {
  if (!isSimplePolygon(outline)) return false;
  const margin = Math.max(0, marginMm);

  if (spec.form === 'cylindrical') {
    const center = { x: cell.x, z: cell.z };
    if (!pointInPolygon(center, outline)) return false;
    if (distToPolygonEdge(center, outline) < spec.diameterMm / 2 + margin - EPS) {
      return false;
    }
  } else {
    const fp = footprintMm(spec);
    const corners = rectCorners(cell.x, cell.z, fp.w / 2, fp.d / 2);
    if (!corners.every((corner) => pointInPolygon(corner, outline))) return false;
    if (rectToPolygonEdgeDistance(corners, outline) < margin - EPS) return false;
    // margin=0 时仍须排除轮廓边切入 footprint 内部（凹口切入）的情况；贴边允许。
    if (margin <= EPS) {
      for (let i = 0; i < outline.length; i++) {
        if (
          segmentIntersectsOpenRect(
            outline[i],
            outline[(i + 1) % outline.length],
            corners[0],
            corners[2],
          )
        ) {
          return false;
        }
      }
    }
  }

  return !keepOuts.some((zone) => overlapsKeepOut(cell, spec, zone, margin));
}

/** 基于当前矩形内腔尺寸生成常用异形轮廓预设。 */
export function outlinePresets(
  enc: EnclosureDims,
): Record<'l' | 't' | 'u' | 'chamfer', OutlinePoint[]> {
  const hw = enc.innerW / 2;
  const hd = enc.innerD / 2;
  const chamfer = Math.min(enc.innerW, enc.innerD) * 0.18;

  return {
    // 右上缺口的 L 形。
    l: [
      { x: -hw, z: -hd },
      { x: hw, z: -hd },
      { x: hw, z: 0 },
      { x: 0, z: 0 },
      { x: 0, z: hd },
      { x: -hw, z: hd },
    ],
    // 上部横梁 + 下部中央支腿的 T 形。
    t: [
      { x: -hw / 2, z: -hd },
      { x: hw / 2, z: -hd },
      { x: hw / 2, z: 0 },
      { x: hw, z: 0 },
      { x: hw, z: hd },
      { x: -hw, z: hd },
      { x: -hw, z: 0 },
      { x: -hw / 2, z: 0 },
    ],
    // 上部中央缺口的 U 形。
    u: [
      { x: -hw, z: -hd },
      { x: hw, z: -hd },
      { x: hw, z: hd },
      { x: hw / 2, z: hd },
      { x: hw / 2, z: 0 },
      { x: -hw / 2, z: 0 },
      { x: -hw / 2, z: hd },
      { x: -hw, z: hd },
    ],
    chamfer: [
      { x: -hw + chamfer, z: -hd },
      { x: hw - chamfer, z: -hd },
      { x: hw, z: -hd + chamfer },
      { x: hw, z: hd - chamfer },
      { x: hw - chamfer, z: hd },
      { x: -hw + chamfer, z: hd },
      { x: -hw, z: hd - chamfer },
      { x: -hw, z: -hd + chamfer },
    ],
  };
}

/**
 * 在异形轮廓内按行扫描填充。
 * 网格以轮廓 bbox 为范围并居中，逐行蛇形扫描；每 parallel 支为一串，
 * seriesGroup 顺填充顺序递增，极性随串号交替。空间不足时只返回能放下的数量。
 */
export function fillOutlineCells(params: {
  outline: OutlinePoint[];
  keepOuts?: KeepOutZone[];
  spec: CellSpec;
  gapMm: number;
  series: number;
  parallel: number;
  layers?: number;
}): CellInstance[] {
  const { outline, spec } = params;
  const keepOuts = params.keepOuts ?? [];
  const series = Math.max(0, Math.floor(params.series));
  const parallel = Math.max(1, Math.floor(params.parallel));
  const layers = Math.max(1, Math.floor(params.layers ?? 1));
  if (series === 0 || !isSimplePolygon(outline)) return [];

  const fp = footprintMm(spec);
  const gap = Math.max(0, params.gapMm);
  const pitchX = fp.w + gap;
  const pitchZ = fp.d + gap;
  const bbox = polygonBBox(outline);
  const cols = Math.max(0, Math.floor((bbox.width - fp.w) / pitchX) + 1);
  const rows = Math.max(0, Math.floor((bbox.depth - fp.d) / pitchZ) + 1);
  if (cols === 0 || rows === 0) return [];

  const centerX = (bbox.minX + bbox.maxX) / 2;
  const centerZ = (bbox.minZ + bbox.maxZ) / 2;
  const startX = centerX - ((cols - 1) * pitchX) / 2;
  const startZ = centerZ - ((rows - 1) * pitchZ) / 2;

  const positions: OutlinePoint[] = [];
  const neededPerLayer = series * parallel;
  for (let row = 0; row < rows && positions.length < neededPerLayer; row++) {
    const z = round2(startZ + row * pitchZ);
    const colOrder = Array.from({ length: cols }, (_, col) => col);
    if (row % 2 === 1) colOrder.reverse(); // 蛇形扫描
    for (const col of colOrder) {
      const candidate = { x: round2(startX + col * pitchX), z };
      if (cellFitsOutline(candidate, spec, outline, keepOuts, 0)) {
        positions.push(candidate);
        if (positions.length >= neededPerLayer) break;
      }
    }
  }

  const cells: CellInstance[] = [];
  let counter = 1;
  for (let layerIndex = 0; layerIndex < layers; layerIndex++) {
    positions.forEach((pos, index) => {
      const seriesGroup = Math.min(series, Math.floor(index / parallel) + 1);
      const polarity: Polarity = seriesGroup % 2 === 1 ? 'pos_up' : 'neg_up';
      cells.push({
        id: `cell_outline_${counter++}`,
        x: pos.x,
        z: pos.z,
        layerIndex,
        seriesGroup,
        polarity,
      });
    });
  }
  return cells;
}
