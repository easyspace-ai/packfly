import * as THREE from 'three';
import {
  EnclosureComponentInstance,
  EnclosureDims,
  EnclosureFace,
  OutlinePoint,
  LabelInfo,
  PackStats,
} from '../types/pack';
import { getEffectiveSpec } from '../utils/enclosureComponents';
import {
  EnclosureSurface,
  deriveSurfaces,
  pointOnSurface,
  resolveComponentSurface,
  uvFromPoint,
} from '../utils/surfaces';
import { MM, createBeveledPlateGeometry } from './geometry';
import {
  getBraidTexture,
  getButtonIconTexture,
  getDialTexture,
  getKnurlBump,
  getLabelTexture,
} from './textures';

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
 * Computes world position and quaternion for a component on its surface
 * (sidewall segment / notch wall / lid). Local +Z points OUTWARD.
 */
export function getComponentWorldTransform(
  comp: EnclosureComponentInstance,
  enclosure: EnclosureDims,
  outline?: OutlinePoint[],
  lidExplodeOffset = 0,
  surfaces?: EnclosureSurface[],
): { pos: THREE.Vector3; quat: THREE.Quaternion; surface: EnclosureSurface } {
  const surf = resolveComponentSurface(comp, surfaces ?? deriveSurfaces(enclosure, outline));
  const p = pointOnSurface(surf, comp.u, comp.v, 0);
  const pos = new THREE.Vector3(p.x * MM, p.y * MM, p.z * MM);
  if (surf.kind === 'top') pos.y += lidExplodeOffset;
  const basis = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(surf.uAxis.x, surf.uAxis.y, surf.uAxis.z),
    new THREE.Vector3(surf.vAxis.x, surf.vAxis.y, surf.vAxis.z),
    new THREE.Vector3(surf.normal.x, surf.normal.y, surf.normal.z),
  );
  const quat = new THREE.Quaternion().setFromRotationMatrix(basis);
  quat.multiply(
    new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      (comp.rotDeg * Math.PI) / 180,
    ),
  );
  return { pos, quat, surface: surf };
}

/** World point (scene units) -> surface-local (u, v) in mm. */
export function worldToSurfaceUV(
  surf: EnclosureSurface,
  worldPt: THREE.Vector3,
): { u: number; v: number } {
  return uvFromPoint(surf, {
    x: worldPt.x / MM,
    y: worldPt.y / MM,
    z: worldPt.z / MM,
  });
}

/** @deprecated 旧五面口径保留兼容；新代码用 worldToSurfaceUV。 */
export function worldToFaceUV(
  face: EnclosureFace,
  worldPt: THREE.Vector3,
  enclosure: EnclosureDims,
): { u: number; v: number } {
  const surfaces = deriveSurfaces(enclosure);
  const surf = resolveComponentSurface({ face }, surfaces);
  return worldToSurfaceUV(surf, worldPt);
}

/**
 * Build a multi-part procedural 3D enclosure component group.
 * Local origin sits flush on the enclosure outer surface (z = 0):
 * - Outer hardware extends toward +Z
 * - Rear terminal/clearance body extends toward -Z (visible in xray/cutaway!)
 */
const sharedCompMats = {
  darkHousing: new THREE.MeshPhysicalMaterial({
    color: 0x202730, roughness: 0.42, metalness: 0.1, clearcoat: 0.5, clearcoatRoughness: 0.35,
  }),
  metal: new THREE.MeshStandardMaterial({ color: 0xd0d7e0, roughness: 0.28, metalness: 0.95 }),
  darkMetal: new THREE.MeshStandardMaterial({ color: 0x565d66, roughness: 0.38, metalness: 1 }),
  redPlastic: new THREE.MeshPhysicalMaterial({
    color: 0xc23530, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.25,
  }),
  orangePlastic: new THREE.MeshPhysicalMaterial({
    color: 0xe8641c, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.3,
  }),
  rubber: new THREE.MeshStandardMaterial({ color: 0x1b1e22, roughness: 0.88 }),
  brass: new THREE.MeshStandardMaterial({ color: 0xd1a954, roughness: 0.24, metalness: 0.95 }),
  copper: new THREE.MeshStandardMaterial({ color: 0xd98a4a, roughness: 0.3, metalness: 1 }),
  glass: new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.06, transparent: true, opacity: 0.14, envMapIntensity: 1.6,
  }),
  knurled: new THREE.MeshStandardMaterial({
    color: 0xb9bfc7, roughness: 0.34, metalness: 1, bumpMap: null, bumpScale: 0.6,
  }),
};
Object.values(sharedCompMats).forEach((m) => {
  m.userData.shared = true;
});
let knurlApplied = false;
function knurledMat(): THREE.MeshStandardMaterial {
  if (!knurlApplied) {
    sharedCompMats.knurled.bumpMap = getKnurlBump();
    sharedCompMats.knurled.needsUpdate = true;
    knurlApplied = true;
  }
  return sharedCompMats.knurled;
}

export function buildEnclosureComponentGroup(
  comp: EnclosureComponentInstance,
  screenTex: THREE.CanvasTexture | null,
  status: 'ok' | 'edge' | 'conflict',
  isSelected: boolean,
  stats?: PackStats,
  labelInfo?: LabelInfo,
): THREE.Group {
  const group = new THREE.Group();
  const spec = getEffectiveSpec(comp);
  const vParams = spec.variant?.params ?? {};
  const w = spec.widthMm * MM;
  const h = spec.heightMm * MM;
  const depthIn = spec.internalDepthMm * MM;

  const darkHousingMat = sharedCompMats.darkHousing;
  const metalMat = sharedCompMats.metal;
  const redPlasticMat = sharedCompMats.redPlastic;
  const brassMat = sharedCompMats.brass;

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
    bezel.position.z = 0;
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
    screen.position.z = 0.056;
    group.add(tagMesh(screen));
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.9, h * 0.82), sharedCompMats.glass);
    glass.position.z = 0.063;
    group.add(glass);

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
      r.position.set(rx, ry, 0.056);
      group.add(r);
    });
  } else if (comp.type === 'power_switch') {
    if (vParams.style === 'rocker') {
      const frameGeo = createBeveledPlateGeometry(w, h, 0.04, 0.025, 0.006);
      frameGeo.rotateX(Math.PI / 2);
      const frame = new THREE.Mesh(frameGeo, darkHousingMat);
      frame.position.z = 0;
      group.add(tagMesh(frame));
      const paddle = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, h * 0.66, 0.07), redPlasticMat);
      paddle.position.set(0, 0, 0.065);
      paddle.rotation.y = 0.16;
      group.add(tagMesh(paddle));
    } else {
      // Ø22 metal lamp-ring push button (variant: lamp color + icon)
      const lampColor = new THREE.Color(String(vParams.lamp ?? '#22c55e'));
      const nut = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.32, w * 0.32, 0.05, 6), sharedCompMats.darkMetal);
      nut.rotation.x = Math.PI / 2;
      nut.position.z = 0.025;
      group.add(tagMesh(nut));
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(w * 0.23, 0.013, 12, 40),
        new THREE.MeshStandardMaterial({
          color: 0x111111, emissive: lampColor, emissiveIntensity: 2.4, roughness: 0.4,
        }),
      );
      ring.position.z = 0.07;
      group.add(ring);
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(w * 0.21, w * 0.23, 0.045, 36),
        sharedCompMats.darkMetal,
      );
      cap.rotation.x = Math.PI / 2;
      cap.position.z = 0.06;
      group.add(tagMesh(cap));
      const face = new THREE.Mesh(
        new THREE.CircleGeometry(w * 0.2, 36),
        new THREE.MeshStandardMaterial({
          map: getButtonIconTexture(String(vParams.icon ?? '⏻')),
          roughness: 0.35, metalness: 0.4,
        }),
      );
      face.position.z = 0.084;
      group.add(face);
    }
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
    flange.position.z = 0;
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

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.41, w * 0.41, 0.095, 24), knurledMat());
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
    // Seat finish by variant: silver / black / chrome / 304
    const seat = String(vParams.seat ?? 'silver');
    const seatMat =
      seat === 'black'
        ? darkHousingMat
        : seat === 'chrome'
          ? new THREE.MeshStandardMaterial({ color: 0xe8edf2, roughness: 0.12, metalness: 1 })
          : seat === 'steel304'
            ? new THREE.MeshStandardMaterial({ color: 0xc4c9cf, roughness: 0.42, metalness: 0.95 })
            : metalMat;
    const tubeR = vParams.thick ? 0.066 : 0.055;
    // Recessed base plate + dual mounting brackets
    const basePlate = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, h * 0.9, 0.03), seatMat);
    basePlate.position.z = 0.015;
    group.add(tagMesh(basePlate));
    const bGeo = new THREE.BoxGeometry(0.18, h * 0.92, 0.055);
    const leftB = new THREE.Mesh(bGeo, seatMat);
    leftB.position.set(-w * 0.4, 0, 0.028);
    const rightB = new THREE.Mesh(bGeo, seatMat);
    rightB.position.set(w * 0.4, 0, 0.028);
    group.add(tagMesh(leftB), tagMesh(rightB));

    // Ergonomic tubular bent grip bar
    const lift = Math.max(0.12, spec.protrusionMm * MM);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-w * 0.4, 0, 0.05),
      new THREE.Vector3(-w * 0.36, 0, lift),
      new THREE.Vector3(w * 0.36, 0, lift),
      new THREE.Vector3(w * 0.4, 0, 0.05),
    ]);
    const barGeo = new THREE.TubeGeometry(curve, 18, tubeR, 12, false);
    const bar = new THREE.Mesh(barGeo, seatMat);
    group.add(tagMesh(bar));
    // Hinge barrels at both feet + rubber grip sleeve on the straight run
    [-w * 0.4, w * 0.4].forEach((hx) => {
      const hinge = new THREE.Mesh(
        new THREE.CylinderGeometry(0.062, 0.062, 0.16, 18),
        sharedCompMats.darkMetal,
      );
      hinge.rotation.z = Math.PI / 2;
      hinge.position.set(hx, 0, 0.055);
      group.add(tagMesh(hinge));
    });
    const gripCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-w * 0.22, 0, lift + 0.002),
      new THREE.Vector3(0, 0, lift + 0.006),
      new THREE.Vector3(w * 0.22, 0, lift + 0.002),
    ]);
    const grip = new THREE.Mesh(
      new THREE.TubeGeometry(gripCurve, 14, tubeR + 0.013, 14, false),
      sharedCompMats.rubber,
    );
    group.add(tagMesh(grip));
  } else if (comp.type === 'breather') {
    const hexBase = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.5, w * 0.5, 0.07, 6), darkHousingMat);
    hexBase.rotation.x = Math.PI / 2;
    hexBase.position.z = 0.035;
    group.add(tagMesh(hexBase));

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.36, w * 0.42, 0.045, 18), knurledMat());
    cap.rotation.x = Math.PI / 2;
    cap.position.z = 0.08;
    group.add(tagMesh(cap));
  } else if (comp.type === 'voltmeter') {
    const voltage = stats?.nominalVoltage ?? 72;
    const maxV = Math.max(30, Math.ceil((voltage * 1.25) / 10) * 10);
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.47, w * 0.5, 0.1, 44), metalMat);
    bezel.rotation.x = Math.PI / 2;
    bezel.position.z = 0.05;
    group.add(tagMesh(bezel));
    const face = new THREE.Mesh(
      new THREE.CircleGeometry(w * 0.425, 44),
      new THREE.MeshStandardMaterial({ map: getDialTexture(maxV), roughness: 0.6 }),
    );
    face.position.z = 0.102;
    group.add(tagMesh(face));
    const a = Math.PI * 0.75 + Math.min(1, voltage / maxV) * Math.PI * 1.5;
    const needle = new THREE.Mesh(
      new THREE.BoxGeometry(0.014, w * 0.34, 0.008),
      new THREE.MeshBasicMaterial({ color: 0xc0271e }),
    );
    needle.position.set(Math.cos(a) * w * 0.14, Math.sin(a) * w * 0.14, 0.11);
    needle.rotation.z = a - Math.PI / 2;
    group.add(needle);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.03, 20), darkHousingMat);
    hub.rotation.x = Math.PI / 2;
    hub.position.z = 0.11;
    group.add(hub);
    const glass = new THREE.Mesh(new THREE.CircleGeometry(w * 0.435, 44), sharedCompMats.glass);
    glass.position.z = 0.125;
    group.add(glass);
  } else if (comp.type === 'waterproof_gland') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.42, w * 0.46, 0.07, 6), darkHousingMat);
    base.rotation.x = Math.PI / 2;
    base.position.z = 0.035;
    group.add(tagMesh(base));
    const dome = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.26, w * 0.38, 0.13, 28), darkHousingMat);
    dome.rotation.x = Math.PI / 2;
    dome.position.z = 0.12;
    group.add(tagMesh(dome));
    const seal = new THREE.Mesh(new THREE.TorusGeometry(w * 0.23, 0.017, 10, 28), sharedCompMats.rubber);
    seal.position.z = 0.185;
    group.add(seal);
    // Braided cable drooping down the wall
    const braid = getBraidTexture('#7a140e', '#c0271e');
    const cableCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0.18),
      new THREE.Vector3(0.02, -0.14, 0.4),
      new THREE.Vector3(0.1, -0.42, 0.52),
      new THREE.Vector3(0.22, -0.62, 0.46),
    ]);
    const cable = new THREE.Mesh(
      new THREE.TubeGeometry(cableCurve, 32, 0.042, 12, false),
      new THREE.MeshStandardMaterial({ map: braid, roughness: 0.72, bumpMap: braid, bumpScale: 0.5 }),
    );
    group.add(tagMesh(cable));
  } else if (comp.type === 'hv_connector') {
    const flangeGeo = createBeveledPlateGeometry(w, h, 0.04, 0.05, 0.006);
    flangeGeo.rotateX(Math.PI / 2);
    const flange = new THREE.Mesh(flangeGeo, darkHousingMat);
    flange.position.z = 0;
    group.add(tagMesh(flange));
    const bodyGeo = createBeveledPlateGeometry(w * 0.78, h * 0.78, 0.15, 0.05, 0.008);
    bodyGeo.rotateX(Math.PI / 2);
    const body = new THREE.Mesh(bodyGeo, sharedCompMats.orangePlastic);
    body.position.z = 0.045;
    group.add(tagMesh(body));
    [-0.13, 0.13].forEach((dx, i) => {
      const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.1, 28), darkHousingMat);
      sock.rotation.x = Math.PI / 2;
      sock.position.set(dx, 0, 0.19);
      group.add(tagMesh(sock));
      const pin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.045, 0.06, 18),
        i ? sharedCompMats.copper : metalMat,
      );
      pin.rotation.x = Math.PI / 2;
      pin.position.set(dx, 0, 0.225);
      group.add(pin);
      const mark = new THREE.Mesh(
        new THREE.PlaneGeometry(0.09, 0.09),
        new THREE.MeshBasicMaterial({ map: getButtonIconTexture(i ? '−' : '+') }),
      );
      mark.position.set(dx, 0.2, 0.206);
      group.add(mark);
    });
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sy]) => {
      const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 14), metalMat);
      screw.rotation.x = Math.PI / 2;
      screw.position.set(sx * w * 0.42, sy * h * 0.42, 0.05);
      group.add(screw);
    });
  } else if (comp.type === 'label') {
    const series = stats?.seriesCount ?? 0;
    const parallel = Math.max(1, Math.round(stats?.avgParallel ?? 1));
    const tex = getLabelTexture({
      model: series > 0 ? `${series}S${parallel}P` : '—',
      spec: stats ? `${stats.nominalVoltage.toFixed(0)}V · ${stats.capacityAh.toFixed(0)}Ah` : '—',
      energy: stats ? `${Math.round(stats.energyKwh * 1000)}Wh` : '—',
      date: labelInfo?.productionDate?.trim() || new Date().toISOString().slice(0, 10),
      code: labelInfo?.code,
      manufacturer: labelInfo?.manufacturer,
    });
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshPhysicalMaterial({
        map: tex, roughness: 0.38, clearcoat: 0.55, clearcoatRoughness: 0.3,
        polygonOffset: true, polygonOffsetFactor: -2,
      }),
    );
    plate.position.z = 0.006;
    plate.receiveShadow = true;
    group.add(tagMesh(plate));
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
