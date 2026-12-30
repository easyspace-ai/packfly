import type { BmsConfig } from '../types/pack';

/**
 * BMS 型号库（选型选型）。
 *
 * 数据口径：蚂蚁 ANT 主动均衡系列型号命名/电流档来自参考视频选型界面，
 * 串数范围、尺寸、重量、价格为行业通用估算值，待供应商校准——
 * UI 与交付说明均已标注。扩充目录：在 BMS_MODELS 加一行即可，
 * 3D/BOM/DFM/询盘推荐全部按字段走。
 */

export type BmsPortType = 'common' | 'separate'; // 同口 / 分口

export interface BmsModel {
  id: string;
  brand: string;
  /** 型号名，如 24ZH-200A */
  model: string;
  seriesMin: number;
  seriesMax: number;
  /** 持续电流 A */
  currentA: number;
  /** 均衡电流 mA（主动均衡为 1000 级，被动 30~100） */
  balanceMa: number;
  activeBalance: boolean;
  bluetooth: boolean;
  /** 通讯：'can' | 'rs485' | 'both' | undefined */
  comm?: 'can' | 'rs485' | 'both';
  portType: BmsPortType;
  tempProbes: number;
  /** 外形尺寸 mm（长×宽×厚） */
  dimsMm: { l: number; w: number; t: number };
  weightG: number;
  priceCny: number;
}

const ant = (
  currentA: number,
  dimsMm: BmsModel['dimsMm'],
  weightG: number,
  priceCny: number,
): BmsModel => ({
  id: `ant-24zh-${currentA}`,
  brand: '蚂蚁 ANT',
  model: `24ZH-${currentA}A`,
  seriesMin: 7,
  seriesMax: 24,
  currentA,
  balanceMa: 1000,
  activeBalance: true,
  bluetooth: true,
  comm: 'rs485',
  portType: 'common',
  tempProbes: 2,
  dimsMm,
  weightG,
  priceCny,
});

const generic = (
  id: string,
  model: string,
  series: number,
  currentA: number,
  portType: BmsPortType,
  dimsMm: BmsModel['dimsMm'],
  weightG: number,
  priceCny: number,
  extra?: Partial<BmsModel>,
): BmsModel => ({
  id,
  brand: '通用',
  model,
  seriesMin: series,
  seriesMax: series,
  currentA,
  balanceMa: 50,
  activeBalance: false,
  bluetooth: false,
  portType,
  tempProbes: 1,
  dimsMm,
  weightG,
  priceCny,
  ...extra,
});

export const BMS_MODELS: BmsModel[] = [
  // 蚂蚁 ANT 主动均衡全系（7–24S 通用，蓝牙 + RS485，主动均衡 1A）
  ant(50, { l: 138, w: 88, t: 16 }, 260, 268),
  ant(80, { l: 152, w: 92, t: 16 }, 310, 318),
  ant(100, { l: 165, w: 95, t: 18 }, 360, 368),
  ant(150, { l: 185, w: 102, t: 18 }, 450, 468),
  ant(200, { l: 205, w: 110, t: 20 }, 560, 568),
  ant(300, { l: 235, w: 125, t: 22 }, 780, 798),
  ant(420, { l: 260, w: 140, t: 24 }, 1050, 1098),
  // 通用同口/分口保护板（被动均衡，无蓝牙）
  generic('gen-13s40-common', '13S 40A 同口', 13, 40, 'common', { l: 110, w: 70, t: 12 }, 120, 88),
  generic('gen-16s60-common', '16S 60A 同口', 16, 60, 'common', { l: 125, w: 75, t: 12 }, 150, 118),
  generic('gen-20s80-common', '20S 80A 同口', 20, 80, 'common', { l: 140, w: 80, t: 14 }, 190, 148),
  generic('gen-16s100-separate', '16S 100A 分口', 16, 100, 'separate', { l: 150, w: 85, t: 15 }, 230, 168),
  generic('gen-24s150-separate', '24S 150A 分口', 24, 150, 'separate', { l: 175, w: 95, t: 16 }, 320, 228),
  // 通用智能板（蓝牙 + CAN，主动均衡）
  generic('gen-smart-16s100', '智能 16S 100A', 16, 100, 'common', { l: 160, w: 90, t: 16 }, 300, 248, {
    balanceMa: 600,
    activeBalance: true,
    bluetooth: true,
    comm: 'can',
    tempProbes: 2,
  }),
  generic('gen-smart-24s200', '智能 24S 200A', 24, 200, 'common', { l: 200, w: 105, t: 18 }, 480, 398, {
    balanceMa: 800,
    activeBalance: true,
    bluetooth: true,
    comm: 'both',
    tempProbes: 2,
  }),
];

export function getBmsModel(modelId: string | undefined): BmsModel | undefined {
  if (!modelId) return undefined;
  return BMS_MODELS.find((m) => m.id === modelId);
}

export function bmsSeriesInRange(model: BmsModel, series: number): boolean {
  return series >= model.seriesMin && series <= model.seriesMax;
}

export function bmsFeatureLabels(model: BmsModel): string[] {
  const out: string[] = [];
  if (model.activeBalance) out.push(`主动均衡 ${(model.balanceMa / 1000).toFixed(model.balanceMa % 1000 ? 1 : 0)}A`);
  else out.push(`被动均衡 ${model.balanceMa}mA`);
  if (model.bluetooth) out.push('蓝牙');
  if (model.comm === 'can') out.push('CAN');
  if (model.comm === 'rs485') out.push('RS485');
  if (model.comm === 'both') out.push('CAN+485');
  out.push(model.portType === 'common' ? '同口' : '分口');
  return out;
}

export function bmsModelTitle(model: BmsModel): string {
  return `${model.brand} ${model.model}`;
}

/** 选中型号后落到 BmsConfig 的字段（串数保持方案串数，采样口径不变）。 */
export function bmsConfigForModel(model: BmsModel, series: number): BmsConfig {
  return {
    modelId: model.id,
    series,
    currentA: model.currentA,
    balanceMa: model.balanceMa,
    tempProbes: model.tempProbes,
  };
}

export interface BmsRecommendInput {
  series: number;
  /** 需要的持续电流 A（已含余量口径由调用方决定） */
  currentA: number;
  features?: string[];
}

/**
 * 询盘/默认推荐：规则简单可解释——
 * 1) 串数必须落在型号范围内（硬过滤）；
 * 2) 客户要蓝牙/主动均衡/通讯 -> 只留带对应功能的型号；
 * 3) 电流取「够用最小档」（>= 需求），全不够取最大档；
 * 4) 无功能要求时优先通用板（便宜），蚂蚁全系作大电流兜底。
 * 返回型号 + 人话理由（进询盘时间线/约束核对）。
 */
export function recommendBms(input: BmsRecommendInput): { model: BmsModel; reason: string } | null {
  const feats = input.features ?? [];
  const wantBt = feats.includes('bluetooth');
  const wantBalance = feats.includes('balance');
  const wantComm = feats.includes('comm');
  let pool = BMS_MODELS.filter((m) => bmsSeriesInRange(m, input.series));
  if (pool.length === 0) return null;
  const reasons: string[] = [`${input.series}S 在串数范围内`];
  if (wantBt) {
    const f = pool.filter((m) => m.bluetooth);
    if (f.length) { pool = f; reasons.push('客户要蓝牙，只选带蓝牙型号'); }
  }
  if (wantBalance) {
    const f = pool.filter((m) => m.activeBalance);
    if (f.length) { pool = f; reasons.push('客户要主动均衡，只选主动均衡型号'); }
  }
  if (wantComm) {
    const f = pool.filter((m) => m.comm);
    if (f.length) { pool = f; reasons.push('客户要通讯，只选带 CAN/485 型号'); }
  }
  if (!wantBt && !wantBalance && !wantComm) {
    const genericPool = pool.filter((m) => m.brand === '通用' && m.currentA >= input.currentA);
    if (genericPool.length) {
      pool = genericPool;
      reasons.push('无智能功能要求，优先通用板控成本');
    }
  }
  const sorted = [...pool].sort((a, b) => a.currentA - b.currentA || a.priceCny - b.priceCny);
  const pick = sorted.find((m) => m.currentA >= input.currentA) ?? sorted[sorted.length - 1];
  reasons.push(
    pick.currentA >= input.currentA
      ? `持续电流 ${pick.currentA}A ≥ 需求 ${Math.round(input.currentA)}A，取够用最小档`
      : `库内最大档 ${pick.currentA}A 仍小于需求 ${Math.round(input.currentA)}A，需与客户确认限流或并联方案`,
  );
  return { model: pick, reason: reasons.join('；') };
}
