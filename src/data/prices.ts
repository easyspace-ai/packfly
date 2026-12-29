import type { BusbarMaterialType } from '../types/pack';

/**
 * 用户价格覆盖：BOM/报价里写死的单价（电芯、汇流排、人工、BMS、支架）
 * 允许用户改并持久化。未设置的字段回退到代码默认值。
 */
export interface PriceOverrides {
  /** 电芯单价 CNY/支（覆盖当前型号默认价） */
  cellUnitPriceCny?: number;
  /** 汇流排材料价 CNY/kg，按材质 */
  busbarPricePerKg?: Partial<Record<BusbarMaterialType, number>>;
  /** 人工焊接费 CNY/焊点 */
  laborPerWeldCny?: number;
  /** BMS 基础价 CNY/套 */
  bmsBaseCny?: number;
  /** 支架单价 CNY/支电芯 */
  holderUnitCny?: number;
}

export const PRICE_OVERRIDES_KEY = 'packfly.priceOverrides.v1';

const BUSBAR_MATERIALS: BusbarMaterialType[] = ['nickel', 'copper', 'tinned'];
const MAX_PRICE = 1_000_000;

const isValidPrice = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= MAX_PRICE;

/** 剥离未知字段与非法数值，只保留合法价格。 */
export function sanitizePriceOverrides(input: unknown): PriceOverrides {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return {};
  const src = input as Record<string, unknown>;
  const out: PriceOverrides = {};
  if (isValidPrice(src.cellUnitPriceCny)) out.cellUnitPriceCny = src.cellUnitPriceCny;
  if (isValidPrice(src.laborPerWeldCny)) out.laborPerWeldCny = src.laborPerWeldCny;
  if (isValidPrice(src.bmsBaseCny)) out.bmsBaseCny = src.bmsBaseCny;
  if (isValidPrice(src.holderUnitCny)) out.holderUnitCny = src.holderUnitCny;
  if (typeof src.busbarPricePerKg === 'object' && src.busbarPricePerKg !== null) {
    const perKg: Partial<Record<BusbarMaterialType, number>> = {};
    const raw = src.busbarPricePerKg as Record<string, unknown>;
    for (const m of BUSBAR_MATERIALS) {
      if (isValidPrice(raw[m])) perKg[m] = raw[m];
    }
    if (Object.keys(perKg).length > 0) out.busbarPricePerKg = perKg;
  }
  return out;
}

export function loadPriceOverrides(): PriceOverrides {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(PRICE_OVERRIDES_KEY);
    if (!raw) return {};
    return sanitizePriceOverrides(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function savePriceOverrides(p: PriceOverrides): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(PRICE_OVERRIDES_KEY, JSON.stringify(sanitizePriceOverrides(p)));
  } catch {
    // 存储不可用（隐私模式/配额）时静默失败，不影响设计流程
  }
}
