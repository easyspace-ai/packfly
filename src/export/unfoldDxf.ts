/**
 * Sheet-metal six-face unfold (flat pattern) DXF.
 *
 * Cross layout: BOTTOM panel in the center, FRONT/BACK/LEFT/RIGHT flaps
 * around it, TOP (lid) attached beyond BACK. Layers:
 *   OUTLINE - outer contour of the flat pattern
 *   BEND    - bend (fold) lines between panels
 *   CUT     - cutout contours per face
 *   TEXT    - face labels and overall size note
 *
 * Dimensions are outer sizes derived from inner dims + wall thickness.
 * Flap height includes a simple bend allowance correction:
 *   allowance = (PI/2) * (bendRadius + kFactor * wallT)
 *   flap = innerH + wallT - (2*wallT - allowance)   [approx. bend deduction]
 * This is a quoting / laser-cut reference pattern, not a substitute for
 * the fabricator's own bend table.
 *
 * Cutout u/v are mm relative to the face center (same convention as
 * EnclosureComponentInstance). Note: when folded, BACK/LEFT/TOP faces
 * mirror horizontally versus this flat view; u sign is kept as-is here,
 * so asymmetric cutouts on those faces should be verified before cutting.
 */
import type { CutoutFace, EnclosureCutout, EnclosureDims, LidConfig, OutlinePoint } from '../types/pack';
import { domeRect, normalizeLid, stepRiserSpan } from '../utils/lid';
import { isSimplePolygon } from '../utils/outline';
import { offsetOutlineMm } from '../utils/surfaces';

export interface UnfoldOptions {
  bendRadiusMm?: number;
  kFactor?: number;
  /** Free-polygon inner footprint; when valid, exports the irregular pattern below. */
  outline?: OutlinePoint[];
  /** 盖型；非平盖时附盖板参考展开（投影+立面/围边条，参考口径） */
  lid?: LidConfig;
}

interface Panel {
  face: CutoutFace;
  label: string;
  x: number; // lower-left in flat pattern
  y: number;
  w: number;
  h: number;
}

function n(v: number): string {
  return (Math.abs(v) < 0.0005 ? 0 : v).toFixed(3);
}

function pair(code: number, value: string | number): string {
  return `${code}\n${value}\n`;
}

function line(layer: string, x1: number, y1: number, x2: number, y2: number): string {
  return (
    pair(0, 'LINE') +
    pair(8, layer) +
    pair(10, n(x1)) +
    pair(20, n(y1)) +
    pair(30, '0.000') +
    pair(11, n(x2)) +
    pair(21, n(y2)) +
    pair(31, '0.000')
  );
}

function polyline(layer: string, pts: Array<[number, number]>, closed = true): string {
  let s =
    pair(0, 'LWPOLYLINE') + pair(8, layer) + pair(90, pts.length) + pair(70, closed ? 1 : 0);
  for (const [x, y] of pts) s += pair(10, n(x)) + pair(20, n(y));
  return s;
}

function circle(layer: string, cx: number, cy: number, r: number): string {
  return (
    pair(0, 'CIRCLE') +
    pair(8, layer) +
    pair(10, n(cx)) +
    pair(20, n(cy)) +
    pair(30, '0.000') +
    pair(40, n(r))
  );
}

function text(layer: string, x: number, y: number, height: number, value: string): string {
  return (
    pair(0, 'TEXT') +
    pair(8, layer) +
    pair(10, n(x)) +
    pair(20, n(y)) +
    pair(30, '0.000') +
    pair(40, n(height)) +
    pair(1, value) +
    pair(72, 1) + // horizontal alignment: center
    pair(11, n(x)) +
    pair(21, n(y)) +
    pair(31, '0.000')
  );
}

function cutoutEntities(cut: EnclosureCutout, panel: Panel): string {
  return cutoutAt(cut, panel.x + panel.w / 2 + cut.u, panel.y + panel.h / 2 + (panel.face === 'top' ? plateV(cut) : cut.v), false);
}

/**
 * 顶/底板落孔的 v 换算：手动孔旧口径 v=z；组件自动孔（surfaceId=TOP）
 * 为面片口径 v=-z，落板时取反。底面两种口径同为 v=z，不换算。
 */
function plateV(cut: EnclosureCutout): number {
  return cut.surfaceId === 'TOP' || cut.surfaceId === 'TOP2' || cut.surfaceId === 'DOME' ? -cut.v : cut.v;
}

function cutoutAt(cut: EnclosureCutout, cx: number, cy: number, mirrorX: boolean): string {
  const w = cut.widthMm;
  const h = cut.heightMm;
  switch (cut.shape) {
    case 'circle':
      return circle('CUT', cx, cy, Math.max(w, h) / 2);
    case 'round-rect': {
      const r = Math.min(cut.cornerRadiusMm ?? Math.min(w, h) / 4, w / 2, h / 2);
      const pts: Array<[number, number]> = [];
      const corners: Array<[number, number, number]> = [
        [cx + w / 2 - r, cy + h / 2 - r, 0],
        [cx - w / 2 + r, cy + h / 2 - r, 90],
        [cx - w / 2 + r, cy - h / 2 + r, 180],
        [cx + w / 2 - r, cy - h / 2 + r, 270],
      ];
      for (const [ccx, ccy, startDeg] of corners) {
        for (let i = 0; i <= 4; i++) {
          const t = ((startDeg + i * 22.5) * Math.PI) / 180;
          pts.push([ccx + r * Math.cos(t), ccy + r * Math.sin(t)]);
        }
      }
      return polyline('CUT', pts);
    }
    case 'polygon': {
      if (cut.points && cut.points.length >= 3) {
        return polyline(
          'CUT',
          cut.points.map((p) => [cx + (mirrorX ? -p.x : p.x), cy + p.y] as [number, number]),
        );
      }
      // fall through to rect approximation
    }
    case 'rect':
    default:
      return polyline('CUT', [
        [cx - w / 2, cy - h / 2],
        [cx + w / 2, cy - h / 2],
        [cx + w / 2, cy + h / 2],
        [cx - w / 2, cy + h / 2],
      ]);
  }
}


function dxfHeader(): string {
  let out = '';
  out += pair(0, 'SECTION') + pair(2, 'HEADER');
  out += pair(9, '$ACADVER') + pair(1, 'AC1015');
  out += pair(9, '$INSUNITS') + pair(70, 4); // mm
  out += pair(0, 'ENDSEC');
  out += pair(0, 'SECTION') + pair(2, 'TABLES');
  out += pair(0, 'TABLE') + pair(2, 'LAYER') + pair(70, 4);
  const layers: Array<[string, number]> = [
    ['OUTLINE', 7],
    ['BEND', 1],
    ['CUT', 3],
    ['TEXT', 5],
  ];
  for (const [name, color] of layers) {
    out +=
      pair(0, 'LAYER') + pair(2, name) + pair(70, 0) + pair(62, color) + pair(6, 'CONTINUOUS');
  }
  out += pair(0, 'ENDTAB') + pair(0, 'ENDSEC');
  out += pair(0, 'SECTION') + pair(2, 'ENTITIES');
  return out;
}

export interface IrregularSegment {
  /** 1-based; segment S<i> runs from vertex V<i> to V<i+1> (wrapping). */
  index: number;
  from: OutlinePoint;
  to: OutlinePoint;
  lengthMm: number;
  /** Cumulative distance along the sidewall strip where this segment starts. */
  startMm: number;
  /** Interior angle at the end vertex (the bend that follows this segment). */
  endInteriorAngleDeg: number;
  outwardNormal: OutlinePoint;
}

export interface IrregularUnfoldLayout {
  /** Outer footprint: inner outline offset outward by the wall thickness (miter joins). */
  outer: OutlinePoint[];
  segments: IrregularSegment[];
  perimeterMm: number;
  bbox: { minX: number; maxX: number; minZ: number; maxZ: number; width: number; depth: number };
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

/** Exact miter offset: intersect neighbouring offset edge lines at each vertex. */
function offsetOutline(poly: OutlinePoint[], d: number): OutlinePoint[] {
  const count = poly.length;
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
    // Offset lines: (p + n1*d) + s*e1 and (p + n2*d) + u*e2.
    const e1 = { x: -sign * n1.z, z: sign * n1.x };
    const e2 = { x: -sign * n2.z, z: sign * n2.x };
    const a = { x: p.x + n1.x * d, z: p.z + n1.z * d };
    const b = { x: p.x + n2.x * d, z: p.z + n2.z * d };
    const denom = e1.x * e2.z - e1.z * e2.x;
    if (Math.abs(denom) < 1e-12) return b; // collinear vertex
    const s = ((b.x - a.x) * e2.z - (b.z - a.z) * e2.x) / denom;
    return { x: a.x + s * e1.x, z: a.z + s * e1.z };
  });
}

function interiorAngleDeg(poly: OutlinePoint[], i: number): number {
  const count = poly.length;
  const p = poly[i];
  const prev = poly[(i - 1 + count) % count];
  const next = poly[(i + 1) % count];
  const v1 = { x: prev.x - p.x, z: prev.z - p.z };
  const v2 = { x: next.x - p.x, z: next.z - p.z };
  const l1 = Math.hypot(v1.x, v1.z) || 1;
  const l2 = Math.hypot(v2.x, v2.z) || 1;
  const cos = Math.max(-1, Math.min(1, (v1.x * v2.x + v1.z * v2.z) / (l1 * l2)));
  const between = (Math.acos(cos) * 180) / Math.PI;
  const sign = signedArea2(poly) >= 0 ? 1 : -1;
  const turnCross = (p.x - prev.x) * (next.z - p.z) - (p.z - prev.z) * (next.x - p.x);
  return sign * turnCross < -1e-9 ? 360 - between : between;
}

/**
 * Geometry for the irregular-enclosure flat pattern: bottom/top plates follow
 * the outer outline, the sidewall is one strip whose length is the outer
 * perimeter, segmented per outline edge with a bend at every vertex
 * (reflex vertices bend the other way; their interior angle exceeds 180).
 */
export function irregularUnfoldLayout(
  outline: OutlinePoint[],
  wallT: number,
): IrregularUnfoldLayout {
  const outer = offsetOutline(outline, wallT);
  const sign = signedArea2(outer) >= 0 ? 1 : -1;
  const segments: IrregularSegment[] = [];
  let start = 0;
  for (let i = 0; i < outer.length; i++) {
    const from = outer[i];
    const to = outer[(i + 1) % outer.length];
    const lengthMm = Math.hypot(to.x - from.x, to.z - from.z);
    segments.push({
      index: i + 1,
      from,
      to,
      lengthMm,
      startMm: start,
      endInteriorAngleDeg: interiorAngleDeg(outer, (i + 1) % outer.length),
      outwardNormal: {
        x: (sign * (to.z - from.z)) / (lengthMm || 1),
        z: (-sign * (to.x - from.x)) / (lengthMm || 1),
      },
    });
    start += lengthMm;
  }
  const xs = outer.map((p) => p.x);
  const zs = outer.map((p) => p.z);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  return {
    outer,
    segments,
    perimeterMm: start,
    bbox: { minX, maxX, minZ, maxZ, width: maxX - minX, depth: maxZ - minZ },
  };
}

function polygonCentroid(poly: OutlinePoint[]): OutlinePoint {
  let a = 0;
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const cross = p.x * q.z - q.x * p.z;
    a += cross;
    cx += (p.x + q.x) * cross;
    cz += (p.z + q.z) * cross;
  }
  if (Math.abs(a) < 1e-9) return poly[0];
  return { x: cx / (3 * a), z: cz / (3 * a) };
}

/**
 * Irregular flat pattern (reference caliber, same bend deduction as the
 * rectangular cross): SIDEWALL strip at the bottom (one segment per outline
 * edge, BEND line + vertex interior angle at each junction, seam at V1),
 * BOTTOM and TOP plates above it following the outer outline, vertices and
 * segments labelled V<i>/S<i> on the bottom plate so strip and plate match up.
 * Bottom/top cutouts map by u=x, v=z. Side cutouts map onto the strip only
 * when a segment faces that side and contains the cutout centre; the rest are
 * counted in a WARNING note instead of being silently dropped or misplaced.
 */
function buildIrregularUnfoldDxf(
  dims: EnclosureDims,
  cutouts: EnclosureCutout[],
  opts: UnfoldOptions,
  outline: OutlinePoint[],
): string {
  const t = dims.wallT;
  const bendRadius = opts.bendRadiusMm ?? t;
  const k = opts.kFactor ?? 0.44;
  const allowance = (Math.PI / 2) * (bendRadius + k * t);
  const deduction = Math.max(0, 2 * t - allowance);
  const flap = dims.innerH + t - deduction;

  const layout = irregularUnfoldLayout(outline, t);
  const { outer, segments, perimeterMm, bbox } = layout;
  const gap = 30;
  const labelH = Math.max(6, Math.min(14, Math.min(bbox.width, bbox.depth) / 18));
  const smallH = labelH * 0.6;

  let out = dxfHeader();

  // Sidewall strip: x = distance around the perimeter, y = height.
  out += polyline('OUTLINE', [
    [0, 0],
    [perimeterMm, 0],
    [perimeterMm, flap],
    [0, flap],
  ]);
  for (const seg of segments) {
    if (seg.index < segments.length) {
      const x = seg.startMm + seg.lengthMm;
      out += line('BEND', x, 0, x, flap);
      out += text('TEXT', x, flap + smallH * 1.1, smallH, `V${seg.index + 1} ${Math.round(seg.endInteriorAngleDeg)}`);
    }
    if (seg.lengthMm >= 55) {
      out += text(
        'TEXT',
        seg.startMm + seg.lengthMm / 2,
        flap / 2,
        smallH,
        `S${seg.index} ${n(seg.lengthMm)}`,
      );
    }
  }
  out += text('TEXT', perimeterMm / 2, flap - labelH * 1.4, labelH, 'SIDEWALL');
  out += text('TEXT', 0, -smallH * 1.6, smallH, 'SEAM V1');
  out += text('TEXT', perimeterMm, -smallH * 1.6, smallH, 'SEAM V1');

  // Bottom and top plates stacked above the strip.
  const centroid = polygonCentroid(outer);
  const plates: Array<{ label: string; face: CutoutFace; yBase: number }> = [
    { label: 'BOTTOM', face: 'bottom', yBase: flap + gap },
    { label: 'TOP', face: 'top', yBase: flap + gap + bbox.depth + gap },
  ];
  for (const plate of plates) {
    const ox = -bbox.minX;
    const oy = plate.yBase - bbox.minZ;
    out += polyline(
      'OUTLINE',
      outer.map((p) => [p.x + ox, p.z + oy] as [number, number]),
    );
    out += text('TEXT', centroid.x + ox, centroid.z + oy, labelH, plate.label);
    for (const cut of cutouts.filter((c) => c.face === plate.face)) {
      out += cutoutAt(cut, cut.u + ox, plateV(cut) + oy, false);
    }
    if (plate.face === 'bottom') {
      // Match-up labels: vertices V<i> and segment midpoints S<i>, nudged inward.
      outer.forEach((p, i) => {
        const dx = centroid.x - p.x;
        const dz = centroid.z - p.z;
        const len = Math.hypot(dx, dz) || 1;
        out += text(
          'TEXT',
          p.x + ox + (dx / len) * labelH * 1.1,
          p.z + oy + (dz / len) * labelH * 1.1,
          smallH,
          `V${i + 1}`,
        );
      });
      for (const seg of segments) {
        const mx = (seg.from.x + seg.to.x) / 2;
        const mz = (seg.from.z + seg.to.z) / 2;
        out += text(
          'TEXT',
          mx + ox - seg.outwardNormal.x * labelH * 1.1,
          mz + oy - seg.outwardNormal.z * labelH * 1.1,
          smallH,
          `S${seg.index}`,
        );
      }
    }
  }

  // Side cutouts onto the strip where a segment unambiguously faces that side.
  const faceAxis: Partial<Record<CutoutFace, { normal: OutlinePoint; uAxis: OutlinePoint; point: (c: EnclosureCutout, seg: IrregularSegment) => OutlinePoint }>> = {
    front: { normal: { x: 0, z: 1 }, uAxis: { x: 1, z: 0 }, point: (c, seg) => ({ x: c.u, z: seg.from.z }) },
    back: { normal: { x: 0, z: -1 }, uAxis: { x: -1, z: 0 }, point: (c, seg) => ({ x: -c.u, z: seg.from.z }) },
    right: { normal: { x: 1, z: 0 }, uAxis: { x: 0, z: -1 }, point: (c, seg) => ({ x: seg.from.x, z: -c.u }) },
    left: { normal: { x: -1, z: 0 }, uAxis: { x: 0, z: 1 }, point: (c, seg) => ({ x: seg.from.x, z: c.u }) },
  };
  let unmapped = 0;
  for (const cut of cutouts) {
    if (cut.surfaceId === 'RISER') continue; // 落盖板参考图立面条
    // 面片口径开孔：surfaceId=S<n> 直接落到对应展开段（u 自段中心、沿 uAxis=-边向）
    if (cut.surfaceId && /^S\d+$/.test(cut.surfaceId)) {
      const seg = segments[Number(cut.surfaceId.slice(1)) - 1];
      if (seg) {
        const along = seg.lengthMm / 2 - cut.u;
        if (along >= 0 && along <= seg.lengthMm) {
          out += cutoutAt(cut, seg.startMm + along, flap / 2 + cut.v, true);
          continue;
        }
      }
      unmapped++;
      continue;
    }
    const face = faceAxis[cut.face];
    if (!face) continue; // bottom/top handled on the plates
    let placed = false;
    for (const seg of segments) {
      const dot = seg.outwardNormal.x * face.normal.x + seg.outwardNormal.z * face.normal.z;
      if (dot < 0.999) continue;
      // The named face is the bbox extreme on that side; a notch wall facing
      // the same way is not that face, so it must not capture the cutout.
      const extreme =
        cut.face === 'front'
          ? Math.abs(seg.from.z - bbox.maxZ) < 1e-6
          : cut.face === 'back'
            ? Math.abs(seg.from.z - bbox.minZ) < 1e-6
            : cut.face === 'right'
              ? Math.abs(seg.from.x - bbox.maxX) < 1e-6
              : Math.abs(seg.from.x - bbox.minX) < 1e-6;
      if (!extreme) continue;
      const pt = face.point(cut, seg);
      const dir = {
        x: (seg.to.x - seg.from.x) / (seg.lengthMm || 1),
        z: (seg.to.z - seg.from.z) / (seg.lengthMm || 1),
      };
      const along = (pt.x - seg.from.x) * dir.x + (pt.z - seg.from.z) * dir.z;
      if (along < 0 || along > seg.lengthMm) continue;
      const mirrorX = dir.x * face.uAxis.x + dir.z * face.uAxis.z < 0;
      out += cutoutAt(cut, seg.startMm + along, flap / 2 + cut.v, mirrorX);
      placed = true;
      break;
    }
    if (!placed) unmapped++;
  }

  const noteY = -labelH * 2.6;
  out += text(
    'TEXT',
    perimeterMm / 2,
    noteY,
    labelH * 0.8,
    `IRREGULAR UNFOLD perimeter ${n(perimeterMm)} sidewallH ${n(flap)} wall ${n(t)} bendR ${n(bendRadius)} K ${k}`,
  );
  out += text(
    'TEXT',
    perimeterMm / 2,
    noteY - labelH * 1.5,
    labelH * 0.8,
    '2-PIECE REFERENCE: BOTTOM/TOP PLATES + SIDEWALL STRIP, SEAM AT V1, VERIFY WELD/BEND TABLE BEFORE CUTTING',
  );
  if (unmapped > 0) {
    out += text(
      'TEXT',
      perimeterMm / 2,
      noteY - labelH * 3,
      labelH * 0.8,
      `WARNING SIDE CUTOUTS NOT MAPPED: ${unmapped} (NO MATCHING SEGMENT)`,
    );
  }


  out += pair(0, 'ENDSEC') + pair(0, 'EOF');
  return out;
}


/** Convex = every interior angle <= 180deg; only then can flaps fold up without interference. */
export function isConvexOutline(outline: OutlinePoint[]): boolean {
  if (!isSimplePolygon(outline)) return false;
  for (let i = 0; i < outline.length; i++) {
    if (interiorAngleDeg(outline, i) > 180.01) return false;
  }
  return true;
}

export type UnfoldMode = 'rect-cross' | 'one-piece' | 'two-piece';

/** Which flat-pattern caliber an outline gets: convex folds one-piece, concave must weld. */
export function unfoldMode(outline?: OutlinePoint[]): UnfoldMode {
  if (!outline || !isSimplePolygon(outline)) return 'rect-cross';
  return isConvexOutline(outline) ? 'one-piece' : 'two-piece';
}

/**
 * One-piece net unfold for a convex outline: BOTTOM plate in the middle,
 * one trapezoid flap per edge (fold up = sidewall), corner notches between
 * neighbouring flaps are cut away, TOP lid plate separate above. Side
 * cutouts map onto their flap; bottom/top cutouts onto their plates.
 */
function buildOnePieceUnfoldDxf(
  dims: EnclosureDims,
  cutouts: EnclosureCutout[],
  opts: UnfoldOptions,
  outline: OutlinePoint[],
): string {
  const t = dims.wallT;
  const bendRadius = opts.bendRadiusMm ?? t;
  const k = opts.kFactor ?? 0.44;
  const allowance = (Math.PI / 2) * (bendRadius + k * t);
  const deduction = Math.max(0, 2 * t - allowance);
  const flap = dims.innerH + t - deduction;

  const layout = irregularUnfoldLayout(outline, t);
  const { outer, segments, bbox } = layout;
  const labelH = Math.max(6, Math.min(14, Math.min(bbox.width, bbox.depth) / 18));
  const smallH = labelH * 0.6;
  // Shift so the whole net (bottom + flaps) sits in positive coordinates.
  const ox = -bbox.minX + flap;
  const oy = -bbox.minZ + flap;
  const P = (p: OutlinePoint): [number, number] => [p.x + ox, p.z + oy];

  let out = dxfHeader();

  // Net boundary: flap outer corners in order, notch triangles at vertices.
  const boundary: Array<[number, number]> = [];
  for (const seg of segments) {
    const nrm = seg.outwardNormal;
    boundary.push(P({ x: seg.from.x + nrm.x * flap, z: seg.from.z + nrm.z * flap }));
    boundary.push(P({ x: seg.to.x + nrm.x * flap, z: seg.to.z + nrm.z * flap }));
  }
  out += polyline('OUTLINE', boundary);

  // Bend lines = bottom plate edges; flap labels S<i>.
  const centroid = polygonCentroid(outer);
  for (const seg of segments) {
    const [x1, y1] = P(seg.from);
    const [x2, y2] = P(seg.to);
    out += line('BEND', x1, y1, x2, y2);
    if (seg.lengthMm >= 55) {
      const mx = (seg.from.x + seg.to.x) / 2 + seg.outwardNormal.x * (flap / 2);
      const mz = (seg.from.z + seg.to.z) / 2 + seg.outwardNormal.z * (flap / 2);
      const [tx, ty] = P({ x: mx, z: mz });
      out += text('TEXT', tx, ty, smallH, `S${seg.index} ${n(seg.lengthMm)}`);
    }
  }
  const [cx, cy] = P(centroid);
  out += text('TEXT', cx, cy, labelH, 'BOTTOM');

  // Lid plate above the net.
  const lidYBase = bbox.depth + flap * 2 + 30;
  out += polyline(
    'OUTLINE',
    outer.map((p) => [p.x - bbox.minX + flap, p.z - bbox.minZ + lidYBase] as [number, number]),
  );
  out += text('TEXT', centroid.x - bbox.minX + flap, centroid.z - bbox.minZ + lidYBase, labelH, 'TOP');

  // Cutouts: bottom/top on plates, sides on flaps (same face matching as two-piece).
  const faceAxis: Partial<Record<CutoutFace, { normal: OutlinePoint; uAxis: OutlinePoint; point: (c: EnclosureCutout, seg: IrregularSegment) => OutlinePoint }>> = {
    front: { normal: { x: 0, z: 1 }, uAxis: { x: 1, z: 0 }, point: (c, seg) => ({ x: c.u, z: seg.from.z }) },
    back: { normal: { x: 0, z: -1 }, uAxis: { x: -1, z: 0 }, point: (c, seg) => ({ x: -c.u, z: seg.from.z }) },
    right: { normal: { x: 1, z: 0 }, uAxis: { x: 0, z: -1 }, point: (c, seg) => ({ x: seg.from.x, z: -c.u }) },
    left: { normal: { x: -1, z: 0 }, uAxis: { x: 0, z: 1 }, point: (c, seg) => ({ x: seg.from.x, z: c.u }) },
  };
  let unmapped = 0;
  for (const cut of cutouts) {
    if (cut.surfaceId === 'RISER') continue; // 落盖板参考图立面条
    if (cut.face === 'bottom') {
      out += cutoutAt(cut, cut.u + ox, plateV(cut) + oy, false);
      continue;
    }
    if (cut.face === 'top') {
      out += cutoutAt(cut, cut.u - bbox.minX + flap, plateV(cut) - bbox.minZ + lidYBase, false);
      continue;
    }
    if (cut.surfaceId && /^S\d+$/.test(cut.surfaceId)) {
      const seg = segments[Number(cut.surfaceId.slice(1)) - 1];
      if (seg) {
        const along = seg.lengthMm / 2 - cut.u;
        if (along >= 0 && along <= seg.lengthMm) {
          const dir = {
            x: (seg.to.x - seg.from.x) / (seg.lengthMm || 1),
            z: (seg.to.z - seg.from.z) / (seg.lengthMm || 1),
          };
          const outDist = flap / 2 + cut.v;
          const fx = seg.from.x + dir.x * along + seg.outwardNormal.x * outDist;
          const fz = seg.from.z + dir.z * along + seg.outwardNormal.z * outDist;
          const [px2, py2] = P({ x: fx, z: fz });
          out += cutoutAt(cut, px2, py2, true);
          continue;
        }
      }
      unmapped++;
      continue;
    }
    const face = faceAxis[cut.face];
    if (!face) continue;
    let placed = false;
    for (const seg of segments) {
      const dot = seg.outwardNormal.x * face.normal.x + seg.outwardNormal.z * face.normal.z;
      if (dot < 0.999) continue;
      const extreme =
        cut.face === 'front'
          ? Math.abs(seg.from.z - bbox.maxZ) < 1e-6
          : cut.face === 'back'
            ? Math.abs(seg.from.z - bbox.minZ) < 1e-6
            : cut.face === 'right'
              ? Math.abs(seg.from.x - bbox.maxX) < 1e-6
              : Math.abs(seg.from.x - bbox.minX) < 1e-6;
      if (!extreme) continue;
      const pt = face.point(cut, seg);
      const dir = {
        x: (seg.to.x - seg.from.x) / (seg.lengthMm || 1),
        z: (seg.to.z - seg.from.z) / (seg.lengthMm || 1),
      };
      const along = (pt.x - seg.from.x) * dir.x + (pt.z - seg.from.z) * dir.z;
      if (along < 0 || along > seg.lengthMm) continue;
      // Flap-local point: along the edge, outward by centre height offset.
      const outDist = flap / 2 + cut.v;
      const fx = seg.from.x + dir.x * along + seg.outwardNormal.x * outDist;
      const fz = seg.from.z + dir.z * along + seg.outwardNormal.z * outDist;
      const mirrorX = dir.x * face.uAxis.x + dir.z * face.uAxis.z < 0;
      const [px2, py2] = P({ x: fx, z: fz });
      out += cutoutAt(cut, px2, py2, mirrorX);
      placed = true;
      break;
    }
    if (!placed) unmapped++;
  }

  const noteX = bbox.width / 2 + flap;
  out += text(
    'TEXT',
    noteX,
    -labelH * 1.6,
    labelH * 0.8,
    `ONE-PIECE NET UNFOLD flapH ${n(flap)} wall ${n(t)} bendR ${n(bendRadius)} K ${k}`,
  );
  out += text(
    'TEXT',
    noteX,
    -labelH * 3.1,
    labelH * 0.8,
    'CONVEX OUTLINE: FOLD FLAPS UP, CORNER NOTCHES CUT, VERIFY BEND TABLE BEFORE CUTTING',
  );
  if (unmapped > 0) {
    out += text('TEXT', noteX, -labelH * 4.6, labelH * 0.8, `WARNING SIDE CUTOUTS NOT MAPPED: ${unmapped}`);
  }
  out += pair(0, 'ENDSEC') + pair(0, 'EOF');
  return out;
}


/**
 * 盖板参考展开（阶梯盖/凸盖，参考口径）：盖面投影 + 分割线/凸包轮廓 +
 * 立面/围边展开条。顶面孔（TOP/TOP2/DOME）已按投影落在主图 TOP 板，
 * 立面孔（RISER）落在此条带。折弯扣除/焊接方式由钣金厂按折弯表复核，
 * 不是直接下料图——与主展开图同一参考口径声明。
 */
function lidReferenceEntities(
  dims: EnclosureDims,
  cutouts: EnclosureCutout[],
  opts: UnfoldOptions,
): string {
  const lid = normalizeLid(opts.lid);
  if (lid.type === 'flat') return '';
  const t = dims.wallT;
  const outer: OutlinePoint[] =
    opts.outline && isSimplePolygon(opts.outline)
      ? offsetOutlineMm(opts.outline, Math.max(2, t))
      : [
          { x: -dims.innerW / 2 - t, z: -dims.innerD / 2 - t },
          { x: dims.innerW / 2 + t, z: -dims.innerD / 2 - t },
          { x: dims.innerW / 2 + t, z: dims.innerD / 2 + t },
          { x: -dims.innerW / 2 - t, z: dims.innerD / 2 + t },
        ];
  const xs = outer.map((p) => p.x);
  const zs = outer.map((p) => p.z);
  const minX = Math.min(...xs);
  const minZ = Math.min(...zs);
  const ox = -minX;
  const oy = -1600 - minZ; // 放在主图下方独立区域
  const labelH = 12;
  let out = '';
  out += polyline('OUTLINE', outer.map((p) => [p.x + ox, p.z + oy] as [number, number]));
  const centroid = polygonCentroid(outer);
  if (lid.type === 'stepped') {
    const axis = lid.stepAxis ?? 'x';
    const split = lid.stepSplitMm ?? 0;
    const stepH = lid.stepHeightMm ?? 0;
    const span = stepRiserSpan(outer, axis, split);
    if (span) {
      const a: [number, number] =
        axis === 'x' ? [split + ox, span.min + oy] : [span.min + ox, split + oy];
      const b: [number, number] =
        axis === 'x' ? [split + ox, span.max + oy] : [span.max + ox, split + oy];
      out += line('BEND', a[0], a[1], b[0], b[1]);
      // 立面展开条：长 = 交段长，高 = |高度差|
      const stripW = span.max - span.min;
      const stripH = Math.abs(stepH);
      const sx = ox + minX;
      const sy = oy + minZ - stripH - 40;
      out += polyline('OUTLINE', [
        [sx, sy],
        [sx + stripW, sy],
        [sx + stripW, sy + stripH],
        [sx, sy + stripH],
      ]);
      out += text('TEXT', sx + stripW / 2, sy + stripH / 2, labelH * 0.8, `RISER ${n(stripW)} x ${n(stripH)}`);
      for (const cut of cutouts.filter((c) => c.surfaceId === 'RISER')) {
        out += cutoutAt(cut, sx + stripW / 2 + cut.u, sy + stripH / 2 + cut.v, false);
      }
    }
    out += text(
      'TEXT',
      centroid.x + ox,
      centroid.z + oy,
      labelH,
      `STEPPED LID axis ${axis.toUpperCase()} split ${n(split)} step ${n(stepH)}`,
    );
  } else {
    const rect = domeRect(lid)!;
    out += polyline('BEND', [
      [rect.xMin + ox, rect.zMin + oy],
      [rect.xMax + ox, rect.zMin + oy],
      [rect.xMax + ox, rect.zMax + oy],
      [rect.xMin + ox, rect.zMax + oy],
    ]);
    const stripW = 2 * (rect.xMax - rect.xMin + (rect.zMax - rect.zMin));
    const stripH = rect.heightMm;
    const sx = ox + minX;
    const sy = oy + minZ - stripH - 40;
    out += polyline('OUTLINE', [
      [sx, sy],
      [sx + stripW, sy],
      [sx + stripW, sy + stripH],
      [sx, sy + stripH],
    ]);
    // 围边四边折弯线
    let acc = sx;
    for (const segLen of [rect.xMax - rect.xMin, rect.zMax - rect.zMin, rect.xMax - rect.xMin]) {
      acc += segLen;
      out += line('BEND', acc, sy, acc, sy + stripH);
    }
    out += text('TEXT', sx + stripW / 2, sy + stripH / 2, labelH * 0.8, `DOME SKIRT ${n(stripW)} x ${n(stripH)}`);
    out += text(
      'TEXT',
      centroid.x + ox,
      centroid.z + oy,
      labelH,
      `DOME LID ${n(rect.xMax - rect.xMin)} x ${n(rect.zMax - rect.zMin)} h ${n(rect.heightMm)}`,
    );
  }
  out += text(
    'TEXT',
    centroid.x + ox,
    oy + minZ - 24,
    labelH * 0.8,
    'LID REFERENCE ONLY: TOP/TOP2/DOME HOLES ON MAIN TOP PLATE PROJECTION, VERIFY BEND/WELD BEFORE CUTTING',
  );
  return out;
}

export function buildUnfoldDxf(
  dims: EnclosureDims,
  cutouts: EnclosureCutout[] = [],
  opts: UnfoldOptions = {},
): string {
  const base = buildUnfoldDxfBase(dims, cutouts, opts);
  const lidEntities = lidReferenceEntities(dims, cutouts, opts);
  if (!lidEntities) return base;
  return base.replace(/0\nENDSEC\n0\nEOF\n?$/, '') + lidEntities + pair(0, 'ENDSEC') + pair(0, 'EOF');
}

function buildUnfoldDxfBase(
  dims: EnclosureDims,
  cutouts: EnclosureCutout[] = [],
  opts: UnfoldOptions = {},
): string {
  if (opts.outline && isSimplePolygon(opts.outline)) {
    return isConvexOutline(opts.outline)
      ? buildOnePieceUnfoldDxf(dims, cutouts, opts, opts.outline)
      : buildIrregularUnfoldDxf(dims, cutouts, opts, opts.outline);
  }
  const t = dims.wallT;
  const bendRadius = opts.bendRadiusMm ?? t;
  const k = opts.kFactor ?? 0.44;
  const allowance = (Math.PI / 2) * (bendRadius + k * t);
  const deduction = Math.max(0, 2 * t - allowance);
  const flap = dims.innerH + t - deduction;

  const W = dims.innerW + 2 * t; // outer width  (X)
  const D = dims.innerD + 2 * t; // outer depth  (Z)
  // Panels: bottom at origin, front below, back above, lid beyond back.
  const panels: Panel[] = [
    { face: 'bottom', label: 'BOTTOM', x: 0, y: 0, w: W, h: D },
    { face: 'front', label: 'FRONT', x: 0, y: -flap, w: W, h: flap },
    { face: 'back', label: 'BACK', x: 0, y: D, w: W, h: flap },
    { face: 'left', label: 'LEFT', x: -flap, y: 0, w: flap, h: D },
    { face: 'right', label: 'RIGHT', x: W, y: 0, w: flap, h: D },
    { face: 'top', label: 'TOP', x: 0, y: D + flap, w: W, h: D },
  ];
  const byFace = new Map(panels.map((p) => [p.face, p]));

  let out = dxfHeader();

  // Outer contour of the cross (counter-clockwise from front-left).
  const f = flap;
  out += polyline('OUTLINE', [
    [0, -f],
    [W, -f],
    [W, 0],
    [W + f, 0],
    [W + f, D],
    [W, D],
    [W, D + f + D],
    [0, D + f + D],
    [0, D],
    [-f, D],
    [-f, 0],
    [0, 0],
  ]);

  // Bend lines at every panel junction.
  out += line('BEND', 0, 0, W, 0); // bottom-front
  out += line('BEND', 0, D, W, D); // bottom-back
  out += line('BEND', 0, 0, 0, D); // bottom-left
  out += line('BEND', W, 0, W, D); // bottom-right
  out += line('BEND', 0, D + f, W, D + f); // back-top (lid)

  // Cutouts on their panels.
  for (const cut of cutouts) {
    if (cut.surfaceId === 'RISER') continue; // 落盖板参考图立面条
    const panel = byFace.get(cut.face);
    if (panel) out += cutoutEntities(cut, panel);
  }

  // Face labels + size note.
  const labelH = Math.max(6, Math.min(W, D) / 18);
  for (const p of panels) {
    out += text('TEXT', p.x + p.w / 2, p.y + p.h / 2, labelH, p.label);
  }
  out += text(
    'TEXT',
    W / 2,
    -f - labelH * 2,
    labelH * 0.8,
    `UNFOLD ${n(W + 2 * f)} x ${n(D + 2 * f + D)} mm  wall ${n(t)}  bendR ${n(bendRadius)}  K ${k}`,
  );

  if (opts.outline) {
    out += text(
      'TEXT',
      W / 2,
      -f - labelH * 3.8,
      labelH * 0.8,
      'WARNING OUTLINE INVALID: RECTANGULAR FALLBACK, DO NOT CUT',
    );
  }

  out += pair(0, 'ENDSEC') + pair(0, 'EOF');
  return out;
}
