import * as THREE from 'three';
import { CellInstance, CellSpec } from '../types/pack';
import { getCellFootprintMm, getLayerStepMm, getSeriesColor } from '../utils/packMath';
import { MM } from './geometry';

/**
 * 大阵列电芯实例化渲染：每种零件一个 InstancedMesh（1000 支圆柱从
 * ~8000 个 mesh 降到个位数 draw call）。零件表与逐支建模口径一致，
 * 拾取走 instanceId，状态环（碰撞/选中/悬停）也是实例化一层。
 * 仅 >240 支启用，小阵列保持逐支建模视觉不变。
 */
export interface CellInstanceSharedMats {
  steelRim: THREE.Material;
  insulatorWhite: THREE.Material;
  brassMat: THREE.Material;
  termRed: THREE.Material;
  termBlue: THREE.Material;
  posCap: THREE.Material;
  negCap: THREE.Material;
}

interface PartDef {
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  /** 本地变换（相对电芯原点，单位 scene unit） */
  local: (cell: CellInstance) => { y: number; x?: number; z?: number; sy?: number; rotX?: number };
  /** 逐实例颜色（套膜色/极性色），有则 mat 须为白色基底 */
  color?: (cell: CellInstance) => string;
  pick?: boolean;
  shadow?: boolean;
}

export interface InstancedCells {
  group: THREE.Group;
  pickMesh: THREE.InstancedMesh | null;
  cellIds: string[];
  /** 状态环更新：flagged = id → 颜色（碰撞红/选中橙/悬停蓝） */
  updateRings: (flagged: Map<string, string>) => void;
  /** 演示落位：dy 偏移 + 显隐；null 恢复 */
  setDemoOffsets: (offsets: Map<string, { dy: number; visible: boolean }> | null) => void;
}

export function buildInstancedCells(
  cells: CellInstance[],
  spec: CellSpec,
  opts: {
    colorMode: 'series' | 'oem';
    segments: number;
    castShadow: boolean;
    shared: CellInstanceSharedMats;
  },
): InstancedCells {
  const { shared } = opts;
  const h = spec.heightMm * MM;
  const layerStepY = getLayerStepMm(spec) * MM;
  const fp = getCellFootprintMm(spec);
  const sleeveHex = (c: CellInstance) =>
    opts.colorMode === 'series' ? getSeriesColor(c.seriesGroup) : spec.oemSleeveColor;
  const white = (roughness: number, metalness: number) =>
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness, metalness });

  const parts: PartDef[] = [];
  if (spec.form === 'cylindrical') {
    const r = (spec.diameterMm / 2) * MM;
    const seg = opts.segments;
    const collarGeo = new THREE.RingGeometry(r * 0.56, r * 0.92, Math.max(12, seg - 4));
    collarGeo.rotateX(-Math.PI / 2);
    const capDiscGeo = new THREE.CircleGeometry(r * 0.71, Math.max(12, seg - 4));
    capDiscGeo.rotateX(-Math.PI / 2);
    parts.push(
      {
        geo: new THREE.CylinderGeometry(r, r, h - 0.03, seg, 1, true),
        mat: white(0.44, 0.08),
        local: () => ({ y: h / 2 }),
        color: sleeveHex,
        pick: true,
        shadow: true,
      },
      {
        geo: new THREE.CylinderGeometry(r * 0.99, r * 0.99, 0.022, seg, 1, true),
        mat: shared.steelRim,
        local: () => ({ y: h - 0.011 }),
      },
      {
        geo: new THREE.CylinderGeometry(r * 0.99, r * 0.99, 0.022, seg, 1, true),
        mat: shared.steelRim,
        local: () => ({ y: 0.011 }),
      },
      { geo: collarGeo, mat: shared.insulatorWhite, local: () => ({ y: h + 0.002 }) },
      {
        geo: new THREE.CylinderGeometry(r * 0.72, r * 0.76, 0.018, Math.max(10, seg - 2), 1, true),
        mat: shared.steelRim,
        local: (c) => {
          const pos = c.polarity === 'pos_up';
          return { y: h + (pos ? 0.011 : 0.004), sy: pos ? 1.3 : 0.55 };
        },
      },
      {
        geo: capDiscGeo,
        mat: white(0.4, 0.3),
        local: (c) => ({ y: h + (c.polarity === 'pos_up' ? 0.0235 : 0.0095) }),
        color: (c) => (c.polarity === 'pos_up' ? '#c23e36' : '#2e5b88'),
      },
      {
        geo: capDiscGeo.clone(),
        mat: white(0.4, 0.3),
        local: () => ({ y: -0.001, rotX: Math.PI }),
        color: (c) => (c.polarity === 'pos_up' ? '#2e5b88' : '#c23e36'),
      },
    );
  } else if (spec.form === 'prismatic') {
    const w = fp.w * MM;
    const d = fp.d * MM;
    const termOffset = w * 0.31;
    const collarSize = Math.min(d * 0.44, 0.28);
    parts.push(
      {
        geo: new THREE.BoxGeometry(w, h - 0.04, d),
        mat: white(0.42, 0.14),
        local: () => ({ y: (h - 0.04) / 2 }),
        color: sleeveHex,
        pick: true,
        shadow: true,
      },
      {
        geo: new THREE.BoxGeometry(w * 0.99, 0.045, d * 0.99),
        mat: shared.steelRim,
        local: () => ({ y: h - 0.022 }),
      },
      {
        geo: new THREE.BoxGeometry(Math.min(w * 0.24, 0.3), 0.012, Math.min(d * 0.22, 0.14)),
        mat: shared.insulatorWhite,
        local: () => ({ y: h + 0.004 }),
      },
    );
    for (const side of [-1, 1] as const) {
      parts.push(
        {
          geo: new THREE.BoxGeometry(collarSize, 0.014, collarSize),
          mat: white(0.45, 0.1),
          local: () => ({ y: h + 0.006, x: side * termOffset }),
          color: (c) => ((side === -1) === (c.polarity === 'pos_up') ? '#c23e36' : '#2e5b88'),
        },
        {
          geo: new THREE.CylinderGeometry(Math.min(d * 0.18, 0.12), Math.min(d * 0.2, 0.13), 0.042, 16),
          mat: shared.steelRim,
          local: () => ({ y: h + 0.025, x: side * termOffset }),
        },
        {
          geo: new THREE.CylinderGeometry(0.032, 0.032, 0.085, 12),
          mat: white(0.3, 0.9),
          local: () => ({ y: h + 0.068, x: side * termOffset }),
          color: (c) => ((side === -1) === (c.polarity === 'pos_up') ? '#d1a954' : '#d5dce4'),
        },
      );
    }
  } else if (spec.form === 'blade') {
    const w = fp.w * MM;
    const d = fp.d * MM;
    parts.push({
      geo: new THREE.BoxGeometry(w - 0.06, h, d),
      mat: white(0.42, 0.14),
      local: () => ({ y: h / 2 }),
      color: sleeveHex,
      pick: true,
      shadow: true,
    });
    for (const side of [-1, 1] as const) {
      parts.push(
        {
          geo: new THREE.BoxGeometry(0.035, h * 0.98, d * 0.98),
          mat: shared.steelRim,
          local: () => ({ y: h / 2, x: side * (w / 2 - 0.02) }),
        },
        {
          geo: new THREE.BoxGeometry(0.075, 0.04, d * 0.65),
          mat: white(0.3, 0.9),
          local: () => ({ y: h + 0.015, x: side * (w / 2 - 0.03) }),
          color: (c) => ((side === -1) === (c.polarity === 'pos_up') ? '#d1a954' : '#d5dce4'),
        },
        {
          geo: new THREE.BoxGeometry(0.05, 0.016, d * 0.8),
          mat: white(0.45, 0.1),
          local: () => ({ y: h + 0.004, x: side * (w / 2 - 0.03) }),
          color: (c) => ((side === -1) === (c.polarity === 'pos_up') ? '#c23e36' : '#2e5b88'),
        },
      );
    }
  } else {
    // pouch
    const w = fp.w * MM;
    const d = fp.d * MM;
    const seamMat = new THREE.MeshStandardMaterial({ color: 0xc2ccd6, metalness: 0.62, roughness: 0.42 });
    parts.push(
      {
        geo: new THREE.BoxGeometry(w * 0.92, h * 0.94, d * 0.88),
        mat: white(0.34, 0.72),
        local: () => ({ y: h * 0.47 }),
        color: sleeveHex,
        pick: true,
        shadow: true,
      },
      {
        geo: new THREE.BoxGeometry(w * 0.045, h * 0.94, d * 0.16),
        mat: seamMat,
        local: () => ({ y: h * 0.47, x: -w * 0.48 }),
      },
      {
        geo: new THREE.BoxGeometry(w * 0.045, h * 0.94, d * 0.16),
        mat: seamMat,
        local: () => ({ y: h * 0.47, x: w * 0.48 }),
      },
      {
        geo: new THREE.BoxGeometry(w * 0.96, h * 0.04, d * 0.24),
        mat: seamMat,
        local: () => ({ y: h * 0.955 }),
      },
    );
    for (const side of [-1, 1] as const) {
      parts.push(
        {
          geo: new THREE.BoxGeometry(Math.max(0.18, w * 0.16), 0.1, 0.016),
          mat: white(0.3, 0.9),
          local: () => ({ y: h + 0.015, x: side * w * 0.26 }),
          color: (c) => ((side === -1) === (c.polarity === 'pos_up') ? '#d1a954' : '#d5dce4'),
        },
        {
          geo: new THREE.BoxGeometry(Math.max(0.2, w * 0.18), 0.03, 0.024),
          mat: white(0.45, 0.1),
          local: () => ({ y: h - 0.015, x: side * w * 0.26 }),
          color: (c) => ((side === -1) === (c.polarity === 'pos_up') ? '#c23e36' : '#2e5b88'),
        },
      );
    }
  }

  const group = new THREE.Group();
  const n = cells.length;
  const meshes: Array<{ def: PartDef; mesh: THREE.InstancedMesh }> = [];
  let pickMesh: THREE.InstancedMesh | null = null;
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const s = new THREE.Vector3();
  const col = new THREE.Color();

  const writeMatrices = (offsets: Map<string, { dy: number; visible: boolean }> | null) => {
    for (const { def, mesh } of meshes) {
      for (let i = 0; i < n; i++) {
        const cell = cells[i];
        const off = offsets?.get(cell.id);
        const loc = def.local(cell);
        const hidden = off && !off.visible;
        e.set(loc.rotX ?? 0, 0, 0);
        q.setFromEuler(e);
        v.set(
          cell.x * MM + (loc.x ?? 0),
          (cell.layerIndex ?? 0) * layerStepY + loc.y + (off?.dy ?? 0),
          cell.z * MM + (loc.z ?? 0),
        );
        const sc = hidden ? 0 : 1;
        s.set(sc, sc * (loc.sy ?? 1), sc);
        m4.compose(v, q, s);
        mesh.setMatrixAt(i, m4);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  };

  for (const def of parts) {
    const mesh = new THREE.InstancedMesh(def.geo, def.mat, Math.max(1, n));
    mesh.count = n;
    mesh.castShadow = Boolean(def.shadow) && opts.castShadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    if (def.color) {
      for (let i = 0; i < n; i++) mesh.setColorAt(i, col.set(def.color(cells[i])));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    group.add(mesh);
    meshes.push({ def, mesh });
    if (def.pick) pickMesh = mesh;
  }
  writeMatrices(null);

  // 状态环（碰撞/选中/悬停）：实例化圆环，逐实例颜色，隐藏靠缩放 0
  const ringR = (Math.min(fp.w, fp.d) / 2) * MM;
  const ringGeo = new THREE.RingGeometry(ringR * 1.06, ringR * 1.24, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const rings = new THREE.InstancedMesh(ringGeo, ringMat, Math.max(1, n));
  rings.count = n;
  rings.frustumCulled = false;
  rings.renderOrder = 5;
  group.add(rings);
  const idIndex = new Map(cells.map((c, i) => [c.id, i]));
  const updateRings = (flagged: Map<string, string>) => {
    for (let i = 0; i < n; i++) {
      const cell = cells[i];
      const color = flagged.get(cell.id);
      const sc = color ? 1 : 0;
      m4.compose(
        v.set(cell.x * MM, (cell.layerIndex ?? 0) * layerStepY + h + 0.028, cell.z * MM),
        q.identity(),
        s.set(sc, 1, sc),
      );
      rings.setMatrixAt(i, m4);
      if (color) rings.setColorAt(i, col.set(color));
    }
    rings.instanceMatrix.needsUpdate = true;
    if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
    void idIndex;
  };
  updateRings(new Map());

  return {
    group,
    pickMesh,
    cellIds: cells.map((c) => c.id),
    updateRings,
    setDemoOffsets: (offsets) => writeMatrices(offsets),
  };
}
