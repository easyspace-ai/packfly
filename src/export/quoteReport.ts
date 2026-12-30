import type { PackSnapshot, PackStats } from '../types/pack';
import type { BomSummary } from '../utils/packEngineering';

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
}

export interface QuoteTerms {
  marginPct: number;
  qty: number;
  taxPct: number;
  extraCny: number;
}

/** 报价单 HTML（打印为 PDF 用），含阶梯价表 */
export function buildQuoteHtml(params: {
  projectName: string;
  snapshot: PackSnapshot;
  stats: PackStats;
  bom: BomSummary;
  terms: QuoteTerms;
  includeCosts: boolean;
}): string {
  const { projectName, snapshot, stats, bom, terms, includeCosts } = params;
  const unitCost = bom.grandTotalCny + terms.extraCny;
  const unitPrice = (unitCost * (1 + terms.marginPct / 100) * (1 + terms.taxPct / 100));
  const tiers = [1, 10, 50, 100, 500].map((q) => {
    const discount = q >= 500 ? 0.88 : q >= 100 ? 0.92 : q >= 50 ? 0.95 : q >= 10 ? 0.98 : 1;
    return { q, unit: unitPrice * discount, total: unitPrice * discount * q };
  });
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
    ? `<p>材料合计 ¥${bom.materialTotalCny.toFixed(2)} · 人工焊接 ¥${bom.laborAndWeldingCny.toFixed(2)} · 成本 ¥${unitCost.toFixed(2)}（¥${bom.costPerWhCny.toFixed(2)}/Wh）</p>`
    : ''
}
<h2>阶梯报价（含税 ${terms.taxPct}%）</h2>
<table><thead><tr><th>数量（套）</th><th class="r">含税单价</th><th class="r">总价</th></tr></thead>
<tbody>${tiers.map((t) => `<tr${t.q === terms.qty ? ' class="total"' : ''}><td>${t.q}</td><td class="r">¥${t.unit.toFixed(2)}</td><td class="r">¥${t.total.toFixed(2)}</td></tr>`).join('')}</tbody></table>
<p class="total">本次数量 ${terms.qty} 套，含税单价 ¥${(tiers.find((t) => t.q >= terms.qty)?.unit ?? unitPrice).toFixed(2)}</p>`;
}
