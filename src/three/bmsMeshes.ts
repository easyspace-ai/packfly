import * as THREE from 'three';
import { CellInstance, CellSpec, EnclosureDims } from '../types/pack';
import { MM } from './geometry';

const HARNESS_COLORS = [
  0x2c3540, // B- reference
  0xd9483b,
  0xe67e22,
  0xeab308,
  0x22a06b,
  0x0ea5e9,
  0x4f46e5,
  0x9333ea,
  0xdb2777,
];

/**
 * Builds a realistic composite Smart BMS board (dark solder mask PCB, extruded
 * aluminum cooling fins, MOSFET array, power pads, JST balance connector),
 * plus auto-routed B0..Bn voltage sampling wires fanning to every series group
 * and two NTC temperature probes mounted on interior center cells.
 */
import { getLayerStepMm } from '../utils/packMath';
import { bmsModelTitle, getBmsModel } from '../data/bmsLibrary';

export function buildBmsAndHarnessGroup(
  cells: CellInstance[],
  spec: CellSpec,
  enclosure: EnclosureDims,
  bmsModelId?: string,
): THREE.Group {
  const model = getBmsModel(bmsModelId);
  const root = new THREE.Group();
  if (cells.length === 0) return root;

  const maxLayer = cells.reduce((m, c) => Math.max(m, c.layerIndex ?? 0), 0);
  const topCells = cells.filter((c) => (c.layerIndex ?? 0) === maxLayer);
  const activeCells = topCells.length > 0 ? topCells : cells;
  const stackOffsetY = maxLayer * getLayerStepMm(spec) * MM;
  const cellTopY = stackOffsetY + spec.heightMm * MM + 0.065;
  const groups = new Map<number, CellInstance[]>();
  for (const c of activeCells) {
    const arr = groups.get(c.seriesGroup) ?? [];
    arr.push(c);
    groups.set(c.seriesGroup, arr);
  }
  const gids = Array.from(groups.keys()).sort((a, b) => a - b);

  // Position BMS cleanly on top front edge (above the pack busbars, below lid).
  // 选了型号时按型号真实外形尺寸成形（装不下由 DFM 报警，3D 不偷偷缩小）。
  const bmsW = model ? model.dimsMm.l * MM : Math.min(enclosure.innerW * MM * 0.56, 1.48);
  const bmsD = model ? model.dimsMm.w * MM : 0.58;
  const bmsX = 0;
  const bmsZ = Math.min(enclosure.innerD * MM * 0.32, 0.96);
  const bmsY = cellTopY + 0.075;

  const bmsGroup = new THREE.Group();
  bmsGroup.position.set(bmsX, bmsY, bmsZ);

  // FR4 insulation carrier plate under BMS
  const padMesh = new THREE.Mesh(
    new THREE.BoxGeometry(bmsW + 0.08, 0.014, bmsD + 0.08),
    new THREE.MeshStandardMaterial({ color: 0xc9a24b, roughness: 0.6, metalness: 0.05 }),
  );
  padMesh.position.y = -0.012;
  bmsGroup.add(padMesh);

  // Matte dark green/slate BMS PCB
  const pcbMat = new THREE.MeshStandardMaterial({
    color: 0x164234,
    roughness: 0.42,
    metalness: 0.12,
  });
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(bmsW, 0.022, bmsD), pcbMat);
  bmsGroup.add(pcb);

  // 型号丝印（选型后板面印品牌/型号/电流，与选型卡片对应）
  if (model) {
    const silk = document.createElement('canvas');
    silk.width = 512; silk.height = 160;
    const g = silk.getContext('2d')!;
    g.fillStyle = '#164234'; g.fillRect(0, 0, 512, 160);
    g.fillStyle = '#e8f5ee'; g.font = 'bold 52px sans-serif';
    g.fillText(bmsModelTitle(model), 24, 64);
    g.font = '36px sans-serif'; g.fillStyle = '#a7d7bc';
    g.fillText(`${model.seriesMin}-${model.seriesMax}S · ${model.currentA}A · ${model.portType === 'common' ? '同口' : '分口'}`, 24, 122);
    const silkTex = new THREE.CanvasTexture(silk);
    silkTex.colorSpace = THREE.SRGBColorSpace;
    const silkMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(bmsW * 0.52, bmsW * 0.52 * (160 / 512)),
      new THREE.MeshStandardMaterial({ map: silkTex, roughness: 0.5 }),
    );
    silkMesh.rotation.x = -Math.PI / 2;
    silkMesh.position.set(bmsW * 0.2, 0.013, bmsD * 0.18);
    bmsGroup.add(silkMesh);
  }
  // 蓝牙模块（小板 + 天线区）/ 通讯口（CAN/485 插座）
  if (model?.bluetooth) {
    const bt = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.016, 0.11),
      new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45 }),
    );
    bt.position.set(-bmsW * 0.42, 0.02, bmsD * 0.32);
    bmsGroup.add(bt);
  }
  if (model?.comm) {
    const port = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.05, 0.07),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.5 }),
    );
    port.position.set(bmsW * 0.44, 0.036, bmsD * 0.3);
    bmsGroup.add(port);
  }

  // Brushed blue-gray aluminum heatsink block with machined fins
  const hsMat = new THREE.MeshStandardMaterial({
    color: 0x5c738a,
    metalness: 0.85,
    roughness: 0.28,
  });
  const hsW = bmsW * 0.62;
  const hsD = bmsD * 0.72;
  const hsBase = new THREE.Mesh(new THREE.BoxGeometry(hsW, 0.032, hsD), hsMat);
  hsBase.position.set(-bmsW * 0.12, 0.027, 0.02);
  bmsGroup.add(hsBase);

  const finCount = model ? Math.max(4, Math.min(12, Math.round(model.currentA / 35))) : 6;
  const finGeo = new THREE.BoxGeometry(hsW - 0.04, 0.038, 0.022);
  for (let i = 0; i < finCount; i++) {
    const f = new THREE.Mesh(finGeo, hsMat);
    const fz = -hsD * 0.36 + (i / (finCount - 1)) * hsD * 0.72;
    f.position.set(-bmsW * 0.12, 0.056, 0.02 + fz);
    bmsGroup.add(f);
  }

  // MOSFET / Controller IC chips on right side of PCB
  const chipMat = new THREE.MeshStandardMaterial({ color: 0x1f242c, roughness: 0.55, metalness: 0.2 });
  for (let i = 0; i < 3; i++) {
    const ic = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.018, 0.1), chipMat);
    ic.position.set(bmsW * 0.31, 0.02, -0.14 + i * 0.14);
    bmsGroup.add(ic);
  }

  // White JST balance sampling header facing back (-Z) toward cell array
  const headerMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.55, metalness: 0.0 });
  const headerW = Math.min(bmsW * 0.72, 0.9);
  const header = new THREE.Mesh(new THREE.BoxGeometry(headerW, 0.04, 0.064), headerMat);
  header.position.set(0, 0.031, -bmsD / 2 + 0.045);
  bmsGroup.add(header);

  // Brass B- / P- high-current screw terminals on front edge
  const lugMat = new THREE.MeshStandardMaterial({ color: 0xd4a950, metalness: 0.92, roughness: 0.22 });
  [-0.14, 0.14].forEach((ox) => {
    const lug = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.046, 14), lugMat);
    lug.position.set(bmsW * 0.28 + ox * 0.6, 0.034, bmsD / 2 - 0.07);
    bmsGroup.add(lug);
  });

  root.add(bmsGroup);

  // Auto-routed B0..Bn insulated voltage sampling wires from JST header to each series group!
  gids.forEach((gid, idx) => {
    const list = groups.get(gid)!;
    // Tap nearest cell to BMS center-back for clean routing
    const targetCell = list.reduce((best, c) =>
      Math.hypot(c.x * MM - bmsX, c.z * MM - (bmsZ - bmsD / 2)) <
      Math.hypot(best.x * MM - bmsX, best.z * MM - (bmsZ - bmsD / 2))
        ? c
        : best,
    );

    const startX = bmsX - headerW * 0.44 + (gids.length === 1 ? 0 : (idx / (gids.length - 1)) * headerW * 0.88);
    const startZ = bmsZ - bmsD / 2 + 0.015;
    const endX = targetCell.x * MM;
    const endZ = targetCell.z * MM;

    const midZ = startZ + (endZ - startZ) * 0.48;
    const archY = bmsY + 0.04 + (idx % 2) * 0.02;

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(startX, bmsY + 0.036, startZ),
      new THREE.Vector3(startX, archY, startZ - 0.12),
      new THREE.Vector3(endX, cellTopY + 0.05, midZ),
      new THREE.Vector3(endX, cellTopY + 0.008, endZ),
    ]);

    const wireGeo = new THREE.TubeGeometry(curve, 16, 0.009, 6, false);
    const wireMat = new THREE.MeshStandardMaterial({
      color: HARNESS_COLORS[idx % HARNESS_COLORS.length],
      roughness: 0.58,
      metalness: 0.05,
    });
    root.add(new THREE.Mesh(wireGeo, wireMat));

    // Tiny ring crimp terminal lug sitting on busbar tap point
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.008, 12), lugMat);
    ring.position.set(endX, cellTopY + 0.008, endZ);
    root.add(ring);
  });

  // Two NTC temperature sensor probes placed near center-most hottest cells
  if (cells.length >= 4) {
    const ntcSorted = [...cells].sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
    const picks = [ntcSorted[0], ntcSorted[Math.min(ntcSorted.length - 1, Math.floor(cells.length / 4))]];
    const ntcMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.45, metalness: 0.1 });
    const ntcWireMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65 });

    picks.forEach((cell, i) => {
      const px = cell.x * MM;
      const pz = cell.z * MM;
      const probe = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 12), ntcMat);
      probe.position.set(px + 0.05, cellTopY + 0.025, pz + 0.04);
      root.add(probe);

      const lead = new THREE.CatmullRomCurve3([
        new THREE.Vector3(bmsX - 0.12 + i * 0.24, bmsY + 0.025, bmsZ - bmsD / 2 + 0.02),
        new THREE.Vector3((px + bmsX) * 0.5, bmsY + 0.08, (pz + bmsZ) * 0.5),
        new THREE.Vector3(px + 0.05, cellTopY + 0.025, pz + 0.04),
      ]);
      root.add(new THREE.Mesh(new THREE.TubeGeometry(lead, 14, 0.007, 6, false), ntcWireMat));
    });
  }

  return root;
}
