import * as THREE from 'three';

export interface ProceduralTextureSet {
  brushedBump: THREE.CanvasTexture;
  studioGrid: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  posCapTex: THREE.CanvasTexture;
  negCapTex: THREE.CanvasTexture;
  epoxyTex: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  // 1. Subtle brushed metal bump/roughness map (linear data space)
  const brushed = makeCanvas(256, 256);
  brushed.ctx.fillStyle = '#808080';
  brushed.ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const shade = 112 + Math.floor(Math.sin(y * 0.7) * 8 + (Math.random() - 0.5) * 26);
    brushed.ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    brushed.ctx.fillRect(0, y, 256, 1);
  }
  const brushedBump = new THREE.CanvasTexture(brushed.canvas);
  brushedBump.wrapS = THREE.RepeatWrapping;
  brushedBump.wrapT = THREE.RepeatWrapping;
  brushedBump.repeat.set(2, 2);
  brushedBump.anisotropy = maxAnisotropy;

  // 2. Refined architectural drafting floor grid (cool light slate, zero moiré)
  const grid = makeCanvas(512, 512);
  grid.ctx.clearRect(0, 0, 512, 512);
  // Subtle minor subdivisions (10mm if tiled at 100mm)
  grid.ctx.strokeStyle = 'rgba(71, 88, 108, 0.08)';
  grid.ctx.lineWidth = 1;
  for (let i = 0; i <= 10; i++) {
    const p = (i / 10) * 512;
    grid.ctx.beginPath();
    grid.ctx.moveTo(p, 0);
    grid.ctx.lineTo(p, 512);
    grid.ctx.stroke();

    grid.ctx.beginPath();
    grid.ctx.moveTo(0, p);
    grid.ctx.lineTo(512, p);
    grid.ctx.stroke();
  }
  // Crisp major border (100mm)
  grid.ctx.strokeStyle = 'rgba(54, 71, 90, 0.22)';
  grid.ctx.lineWidth = 2;
  grid.ctx.strokeRect(1, 1, 510, 510);

  // Corner tick cross
  grid.ctx.strokeStyle = 'rgba(40, 56, 74, 0.36)';
  grid.ctx.lineWidth = 2.5;
  grid.ctx.beginPath();
  grid.ctx.moveTo(0, 0);
  grid.ctx.lineTo(14, 0);
  grid.ctx.moveTo(0, 0);
  grid.ctx.lineTo(0, 14);
  grid.ctx.stroke();

  const studioGrid = new THREE.CanvasTexture(grid.canvas);
  studioGrid.colorSpace = THREE.SRGBColorSpace;
  studioGrid.wrapS = THREE.RepeatWrapping;
  studioGrid.wrapT = THREE.RepeatWrapping;
  studioGrid.repeat.set(24, 24);
  studioGrid.anisotropy = maxAnisotropy;

  // 3. Soft radial contact shadow decal directly beneath the battery enclosure
  const shadow = makeCanvas(256, 256);
  const grad = shadow.ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
  grad.addColorStop(0, 'rgba(20, 30, 44, 0.36)');
  grad.addColorStop(0.55, 'rgba(20, 30, 44, 0.14)');
  grad.addColorStop(1, 'rgba(20, 30, 44, 0.0)');
  shadow.ctx.fillStyle = grad;
  shadow.ctx.fillRect(0, 0, 256, 256);
  const contactShadow = new THREE.CanvasTexture(shadow.canvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;

  // 4. Positive terminal brushed nickel top cap with crisp '+' emblem & score marks
  const pos = makeCanvas(256, 256);
  pos.ctx.fillStyle = '#dde3ea';
  pos.ctx.fillRect(0, 0, 256, 256);
  // Subtle concentric lathe rings
  for (let r = 8; r < 126; r += 3) {
    pos.ctx.strokeStyle = r % 6 === 0 ? 'rgba(130, 142, 156, 0.18)' : 'rgba(255,255,255,0.3)';
    pos.ctx.lineWidth = 1;
    pos.ctx.beginPath();
    pos.ctx.arc(128, 128, r, 0, Math.PI * 2);
    pos.ctx.stroke();
  }
  // Red-terracotta insulating accent ring inside rim
  pos.ctx.strokeStyle = '#c94c3e';
  pos.ctx.lineWidth = 12;
  pos.ctx.beginPath();
  pos.ctx.arc(128, 128, 108, 0, Math.PI * 2);
  pos.ctx.stroke();
  // Crisp '+' symbol
  pos.ctx.fillStyle = '#2d3748';
  pos.ctx.fillRect(128 - 32, 128 - 8, 64, 16);
  pos.ctx.fillRect(128 - 8, 128 - 32, 16, 64);

  const posCapTex = new THREE.CanvasTexture(pos.canvas);
  posCapTex.colorSpace = THREE.SRGBColorSpace;
  posCapTex.anisotropy = maxAnisotropy;

  // 5. Negative terminal flat brushed steel base with crisp '-' emblem
  const neg = makeCanvas(256, 256);
  neg.ctx.fillStyle = '#c8d1dc';
  neg.ctx.fillRect(0, 0, 256, 256);
  for (let r = 8; r < 126; r += 3) {
    neg.ctx.strokeStyle = r % 6 === 0 ? 'rgba(90, 104, 120, 0.16)' : 'rgba(255,255,255,0.22)';
    neg.ctx.lineWidth = 1;
    neg.ctx.beginPath();
    neg.ctx.arc(128, 128, r, 0, Math.PI * 2);
    neg.ctx.stroke();
  }
  neg.ctx.strokeStyle = '#335982';
  neg.ctx.lineWidth = 12;
  neg.ctx.beginPath();
  neg.ctx.arc(128, 128, 108, 0, Math.PI * 2);
  neg.ctx.stroke();
  neg.ctx.fillStyle = '#1f2937';
  neg.ctx.fillRect(128 - 32, 128 - 8, 64, 16);

  const negCapTex = new THREE.CanvasTexture(neg.canvas);
  negCapTex.colorSpace = THREE.SRGBColorSpace;
  negCapTex.anisotropy = maxAnisotropy;

  // 6. FR4 yellow-amber woven epoxy fiberglass liner texture
  const epoxy = makeCanvas(256, 256);
  epoxy.ctx.fillStyle = '#c7a45a';
  epoxy.ctx.fillRect(0, 0, 256, 256);
  epoxy.ctx.strokeStyle = 'rgba(130, 96, 36, 0.18)';
  epoxy.ctx.lineWidth = 1;
  for (let i = 0; i < 256; i += 8) {
    epoxy.ctx.beginPath();
    epoxy.ctx.moveTo(i, 0);
    epoxy.ctx.lineTo(i, 256);
    epoxy.ctx.stroke();
    epoxy.ctx.beginPath();
    epoxy.ctx.moveTo(0, i);
    epoxy.ctx.lineTo(256, i);
    epoxy.ctx.stroke();
  }
  const epoxyTex = new THREE.CanvasTexture(epoxy.canvas);
  epoxyTex.colorSpace = THREE.SRGBColorSpace;
  epoxyTex.wrapS = THREE.RepeatWrapping;
  epoxyTex.wrapT = THREE.RepeatWrapping;
  epoxyTex.repeat.set(3, 3);
  epoxyTex.anisotropy = maxAnisotropy;

  return {
    brushedBump,
    studioGrid,
    contactShadow,
    posCapTex,
    negCapTex,
    epoxyTex,
    dispose: () => {
      brushedBump.dispose();
      studioGrid.dispose();
      contactShadow.dispose();
      posCapTex.dispose();
      negCapTex.dispose();
      epoxyTex.dispose();
    },
  };
}
