import {
  CellInstance,
  CellSpec,
  EnclosureColors,
  EnclosureComponentInstance,
  EnclosureComponentSpec,
  EnclosureComponentType,
  EnclosureComponentValidation,
  EnclosureDims,
  EnclosureFace,
} from '../types/pack';

export const ENCLOSURE_COLOR_PRESETS: Array<{
  id: string;
  label: string;
  colors: EnclosureColors;
}> = [
  {
    id: 'anodized_silver',
    label: '阳极铝银',
    colors: { bodyHex: '#c6ced8', lidHex: '#aeb9c7', accentHex: '#d9753b' },
  },
  {
    id: 'industrial_charcoal',
    label: '工业深炭',
    colors: { bodyHex: '#3c4551', lidHex: '#2c343e', accentHex: '#e07a3d' },
  },
  {
    id: 'energy_blue',
    label: '能源蓝灰',
    colors: { bodyHex: '#435d78', lidHex: '#30455c', accentHex: '#eab308' },
  },
  {
    id: 'safety_amber',
    label: '工程警示黄',
    colors: { bodyHex: '#d4a33b', lidHex: '#3a424c', accentHex: '#c2410c' },
  },
  {
    id: 'outdoor_olive',
    label: '户外军绿',
    colors: { bodyHex: '#4e5f52', lidHex: '#38463c', accentHex: '#d9753b' },
  },
];

export const DEFAULT_ENCLOSURE_COLORS: EnclosureColors = ENCLOSURE_COLOR_PRESETS[0].colors;

export const FACE_LABELS: Record<EnclosureFace, string> = {
  front: '前面 (+Z)',
  back: '背面 (−Z)',
  left: '左侧 (−X)',
  right: '右侧 (+X)',
  top: '顶盖 (+Y)',
};

export const COMPONENT_SPECS: Record<EnclosureComponentType, EnclosureComponentSpec> = {
  soc_display: {
    type: 'soc_display',
    name: '智能电量显示面板',
    shortName: 'SOC 显示屏',
    widthMm: 86,
    heightMm: 46,
    protrusionMm: 5,
    internalDepthMm: 18,
    defaultFace: 'front',
    description: '实时显示总压、容量与 SOC 电量格',
  },
  power_switch: {
    type: 'power_switch',
    name: '船型总电源开关',
    shortName: '船型开关',
    widthMm: 36,
    heightMm: 26,
    protrusionMm: 12,
    internalDepthMm: 26,
    defaultFace: 'front',
    description: '带红黑防误触边框的大电流翘板开关',
  },
  estop_switch: {
    type: 'estop_switch',
    name: '急停蘑菇头按钮',
    shortName: '急停开关',
    widthMm: 40,
    heightMm: 40,
    protrusionMm: 28,
    internalDepthMm: 28,
    defaultFace: 'top',
    description: '工业安全急停开关，旋转复位',
  },
  anderson: {
    type: 'anderson',
    name: '安德森插座 SB50',
    shortName: '安德森口',
    widthMm: 54,
    heightMm: 40,
    protrusionMm: 16,
    internalDepthMm: 24,
    defaultFace: 'front',
    description: '大电流快插放电接口，带法兰安装孔',
  },
  charge_port: {
    type: 'charge_port',
    name: '防水充电航空口',
    shortName: '充电口',
    widthMm: 34,
    heightMm: 34,
    protrusionMm: 16,
    internalDepthMm: 22,
    defaultFace: 'front',
    description: 'M23 螺纹密封充电口，带防尘胶盖',
  },
  handle: {
    type: 'handle',
    name: '重型折叠提手',
    shortName: '侧提手',
    widthMm: 112,
    heightMm: 34,
    protrusionMm: 20,
    internalDepthMm: 6,
    defaultFace: 'left',
    description: '双螺栓加固折弯拉手，便于搬运',
  },
  breather: {
    type: 'breather',
    name: 'IP67 防水透气阀',
    shortName: '透气阀',
    widthMm: 26,
    heightMm: 26,
    protrusionMm: 11,
    internalDepthMm: 10,
    defaultFace: 'right',
    description: 'ePTFE 平衡内外压差，防潮防尘',
  },
};

export function createDefaultComponents(): EnclosureComponentInstance[] {
  return [
    {
      id: 'comp_soc_1',
      type: 'soc_display',
      face: 'front',
      u: -96,
      v: 12,
      rotDeg: 0,
    },
    {
      id: 'comp_sw_1',
      type: 'power_switch',
      face: 'front',
      u: 28,
      v: 12,
      rotDeg: 0,
    },
    {
      id: 'comp_and_1',
      type: 'anderson',
      face: 'front',
      u: 106,
      v: 12,
      rotDeg: 0,
    },
    {
      id: 'comp_chg_1',
      type: 'charge_port',
      face: 'front',
      u: 168,
      v: 12,
      rotDeg: 0,
    },
    {
      id: 'comp_handle_l',
      type: 'handle',
      face: 'left',
      u: 0,
      v: 14,
      rotDeg: 0,
    },
    {
      id: 'comp_handle_r',
      type: 'handle',
      face: 'right',
      u: 0,
      v: 14,
      rotDeg: 0,
    },
    {
      id: 'comp_vent_1',
      type: 'breather',
      face: 'top',
      u: 150,
      v: -48,
      rotDeg: 0,
    },
  ];
}

/**
 * Returns outer face dimensions (width U, height V) in mm for any enclosure face.
 */
export function getFaceDimensionsMm(face: EnclosureFace, enclosure: EnclosureDims): { w: number; h: number } {
  const outW = enclosure.innerW + enclosure.wallT * 2;
  const outD = enclosure.innerD + enclosure.wallT * 2;
  const outH = enclosure.innerH;
  if (face === 'front' || face === 'back') return { w: outW, h: outH };
  if (face === 'left' || face === 'right') return { w: outD, h: outH };
  return { w: outW, h: outD }; // top
}

/**
 * Effective component footprint dimensions accounting for 90°/270° rotation.
 */
export function getEffectiveSizeMm(comp: EnclosureComponentInstance): { w: number; h: number } {
  const s = COMPONENT_SPECS[comp.type];
  const rotated = Math.abs(comp.rotDeg % 180) === 90;
  return {
    w: rotated ? s.heightMm : s.widthMm,
    h: rotated ? s.widthMm : s.heightMm,
  };
}

/**
 * Clamps a component coordinate cleanly within face bounds during dragging,
 * snapped to 2mm grid increments.
 */
export function snapAndClampOnFace(
  face: EnclosureFace,
  rawU: number,
  rawV: number,
  enclosure: EnclosureDims,
  comp: EnclosureComponentInstance,
  snapMm = 2,
): { u: number; v: number } {
  const faceDims = getFaceDimensionsMm(face, enclosure);
  const sz = getEffectiveSizeMm(comp);
  const margin = 8;
  const maxU = Math.max(0, faceDims.w / 2 - sz.w / 2 - margin);
  const maxV = Math.max(0, faceDims.h / 2 - sz.h / 2 - margin);
  const su = Math.round(rawU / snapMm) * snapMm;
  const sv = Math.round(rawV / snapMm) * snapMm;
  return {
    u: Math.max(-maxU, Math.min(maxU, su)),
    v: Math.max(-maxV, Math.min(maxV, sv)),
  };
}

/**
 * Validates every mounted enclosure component against:
 * 1) Face boundary margins
 * 2) Overlap with sibling components on the same face
 * 3) Internal rear-depth interference with the internal battery cell array!
 */
export function validateEnclosureComponents(
  components: EnclosureComponentInstance[],
  enclosure: EnclosureDims,
  cells: CellInstance[],
  cellSpec: CellSpec,
): Record<string, EnclosureComponentValidation> {
  const result: Record<string, EnclosureComponentValidation> = {};
  const r = cellSpec.diameterMm / 2;
  const halfW = enclosure.innerW / 2;
  const halfD = enclosure.innerD / 2;

  let minX = 0;
  let maxX = 0;
  let minZ = 0;
  let maxZ = 0;
  if (cells.length > 0) {
    minX = Infinity;
    maxX = -Infinity;
    minZ = Infinity;
    maxZ = -Infinity;
    for (const c of cells) {
      if (c.x - r < minX) minX = c.x - r;
      if (c.x + r > maxX) maxX = c.x + r;
      if (c.z - r < minZ) minZ = c.z - r;
      if (c.z + r > maxZ) maxZ = c.z + r;
    }
  }

  for (const a of components) {
    const specA = COMPONENT_SPECS[a.type];
    const szA = getEffectiveSizeMm(a);
    const faceDims = getFaceDimensionsMm(a.face, enclosure);
    const margin = 5;

    const outOfBounds =
      Math.abs(a.u) + szA.w / 2 > faceDims.w / 2 - margin ||
      Math.abs(a.v) + szA.h / 2 > faceDims.h / 2 - margin;

    const overlapsIds: string[] = [];
    for (const b of components) {
      if (b.id === a.id || b.face !== a.face) continue;
      const szB = getEffectiveSizeMm(b);
      const pad = 4;
      const dx = Math.abs(a.u - b.u);
      const dv = Math.abs(a.v - b.v);
      if (dx < (szA.w + szB.w) / 2 + pad && dv < (szA.h + szB.h) / 2 + pad) {
        overlapsIds.push(b.id);
      }
    }

    // Available depth behind the mounting face before hitting internal cells
    let availableDepthMm = 999;
    if (cells.length > 0) {
      if (a.face === 'front') availableDepthMm = halfD - maxZ;
      else if (a.face === 'back') availableDepthMm = minZ - -halfD;
      else if (a.face === 'right') availableDepthMm = halfW - maxX;
      else if (a.face === 'left') availableDepthMm = minX - -halfW;
      else availableDepthMm = enclosure.innerH - (cellSpec.heightMm + 10);
    }

    const internalConflict = availableDepthMm < specA.internalDepthMm;

    let status: 'ok' | 'edge' | 'conflict' = 'ok';
    if (overlapsIds.length > 0 || internalConflict) status = 'conflict';
    else if (outOfBounds) status = 'edge';

    result[a.id] = {
      id: a.id,
      outOfBounds,
      overlapsIds,
      internalConflict,
      availableDepthMm: Math.round(availableDepthMm * 10) / 10,
      status,
    };
  }

  return result;
}
