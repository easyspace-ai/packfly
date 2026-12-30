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
  studioGrid.repeat.set(40, 40); // 网格平面 40 单位、格距保持 1 单位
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

/* ================= 质感纹理（程序化自绘，单例缓存） =================
   喷塑橘皮 / 滚花 / 编织线 / 表盘 / 按钮图标 / 参数贴标 / 梅花螺钉头。
   全部 canvas 自绘、无外部素材；按 key 缓存，组件重建不重复生成。 */
const realismCache = new Map<string, THREE.CanvasTexture>();

function cachedTex(
  key: string,
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D, w: number, h: number) => void,
  opts: { srgb?: boolean; repeat?: [number, number] } = {},
): THREE.CanvasTexture {
  const hit = realismCache.get(key);
  if (hit) return hit;
  const { canvas, ctx } = makeCanvas(w, h);
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  if (opts.srgb !== false) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (opts.repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  }
  tex.userData.shared = true;
  realismCache.set(key, tex);
  return tex;
}

/** 喷塑橘皮 bump（箱体/盖板）。 */
export function getPowderBump(): THREE.CanvasTexture {
  return cachedTex(
    'powder',
    512,
    512,
    (g, w, h) => {
      g.fillStyle = '#808080';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 26000; i++) {
        const v = 105 + Math.floor(Math.random() * 55);
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.beginPath();
        g.arc(Math.random() * w, Math.random() * h, 0.6 + Math.random() * 1.7, 0, 7);
        g.fill();
      }
    },
    { srgb: false, repeat: [6, 6] },
  );
}

/** 滚花 bump（航空插座/接头螺母）。 */
export function getKnurlBump(): THREE.CanvasTexture {
  return cachedTex(
    'knurl',
    256,
    256,
    (g, w, h) => {
      g.fillStyle = '#7a7a7a';
      g.fillRect(0, 0, w, h);
      g.lineWidth = 5;
      for (let i = -h; i < w + h; i += 14) {
        g.strokeStyle = '#b5b5b5';
        g.beginPath();
        g.moveTo(i, 0);
        g.lineTo(i + h, h);
        g.stroke();
        g.strokeStyle = '#4a4a4a';
        g.beginPath();
        g.moveTo(i + h, 0);
        g.lineTo(i, h);
        g.stroke();
      }
    },
    { srgb: false, repeat: [8, 1] },
  );
}

/** 编织线套管（防水接头出线）。 */
export function getBraidTexture(base: string, hi: string): THREE.CanvasTexture {
  return cachedTex(
    `braid:${base}:${hi}`,
    256,
    256,
    (g, w, h) => {
      g.fillStyle = base;
      g.fillRect(0, 0, w, h);
      g.lineWidth = 7;
      for (let i = -h; i < w + h; i += 16) {
        g.strokeStyle = hi;
        g.beginPath();
        g.moveTo(i, 0);
        g.lineTo(i + h, h);
        g.stroke();
        g.strokeStyle = 'rgba(0,0,0,.45)';
        g.beginPath();
        g.moveTo(i + 8, 0);
        g.lineTo(i + 8 + h, h);
        g.stroke();
        g.strokeStyle = hi;
        g.beginPath();
        g.moveTo(i + h, 0);
        g.lineTo(i, h);
        g.stroke();
        g.strokeStyle = 'rgba(0,0,0,.45)';
        g.beginPath();
        g.moveTo(i + h + 8, 0);
        g.lineTo(i + 8, h);
        g.stroke();
      }
    },
    { repeat: [10, 2] },
  );
}

/** 圆形电压表表盘（满量程按整包电压取整档）。 */
export function getDialTexture(maxV: number): THREE.CanvasTexture {
  return cachedTex(`dial:${maxV}`, 512, 512, (g) => {
    g.fillStyle = '#f7f5ef';
    g.beginPath();
    g.arc(256, 256, 250, 0, 7);
    g.fill();
    g.strokeStyle = '#222';
    g.lineWidth = 6;
    g.beginPath();
    g.arc(256, 256, 244, 0, 7);
    g.stroke();
    const step = maxV / 10;
    for (let i = 0; i <= 10; i++) {
      const v = i * step;
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      g.strokeStyle = i >= 8 ? '#c0271e' : '#222';
      g.lineWidth = i % 2 ? 3 : 6;
      g.beginPath();
      g.moveTo(256 + Math.cos(a) * 196, 256 + Math.sin(a) * 196);
      g.lineTo(256 + Math.cos(a) * 224, 256 + Math.sin(a) * 224);
      g.stroke();
      g.fillStyle = '#222';
      g.font = 'bold 38px sans-serif';
      g.textAlign = 'center';
      g.fillText(String(Math.round(v)), 256 + Math.cos(a) * 155, 256 + Math.sin(a) * 155 + 13);
    }
    g.font = '34px sans-serif';
    g.fillStyle = '#555';
    g.fillText('V 直流电压', 256, 356);
    g.textAlign = 'left';
  });
}

/** 金属按钮图标面。 */
export function getButtonIconTexture(icon: string): THREE.CanvasTexture {
  return cachedTex(`btn:${icon}`, 256, 256, (g) => {
    g.fillStyle = '#20242a';
    g.beginPath();
    g.arc(128, 128, 128, 0, 7);
    g.fill();
    g.fillStyle = '#e8edf3';
    g.font = `bold ${icon.length > 1 ? 74 : 100}px sans-serif`;
    g.textAlign = 'center';
    g.fillText(icon, 128, 128 + (icon.length > 1 ? 27 : 36));
    g.textAlign = 'left';
  });
}

/** 沉头梅花螺钉头。 */
export function getTorxTexture(): THREE.CanvasTexture {
  return cachedTex('torx', 128, 128, (g, w, h) => {
    g.fillStyle = '#c9ced4';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#3c4249';
    g.translate(w / 2, h / 2);
    g.beginPath();
    for (let i = 0; i < 12; i++) {
      const r = i % 2 ? 16 : 30;
      const a = (i * Math.PI) / 6;
      if (i) g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      else g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath();
    g.fill();
  });
}

export interface LabelParams {
  model: string;
  spec: string;
  energy: string;
  date: string;
  /** 唯一编码（一车一池一码预留）；缺省显示待录入 */
  code?: string;
  manufacturer?: string;
}

/** 参数贴标面（由当前方案自动填充）。 */
export function getLabelTexture(p: LabelParams): THREE.CanvasTexture {
  return cachedTex(`label:${p.model}|${p.spec}|${p.energy}|${p.date}|${p.code ?? ''}|${p.manufacturer ?? ''}`, 640, 400, (g, w, h) => {
    g.fillStyle = '#f4f6f8';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#16324f';
    g.fillRect(0, 0, w, 64);
    g.fillStyle = '#fff';
    g.font = 'bold 34px sans-serif';
    g.fillText('锂离子电池组  LITHIUM BATTERY', 24, 43);
    const rows: Array<[string, string]> = [
      ['型号 Model', p.model],
      ['规格 Spec', p.spec],
      ['电量 Energy', p.energy],
      ['唯一编码', p.code?.trim() || '（待录入）'],
      ['生产厂家', p.manufacturer?.trim() || '（待录入）'],
      ['生产日期', p.date],
    ];
    rows.forEach((r, i) => {
      const y = 104 + i * 47;
      g.fillStyle = '#5a6b7c';
      g.font = '26px sans-serif';
      g.fillText(r[0], 24, y);
      g.fillStyle = '#141c26';
      g.font = 'bold 27px sans-serif';
      g.fillText(r[1], 230, y);
      g.strokeStyle = '#dde3e9';
      g.beginPath();
      g.moveTo(24, y + 14);
      g.lineTo(w - 24, y + 14);
      g.stroke();
    });
    g.strokeStyle = '#16324f';
    g.lineWidth = 5;
    g.strokeRect(3, 3, w - 6, h - 6);
  });
}
