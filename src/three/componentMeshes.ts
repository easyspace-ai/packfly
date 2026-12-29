import * as THREE from 'three';
import {
  EnclosureComponentInstance,
  EnclosureDims,
  EnclosureFace,
  PackStats,
} from '../types/pack';
import { COMPONENT_SPECS } from '../utils/enclosureComponents';
import { MM, createBeveledPlateGeometry } from './geometry';

/**
 * Generates a crisp live LCD/OLED State-of-Charge display CanvasTexture showing
 * real pack voltage, capacity, and battery percentage bars.
 */
export function createSocScreenTexture(stats: PackStats): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  // Deep matte dark LCD backing
  ctx.fillStyle = '#0d1822';
  ctx.fillRect(0, 0, 256, 128);

  // Subtle recessed border
  ctx.strokeStyle = '#1f3649';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 120);

  // Top voltage readout
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 40px "IBM Plex Mono", monospace';
  ctx.textBaseline = 'top';
  ctx.fillText(`${stats.nominalVoltage.toFixed(1)}V`, 16, 16);

  // SOC percentage on top right
  ctx.fillStyle = '#34d399';
  ctx.font = 'bold 28px "IBM Plex Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText('88%', 240, 22);

  // Battery gauge bar (8 crisp segments)
  ctx.textAlign = 'left';
  ctx.strokeStyle = '#4f6d85';
  ctx.lineWidth = 3;
  ctx.strokeRect(16, 72, 134, 34);
  ctx.fillStyle = '#4f6d85';
  ctx.fillRect(150, 82, 7, 14);
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i < 7 ? '#34d399' : '#1b3140';
    ctx.fillRect(22 + i * 16, 78, 12, 22);
  }

  // Right bottom capacity readout
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 18px "IBM Plex Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`${stats.capacityAh.toFixed(0)}Ah`, 240, 74);
  ctx.fillStyle = '#7ea0b9';
  ctx.font = '500 14px "IBM Plex Mono", monospace';
  ctx.fillText(`${stats.energyKwh.toFixed(2)} kWh`, 240, 96);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Computes world position and rotation Euler for a component mounted on any enclosure face.
 * Local component +Z points OUTWARD from the mounting face; -Z protrudes INSIDE the enclosure.
 */
export function getComponentWorldTransform(
  comp: EnclosureComponentInstance,
  enclosure: EnclosureDims,
  lidExplodeOffset = 0,
): { pos: THREE.Vector3; quat: THREE.Quaternion } {
  const wall = Math.max(2, enclosure.wallT) * MM;
  const outW = enclosure.innerW * MM + wall * 2;
  const outD = enclosure.innerD * MM + wall * 2;
  const inH = enclosure.innerH * MM;
  const centerY = wall + inH * 0.5;
  const u = comp.u * MM;
  const v = comp.v * MM;
  const rotRad = (comp.rotDeg * Math.PI) / 180;

  const baseQuat = new THREE.Quaternion();
  const spinQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rotRad);
  const pos = new THREE.Vector3();

  switch (comp.face) {
    case 'front':
      pos.set(u, centerY + v, outD / 2);
      baseQuat.setFromEuler(new THREE.Euler(0, 0, 0));
      break;
    case 'back':
      pos.set(-u, centerY + v, -outD / 2);
      baseQuat.setFromEuler(new THREE.Euler(0, Math.PI, 0));
      break;
    case 'right':
      pos.set(outW / 2, centerY + v, -u);
      baseQuat.setFromEuler(new THREE.Euler(0, Math.PI / 2, 0));
      break;
    case 'left':
      pos.set(-outW / 2, centerY + v, u);
      baseQuat.setFromEuler(new THREE.Euler(0, -Math.PI / 2, 0));
      break;
    case 'top':
      pos.set(u, wall + inH + 0.065 + lidExplodeOffset, -v);
      baseQuat.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
      break;
  }

  baseQuat.multiply(spinQuat);
  return { pos, quat: baseQuat };
}

/**
 * Helper: convert a world-space point on a given enclosure face back to local (u, v) in mm.
 */
export function worldToFaceUV(
  face: EnclosureFace,
  worldPt: THREE.Vector3,
  enclosure: EnclosureDims,
): { u: number; v: number } {
  const wall = Math.max(2, enclosure.wallT) * MM;
  const centerY = wall + enclosure.innerH * MM * 0.5;
  switch (face) {
    case 'front':
      return { u: worldPt.x / MM, v: (worldPt.y - centerY) / MM };
    case 'back':
      return { u: -worldPt.x / MM, v: (worldPt.y - centerY) / MM };
    case 'right':
      return { u: -worldPt.z / MM, v: (worldPt.y - centerY) / MM };
    case 'left':
      return { u: worldPt.z / MM, v: (worldPt.y - centerY) / MM };
    case 'top':
      return { u: worldPt.x / MM, v: -worldPt.z / MM };
  }
}

/**
 * Build a multi-part procedural 3D enclosure component group.
 * Local origin sits flush on the enclosure outer surface (z = 0):
 * - Outer hardware extends toward +Z
 * - Rear terminal/clearance body extends toward -Z (visible in xray/cutaway!)
 */
export function buildEnclosureComponentGroup(
  comp: EnclosureComponentInstance,
  screenTex: THREE.CanvasTexture | null,
  status: 'ok' | 'edge' | 'conflict',
  isSelected: boolean,
): THREE.Group {
  const group = new THREE.Group();
  const spec = COMPONENT_SPECS[comp.type];
  const w = spec.widthMm * MM;
  const h = spec.heightMm * MM;
  const depthIn = spec.internalDepthMm * MM;

  const darkHousingMat = new THREE.MeshStandardMaterial({
    color: 0x202730,
    roughness: 0.52,
    metalness: 0.14,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xd0d7e0,
    roughness: 0.25,
    metalness: 0.9,
  });
  const redPlasticMat = new THREE.MeshStandardMaterial({
    color: 0xc23530,
    roughness: 0.36,
    metalness: 0.06,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd1a954,
    roughness: 0.24,
    metalness: 0.9,
  });

  // Tag every raycastable mesh with component id
  const tagMesh = (mesh: THREE.Mesh) => {
    mesh.userData.componentId = comp.id;
    return mesh;
  };

  // Rear internal clearance box (shows actual depth protrusion behind wall in X-Ray / Cutaway!)
  const rearMat = new THREE.MeshStandardMaterial({
    color: status === 'conflict' ? 0xdc2626 : 0x3b4859,
    roughness: 0.65,
    metalness: 0.15,
    transparent: true,
    opacity: status === 'conflict' ? 0.68 : 0.42,
  });
  const rearBody = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.78, h * 0.76, depthIn),
    rearMat,
  );
  rearBody.position.z = -depthIn / 2;
  group.add(tagMesh(rearBody));

  if (comp.type === 'soc_display') {
    const bezelGeo = createBeveledPlateGeometry(w, h, 0.045, 0.035, 0.008);
    bezelGeo.rotateX(Math.PI / 2);
    const bezel = new THREE.Mesh(bezelGeo, darkHousingMat);
    bezel.position.z = 0.045;
    group.add(tagMesh(bezel));

    const screenMat = new THREE.MeshStandardMaterial({
      map: screenTex,
      emissive: new THREE.Color(0x132b3d),
      emissiveIntensity: 0.55,
      emissiveMap: screenTex ?? undefined,
      roughness: 0.15,
      metalness: 0.05,
    });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.84, h * 0.74), screenMat);
    screen.position.z = 0.054;
    group.add(tagMesh(screen));

    // Tiny corner mounting rivets
    const rivetGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.012, 8);
    rivetGeo.rotateX(Math.PI / 2);
    [
      [-w * 0.44, -h * 0.39],
      [w * 0.44, -h * 0.39],
      [-w * 0.44, h * 0.39],
      [w * 0.44, h * 0.39],
    ].forEach(([rx, ry]) => {
      const r = new THREE.Mesh(rivetGeo, metalMat);
      r.position.set(rx, ry, 0.052);
      group.add(r);
    });
  } else if (comp.type === 'power_switch') {
    const frameGeo = createBeveledPlateGeometry(w, h, 0.04, 0.025, 0.006);
    frameGeo.rotateX(Math.PI / 2);
    const frame = new THREE.Mesh(frameGeo, darkHousingMat);
    frame.position.z = 0.04;
    group.add(tagMesh(frame));

    const paddle = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, h * 0.66, 0.07), redPlasticMat);
    paddle.position.set(0, 0, 0.065);
    paddle.rotation.y = 0.16;
    group.add(tagMesh(paddle));
  } else if (comp.type === 'estop_switch') {
    // Yellow industrial collar plate
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(w * 0.48, w * 0.5, 0.032, 24),
      new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.42, metalness: 0.08 }),
    );
    plate.rotation.x = Math.PI / 2;
    plate.position.z = 0.016;
    group.add(tagMesh(plate));

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.2, w * 0.22, 0.14, 18), darkHousingMat);
    stem.rotation.x = Math.PI / 2;
    stem.position.z = 0.09;
    group.add(tagMesh(stem));

    const mushroom = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.38, w * 0.34, 0.12, 24), redPlasticMat);
    mushroom.rotation.x = Math.PI / 2;
    mushroom.position.z = 0.19;
    group.add(tagMesh(mushroom));
  } else if (comp.type === 'anderson') {
    // Metallic mounting flange
    const flangeGeo = createBeveledPlateGeometry(w, h, 0.03, 0.025, 0.005);
    flangeGeo.rotateX(Math.PI / 2);
    const flange = new THREE.Mesh(flangeGeo, darkHousingMat);
    flange.position.z = 0.03;
    group.add(tagMesh(flange));

    // Signature red Anderson SB50 polycarbonate shroud
    const body = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, h * 0.68, 0.13), redPlasticMat);
    body.position.z = 0.085;
    group.add(tagMesh(body));

    // Recessed twin cavity + silver power contacts
    const cavity = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.56, h * 0.44, 0.04),
      new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.8 }),
    );
    cavity.position.z = 0.135;
    group.add(cavity);

    const bladeGeo = new THREE.BoxGeometry(0.055, 0.09, 0.04);
    const b1 = new THREE.Mesh(bladeGeo, metalMat);
    b1.position.set(-0.08, 0, 0.145);
    const b2 = new THREE.Mesh(bladeGeo, metalMat);
    b2.position.set(0.08, 0, 0.145);
    group.add(b1, b2);
  } else if (comp.type === 'charge_port') {
    // Threaded circular bezel + rubber dust ring
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.48, w * 0.5, 0.055, 24), metalMat);
    bezel.rotation.x = Math.PI / 2;
    bezel.position.z = 0.028;
    group.add(tagMesh(bezel));

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.41, w * 0.41, 0.095, 24), darkHousingMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.z = 0.075;
    group.add(tagMesh(collar));

    const bore = new THREE.Mesh(
      new THREE.CylinderGeometry(w * 0.3, w * 0.3, 0.03, 20),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 }),
    );
    bore.rotation.x = Math.PI / 2;
    bore.position.z = 0.115;
    group.add(bore);

    // 3 brass pins
    const pinGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.04, 10);
    pinGeo.rotateX(Math.PI / 2);
    [
      [-0.045, -0.025],
      [0.045, -0.025],
      [0, 0.04],
    ].forEach(([px, py]) => {
      const p = new THREE.Mesh(pinGeo, brassMat);
      p.position.set(px, py, 0.125);
      group.add(p);
    });
  } else if (comp.type === 'handle') {
    // Dual reinforced mounting brackets
    const bGeo = new THREE.BoxGeometry(0.18, h * 0.92, 0.055);
    const leftB = new THREE.Mesh(bGeo, darkHousingMat);
    leftB.position.set(-w * 0.4, 0, 0.028);
    const rightB = new THREE.Mesh(bGeo, darkHousingMat);
    rightB.position.set(w * 0.4, 0, 0.028);
    group.add(tagMesh(leftB), tagMesh(rightB));

    // Ergonomic tubular bent grip bar
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-w * 0.4, 0, 0.05),
      new THREE.Vector3(-w * 0.36, 0, 0.19),
      new THREE.Vector3(w * 0.36, 0, 0.19),
      new THREE.Vector3(w * 0.4, 0, 0.05),
    ]);
    const barGeo = new THREE.TubeGeometry(curve, 18, 0.055, 12, false);
    const bar = new THREE.Mesh(barGeo, metalMat);
    group.add(tagMesh(bar));
  } else if (comp.type === 'breather') {
    const hexBase = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.5, w * 0.5, 0.07, 6), darkHousingMat);
    hexBase.rotation.x = Math.PI / 2;
    hexBase.position.z = 0.035;
    group.add(tagMesh(hexBase));

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.36, w * 0.42, 0.045, 18), metalMat);
    cap.rotation.x = Math.PI / 2;
    cap.position.z = 0.08;
    group.add(tagMesh(cap));
  }

  // Subtle selection / validation outline frame sitting just above mounting surface
  if (isSelected || status === 'conflict' || status === 'edge') {
    const pad = 0.04;
    const framePts = [
      new THREE.Vector3(-(w / 2 + pad), -(h / 2 + pad), 0.012),
      new THREE.Vector3(w / 2 + pad, -(h / 2 + pad), 0.012),
      new THREE.Vector3(w / 2 + pad, h / 2 + pad, 0.012),
      new THREE.Vector3(-(w / 2 + pad), h / 2 + pad, 0.012),
    ];
    const loopGeo = new THREE.BufferGeometry().setFromPoints(framePts);
    const color =
      status === 'conflict' ? 0xdc2626 : status === 'edge' ? 0xd97706 : 0x2563eb;
    const lineMat = new THREE.LineBasicMaterial({ color });
    group.add(new THREE.LineLoop(loopGeo, lineMat));
  }

  return group;
}

/**
 * Create a chamfered octagonal 2D Shape (great for rugged forklift/ESS battery cases).
 */
export function createChamferedRectShape(width: number, height: number, chamfer: number): THREE.Shape {
  const hw = width / 2;
  const hh = height / 2;
  const c = Math.min(chamfer, hw * 0.35, hh * 0.35);
  const s = new THREE.Shape();
  s.moveTo(-hw + c, -hh);
  s.lineTo(hw - c, -hh);
  s.lineTo(hw, -hh + c);
  s.lineTo(hw, hh - c);
  s.lineTo(hw - c, hh);
  s.lineTo(-hw + c, hh);
  s.lineTo(-hw, hh - c);
  s.lineTo(-hw, -hh + c);
  s.closePath();
  return s;
}

export function createChamferedRectHole(width: number, height: number, chamfer: number): THREE.Path {
  const hw = width / 2;
  const hh = height / 2;
  const c = Math.min(chamfer, hw * 0.35, hh * 0.35);
  const p = new THREE.Path();
  p.moveTo(-hw + c, -hh);
  p.lineTo(hw - c, -hh);
  p.lineTo(hw, -hh + c);
  p.lineTo(hw, hh - c);
  p.lineTo(hw - c, hh);
  p.lineTo(-hw + c, hh);
  p.lineTo(-hw, hh - c);
  p.lineTo(-hw, -hh + c);
  p.closePath();
  return p;
}
