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
  LidConfig,
  OutlinePoint,
} from '../types/pack';
import {
  clampOnSurface,
  deriveSurfaces,
  fitsOnSurface,
  pointOnSurface,
  resolveComponentSurface,
} from './surfaces';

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
    cutouts: [{ shape: 'round-rect', widthMm: 74, heightMm: 34, cornerRadiusMm: 3, label: '面板安装孔' }],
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
    description: '带灯环指示的电源开关，灯色/图标字选型',
    cutouts: [{ shape: 'rect', widthMm: 28, heightMm: 20, label: '船型开关孔' }],
    variants: [
      { id: 'lamp-green-power', label: '绿灯环 · 电源', sub: 'Ø22 金属按钮', widthMm: 36, heightMm: 36, protrusionMm: 16, internalDepthMm: 26, priceCny: 22, weightKg: 0.05, params: { lamp: '#22c55e', icon: '⏻' }, cutouts: [{ shape: 'circle', widthMm: 22.5, heightMm: 22.5, label: 'Ø22 按钮孔' }] },
      { id: 'lamp-blue-start', label: '蓝灯环 · 启动', sub: 'Ø22 金属按钮', widthMm: 36, heightMm: 36, protrusionMm: 16, internalDepthMm: 26, priceCny: 22, weightKg: 0.05, params: { lamp: '#3b82f6', icon: '启' }, cutouts: [{ shape: 'circle', widthMm: 22.5, heightMm: 22.5, label: 'Ø22 按钮孔' }] },
      { id: 'lamp-amber-on', label: '橙灯环 · ON', sub: 'Ø22 金属按钮', widthMm: 36, heightMm: 36, protrusionMm: 16, internalDepthMm: 26, priceCny: 22, weightKg: 0.05, params: { lamp: '#f59e0b', icon: 'ON' }, cutouts: [{ shape: 'circle', widthMm: 22.5, heightMm: 22.5, label: 'Ø22 按钮孔' }] },
      { id: 'lamp-red-stop', label: '红灯环 · 停止', sub: 'Ø22 金属按钮', widthMm: 36, heightMm: 36, protrusionMm: 16, internalDepthMm: 26, priceCny: 22, weightKg: 0.05, params: { lamp: '#ef4444', icon: '停' }, cutouts: [{ shape: 'circle', widthMm: 22.5, heightMm: 22.5, label: 'Ø22 按钮孔' }] },
      { id: 'rocker-red', label: '船型开关 · 红', sub: '大电流翘板', widthMm: 36, heightMm: 26, protrusionMm: 12, internalDepthMm: 26, priceCny: 18, weightKg: 0.05, params: { style: 'rocker' }, cutouts: [{ shape: 'rect', widthMm: 28, heightMm: 20, label: '船型开关孔' }] },
    ],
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
    cutouts: [{ shape: 'circle', widthMm: 22.5, heightMm: 22.5, label: 'Ø22 急停孔' }],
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
    cutouts: [
      { shape: 'round-rect', widthMm: 44, heightMm: 30, cornerRadiusMm: 4, label: '插座主孔' },
      { shape: 'circle', widthMm: 4.5, heightMm: 4.5, du: -24, label: '法兰孔' },
      { shape: 'circle', widthMm: 4.5, heightMm: 4.5, du: 24, label: '法兰孔' },
    ],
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
    cutouts: [{ shape: 'circle', widthMm: 23.5, heightMm: 23.5, label: 'M23 航空口孔' }],
  },
  handle: {
    type: 'handle',
    name: '折叠提手',
    shortName: '提手',
    widthMm: 160,
    heightMm: 34,
    protrusionMm: 42,
    internalDepthMm: 6,
    defaultFace: 'top',
    description: '3505/3507 系列折叠提手，长度/座色/材质选型',
    // 双座安装槽孔，孔距随变体长度（见各变体 cutouts）；此处为 160 档默认。
    cutouts: [
      { shape: 'round-rect', widthMm: 26, heightMm: 14, cornerRadiusMm: 6, du: -60, label: '提手座孔' },
      { shape: 'round-rect', widthMm: 26, heightMm: 14, cornerRadiusMm: 6, du: 60, label: '提手座孔' },
    ],
    // 变体数据口径：参考视频组件库截图可见系列（3505/3507、长度档、银座/黑座/
    // 镀铬/加厚/304）+ 行业通用尺寸录入，价格为估算，待供应商校准。
    variants: [
      { id: '3505-145-silver', label: '3505 · 145mm · 银座', sub: '锌合金座 · 标准', widthMm: 145, heightMm: 32, protrusionMm: 38, internalDepthMm: 6, priceCny: 18, weightKg: 0.16, params: { seat: 'silver', grip: 'steel' } , cutouts: [{ shape: 'round-rect', widthMm: 26, heightMm: 14, cornerRadiusMm: 6, du: -52, label: '提手座孔' }, { shape: 'round-rect', widthMm: 26, heightMm: 14, cornerRadiusMm: 6, du: 52, label: '提手座孔' }] },
      { id: '3505-160-silver', label: '3505 · 160mm · 银座', sub: '锌合金座 · 标准', widthMm: 160, heightMm: 34, protrusionMm: 42, internalDepthMm: 6, priceCny: 20, weightKg: 0.18, params: { seat: 'silver', grip: 'steel' } , cutouts: [{ shape: 'round-rect', widthMm: 26, heightMm: 14, cornerRadiusMm: 6, du: -60, label: '提手座孔' }, { shape: 'round-rect', widthMm: 26, heightMm: 14, cornerRadiusMm: 6, du: 60, label: '提手座孔' }] },
      { id: '3505-160-black', label: '3505 · 160mm · 黑座', sub: '锌合金座 · 黑色', widthMm: 160, heightMm: 34, protrusionMm: 42, internalDepthMm: 6, priceCny: 21, weightKg: 0.18, params: { seat: 'black', grip: 'steel' } , cutouts: [{ shape: 'round-rect', widthMm: 26, heightMm: 14, cornerRadiusMm: 6, du: -60, label: '提手座孔' }, { shape: 'round-rect', widthMm: 26, heightMm: 14, cornerRadiusMm: 6, du: 60, label: '提手座孔' }] },
      { id: '3507-200-silver', label: '3507 · 200mm · 银座', sub: '加厚款', widthMm: 200, heightMm: 36, protrusionMm: 46, internalDepthMm: 6, priceCny: 28, weightKg: 0.26, params: { seat: 'silver', grip: 'steel', thick: 1 } , cutouts: [{ shape: 'round-rect', widthMm: 26, heightMm: 14, cornerRadiusMm: 6, du: -80, label: '提手座孔' }, { shape: 'round-rect', widthMm: 26, heightMm: 14, cornerRadiusMm: 6, du: 80, label: '提手座孔' }] },
      { id: '3507-200-black', label: '3507 · 200mm · 黑座', sub: '加厚款', widthMm: 200, heightMm: 36, protrusionMm: 46, internalDepthMm: 6, priceCny: 29, weightKg: 0.26, params: { seat: 'black', grip: 'steel', thick: 1 } , cutouts: [{ shape: 'round-rect', widthMm: 26, heightMm: 14, cornerRadiusMm: 6, du: -80, label: '提手座孔' }, { shape: 'round-rect', widthMm: 26, heightMm: 14, cornerRadiusMm: 6, du: 80, label: '提手座孔' }] },
      { id: '3507-240-chrome', label: '3507 · 240mm · 镀铬', sub: '加厚 · 镀铬亮面', widthMm: 240, heightMm: 38, protrusionMm: 50, internalDepthMm: 6, priceCny: 38, weightKg: 0.34, params: { seat: 'chrome', grip: 'chrome', thick: 1 } , cutouts: [{ shape: 'round-rect', widthMm: 26, heightMm: 14, cornerRadiusMm: 6, du: -100, label: '提手座孔' }, { shape: 'round-rect', widthMm: 26, heightMm: 14, cornerRadiusMm: 6, du: 100, label: '提手座孔' }] },
      { id: '3507-200-304', label: '3507 · 200mm · 304', sub: '304 不锈钢 · 加厚', widthMm: 200, heightMm: 36, protrusionMm: 46, internalDepthMm: 6, priceCny: 45, weightKg: 0.28, params: { seat: 'steel304', grip: 'steel304', thick: 1 } , cutouts: [{ shape: 'round-rect', widthMm: 26, heightMm: 14, cornerRadiusMm: 6, du: -80, label: '提手座孔' }, { shape: 'round-rect', widthMm: 26, heightMm: 14, cornerRadiusMm: 6, du: 80, label: '提手座孔' }] },
      { id: '3507-240-304', label: '3507 · 240mm · 304', sub: '304 不锈钢 · 加厚', widthMm: 240, heightMm: 38, protrusionMm: 50, internalDepthMm: 6, priceCny: 55, weightKg: 0.36, params: { seat: 'steel304', grip: 'steel304', thick: 1 } , cutouts: [{ shape: 'round-rect', widthMm: 26, heightMm: 14, cornerRadiusMm: 6, du: -100, label: '提手座孔' }, { shape: 'round-rect', widthMm: 26, heightMm: 14, cornerRadiusMm: 6, du: 100, label: '提手座孔' }] },
    ],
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
    cutouts: [{ shape: 'circle', widthMm: 12.5, heightMm: 12.5, label: 'M12 透气阀孔' }],
  },
  voltmeter: {
    type: 'voltmeter',
    name: '圆形指针电压表',
    shortName: '电压表',
    widthMm: 72,
    heightMm: 72,
    protrusionMm: 14,
    internalDepthMm: 30,
    defaultFace: 'front',
    description: 'Ø72 表盘直读总压，金属表圈 + 玻璃面',
    cutouts: [{ shape: 'circle', widthMm: 67, heightMm: 67, label: '表体安装孔' }],
  },
  waterproof_gland: {
    type: 'waterproof_gland',
    name: '防水接头 M25',
    shortName: '防水接头',
    widthMm: 34,
    heightMm: 34,
    protrusionMm: 38,
    internalDepthMm: 12,
    defaultFace: 'front',
    description: '电缆格兰头，规格随线径选型，编织线出线密封',
    cutouts: [{ shape: 'circle', widthMm: 25.5, heightMm: 25.5, label: 'M25 格兰孔' }],
    // M 规格为行业通用格兰头尺寸（开孔/夹线范围），价格估算待校准。
    variants: [
      { id: 'm12', label: 'M12×1.5', sub: '夹线 Ø3–6.5 · 开孔 Ø12', widthMm: 22, heightMm: 22, protrusionMm: 26, internalDepthMm: 10, priceCny: 4, weightKg: 0.02, params: { thread: 'M12' }, cutouts: [{ shape: 'circle', widthMm: 12.5, heightMm: 12.5, label: 'M12 格兰孔' }] },
      { id: 'm16', label: 'M16×1.5', sub: '夹线 Ø4–8 · 开孔 Ø16', widthMm: 26, heightMm: 26, protrusionMm: 30, internalDepthMm: 10, priceCny: 5, weightKg: 0.03, params: { thread: 'M16' }, cutouts: [{ shape: 'circle', widthMm: 16.5, heightMm: 16.5, label: 'M16 格兰孔' }] },
      { id: 'm20', label: 'M20×1.5', sub: '夹线 Ø6–12 · 开孔 Ø20', widthMm: 30, heightMm: 30, protrusionMm: 34, internalDepthMm: 12, priceCny: 6, weightKg: 0.04, params: { thread: 'M20' }, cutouts: [{ shape: 'circle', widthMm: 20.5, heightMm: 20.5, label: 'M20 格兰孔' }] },
      { id: 'm25', label: 'M25×1.5', sub: '夹线 Ø9–17 · 开孔 Ø25', widthMm: 34, heightMm: 34, protrusionMm: 38, internalDepthMm: 12, priceCny: 8, weightKg: 0.05, params: { thread: 'M25' }, cutouts: [{ shape: 'circle', widthMm: 25.5, heightMm: 25.5, label: 'M25 格兰孔' }] },
      { id: 'm32', label: 'M32×1.5', sub: '夹线 Ø13–21 · 开孔 Ø32', widthMm: 42, heightMm: 42, protrusionMm: 44, internalDepthMm: 14, priceCny: 11, weightKg: 0.07, params: { thread: 'M32' }, cutouts: [{ shape: 'circle', widthMm: 32.5, heightMm: 32.5, label: 'M32 格兰孔' }] },
      { id: 'm40', label: 'M40×1.5', sub: '夹线 Ø16–28 · 开孔 Ø40', widthMm: 52, heightMm: 52, protrusionMm: 50, internalDepthMm: 16, priceCny: 15, weightKg: 0.1, params: { thread: 'M40' }, cutouts: [{ shape: 'circle', widthMm: 40.5, heightMm: 40.5, label: 'M40 格兰孔' }] },
    ],
  },
  hv_connector: {
    type: 'hv_connector',
    name: '120A 直插式储能连接器',
    shortName: '120A 连接器',
    widthMm: 66,
    heightMm: 66,
    protrusionMm: 34,
    internalDepthMm: 26,
    defaultFace: 'front',
    description: '橙色高压直插座，正负极铜柱',
    cutouts: [
      { shape: 'round-rect', widthMm: 54, heightMm: 54, cornerRadiusMm: 6, label: '连接器主孔' },
      { shape: 'circle', widthMm: 4.5, heightMm: 4.5, du: -26, dv: -26, label: '法兰孔' },
      { shape: 'circle', widthMm: 4.5, heightMm: 4.5, du: 26, dv: -26, label: '法兰孔' },
      { shape: 'circle', widthMm: 4.5, heightMm: 4.5, du: -26, dv: 26, label: '法兰孔' },
      { shape: 'circle', widthMm: 4.5, heightMm: 4.5, du: 26, dv: 26, label: '法兰孔' },
    ],
  },
  label: {
    type: 'label',
    name: '参数贴标',
    shortName: '参数贴',
    widthMm: 110,
    heightMm: 69,
    protrusionMm: 1,
    internalDepthMm: 0,
    defaultFace: 'top',
    description: '型号/规格/电量自动填充的成品铭牌贴',
    cutouts: [], // 贴标无开孔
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
      autoCutout: true,
    },
    {
      id: 'comp_sw_1',
      type: 'power_switch',
      face: 'front',
      u: 28,
      v: 12,
      rotDeg: 0,
      autoCutout: true,
    },
    {
      id: 'comp_and_1',
      type: 'anderson',
      face: 'front',
      u: 106,
      v: 12,
      rotDeg: 0,
      autoCutout: true,
    },
    {
      id: 'comp_chg_1',
      type: 'charge_port',
      face: 'front',
      u: 168,
      v: 12,
      rotDeg: 0,
      autoCutout: true,
    },
    {
      id: 'comp_handle_l',
      type: 'handle',
      face: 'left',
      u: 0,
      v: 14,
      rotDeg: 0,
      variantId: '3505-160-silver',
    },
    {
      id: 'comp_handle_r',
      type: 'handle',
      face: 'right',
      u: 0,
      v: 14,
      rotDeg: 0,
      variantId: '3505-160-silver',
    },
    {
      id: 'comp_label_1',
      type: 'label',
      face: 'top',
      u: 0,
      v: -40,
      rotDeg: 0,
      autoCutout: false,
    },
    {
      id: 'comp_vent_1',
      type: 'breather',
      face: 'top',
      u: 150,
      v: -48,
      rotDeg: 0,
      autoCutout: true,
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

import type { ComponentVariant } from '../types/pack';

/** 组件所选变体（variantId 无效/缺省时取该类第一个变体或 undefined=单规格）。 */
export function getComponentVariant(
  comp: Pick<EnclosureComponentInstance, 'type' | 'variantId'>,
): ComponentVariant | undefined {
  const variants = COMPONENT_SPECS[comp.type].variants;
  if (!variants || variants.length === 0) return undefined;
  return variants.find((v) => v.id === comp.variantId) ?? variants[0];
}

/** 有效规格：变体尺寸覆盖类型默认尺寸，其余字段沿用类型规格。 */
export function getEffectiveSpec(
  comp: Pick<EnclosureComponentInstance, 'type' | 'variantId'>,
): EnclosureComponentSpec & { variant?: ComponentVariant } {
  const base = COMPONENT_SPECS[comp.type];
  const variant = getComponentVariant(comp);
  if (!variant) return base;
  return {
    ...base,
    widthMm: variant.widthMm,
    heightMm: variant.heightMm,
    protrusionMm: variant.protrusionMm,
    internalDepthMm: variant.internalDepthMm,
    variant,
  };
}

/**
 * Effective component footprint dimensions accounting for 90°/270° rotation.
 */
export function getEffectiveSizeMm(comp: EnclosureComponentInstance): { w: number; h: number } {
  const s = getEffectiveSpec(comp);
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
 * 1) Surface boundary margins (incl. top polygon containment)
 * 2) Overlap with sibling components on the same surface
 * 3) Internal rear-depth interference with the internal battery cell array
 * Surface-aware: irregular sidewall segments and notch walls included.
 */
export function validateEnclosureComponents(
  components: EnclosureComponentInstance[],
  enclosure: EnclosureDims,
  cells: CellInstance[],
  cellSpec: CellSpec,
  outline?: OutlinePoint[],
  lid?: LidConfig,
): Record<string, EnclosureComponentValidation> {
  const result: Record<string, EnclosureComponentValidation> = {};
  const surfaces = deriveSurfaces(enclosure, outline, lid);
  const wall = Math.max(2, enclosure.wallT);
  const r = cellSpec.diameterMm / 2;

  let cellBox: { minX: number; maxX: number; minZ: number; maxZ: number } | null = null;
  if (cells.length > 0) {
    cellBox = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    for (const c of cells) {
      cellBox.minX = Math.min(cellBox.minX, c.x - r);
      cellBox.maxX = Math.max(cellBox.maxX, c.x + r);
      cellBox.minZ = Math.min(cellBox.minZ, c.z - r);
      cellBox.maxZ = Math.max(cellBox.maxZ, c.z + r);
    }
  }

  const resolved = components.map((c) => ({
    comp: c,
    surf: resolveComponentSurface(c, surfaces),
    size: getEffectiveSizeMm(c),
  }));

  for (const a of resolved) {
    const specA = getEffectiveSpec(a.comp);
    const outOfBounds = !fitsOnSurface(a.surf, a.comp.u, a.comp.v, a.size, 5);

    const overlapsIds: string[] = [];
    for (const b of resolved) {
      if (b.comp.id === a.comp.id || b.surf.id !== a.surf.id) continue;
      const pad = 4;
      if (
        Math.abs(a.comp.u - b.comp.u) < (a.size.w + b.size.w) / 2 + pad &&
        Math.abs(a.comp.v - b.comp.v) < (a.size.h + b.size.h) / 2 + pad
      ) {
        overlapsIds.push(b.comp.id);
      }
    }

    // Available depth behind the mounting surface before hitting internal cells.
    let availableDepthMm = 999;
    if (cellBox) {
      if (a.surf.kind === 'top') {
        availableDepthMm = enclosure.innerH - (cellSpec.heightMm + 10);
      } else if (a.surf.kind === 'side') {
        // Ray from the inner wall face inward (-normal) into the cell AABB.
        const p = pointOnSurface(a.surf, a.comp.u, a.comp.v, -wall);
        const dx = -a.surf.normal.x;
        const dz = -a.surf.normal.z;
        let tMin = 0;
        let tMax = Infinity;
        const slab = (origin: number, dir: number, lo: number, hi: number): boolean => {
          if (Math.abs(dir) < 1e-9) return origin >= lo && origin <= hi;
          let t1 = (lo - origin) / dir;
          let t2 = (hi - origin) / dir;
          if (t1 > t2) [t1, t2] = [t2, t1];
          tMin = Math.max(tMin, t1);
          tMax = Math.min(tMax, t2);
          return tMax >= tMin;
        };
        const hit =
          slab(p.x, dx, cellBox.minX, cellBox.maxX) && slab(p.z, dz, cellBox.minZ, cellBox.maxZ);
        if (hit) availableDepthMm = Math.max(0, tMin);
      }
    }

    const internalConflict = availableDepthMm < specA.internalDepthMm;
    let status: 'ok' | 'edge' | 'conflict' = 'ok';
    if (overlapsIds.length > 0 || internalConflict) status = 'conflict';
    else if (outOfBounds) status = 'edge';

    result[a.comp.id] = {
      id: a.comp.id,
      outOfBounds,
      overlapsIds,
      internalConflict,
      availableDepthMm: Math.round(availableDepthMm * 10) / 10,
      status,
    };
  }

  return result;
}

/** 面片口径的吸附钳制（拖拽用，默认 5mm 吸附）。 */
export function snapAndClampOnSurface(
  surf: Parameters<typeof clampOnSurface>[0],
  rawU: number,
  rawV: number,
  comp: EnclosureComponentInstance,
  snapMm = 5,
): { u: number; v: number } {
  return clampOnSurface(surf, rawU, rawV, getEffectiveSizeMm(comp), { snapMm });
}
