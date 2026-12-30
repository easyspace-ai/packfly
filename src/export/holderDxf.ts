/**
 * Cell holder plate hole-pattern DXF (one plate; upper/lower share it).
 *
 * Plate outline = enclosure inner footprint. Holes at cell centers:
 * cylindrical cells get round holes (diameter + 0.5 mm clearance),
 * prismatic/blade/pouch get rectangular holes (footprint + 0.5 mm).
 * Multi-layer packs dedupe identical x/z positions.
 * Layers: CUT (plate outline) / HOLE (cell holes) / TEXT.
 * Origin at plate lower-left; cell coords offset by innerW/2, innerD/2.
 */
import type { CellInstance, CellSpec, EnclosureDims, HolderConfig } from '../types/pack';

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

export function buildHolderDxf(
  cells: CellInstance[],
  spec: CellSpec,
  enclosure: EnclosureDims,
  holder?: HolderConfig,
  outline?: Array<{ x: number; z: number }>,
): string {
  const wall = holder?.wallMm ?? 1.2;
  const height = holder?.heightMm ?? 12;
  const material = holder?.material ?? 'pc-abs';
  const clearance = 0.5;
  const fpW = spec.form === 'cylindrical' ? spec.diameterMm : (spec.widthMm ?? spec.diameterMm);
  const fpD = spec.form === 'cylindrical' ? spec.diameterMm : (spec.depthMm ?? spec.diameterMm);

  const seen = new Set<string>();
  const positions = cells.filter((c) => {
    const key = `${Math.round(c.x * 10)}:${Math.round(c.z * 10)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  let out = '';
  out += pair(0, 'SECTION') + pair(2, 'HEADER');
  out += pair(9, '$ACADVER') + pair(1, 'AC1015');
  out += pair(9, '$INSUNITS') + pair(70, 4);
  out += pair(0, 'ENDSEC');
  out += pair(0, 'SECTION') + pair(2, 'TABLES');
  out += pair(0, 'TABLE') + pair(2, 'LAYER') + pair(70, 3);
  for (const [name, color] of [['CUT', 3], ['HOLE', 1], ['TEXT', 5]] as Array<[string, number]>) {
    out += pair(0, 'LAYER') + pair(2, name) + pair(70, 0) + pair(62, color) + pair(6, 'CONTINUOUS');
  }
  out += pair(0, 'ENDTAB') + pair(0, 'ENDSEC');
  out += pair(0, 'SECTION') + pair(2, 'ENTITIES');

  out += polyline(
    'CUT',
    outline && outline.length >= 3
      ? outline.map((p) => [p.x + enclosure.innerW / 2, p.z + enclosure.innerD / 2] as [number, number])
      : [
          [0, 0],
          [enclosure.innerW, 0],
          [enclosure.innerW, enclosure.innerD],
          [0, enclosure.innerD],
        ],
  );

  for (const c of positions) {
    const cx = c.x + enclosure.innerW / 2;
    const cy = c.z + enclosure.innerD / 2;
    if (spec.form === 'cylindrical') {
      out += circle('HOLE', cx, cy, (spec.diameterMm + clearance) / 2);
    } else {
      const w = fpW + clearance;
      const d = fpD + clearance;
      out += polyline('HOLE', [
        [cx - w / 2, cy - d / 2],
        [cx + w / 2, cy - d / 2],
        [cx + w / 2, cy + d / 2],
        [cx - w / 2, cy + d / 2],
      ]);
    }
  }

  out += text(
    'TEXT',
    enclosure.innerW / 2,
    enclosure.innerD + 12,
    6,
    `HOLDER ${n(enclosure.innerW)}x${n(enclosure.innerD)} holes ${positions.length} wall ${n(wall)} h ${n(height)} ${material}`,
  );
  out += pair(0, 'ENDSEC') + pair(0, 'EOF');
  return out;
}
