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
import type { CutoutFace, EnclosureCutout, EnclosureDims } from '../types/pack';

export interface UnfoldOptions {
  bendRadiusMm?: number;
  kFactor?: number;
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
  const cx = panel.x + panel.w / 2 + cut.u;
  const cy = panel.y + panel.h / 2 + cut.v;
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
          cut.points.map((p) => [cx + p.x, cy + p.y] as [number, number]),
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

export function buildUnfoldDxf(
  dims: EnclosureDims,
  cutouts: EnclosureCutout[] = [],
  opts: UnfoldOptions = {},
): string {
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
      pair(0, 'LAYER') +
      pair(2, name) +
      pair(70, 0) +
      pair(62, color) +
      pair(6, 'CONTINUOUS');
  }
  out += pair(0, 'ENDTAB') + pair(0, 'ENDSEC');

  out += pair(0, 'SECTION') + pair(2, 'ENTITIES');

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

  out += pair(0, 'ENDSEC') + pair(0, 'EOF');
  return out;
}
