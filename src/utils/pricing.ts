export interface QuoteTermsInput {
  /** 目标销售毛利率 %（例如 22 表示售价中毛利占 22%） */
  marginPct: number;
  /** 报价套数 */
  qty: number;
  /** 增值税率 %（例如 13 表示 13%） */
  taxPct: number;
  /** 单套附加费 CNY（老化测试 / 包装 / 辅料损耗） */
  extraCny: number;
}

export interface QuoteTierRow {
  qty: number;
  discount: number;
  unitExTaxCny: number;
  unitInclTaxCny: number;
  totalInclTaxCny: number;
}

export interface QuoteBreakdown {
  unitCostCny: number;
  baseExTaxPriceCny: number;
  baseInclTaxPriceCny: number;
  appliedDiscount: number;
  unitExTaxCny: number;
  unitInclTaxCny: number;
  unitProfitCny: number;
  batchTotalInclTaxCny: number;
  tiers: QuoteTierRow[];
}

export const QUOTE_TIER_QTYS = [1, 10, 50, 100, 500] as const;

export function tierDiscountForQty(qty: number): number {
  if (qty >= 500) return 0.88;
  if (qty >= 100) return 0.92;
  if (qty >= 50) return 0.95;
  if (qty >= 10) return 0.98;
  return 1;
}

/**
 * 统一报价引擎：报价台与导出 PDF/HTML 报价单共用同一套口径。
 * 公式：
 *   单套成本 = BOM 总成本 + 单套附加费
 *   未税基准售价 = 单套成本 / (1 - 销售毛利率)
 *   含税单价 = 未税单价 × (1 + 税率) × 阶梯折扣
 */
export function computeQuoteBreakdown(
  bomGrandTotalCny: number,
  terms: QuoteTermsInput,
): QuoteBreakdown {
  const safeCost = Math.max(0, Number.isFinite(bomGrandTotalCny) ? bomGrandTotalCny : 0);
  const safeExtra = Math.max(0, Number.isFinite(terms.extraCny) ? terms.extraCny : 0);
  const safeMargin = Math.min(85, Math.max(0, Number.isFinite(terms.marginPct) ? terms.marginPct : 22));
  const safeTax = Math.min(30, Math.max(0, Number.isFinite(terms.taxPct) ? terms.taxPct : 13));
  const safeQty = Math.max(1, Math.round(Number.isFinite(terms.qty) ? terms.qty : 1));

  const unitCostCny = safeCost + safeExtra;
  const baseExTaxPriceCny = unitCostCny / Math.max(0.15, 1 - safeMargin / 100);
  const taxMultiplier = 1 + safeTax / 100;
  const baseInclTaxPriceCny = baseExTaxPriceCny * taxMultiplier;

  const appliedDiscount = tierDiscountForQty(safeQty);
  const unitExTaxCny = Math.round(baseExTaxPriceCny * appliedDiscount * 100) / 100;
  const unitInclTaxCny = Math.round(unitExTaxCny * taxMultiplier * 100) / 100;
  const unitProfitCny = Math.round((unitExTaxCny - unitCostCny) * 100) / 100;
  const batchTotalInclTaxCny = Math.round(unitInclTaxCny * safeQty * 100) / 100;

  const tiers: QuoteTierRow[] = QUOTE_TIER_QTYS.map((q) => {
    const discount = tierDiscountForQty(q);
    const exTax = Math.round(baseExTaxPriceCny * discount * 100) / 100;
    const inclTax = Math.round(exTax * taxMultiplier * 100) / 100;
    return {
      qty: q,
      discount,
      unitExTaxCny: exTax,
      unitInclTaxCny: inclTax,
      totalInclTaxCny: Math.round(inclTax * q * 100) / 100,
    };
  });

  return {
    unitCostCny,
    baseExTaxPriceCny,
    baseInclTaxPriceCny,
    appliedDiscount,
    unitExTaxCny,
    unitInclTaxCny,
    unitProfitCny,
    batchTotalInclTaxCny,
    tiers,
  };
}
