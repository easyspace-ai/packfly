/**
 * Busbar flat-pattern (laser-cut nesting) DXF.
 *
 * Each BusbarSegment is unfolded to a straight rectangular strip:
 * length = polyline length of segment points + end margins,
 * width  = cell diameter * 0.58 (same derivation as the 3D busbar).
 * Weld points are mapped onto the strip by arc length along the polyline.
 * Strips are shelf-packed (rows, no overlap) for direct laser cutting.
 * Layers: CUT (strip outline) / WELD (weld dimple circles) / TEXT.
 *
 * Note: bent/formed busbars need bend allowance added by the fabricator;
 * this is the flat blank for straight collector/bridge strips.
 */
import type { BusbarSegment, CellSpec } from '../types/pack';

function n(v: number): string {
  return (Math.abs(v) < 0.0005 ? 0 : v).toFixed(3);
}
function pair(code: number, value: string | number): string {
  return `${code}\n${value}\n`;
}
function polyline(layer: string, pts: Array<[number, number]>): string {
  let s = pair(0, 'LWPOLYLINE') + pair(8, layer) + pair(90, pts.length) + pair(70, 1);
  for (const [x, y] of pts) s += pair(10, n(x)) + pair(20, n(y));
  return s;
}
function circle(layer: string, cx: number, cy: number, r: number): string {
  return pair(0, 'CIRCLE') + pair(8, layer) + pair(10, n(cx)) + pair(20, n(cy)) + pair(30, '0.000') + pair(40, n(r));
}
function text(layer: string, x: number, y: number, height: number, value: string): string {
  return (
    pair(0, 'TEXT') + pair(8, layer) + pair(10, n(x)) + pair(20, n(y)) + pair(30, '0.000') +
    pair(40, n(height)) + pair(1, value) + pair(72, 1) + pair(11, n(x)) + pair(21, n(y)) + pair(31, '0.000')
  );
}

interface Strip {
  seg: BusbarSegment;
  length: number;
  width: number;
  /** weld offsets along strip length (mm from strip start) */
  weldOffsets: number[];
}

function arcLength(points: Array<{ x: number; z: number }>): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  }
  return total;
}

/** Arc-length position of the projection of p onto the polyline. */
function projectArc(points: Array<{ x: number; z: number }>, p: { x: number; z: number }): number {
  let best = 0;
  let bestDist = Infinity;
  let acc = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len2 = dx * dx + dz * dz;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2));
    const qx = a.x + dx * t;
    const qz = a.z + dz * t;
    const dist = Math.hypot(p.x - qx, p.z - qz);
    if (dist < bestDist) {
      bestDist = dist;
      best = acc + Math.sqrt(len2) * t;
    }
    acc += Math.sqrt(len2);
  }
  return best;
}

export function buildBusbarFlatDxf(
  segments: BusbarSegment[],
  spec: CellSpec,
  thicknessMm: number,
  materialLabel = '汇流排',
): string {
  const width = Math.round(spec.diameterMm * 0.58 * 10) / 10;
  const endMargin = Math.max(4, width / 2);
  const strips: Strip[] = segments
    .filter((s) => s.points.length >= 1)
    .map((seg) => {
      const pathLen = arcLength(seg.points);
      return {
        seg,
        length: Math.round((pathLen + endMargin * 2) * 10) / 10,
        width,
        weldOffsets: seg.weldPoints.map((p) => endMargin + projectArc(seg.points, p)),
      };
    })
    .sort((a, b) => b.length - a.length);

  const shelfWidth = 600;
  const gap = 6;
  let out = '';
  out += pair(0, 'SECTION') + pair(2, 'HEADER');
  out += pair(9, '$ACADVER') + pair(1, 'AC1015');
  out += pair(9, '$INSUNITS') + pair(70, 4);
  out += pair(0, 'ENDSEC');
  out += pair(0, 'SECTION') + pair(2, 'TABLES');
  out += pair(0, 'TABLE') + pair(2, 'LAYER') + pair(70, 3);
  for (const [name, color] of [['CUT', 3], ['WELD', 1], ['TEXT', 5]] as Array<[string, number]>) {
    out += pair(0, 'LAYER') + pair(2, name) + pair(70, 0) + pair(62, color) + pair(6, 'CONTINUOUS');
  }
  out += pair(0, 'ENDTAB') + pair(0, 'ENDSEC');
  out += pair(0, 'SECTION') + pair(2, 'ENTITIES');

  let x = 0;
  let y = 0;
  let shelfH = 0;
  for (const strip of strips) {
    if (x > 0 && x + strip.length > shelfWidth) {
      x = 0;
      y += shelfH + gap;
      shelfH = 0;
    }
    out += polyline('CUT', [
      [x, y],
      [x + strip.length, y],
      [x + strip.length, y + strip.width],
      [x, y + strip.width],
    ]);
    for (const off of strip.weldOffsets) {
      out += circle('WELD', x + off, y + strip.width / 2, 2);
    }
    out += text(
      'TEXT',
      x + strip.length / 2,
      y + strip.width + 2,
      4,
      `${strip.seg.id} ${strip.seg.kind} ${materialLabel} t${thicknessMm} ${n(strip.length)}x${n(strip.width)}`,
    );
    x += strip.length + gap;
    shelfH = Math.max(shelfH, strip.width + 8);
  }
  out += text('TEXT', shelfWidth / 2, y + shelfH + 10, 6, `BUSBAR FLAT ${materialLabel} t${thicknessMm}mm ${strips.length} pcs`);
  out += pair(0, 'ENDSEC') + pair(0, 'EOF');
  return out;
}
