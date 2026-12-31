import type { PackSnapshot, PackStats } from '../types/pack';
import type { BomSummary } from '../utils/packEngineering';
import { computeQuoteBreakdown, type QuoteTermsInput } from '../utils/pricing';

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
}

export type QuoteTerms = QuoteTermsInput;

/** 报价单 HTML（打印为 PDF 用），与报价台共用统一核算口径 */
export function buildQuoteHtml(params: {
  projectName: string;
  snapshot: PackSnapshot;
  stats: PackStats;
  bom: BomSummary;
  terms: QuoteTerms;
  includeCosts: boolean;
}): string {
  const { projectName, snapshot, stats, bom, terms, includeCosts } = params;
  const pricing = computeQuoteBreakdown(bom.grandTotalCny, terms);
  const rows = bom.items
    .map(
      (i) =>
        `<tr><td>${esc(i.category)}</td><td>${esc(i.name)}</td><td>${esc(i.spec)}</td><td class="r">${i.qty} ${esc(i.unit)}</td>` +
        (includeCosts
          ? `<td class="r">¥${i.unitPriceCny.toFixed(2)}</td><td class="r">¥${i.subtotalCny.toFixed(2)}</td>`
          : '') +
        `<td class="r">${i.weightKg.toFixed(2)} kg</td></tr>`,
    )
    .join('');
  return `
<h1>${esc(projectName)} 报价单</h1>
<p class="muted">${stats.seriesCount}S · ${stats.cellCount} 支电芯 · ${stats.nominalVoltage.toFixed(1)}V · ${stats.capacityAh.toFixed(1)}Ah · ${stats.energyKwh.toFixed(2)}kWh · 外形 ${stats.outerDims.w.toFixed(0)}×${stats.outerDims.d.toFixed(0)}×${stats.outerDims.h.toFixed(0)}mm · 总重约 ${stats.totalWeightKg.toFixed(1)}kg</p>
<p class="muted">电芯型号 ${esc(snapshot.cellModelId)} · 生成日期 ${new Date().toISOString().slice(0, 10)} · 本报价为方案阶段估算，正式价格以样品确认后为准。</p>
<p class="muted">产品标识：型号 ${stats.seriesCount}S${Math.max(1, Math.round(stats.avgParallel))}P · 规格 ${stats.nominalVoltage.toFixed(0)}V ${stats.capacityAh.toFixed(0)}Ah${snapshot.labelInfo?.code?.trim() ? ` · 唯一编码 ${esc(snapshot.labelInfo.code.trim())}` : ''}${snapshot.labelInfo?.manufacturer?.trim() ? ` · 厂家 ${esc(snapshot.labelInfo.manufacturer.trim())}` : ''}${snapshot.labelInfo?.productionDate?.trim() ? ` · 生产日期 ${esc(snapshot.labelInfo.productionDate.trim())}` : ''}</p>
<h2>BOM 明细</h2>
<table><thead><tr><th>类别</th><th>名称</th><th>规格</th><th class="r">数量</th>${includeCosts ? '<th class="r">单价</th><th class="r">小计</th>' : ''}<th class="r">重量</th></tr></thead>
<tbody>${rows}</tbody></table>
${
  includeCosts
    ? `<p>材料合计 ¥${bom.materialTotalCny.toFixed(2)} · 人工焊接 ¥${bom.laborAndWeldingCny.toFixed(2)} · 附加费 ¥${terms.extraCny.toFixed(2)} · 单套成本 ¥${pricing.unitCostCny.toFixed(2)}（¥${bom.costPerWhCny.toFixed(2)}/Wh）</p>`
    : ''
}
<h2>阶梯报价（含税 ${terms.taxPct}%）</h2>
<table><thead><tr><th>数量（套）</th><th class="r">折扣系数</th><th class="r">未税单价</th><th class="r">含税单价</th><th class="r">含税总价</th></tr></thead>
<tbody>${pricing.tiers
    .map(
      (t) =>
        `<tr${t.qty === terms.qty ? ' class="total"' : ''}><td>${t.qty}</td><td class="r">${Math.round(t.discount * 100)}%</td><td class="r">¥${t.unitExTaxCny.toFixed(2)}</td><td class="r">¥${t.unitInclTaxCny.toFixed(2)}</td><td class="r">¥${t.totalInclTaxCny.toFixed(2)}</td></tr>`,
    )
    .join('')}</tbody></table>
<p class="total">本次数量 ${terms.qty} 套（折扣 ${Math.round(pricing.appliedDiscount * 100)}%），含税单价 ¥${pricing.unitInclTaxCny.toFixed(2)}，含税总价 ¥${pricing.batchTotalInclTaxCny.toFixed(2)}</p>`;
}
