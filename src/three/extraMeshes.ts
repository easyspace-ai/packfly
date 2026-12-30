import * as THREE from 'three';
import {
  CellInstance,
  CellSpec,
  EnclosureComponentInstance,
  EnclosureCutout,
  EnclosureDims,
  LidConfig,
  OutlinePoint,
} from '../types/pack';
import { validateCutoutsSurface } from '../utils/componentCutouts';
import { getCellFootprintMm } from '../utils/packMath';
import { deriveSurfaces, pointOnSurface } from '../utils/surfaces';
import { resolveCutoutSurface } from '../utils/componentCutouts';
import { MM } from './geometry';

/**
 * Builds composite PBR 3D geometry for non-cylindrical cell formats:
 * - prismatic: chamfered aluminum can with PET wrap film, dual M6 terminal bosses, safety vent
 * - blade: ultra-thin long aluminum blade with end terminals & laser-welded caps
 * - pouch: heat-sealed silver aluminum-plastic pouch with folded seams & top twin tabs
 */
export function buildNonCylindricalCellGroup(
  cell: CellInstance,
  spec: CellSpec,
  sleeveHex: string,
  pickTargetCollector: THREE.Mesh[],
  shared: {
    steelRim: THREE.Material;
    insulatorWhite: THREE.Material;
    brassMat: THREE.Material;
    termRed: THREE.Material;
    termBlue: THREE.Material;
  },
): THREE.Group {
  const g = new THREE.Group();
  const fp = getCellFootprintMm(spec);
  const w = fp.w * MM;
  const d = fp.d * MM;
  const h = spec.heightMm * MM;
  const isPosLeft = cell.polarity === 'pos_up';

  const bodyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(sleeveHex),
    roughness: spec.form === 'pouch' ? 0.34 : 0.42,
    metalness: spec.form === 'pouch' ? 0.72 : 0.14,
  });

  if (spec.form === 'prismatic') {
    // Blue/series PET wrapped aluminum can
    const canGeo = new THREE.BoxGeometry(w, h - 0.04, d);
    const can = new THREE.Mesh(canGeo, bodyMat);
    can.position.y = (h - 0.04) / 2;
    can.userData.cellId = cell.id;
    g.add(can);
    pickTargetCollector.push(can);

    // Machined brushed aluminum top lid plate
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w * 0.99, 0.045, d * 0.99), shared.steelRim);
    cap.position.y = h - 0.022;
    g.add(cap);

    // Center explosion-proof safety vent oval
    const vent = new THREE.Mesh(
      new THREE.BoxGeometry(Math.min(w * 0.24, 0.3), 0.012, Math.min(d * 0.22, 0.14)),
      shared.insulatorWhite,
    );
    vent.position.set(0, h + 0.004, 0);
    g.add(vent);

    // Dual M6 terminals with red (+) / blue (-) insulator collars
    const termOffset = w * 0.31;
    const bossGeo = new THREE.CylinderGeometry(Math.min(d * 0.18, 0.12), Math.min(d * 0.2, 0.13), 0.042, 16);
    const studGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.085, 12);
    [-1, 1].forEach((side) => {
      const isPos = side === -1 ? isPosLeft : !isPosLeft;
      const collar = new THREE.Mesh(
        new THREE.BoxGeometry(Math.min(d * 0.44, 0.28), 0.014, Math.min(d * 0.44, 0.28)),
        isPos ? shared.termRed : shared.termBlue,
      );
      collar.position.set(side * termOffset, h + 0.006, 0);
      const boss = new THREE.Mesh(bossGeo, shared.steelRim);
      boss.position.set(side * termOffset, h + 0.025, 0);
      const stud = new THREE.Mesh(studGeo, isPos ? shared.brassMat : shared.steelRim);
      stud.position.set(side * termOffset, h + 0.068, 0);
      g.add(collar, boss, stud);
    });
  } else if (spec.form === 'blade') {
    // Ultra-slim long blade body
    const body = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, h, d), bodyMat);
    body.position.y = h / 2;
    body.userData.cellId = cell.id;
    g.add(body);
    pickTargetCollector.push(body);

    // End aluminum caps & twin narrow tabs
    [-1, 1].forEach((side) => {
      const isPos = side === -1 ? isPosLeft : !isPosLeft;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.035, h * 0.98, d * 0.98), shared.steelRim);
      cap.position.set(side * (w / 2 - 0.02), h / 2, 0);
      const tab = new THREE.Mesh(
        new THREE.BoxGeometry(0.075, 0.04, d * 0.65),
        isPos ? shared.brassMat : shared.steelRim,
      );
      tab.position.set(side * (w / 2 - 0.03), h + 0.015, 0);
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.016, d * 0.8),
        isPos ? shared.termRed : shared.termBlue,
      );
      band.position.set(side * (w / 2 - 0.03), h + 0.004, 0);
      g.add(cap, tab, band);
    });
  } else {
    // Pouch laminated cell with crisp heat-sealed edge flanges & top foil tabs
    const core = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, h * 0.94, d * 0.88), bodyMat);
    core.position.y = h * 0.47;
    core.userData.cellId = cell.id;
    g.add(core);
    pickTargetCollector.push(core);

    const seamMat = new THREE.MeshStandardMaterial({ color: 0xc2ccd6, metalness: 0.62, roughness: 0.42 });
    const seamLeft = new THREE.Mesh(new THREE.BoxGeometry(w * 0.045, h * 0.94, d * 0.16), seamMat);
    seamLeft.position.set(-w * 0.48, h * 0.47, 0);
    const seamRight = new THREE.Mesh(new THREE.BoxGeometry(w * 0.045, h * 0.94, d * 0.16), seamMat);
    seamRight.position.set(w * 0.48, h * 0.47, 0);
    const seamTop = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, h * 0.04, d * 0.24), seamMat);
    seamTop.position.set(0, h * 0.955, 0);
    g.add(seamLeft, seamRight, seamTop);

    [-1, 1].forEach((side) => {
      const isPos = side === -1 ? isPosLeft : !isPosLeft;
      const tab = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(0.18, w * 0.16), 0.1, 0.016),
        isPos ? shared.brassMat : shared.steelRim,
      );
      tab.position.set(side * w * 0.26, h + 0.015, 0);
      const tape = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(0.2, w * 0.18), 0.03, 0.024),
        isPos ? shared.termRed : shared.termBlue,
      );
      tape.position.set(side * w * 0.26, h - 0.015, 0);
      g.add(tab, tape);
    });
  }

  return g;
}

/**
 * Generates crisp flat circular numeric stickers (1..N) matching the studio top-surface style:
 * near-black disc, subtle cool-silver rim, bold centered white digits.
 */
export function createNumberStickerTexture(num: number, _isPos: boolean): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.45, 0, Math.PI * 2);
  ctx.fillStyle = '#0a0f14';
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = 'rgba(195, 212, 232, 0.78)';
  ctx.stroke();

  const text = String(num);
  const fontSize = text.length >= 3 ? 42 : text.length === 2 ? 50 : 54;
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${fontSize}px "IBM Plex Mono", "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, size / 2, size / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates a crisp front-panel laser-etched / silkscreen logo texture for the enclosure.
 */
export function createEnclosureLogoTexture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 128);

  ctx.strokeStyle = 'rgba(23, 33, 43, 0.25)';
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 14, 492, 100);

  ctx.fillStyle = 'rgba(23, 33, 43, 0.78)';
  ctx.font = '700 46px "Plus Jakarta Sans", "Noto Sans SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.slice(0, 22), 256, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 开孔校验（面片口径，见 utils/componentCutouts）：越界/距边、孔-孔与
 * 孔-组件重叠。保留此入口兼容旧调用，outline/components 可选。
 */
export function validateCutouts(
  cutouts: EnclosureCutout[],
  enclosure: EnclosureDims,
  outline?: OutlinePoint[],
  components: EnclosureComponentInstance[] = [],
  lid?: LidConfig,
): EnclosureCutout[] {
  return validateCutoutsSurface(cutouts, enclosure, outline, components, lid);
}

/**
 * Renders 6-face sheet-metal cutout previews (rect, round-rect, circle, polygon)
 * highlighting conflict frames in crisp industrial red.
 */
export function buildCutoutsGroup(
  cutouts: EnclosureCutout[],
  enclosure: EnclosureDims,
  outline?: OutlinePoint[],
  lid?: LidConfig,
): THREE.Group {
  const surfaces = deriveSurfaces(enclosure, outline, lid);
  const group = new THREE.Group();
  const wall = Math.max(2, enclosure.wallT) * MM;
  const outW = enclosure.innerW * MM + wall * 2;
  const outD = enclosure.innerD * MM + wall * 2;
  const outH = enclosure.innerH * MM + wall;

  for (const c of cutouts) {
    const w = Math.max(0.06, c.widthMm * MM);
    const h = Math.max(0.06, c.heightMm * MM);
    const r = Math.min(w, h) * 0.25;

    let shape: THREE.Shape;
    if (c.shape === 'circle') {
      shape = new THREE.Shape();
      shape.absarc(0, 0, Math.min(w, h) / 2, 0, Math.PI * 2, false);
    } else if (c.shape === 'polygon' && c.points && c.points.length >= 3) {
      shape = new THREE.Shape();
      c.points.forEach((p, idx) => {
        if (idx === 0) shape.moveTo(p.x * MM, p.y * MM);
        else shape.lineTo(p.x * MM, p.y * MM);
      });
      shape.closePath();
    } else if (c.shape === 'round-rect') {
      shape = new THREE.Shape();
      const hw = w / 2;
      const hh = h / 2;
      const cr = Math.min(r, (c.cornerRadiusMm ?? 4) * MM);
      shape.moveTo(-hw + cr, -hh);
      shape.lineTo(hw - cr, -hh);
      shape.quadraticCurveTo(hw, -hh, hw, -hh + cr);
      shape.lineTo(hw, hh - cr);
      shape.quadraticCurveTo(hw, hh, hw - cr, hh);
      shape.lineTo(-hw + cr, hh);
      shape.quadraticCurveTo(-hw, hh, -hw, hh - cr);
      shape.lineTo(-hw, -hh + cr);
      shape.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
    } else {
      shape = new THREE.Shape();
      shape.moveTo(-w / 2, -h / 2);
      shape.lineTo(w / 2, -h / 2);
      shape.lineTo(w / 2, h / 2);
      shape.lineTo(-w / 2, h / 2);
      shape.closePath();
    }

    const plate = new THREE.Mesh(
      new THREE.ShapeGeometry(shape),
      new THREE.MeshBasicMaterial({
        color: c.conflict ? 0xdc2626 : 0x0f172a,
        transparent: true,
        opacity: c.conflict ? 0.55 : 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );

    const pts = shape.getPoints(28).map((p) => new THREE.Vector3(p.x, p.y, 0.004));
    const outline = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: c.conflict ? 0xff2b2b : 0xf59e0b }),
    );

    const cg = new THREE.Group();
    cg.add(plate, outline);

    if (c.surfaceId) {
      // 面片口径（组件自动孔/异形段手动孔）：按面片基摆位，贴外表面外 1.2mm。
      const surf = resolveCutoutSurface(c, surfaces);
      const p = pointOnSurface(surf, c.u, c.v, 1.2);
      cg.position.set(p.x * MM, p.y * MM, p.z * MM);
      const basis = new THREE.Matrix4().makeBasis(
        new THREE.Vector3(surf.uAxis.x, surf.uAxis.y, surf.uAxis.z),
        new THREE.Vector3(surf.vAxis.x, surf.vAxis.y, surf.vAxis.z),
        new THREE.Vector3(surf.normal.x, surf.normal.y, surf.normal.z),
      );
      cg.quaternion.setFromRotationMatrix(basis);
    } else {
      const u = c.u * MM;
      const v = c.v * MM;
      const midY = wall + enclosure.innerH * MM * 0.5;
      if (c.face === 'front') {
        cg.position.set(u, midY + v, outD / 2 + 0.012);
      } else if (c.face === 'back') {
        cg.position.set(-u, midY + v, -outD / 2 - 0.012);
        cg.rotation.y = Math.PI;
      } else if (c.face === 'right') {
        cg.position.set(outW / 2 + 0.012, midY + v, -u);
        cg.rotation.y = Math.PI / 2;
      } else if (c.face === 'left') {
        cg.position.set(-outW / 2 - 0.012, midY + v, u);
        cg.rotation.y = -Math.PI / 2;
      } else if (c.face === 'top') {
        cg.position.set(u, outH + 0.072, v);
        cg.rotation.x = -Math.PI / 2;
      } else {
        cg.position.set(u, -0.01, v);
        cg.rotation.x = Math.PI / 2;
      }
    }

    group.add(cg);
  }

  return group;
}
