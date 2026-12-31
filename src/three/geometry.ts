import * as THREE from 'three';

/** Scene unit scale: 1 Three.js unit = 100 mm */
export const MM = 0.01;

/**
 * Create a centered rounded-rectangle 2D Shape (in X-Y plane, extruded along Z then rotated).
 */
export function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const w = Math.max(0.01, width);
  const h = Math.max(0.01, height);
  const r = Math.min(Math.max(0.001, radius), w * 0.45, h * 0.45);
  const hw = w / 2;
  const hh = h / 2;

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return shape;
}

export function createRoundedRectHole(width: number, height: number, radius: number): THREE.Path {
  const w = Math.max(0.005, width);
  const h = Math.max(0.005, height);
  const r = Math.min(Math.max(0.001, radius), w * 0.45, h * 0.45);
  const hw = w / 2;
  const hh = h / 2;

  const hole = new THREE.Path();
  hole.moveTo(-hw + r, -hh);
  hole.lineTo(hw - r, -hh);
  hole.quadraticCurveTo(hw, -hh, hw, -hh + r);
  hole.lineTo(hw, hh - r);
  hole.quadraticCurveTo(hw, hh, hw - r, hh);
  hole.lineTo(-hw + r, hh);
  hole.quadraticCurveTo(-hw, hh, -hw, hh - r);
  hole.lineTo(-hw, -hh + r);
  hole.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return hole;
}

/**
 * Create a perforated frame extrusion rotated so extrusion depth lies along +Y starting at y=0.
 */
export function createHollowFrameGeometry(
  outerW: number,
  outerD: number,
  innerW: number,
  innerD: number,
  height: number,
  outerRadius: number,
  innerRadius: number,
  bevelSize = 0.006,
  chamfered = false,
): THREE.BufferGeometry {
  let shape: THREE.Shape;
  let hole: THREE.Path;
  if (chamfered) {
    const hw = outerW / 2;
    const hh = outerD / 2;
    const c = Math.min(outerRadius * 1.45, hw * 0.25, hh * 0.25);
    shape = new THREE.Shape();
    shape.moveTo(-hw + c, -hh);
    shape.lineTo(hw - c, -hh);
    shape.lineTo(hw, -hh + c);
    shape.lineTo(hw, hh - c);
    shape.lineTo(hw - c, hh);
    shape.lineTo(-hw + c, hh);
    shape.lineTo(-hw, hh - c);
    shape.lineTo(-hw, -hh + c);
    shape.closePath();

    const ihw = innerW / 2;
    const ihh = innerD / 2;
    const ic = Math.min(Math.max(0.02, innerRadius * 1.25), ihw * 0.25, ihh * 0.25);
    hole = new THREE.Path();
    hole.moveTo(-ihw + ic, -ihh);
    hole.lineTo(ihw - ic, -ihh);
    hole.lineTo(ihw, -ihh + ic);
    hole.lineTo(ihw, ihh - ic);
    hole.lineTo(ihw - ic, ihh);
    hole.lineTo(-ihw + ic, ihh);
    hole.lineTo(-ihw, ihh - ic);
    hole.lineTo(-ihw, -ihh + ic);
    hole.closePath();
  } else {
    shape = createRoundedRectShape(outerW, outerD, outerRadius);
    hole = createRoundedRectHole(innerW, innerD, innerRadius);
  }
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.005, height),
    bevelEnabled: bevelSize > 0,
    bevelThickness: bevelSize,
    bevelSize: bevelSize * 0.7,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Solid beveled rounded or chamfered plate rotated so bottom sits at y=0.
 */
export function createBeveledPlateGeometry(
  width: number,
  depth: number,
  height: number,
  cornerRadius: number,
  bevelSize = 0.008,
  chamfered = false,
): THREE.BufferGeometry {
  let shape: THREE.Shape;
  if (chamfered) {
    const hw = width / 2;
    const hh = depth / 2;
    const c = Math.min(cornerRadius * 1.45, hw * 0.25, hh * 0.25);
    shape = new THREE.Shape();
    shape.moveTo(-hw + c, -hh);
    shape.lineTo(hw - c, -hh);
    shape.lineTo(hw, -hh + c);
    shape.lineTo(hw, hh - c);
    shape.lineTo(hw - c, hh);
    shape.lineTo(-hw + c, hh);
    shape.lineTo(-hw, hh - c);
    shape.lineTo(-hw, -hh + c);
    shape.closePath();
  } else {
    shape = createRoundedRectShape(width, depth, cornerRadius);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.004, height),
    bevelEnabled: bevelSize > 0,
    bevelThickness: bevelSize,
    bevelSize: bevelSize * 0.7,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Build a dynamic perforated cell-holder bracket with exact circular cutouts
 * matching every placed cell in the current layout (works for rectangular, hex,
 * and arbitrary dragged/copied cell positions!).
 */
/** 支架外形：异形轮廓内偏 margin（与箱体内壁留隙），无轮廓返回 null。 */
export function holderOutlinePoints(
  outline: Array<{ x: number; z: number }> | undefined,
  marginMm = 2,
): Array<{ x: number; z: number }> | null {
  if (!outline || outline.length < 3) return null;
  return offsetPolygonMm(outline, -Math.abs(marginMm));
}
export function pointInOutlineMm(
  pt: { x: number; z: number },
  outline: Array<{ x: number; z: number }>,
): boolean {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[i], b = outline[j];
    if ((a.z > pt.z) !== (b.z > pt.z) && pt.x < ((b.x - a.x) * (pt.z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}
export function createCellHolderGeometry(
  cells: Array<{ x: number; z: number }>,
  cellRadiusMm: number,
  thicknessMm: number,
  padMm = 5,
  outline?: Array<{ x: number; z: number }>,
): THREE.BufferGeometry | null {
  if (cells.length === 0) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const c of cells) {
    if (c.x < minX) minX = c.x;
    if (c.x > maxX) maxX = c.x;
    if (c.z < minZ) minZ = c.z;
    if (c.z > maxZ) maxZ = c.z;
  }

  const rHole = (cellRadiusMm + 0.35) * MM;
  const minXUnit = (minX - cellRadiusMm - padMm) * MM;
  const maxXUnit = (maxX + cellRadiusMm + padMm) * MM;
  const minZUnit = (minZ - cellRadiusMm - padMm) * MM;
  const maxZUnit = (maxZ + cellRadiusMm + padMm) * MM;
  const cx = (minXUnit + maxXUnit) / 2;
  const cz = (minZUnit + maxZUnit) / 2;
  const w = maxXUnit - minXUnit;
  const d = maxZUnit - minZUnit;

  // Important: when ExtrudeGeometry is rotated by -PI/2 around X, shape +Y maps to world -Z!
  const hw = w / 2;
  const hh = d / 2;
  const r = Math.min(0.08, Math.min(w, d) * 0.14, hw * 0.45, hh * 0.45);
  const sy = -cz;
  const holderPts = holderOutlinePoints(outline);
  if (holderPts) {
    const shape = outlineShape(holderPts);
    for (const c of cells) {
      if (!pointInOutlineMm(c, holderPts)) continue;
      const hole = new THREE.Path();
      hole.absarc(c.x * MM, -c.z * MM, rHole, 0, Math.PI * 2, true);
      shape.holes.push(hole);
    }
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: thicknessMm * MM, bevelEnabled: false, curveSegments: 16,
    });
    geo.rotateX(-Math.PI / 2);
    geo.computeVertexNormals();
    return geo;
  }
  const shape = new THREE.Shape();
  shape.moveTo(cx - hw + r, sy - hh);
  shape.lineTo(cx + hw - r, sy - hh);
  shape.quadraticCurveTo(cx + hw, sy - hh, cx + hw, sy - hh + r);
  shape.lineTo(cx + hw, sy + hh - r);
  shape.quadraticCurveTo(cx + hw, sy + hh, cx + hw - r, sy + hh);
  shape.lineTo(cx - hw + r, sy + hh);
  shape.quadraticCurveTo(cx - hw, sy + hh, cx - hw, sy + hh - r);
  shape.lineTo(cx - hw, sy - hh + r);
  shape.quadraticCurveTo(cx - hw, sy - hh, cx - hw + r, sy - hh);

  for (const c of cells) {
    const hole = new THREE.Path();
    hole.absarc(c.x * MM, -c.z * MM, rHole, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thicknessMm * MM,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 1,
    curveSegments: 16,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Create a smooth stamped busbar capsule strip spanning between two 2D points (in mm).
 * Lies flat on XZ with thickness along +Y starting at y=0.
 */
export function createBusbarCapsuleGeometry(
  x1Mm: number,
  z1Mm: number,
  x2Mm: number,
  z2Mm: number,
  widthMm: number,
  thicknessMm: number,
): THREE.BufferGeometry {
  const dx = (x2Mm - x1Mm) * MM;
  const dz = (z2Mm - z1Mm) * MM;
  const dist = Math.hypot(dx, dz);
  const hw = (widthMm * MM) / 2;

  const shape = new THREE.Shape();
  if (dist < 0.001) {
    shape.absarc(0, 0, hw, 0, Math.PI * 2, false);
  } else {
    shape.absarc(0, 0, hw, Math.PI / 2, (Math.PI * 3) / 2, false);
    shape.lineTo(dist, -hw);
    shape.absarc(dist, 0, hw, -Math.PI / 2, Math.PI / 2, false);
    shape.lineTo(0, hw);
  }

  const bevel = Math.min(0.0025, thicknessMm * MM * 0.3);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.004, thicknessMm * MM),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.8,
    bevelSegments: 1,
    curveSegments: 12,
  });
  geo.rotateX(-Math.PI / 2);
  // Rotate around Y to align from p1 to p2 (in XZ plane, +X rotates by atan2(-dz, dx) in right-handed coords)
  if (dist >= 0.001) {
    const angle = Math.atan2(-dz, dx);
    geo.rotateY(angle);
  }
  geo.translate(x1Mm * MM, 0, z1Mm * MM);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Create a realistic mounting flange bracket with bolt hole for the enclosure base.
 */
export function createMountingFlangeGeometry(widthUnit: number, depthUnit: number, thicknessUnit: number): THREE.BufferGeometry {
  const shape = createRoundedRectShape(widthUnit, depthUnit, Math.min(widthUnit, depthUnit) * 0.28);
  const boltHole = new THREE.Path();
  boltHole.absarc(0, 0, Math.min(widthUnit, depthUnit) * 0.2, 0, Math.PI * 2, true);
  shape.holes.push(boltHole);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thicknessUnit,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 1,
    curveSegments: 12,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Offset a simple polygon outward by d mm (miter, clamped). Points in mm. */
export function offsetPolygonMm(
  pts: Array<{ x: number; z: number }>,
  d: number,
): Array<{ x: number; z: number }> {
  const n = pts.length;
  if (n < 3 || d === 0) return pts.map((p) => ({ ...p }));
  // signed area to know winding; outward normal depends on it
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    area += a.x * b.z - b.x * a.z;
  }
  const sign = area >= 0 ? 1 : -1;
  return pts.map((p, i) => {
    const prev = pts[(i - 1 + n) % n];
    const next = pts[(i + 1) % n];
    const e1 = norm(p.x - prev.x, p.z - prev.z);
    const e2 = norm(next.x - p.x, next.z - p.z);
    // outward normals (rotate edge by -90deg * sign in x/z plane)
    const n1 = { x: e1.z * sign, z: -e1.x * sign };
    const n2 = { x: e2.z * sign, z: -e2.x * sign };
    let mx = n1.x + n2.x;
    let mz = n1.z + n2.z;
    const ml = Math.hypot(mx, mz) || 1;
    mx /= ml;
    mz /= ml;
    const cosHalf = Math.max(0.35, mx * n1.x + mz * n1.z);
    const len = Math.min(d / cosHalf, d * 3);
    return { x: p.x + mx * len, z: p.z + mz * len };
  });
  function norm(x: number, z: number) {
    const l = Math.hypot(x, z) || 1;
    return { x: x / l, z: z / l };
  }
}

function outlineShape(ptsMm: Array<{ x: number; z: number }>): THREE.Shape {
  const shape = new THREE.Shape();
  ptsMm.forEach((p, i) => {
    const sx = p.x * MM;
    const sy = -p.z * MM; // rotateX(-90deg) maps shape +y to world -z
    if (i === 0) shape.moveTo(sx, sy);
    else shape.lineTo(sx, sy);
  });
  shape.closePath();
  return shape;
}

/** Solid plate following a free-polygon outline (mm), bottom at y=0. */
export function createOutlinePlateGeometry(
  ptsMm: Array<{ x: number; z: number }>,
  height: number,
): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(outlineShape(ptsMm), {
    depth: Math.max(0.004, height),
    bevelEnabled: false,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Hollow wall frame: outer outline with inner outline hole, bottom at y=0. */
export function createOutlineFrameGeometry(
  outerMm: Array<{ x: number; z: number }>,
  innerMm: Array<{ x: number; z: number }>,
  height: number,
): THREE.BufferGeometry {
  const shape = outlineShape(outerMm);
  const hole = new THREE.Path();
  innerMm.forEach((p, i) => {
    const sx = p.x * MM;
    const sy = -p.z * MM;
    if (i === 0) hole.moveTo(sx, sy);
    else hole.lineTo(sx, sy);
  });
  hole.closePath();
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.005, height),
    bevelEnabled: false,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}
