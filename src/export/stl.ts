/**
 * ASCII STL generation for primitive solids. Units: mm, Y-up
 * (matches the Three.js scene convention used in PackFly).
 * Pure functions, no dependencies.
 */

type Vec3 = [number, number, number];

function fmt(n: number): string {
  // Avoid "-0.000000" and keep fixed precision for stable diffs.
  const v = Math.abs(n) < 0.0000005 ? 0 : n;
  return v.toFixed(6);
}

function facet(a: Vec3, b: Vec3, c: Vec3): string {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vy = c[1] - a[1];
  const vz = c[2] - a[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len;
  ny /= len;
  nz /= len;
  const v = (p: Vec3) => `      vertex ${fmt(p[0])} ${fmt(p[1])} ${fmt(p[2])}`;
  return [
    `  facet normal ${fmt(nx)} ${fmt(ny)} ${fmt(nz)}`,
    '    outer loop',
    v(a),
    v(b),
    v(c),
    '    endloop',
    '  endfacet',
  ].join('\n');
}

function quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3): string[] {
  return [facet(a, b, c), facet(a, c, d)];
}

function solid(name: string, facets: string[]): string {
  const safe = name.replace(/[^\w.-]+/g, '_') || 'part';
  return [`solid ${safe}`, ...facets, `endsolid ${safe}`, ''].join('\n');
}

/** Axis-aligned box centered at (cx, cy, cz) with size w (X) × h (Y) × d (Z). 12 facets. */
export function boxStl(
  name: string,
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  d: number,
): string {
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const y0 = cy - h / 2;
  const y1 = cy + h / 2;
  const z0 = cz - d / 2;
  const z1 = cz + d / 2;
  const facets = [
    // +X
    ...quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]),
    // -X
    ...quad([x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]),
    // +Y (top)
    ...quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]),
    // -Y (bottom)
    ...quad([x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]),
    // +Z
    ...quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]),
    // -Z
    ...quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]),
  ];
  return solid(name, facets);
}

/**
 * Vertical (Y-axis) cylinder centered at (cx, cy, cz), radius r, height h.
 * Facet count = 4 * seg (side 2*seg + top fan seg + bottom fan seg).
 */
export function cylinderStl(
  name: string,
  cx: number,
  cy: number,
  cz: number,
  r: number,
  h: number,
  seg = 32,
): string {
  const segments = Math.max(3, Math.floor(seg));
  const y0 = cy - h / 2;
  const y1 = cy + h / 2;
  const ring = (i: number, y: number): Vec3 => {
    const t = (i / segments) * Math.PI * 2;
    return [cx + r * Math.cos(t), y, cz + r * Math.sin(t)];
  };
  const facets: string[] = [];
  for (let i = 0; i < segments; i++) {
    const b0 = ring(i, y0);
    const b1 = ring(i + 1, y0);
    const t0 = ring(i, y1);
    const t1 = ring(i + 1, y1);
    facets.push(...quad(b0, t0, t1, b1)); // side, outward
    facets.push(facet([cx, y1, cz], t1, t0)); // top cap, +Y
    facets.push(facet([cx, y0, cz], b0, b1)); // bottom cap, -Y
  }
  return solid(name, facets);
}
