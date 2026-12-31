import type {
  CellSpec,
  EnclosureComponentType,
  KeepOutZone,
  LidConfig,
  OutlinePoint,
  OutlineSelection,
} from '../types/pack';
import { edgeLength, outlineSelectionLabel } from './outlineDrag';
import { normalizeLid } from './lid';
import { COMPONENT_SPECS } from './enclosureComponents';
import type { BmsModel } from '../data/bmsLibrary';

export type UiLang = 'zh' | 'en';

/* ===================== 1. Cell Catalog (21 models) ===================== */

export const CELL_NAME_EN: Record<string, string> = {
  '32140': '32140 LFP 15Ah',
  '21700': '21700 NMC 5.0Ah',
  '18650': '18650 NMC 3.2Ah',
  eve280: 'EVE 280Ah Prismatic Al-Case',
  blade600: 'Blade 138Ah Long-Thin Cell',
  pouch50: 'Pouch 50Ah Al-Laminate',
  'lfp-33140': '33140 LFP 15Ah (EVE)',
  'lfp-33140-greatpower': '33140 LFP 15Ah (Great Power)',
  'lfp-26700': '26700 LFP 4Ah (Lishen)',
  'lfp-prism-100-catl': 'Prismatic LFP 100Ah (CATL)',
  'lfp-prism-86-catl': 'Prismatic LFP 86Ah (CATL)',
  'lfp-prism-100-calb': 'Prismatic LFP 100Ah (CALB)',
  'lfp-prism-105-eve': 'Prismatic LFP 105Ah (EVE)',
  'lfp-prism-72-lishen': 'Prismatic LFP 72Ah (Lishen)',
  'lfp-prism-280-envision': 'Prismatic LFP 280Ah (Envision)',
  'ncm-prism-93-farasis': 'Prismatic NMC 93Ah (Farasis)',
  'lfp-prism-100-sunwoda': 'Prismatic LFP 100Ah (Sunwoda)',
  'lfp-prism-100-rept': 'Prismatic LFP 100Ah (REPT)',
  'lfp-blade-byd': 'Blade LFP 138Ah (BYD)',
  'lfp-prism-100-svolt': 'Prismatic LFP 100Ah (SVOLT)',
  'lfp-prism-100-ze': 'Prismatic LFP 100Ah (Zenith)',
};

export const CELL_SHORT_EN: Record<string, string> = {
  '32140': '32140 LFP',
  '21700': '21700 NMC',
  '18650': '18650 NMC',
  eve280: '280Ah Prismatic',
  blade600: 'Blade 138Ah',
  pouch50: 'Pouch 50Ah',
  'lfp-33140': '33140 LFP',
  'lfp-33140-greatpower': '33140 GP',
  'lfp-26700': '26700 LFP',
  'lfp-prism-100-catl': '100Ah CATL',
  'lfp-prism-86-catl': '86Ah CATL',
  'lfp-prism-100-calb': '100Ah CALB',
  'lfp-prism-105-eve': '105Ah EVE',
  'lfp-prism-72-lishen': '72Ah Lishen',
  'lfp-prism-280-envision': '280Ah Envision',
  'ncm-prism-93-farasis': '93Ah NMC',
  'lfp-prism-100-sunwoda': '100Ah Sunwoda',
  'lfp-prism-100-rept': '100Ah REPT',
  'lfp-blade-byd': 'Blade 960',
  'lfp-prism-100-svolt': '100Ah SVOLT',
  'lfp-prism-100-ze': '100Ah Zenith',
};

export function fmtCellName(spec: Pick<CellSpec, 'id' | 'name'>, isEn: boolean): string {
  if (!isEn) return spec.name;
  return CELL_NAME_EN[spec.id] ?? spec.name;
}

export function fmtCellShortName(spec: Pick<CellSpec, 'id' | 'shortName'>, isEn: boolean): string {
  if (!isEn) return spec.shortName;
  return CELL_SHORT_EN[spec.id] ?? spec.shortName;
}

/* ===================== 2. BMS Models & Features ===================== */

export function fmtBmsBrand(brand: string, isEn: boolean): string {
  if (!isEn) return brand;
  if (brand === '蚂蚁 ANT') return 'ANT';
  if (brand === '通用') return 'Generic';
  return brand;
}

export function fmtBmsModelCode(model: string, isEn: boolean): string {
  if (!isEn) return model;
  return model
    .replace('智能 ', 'Smart ')
    .replace(' 同口', ' Common Port')
    .replace(' 分口', ' Separate Port');
}

export function fmtBmsModelTitle(model: Pick<BmsModel, 'brand' | 'model'>, isEn: boolean): string {
  if (!isEn) return `${model.brand} ${model.model}`;
  return `${fmtBmsBrand(model.brand, true)} ${fmtBmsModelCode(model.model, true)}`;
}

export function fmtBmsFeatureLabels(model: BmsModel, isEn: boolean): string[] {
  const out: string[] = [];
  if (model.activeBalance) {
    const amps = (model.balanceMa / 1000).toFixed(model.balanceMa % 1000 ? 1 : 0);
    out.push(isEn ? `Active Bal ${amps}A` : `主动均衡 ${amps}A`);
  } else {
    out.push(isEn ? `Passive Bal ${model.balanceMa}mA` : `被动均衡 ${model.balanceMa}mA`);
  }
  if (model.bluetooth) out.push(isEn ? 'Bluetooth' : '蓝牙');
  if (model.comm === 'can') out.push('CAN');
  if (model.comm === 'rs485') out.push('RS485');
  if (model.comm === 'both') out.push('CAN+485');
  out.push(
    isEn
      ? model.portType === 'common'
        ? 'Common Port'
        : 'Separate Port'
      : model.portType === 'common'
        ? '同口'
        : '分口',
  );
  return out;
}

/* ===================== 3. Mounted Components & Variants ===================== */

export const COMPONENT_NAME_EN: Record<EnclosureComponentType, string> = {
  soc_display: 'Smart SOC Display',
  power_switch: 'Main Power Switch',
  estop_switch: 'E-Stop Mushroom Button',
  anderson: 'Anderson SB50 Socket',
  charge_port: 'M23 Waterproof Charge Port',
  handle: 'Folding Handle',
  breather: 'IP67 Breather Valve',
  voltmeter: 'Analog Voltmeter Dial',
  waterproof_gland: 'M25 Cable Gland',
  hv_connector: '120A HV Storage Connector',
  label: 'Spec Nameplate Label',
};

export const COMPONENT_SHORT_EN: Record<EnclosureComponentType, string> = {
  soc_display: 'SOC Display',
  power_switch: 'Power Switch',
  estop_switch: 'E-Stop',
  anderson: 'Anderson SB50',
  charge_port: 'Charge Port',
  handle: 'Handle',
  breather: 'Breather Valve',
  voltmeter: 'Voltmeter',
  waterproof_gland: 'Cable Gland',
  hv_connector: '120A Connector',
  label: 'Spec Label',
};

export const COMPONENT_DESC_EN: Record<EnclosureComponentType, string> = {
  soc_display: 'Live pack voltage, capacity & SOC bar graph',
  power_switch: 'Illuminated power switch with ring color options',
  estop_switch: 'Industrial twist-reset safety emergency stop',
  anderson: 'High-current quick-disconnect output with flange holes',
  charge_port: 'Sealed M23 aviation charge port with dust cap',
  handle: '3505/3507 series folding carry handles',
  breather: 'ePTFE pressure equalization valve (IP67)',
  voltmeter: 'Ø72 analog voltage dial with glass lens',
  waterproof_gland: 'Sealed cable gland sized by wire OD',
  hv_connector: 'Orange high-voltage plug-in connector (+/- pins)',
  label: 'Auto-filled pack nameplate (model, specs, energy)',
};

export const VARIANT_LABEL_EN: Record<string, string> = {
  'lamp-green-power': 'Green Ring · Power',
  'lamp-blue-start': 'Blue Ring · Start',
  'lamp-amber-on': 'Amber Ring · ON',
  'lamp-red-stop': 'Red Ring · Stop',
  'rocker-red': 'Rocker Switch · Red',
  '3505-145-silver': '3505 · 145mm · Silver',
  '3505-160-silver': '3505 · 160mm · Silver',
  '3505-160-black': '3505 · 160mm · Black',
  '3507-200-silver': '3507 · 200mm · Silver',
  '3507-200-black': '3507 · 200mm · Black',
  '3507-240-chrome': '3507 · 240mm · Chrome',
  '3507-200-304': '3507 · 200mm · 304 SS',
  '3507-240-304': '3507 · 240mm · 304 SS',
};

export const VARIANT_SUB_EN: Record<string, string> = {
  'lamp-green-power': 'Ø22 Metal Button',
  'lamp-blue-start': 'Ø22 Metal Button',
  'lamp-amber-on': 'Ø22 Metal Button',
  'lamp-red-stop': 'Ø22 Metal Button',
  'rocker-red': 'High-current rocker',
  '3505-145-silver': 'Zinc seat · Standard',
  '3505-160-silver': 'Zinc seat · Standard',
  '3505-160-black': 'Zinc seat · Black',
  '3507-200-silver': 'Heavy-duty',
  '3507-200-black': 'Heavy-duty',
  '3507-240-chrome': 'Heavy-duty · Chrome',
  '3507-200-304': '304 Stainless · Heavy',
  '3507-240-304': '304 Stainless · Heavy',
  m12: 'Cable Ø3–6.5 · Hole Ø12',
  m16: 'Cable Ø4–8 · Hole Ø16',
  m20: 'Cable Ø6–12 · Hole Ø20',
  m25: 'Cable Ø9–17 · Hole Ø25',
  m32: 'Cable Ø13–21 · Hole Ø32',
  m40: 'Cable Ø16–28 · Hole Ø40',
};

export function fmtComponentName(type: EnclosureComponentType, isEn: boolean): string {
  return isEn ? (COMPONENT_NAME_EN[type] ?? COMPONENT_SPECS[type].name) : COMPONENT_SPECS[type].name;
}

export function fmtComponentShortName(type: EnclosureComponentType, isEn: boolean): string {
  return isEn
    ? (COMPONENT_SHORT_EN[type] ?? COMPONENT_SPECS[type].shortName)
    : COMPONENT_SPECS[type].shortName;
}

export function fmtComponentDesc(type: EnclosureComponentType, isEn: boolean): string {
  return isEn
    ? (COMPONENT_DESC_EN[type] ?? COMPONENT_SPECS[type].description)
    : COMPONENT_SPECS[type].description;
}

export function fmtVariantLabel(id: string | undefined, fallback: string, isEn: boolean): string {
  if (!isEn || !id) return fallback;
  return VARIANT_LABEL_EN[id] ?? fallback;
}

export function fmtVariantSub(id: string | undefined, fallback: string | undefined, isEn: boolean): string {
  if (!isEn || !id) return fallback ?? '';
  return VARIANT_SUB_EN[id] ?? fallback ?? '';
}

const CUTOUT_LABEL_EN: Record<string, string> = {
  面板安装孔: 'Panel cutout',
  船型开关孔: 'Rocker cutout',
  'Ø22 按钮孔': 'Ø22 button hole',
  'Ø22 急停孔': 'Ø22 e-stop hole',
  插座主孔: 'Socket main hole',
  法兰孔: 'Flange hole',
  'M23 航空口孔': 'M23 port hole',
  提手座孔: 'Handle slot',
  'M12 透气阀孔': 'M12 breather hole',
  表体安装孔: 'Dial mounting hole',
  'M12 格兰孔': 'M12 gland hole',
  'M16 格兰孔': 'M16 gland hole',
  'M20 格兰孔': 'M20 gland hole',
  'M25 格兰孔': 'M25 gland hole',
  'M32 格兰孔': 'M32 gland hole',
  'M40 格兰孔': 'M40 gland hole',
  连接器主孔: 'Connector main hole',
};

export function fmtCutoutLabel(label: string, isEn: boolean): string {
  if (!isEn) return label;
  return CUTOUT_LABEL_EN[label] ?? label;
}

/* ===================== 4. Use Case & Subtitle Colors ===================== */

export const USE_CASE_EN: Record<string, string> = {
  两轮车: 'E-Bike / Scooter',
  三轮车: 'E-Trike',
  低速四轮: 'Low-Speed EV',
  叉车: 'Forklift',
  储能: 'ESS Storage',
  房车: 'RV / Camper',
  观光车: 'Golf / Shuttle Cart',
  船舶: 'Marine',
  基站: 'Telecom Tower',
  路灯: 'Solar Streetlight',
};

export function fmtUseCase(uc: string | undefined, isEn: boolean): string {
  if (!uc) return '';
  return isEn ? (USE_CASE_EN[uc] ?? uc) : uc;
}

export const SUBTITLE_COLOR_EN: Record<string, string> = {
  '#ffffff': 'White',
  '#fde047': 'Bright Yellow',
  '#fbbf24': 'Amber',
  '#67e8f9': 'Cyan',
  '#86efac': 'Green',
  '#111827': 'Black',
};

export function fmtSubtitleColorLabel(value: string, zhLabel: string, isEn: boolean): string {
  return isEn ? (SUBTITLE_COLOR_EN[value.toLowerCase()] ?? value) : zhLabel;
}

/* ===================== 5. Outline Selection Label ===================== */

export function fmtOutlineSelectionLabel(
  outline: OutlinePoint[],
  sel: OutlineSelection,
  innerH: number,
  extra?: { keepOuts?: KeepOutZone[]; lid?: LidConfig },
  isEn = false,
): string {
  if (!isEn) return outlineSelectionLabel(outline, sel, innerH, extra);
  if (!sel) return '';
  if (sel.kind === 'height') return `Inner height H = ${Math.round(innerH)} mm`;
  if (sel.kind === 'keepout') {
    const z = extra?.keepOuts?.find((k) => k.id === sel.id);
    if (!z) return 'Keep-out zone';
    return z.shape === 'circle'
      ? `Keep-out Ø${Math.round(z.w)} · Center (${Math.round(z.x)}, ${Math.round(z.z)})`
      : `Keep-out ${Math.round(z.w)}×${Math.round(z.d)} · Center (${Math.round(z.x)}, ${Math.round(z.z)})`;
  }
  if (sel.kind === 'stepSplit' || sel.kind === 'stepHeight') {
    const lid = normalizeLid(extra?.lid);
    return `Stepped lid · Split ${(lid.stepAxis ?? 'x').toUpperCase()} ${Math.round(lid.stepSplitMm ?? 0)}mm · ΔH ${Math.round(lid.stepHeightMm ?? 0)}mm`;
  }
  if (sel.kind === 'dome' || sel.kind === 'domeHeight') {
    const lid = normalizeLid(extra?.lid);
    return `Dome ${Math.round(lid.domeWidthMm ?? 0)}×${Math.round(lid.domeDepthMm ?? 0)} · Center (${Math.round(lid.domeCenterXMm ?? 0)}, ${Math.round(lid.domeCenterZMm ?? 0)}) · H ${Math.round(lid.domeHeightMm ?? 0)}mm`;
  }
  if (sel.kind === 'vertex') {
    const p = outline[sel.index];
    if (!p) return '';
    const prev = edgeLength(outline, (sel.index - 1 + outline.length) % outline.length);
    const next = edgeLength(outline, sel.index);
    return `Vertex ${sel.index + 1} (${Math.round(p.x)}, ${Math.round(p.z)}) · Edges ${Math.round(prev)}/${Math.round(next)} mm`;
  }
  return `Wall S${sel.index + 1} · Length ${Math.round(edgeLength(outline, sel.index))} mm`;
}

/* ===================== 6. Demo Export Aspect Labels ===================== */

export const EXPORT_ASPECT_EN: Record<string, string> = {
  vertical: '9:16 Portrait',
  landscape: '16:9 Landscape',
};

export function fmtExportAspectLabel(id: string, zhLabel: string, isEn: boolean): string {
  return isEn ? (EXPORT_ASPECT_EN[id] ?? zhLabel) : zhLabel;
}
