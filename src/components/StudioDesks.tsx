import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import {
  BusbarConfig,
  CellInstance,
  CellSpec,
  EnclosureCutout,
  EnclosureDims,
  PackSnapshot,
  PackStats,
} from '../types/pack';
import {
  BomSummary,
  DfmCheckItem,
  ThermalBusbarEstimate,
  exportBomCsv,
  exportLayoutDxf,
  exportProjectJson,
  exportSopSvg,
} from '../utils/packEngineering';
import { exportStep, exportStlZip, exportUnfoldDxf, downloadBlob } from '../export/delivery';
import { busbarFlatDxf, exportDeliveryPack, holderDxf, samplingSvg } from '../export/deliveryPack';
import { unfoldMode } from '../export/unfoldDxf';
import { computeQuoteBreakdown } from '../utils/pricing';
import { useI18n } from '../contexts/I18nContext';
import { fmtCutoutLabel } from '../utils/i18nData';

/* ---------- 1. Quote Desk (BOM + Commercial Margin Calculator) ---------- */
interface QuoteDeskProps {
  bom: BomSummary;
  stats: PackStats;
  packLabel: string;
  projectName: string;
  onNotify: (msg: string) => void;
}

export function QuoteDesk({ bom, stats, packLabel, projectName, onNotify }: QuoteDeskProps) {
  const { isEn, tr } = useI18n();
  const [marginPct, setMarginPct] = useState(22);
  const [taxPct, setTaxPct] = useState(13);
  const [qty, setQty] = useState(10);
  const [extraCny, setExtraCny] = useState(80);

  const pricing = computeQuoteBreakdown(bom.grandTotalCny, {
    marginPct,
    taxPct,
    qty,
    extraCny,
  });

  return (
    <div className="cad-scroll h-full overflow-y-auto bg-(--bg) p-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-[20px] font-bold tracking-tight text-(--ink)">
              {tr(`报价核算 · ${projectName}（${packLabel}）`, `Quote · ${projectName} (${packLabel})`)}
            </h1>
            <p className="mt-1 text-[13px] text-(--ink-2)">
              {tr(
                `实时联动 3D BOM 物料、焊点与箱体尺寸 · ${stats.nominalVoltage}V · ${stats.capacityAh}Ah · ${stats.energyKwh} kWh · 与导出报价单统一含税口径`,
                `Live-linked to 3D BOM, welds & enclosure · ${stats.nominalVoltage}V · ${stats.capacityAh}Ah · ${stats.energyKwh} kWh`,
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              exportBomCsv(bom, packLabel);
              onNotify(tr(`已导出报价明细 BOM：OpenPack_BOM_${packLabel}.csv`, `Exported BOM: OpenPack_BOM_${packLabel}.csv`));
            }}
            className="flex items-center gap-1.5 rounded-lg bg-(--accent-bg) px-4 py-2 text-[12.5px] font-semibold text-white transition-colors hover:bg-(--accent-bg-hover)"
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>{tr('导出 BOM (.csv)', 'Export BOM (.csv)')}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
          <div className="studio-panel rounded-xl p-4">
            <div className="text-[12px] text-(--muted)">{tr('单套总成本（含附加）', 'Unit cost (incl. extra)')}</div>
            <div className="mt-1.5 text-[22px] font-bold font-mono-num text-(--ink)">
              ¥{pricing.unitCostCny.toFixed(0)}
            </div>
          </div>
          <div className="rounded-xl bg-(--accent-bg) p-4 text-white shadow-sm">
            <div className="text-[12px] text-white/80">{tr(`建议含税单价（${taxPct}%）`, `Unit price (${taxPct}% VAT)`)}</div>
            <div className="mt-1.5 text-[22px] font-bold font-mono-num">
              ¥{pricing.unitInclTaxCny.toLocaleString(isEn ? 'en-US' : 'zh-CN', { maximumFractionDigits: 2 })}
            </div>
          </div>
          <div className="studio-panel rounded-xl p-4">
            <div className="text-[12px] text-(--muted)">
              {tr(`单套未税毛利（折扣 ${Math.round(pricing.appliedDiscount * 100)}%）`, `Unit margin (disc. ${Math.round(pricing.appliedDiscount * 100)}%)`)}
            </div>
            <div className="mt-1.5 text-[22px] font-bold font-mono-num text-(--pass)">
              ¥{pricing.unitProfitCny.toFixed(0)}
            </div>
          </div>
          <div className="studio-panel rounded-xl p-4">
            <div className="text-[12px] text-(--muted)">{tr(`批量含税总额（${qty} 套）`, `Batch total (${qty} sets)`)}</div>
            <div className="mt-1.5 text-[22px] font-bold font-mono-num text-(--ink)">
              ¥{pricing.batchTotalInclTaxCny.toLocaleString(isEn ? 'en-US' : 'zh-CN', { maximumFractionDigits: 0 })}
            </div>
          </div>
        </div>

        <div className="studio-panel grid grid-cols-1 gap-5 rounded-xl p-5 sm:grid-cols-4">
          <label className="space-y-2">
            <div className="flex justify-between text-[12.5px]">
              <span className="font-medium text-(--ink-2)">{tr('目标销售毛利率', 'Target margin')}</span>
              <span className="font-mono-num font-semibold text-(--ink)">{marginPct}%</span>
            </div>
            <input
              type="range"
              min={5}
              max={55}
              value={marginPct}
              onChange={(e) => setMarginPct(Number(e.target.value))}
              className="cad-slider w-full"
            />
          </label>
          <label className="space-y-2">
            <div className="flex justify-between text-[12.5px]">
              <span className="font-medium text-(--ink-2)">{tr('增值税率', 'Tax / VAT rate')}</span>
              <span className="font-mono-num font-semibold text-(--ink)">{taxPct}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={16}
              value={taxPct}
              onChange={(e) => setTaxPct(Number(e.target.value))}
              className="cad-slider w-full"
            />
          </label>
          <label className="space-y-2">
            <div className="flex justify-between text-[12.5px]">
              <span className="font-medium text-(--ink-2)">{tr('报价套数', 'Order quantity')}</span>
              <span className="font-mono-num font-semibold text-(--ink)">{tr(`${qty} 套`, `${qty} pcs`)}</span>
            </div>
            <input
              type="range"
              min={1}
              max={500}
              value={qty}
              onChange={(e) => setQty(Number(e.target.value))}
              className="cad-slider w-full"
            />
          </label>
          <label className="space-y-2">
            <div className="flex justify-between text-[12.5px]">
              <span className="font-medium text-(--ink-2)">{tr('老化测试 / 包装费', 'Aging & packing')}</span>
              <span className="font-mono-num font-semibold text-(--ink)">¥{extraCny}</span>
            </div>
            <input
              type="range"
              min={0}
              max={600}
              step={10}
              value={extraCny}
              onChange={(e) => setExtraCny(Number(e.target.value))}
              className="cad-slider w-full"
            />
          </label>
        </div>

        <div className="studio-panel overflow-x-auto rounded-xl">
          <table className="w-full border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-(--divider) bg-(--header) text-[12px] font-semibold text-(--ink-2)">
                <th className="px-4 py-3">{tr('类别', 'Category')}</th>
                <th className="px-4 py-3">{tr('物料与规格', 'Item & spec')}</th>
                <th className="px-4 py-3 text-right">{tr('数量', 'Qty')}</th>
                <th className="px-4 py-3 text-right">{tr('单价', 'Unit price')}</th>
                <th className="px-4 py-3 text-right">{tr('小计', 'Subtotal')}</th>
                <th className="px-4 py-3 text-right">{tr('重量', 'Weight')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-(--divider)">
              {bom.items.map((row) => (
                <tr key={row.id} className="transition-colors hover:bg-(--surface-2)">
                  <td className="px-4 py-3 text-(--muted) whitespace-nowrap">{row.category}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-(--ink)">{row.name}</div>
                    <div className="text-[11.5px] text-(--muted)">{row.spec}</div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num whitespace-nowrap">
                    {row.qty} {row.unit}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num whitespace-nowrap text-(--ink-2)">
                    ¥{row.unitPriceCny.toFixed(2)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num font-semibold whitespace-nowrap text-(--ink)">
                    ¥{row.subtotalCny.toFixed(2)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num whitespace-nowrap text-(--ink-2)">
                    {row.weightKg.toFixed(2)} kg
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ---------- 2. Workshop Delivery Desk ---------- */
interface WorkshopDeskProps {
  dfmChecks: DfmCheckItem[];
  thermal: ThermalBusbarEstimate;
  bom: BomSummary;
  snapshot: PackSnapshot;
  cells: CellInstance[];
  spec: CellSpec;
  enclosure: EnclosureDims;
  busbarConfig: BusbarConfig;
  stats: PackStats;
  cutouts: EnclosureCutout[];
  packLabel: string;
  onNotify: (msg: string) => void;
}

export function WorkshopDesk({
  dfmChecks,
  thermal,
  bom,
  snapshot,
  cells,
  spec,
  enclosure,
  busbarConfig,
  stats,
  cutouts,
  packLabel,
  onNotify,
}: WorkshopDeskProps) {
  const { isEn, tr } = useI18n();
  const mode = unfoldMode(snapshot.outline);

  return (
    <div className="cad-scroll h-full overflow-y-auto bg-(--bg) p-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-[20px] font-bold tracking-tight text-(--ink)">
              <Wrench className="h-5 w-5 text-(--accent)" />
              <span>{tr(`车间交付中心 · ${packLabel}`, `Manufacturing & Delivery · ${packLabel}`)}</span>
            </h1>
            <p className="mt-1 text-[13px] text-(--ink-2)">
              {tr(
                '一键车间交付包（钣金展开/汇流片展开/支架孔位/采样落点/BOM/STL/STEP），也可单独下载每份文件。',
                'Download the full manufacturing kit (flat patterns, busbars, holders, sense diagram, BOM, STL, STEP) or individual files.',
              )}
            </p>
          </div>
          <span className="rounded-lg border border-(--border) bg-(--surface) px-3 py-1.5 text-[12px] font-mono-num font-medium text-(--ink-soft)">
            {tr(
              `汇流排温升 ΔT +${thermal.estTempRiseC}°C · 焊点 ${bom.weldPointsCount} 个`,
              `Busbar ΔT +${thermal.estTempRiseC}°C · ${bom.weldPointsCount} welds`,
            )}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
          {[
            {
              icon: FileSpreadsheet,
              color: 'text-(--pass)',
              title: tr('BOM 物料清单 (.csv)', 'BOM Spreadsheet (.csv)'),
              desc: tr('含单价、重量与工费', 'Costs, weights & labor'),
              onClick: () => {
                exportBomCsv(bom, packLabel);
                onNotify(tr(`已导出 BOM：OpenPack_BOM_${packLabel}.csv`, `Exported BOM: OpenPack_BOM_${packLabel}.csv`));
              },
            },
            {
              icon: FileCode2,
              color: 'text-(--accent)',
              title: tr('电芯排布图 (.dxf)', 'Cell Layout (.dxf)'),
              desc: tr('直接导入 CAD / 激光机', 'Ready for CAD / laser'),
              onClick: () => {
                exportLayoutDxf(cells, spec, enclosure, packLabel);
                onNotify(tr(`已导出排布图：OpenPack_排布图_${packLabel}.dxf`, `Exported layout DXF (${packLabel})`));
              },
            },
            {
              icon: ImageIcon,
              color: 'text-(--warn)',
              title: tr('产线 SOP 图 (.svg)', 'Assembly SOP (.svg)'),
              desc: tr('极性 / 串组防错指导', 'Polarity & series guide'),
              onClick: () => {
                exportSopSvg(cells, spec, enclosure, stats, packLabel);
                onNotify(tr(`已导出 SOP 极性图：OpenPack_SOP摆芯图_${packLabel}.svg`, `Exported SOP SVG (${packLabel})`));
              },
            },
            {
              icon: Download,
              color: 'text-(--purple)',
              title: tr('车间交付包 (.zip)', 'Full Delivery Kit (.zip)'),
              desc: tr('展开/汇流片/支架/采样/BOM/STL/STEP 全套', 'DXF, busbar, holder, BOM, STL, STEP'),
              onClick: () => {
                const fails = dfmChecks.filter((c) => c.category === '合规红线' && c.status === 'fail');
                if (
                  fails.length > 0 &&
                  !window.confirm(
                    tr(
                      `⚠ 合规红线存在 ${fails.length} 项阻断未整改：\n${fails.map((c) => `· ${c.title}`).join('\n')}\n\n仍要导出车间交付包吗？阻断项将留痕在交付说明与合规清单中。`,
                      `⚠ ${fails.length} compliance blocker(s) remain unresolved:\n${fails.map((c) => `· ${c.title}`).join('\n')}\n\nExport the delivery kit anyway?`,
                    ),
                  )
                ) {
                  return;
                }
                exportDeliveryPack({
                  snapshot,
                  spec,
                  stats,
                  bom,
                  busbar: busbarConfig,
                  label: packLabel,
                  complianceItems: dfmChecks
                    .filter((c) => c.category === '合规红线')
                    .map((c) => ({
                      id: c.id,
                      title: c.title,
                      detail: c.detail,
                      status: c.status,
                      basis: c.basis ?? '',
                      advice: c.advice ?? '',
                      cellIds: c.cellIds,
                      componentIds: c.componentIds,
                    })),
                });
                onNotify(tr(`已导出车间交付包：OpenPack_车间交付包_${packLabel}.zip`, `Exported delivery kit (.zip)`));
              },
            },
            {
              icon: FileCode2,
              color: 'text-(--warn-strong)',
              title: tr('钣金展开图 (.dxf)', 'Sheet-Metal Unfold (.dxf)'),
              desc:
                mode === 'one-piece'
                  ? tr('一体式净展开：底板连翻边，角部缺口', 'One-piece flat pattern with reliefs')
                  : mode === 'two-piece'
                    ? tr('两件式：底/盖板+侧壁条（凹轮廓）', 'Two-piece base/lid + sidewall strip')
                    : tr('六面展开+折弯线+开孔', '6-panel unfold + bends + cutouts'),
              onClick: () => {
                exportUnfoldDxf(snapshot, packLabel);
                onNotify(tr('已导出钣金展开 DXF', 'Exported sheet-metal unfold DXF'));
              },
            },
            {
              icon: FileCode2,
              color: 'text-(--orange)',
              title: tr('汇流片展开 (.dxf)', 'Busbar Flat Pattern (.dxf)'),
              desc: tr('激光下料条+焊点位', 'Laser-cut strips & weld points'),
              onClick: () => {
                downloadBlob(busbarFlatDxf(snapshot, spec, busbarConfig), `OpenPack_汇流片展开_${packLabel}.dxf`, 'application/dxf');
                onNotify(tr('已导出汇流片展开 DXF', 'Exported busbar flat DXF'));
              },
            },
            {
              icon: FileCode2,
              color: 'text-(--cyan)',
              title: tr('支架孔位图 (.dxf)', 'Holder Plate (.dxf)'),
              desc: tr('支架板外形+全部孔位', 'Holder contour & hole pattern'),
              onClick: () => {
                downloadBlob(holderDxf(snapshot, spec), `OpenPack_支架孔位_${packLabel}.dxf`, 'application/dxf');
                onNotify(tr('已导出支架孔位 DXF', 'Exported holder DXF'));
              },
            },
            {
              icon: ImageIcon,
              color: 'text-(--fail)',
              title: tr('采样落点图 (.svg)', 'BMS Sense Harness (.svg)'),
              desc: tr('B0–Bn 落点+期望电压表', 'B0–Bn tap points & voltages'),
              onClick: () => {
                downloadBlob(samplingSvg(snapshot, spec), `OpenPack_采样落点_${packLabel}.svg`, 'image/svg+xml');
                onNotify(tr('已导出采样落点图，插 BMS 前逐 pin 复测', 'Exported sense diagram — verify pins before plugging BMS'));
              },
            },
            {
              icon: Download,
              color: 'text-(--purple)',
              title: tr('分件 STL (.zip)', 'Part STLs (.zip)'),
              desc: tr('箱体/盖板/支架/电芯', 'Body / lid / holders / cells'),
              onClick: () => {
                exportStlZip(snapshot, spec, packLabel);
                onNotify(tr('已导出分件 STL', 'Exported part STLs (.zip)'));
              },
            },
            {
              icon: Download,
              color: 'text-(--ink-2)',
              title: tr('STEP 装配', 'STEP Assembly'),
              desc: tr('faceted 壳，客户评审用', 'Faceted shell for CAD review'),
              onClick: () => {
                exportStep(snapshot, spec, packLabel);
                onNotify(tr('已导出 STEP（faceted 壳）', 'Exported STEP assembly'));
              },
            },
            {
              icon: FileText,
              color: 'text-(--ink-2)',
              title: tr('工程存档 (.json)', 'Project Archive (.json)'),
              desc: tr('含开孔 / 跨接 / 叠层', 'Cutouts, jumpers & layers'),
              onClick: () => {
                exportProjectJson(snapshot, stats, bom, packLabel);
                onNotify(tr(`已导出工程方案：OpenPack_方案_${packLabel}.json`, `Exported project JSON`));
              },
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.title}
                type="button"
                onClick={card.onClick}
                className="studio-panel flex flex-col items-start gap-2.5 rounded-xl p-4 text-left transition-all hover:border-(--accent-border) hover:shadow-sm"
              >
                <Icon className={`h-5 w-5 ${card.color}`} />
                <div>
                  <div className="text-[13px] font-bold text-(--ink)">{card.title}</div>
                  <div className="mt-0.5 text-[11.5px] text-(--muted)">{card.desc}</div>
                </div>
                <span className="mt-auto flex items-center gap-1 pt-1 text-[12px] font-semibold text-(--accent)">
                  <Download className="h-3.5 w-3.5" /> {tr('下载文件', 'Download')}
                </span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="studio-panel rounded-xl p-5">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[13.5px] font-bold text-(--ink)">{tr('出厂 DFM 放行检查', 'Pre-production DFM checklist')}</span>
              <span className="text-[12px] text-(--muted) font-mono-num">
                {busbarConfig.material} {busbarConfig.thicknessMm.toFixed(1)}mm
              </span>
            </div>
            <div className="divide-y divide-(--divider)">
              {dfmChecks.map((item) => (
                <div key={item.id} className="flex items-start gap-2.5 py-2.5 text-[12.5px]">
                  {item.status === 'fail' ? (
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-(--fail)" />
                  ) : item.status === 'warn' ? (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-(--warn)" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-(--pass)" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-(--ink)">{item.title}</div>
                    <div className="mt-0.5 text-[11.5px] leading-relaxed text-(--muted)">{item.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="studio-panel rounded-xl p-5">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[13.5px] font-bold text-(--ink)">
                {tr(
                  `钣金开孔清单 (${cutouts.length} · 自动 ${cutouts.filter((c) => c.auto).length} / 手动 ${cutouts.filter((c) => !c.auto).length})`,
                  `Cutout schedule (${cutouts.length} · ${cutouts.filter((c) => c.auto).length} auto / ${cutouts.filter((c) => !c.auto).length} manual)`,
                )}
              </span>
              <span className="text-[12px] text-(--muted) font-mono-num">
                {Math.round(enclosure.innerW)}×{Math.round(enclosure.innerD)}×{Math.round(enclosure.innerH)} mm
              </span>
            </div>
            {cutouts.length === 0 ? (
              <p className="rounded-lg bg-(--header) px-4 py-8 text-center text-[12.5px] text-(--muted)">
                {tr(
                  '当前无开孔。放置组件会自动生成安装孔，也可在「设计 → 属性 → 电池箱 → 箱体开孔」中手动添加。',
                  'No cutouts yet. Mounted components auto-generate cutouts, or add manual holes under Enclosure → Cutouts.',
                )}
              </p>
            ) : (
              <table className="w-full text-left text-[12.5px]">
                <thead>
                  <tr className="border-b border-(--divider) text-[11.5px] font-semibold text-(--ink-2)">
                    <th className="py-2">{tr('标签', 'Label')}</th>
                    <th className="py-2">{tr('箱面', 'Face')}</th>
                    <th className="py-2">{tr('形状', 'Shape')}</th>
                    <th className="py-2 text-right">{tr('尺寸 (mm)', 'Size (mm)')}</th>
                    <th className="py-2 text-right">{tr('状态', 'Status')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-(--divider)">
                  {cutouts.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2.5 font-semibold text-(--ink)">
                        {fmtCutoutLabel(c.label || c.id, isEn)}
                        {c.auto && (
                          <span className="ml-1.5 rounded bg-(--accent-soft) px-1 py-px text-[10.5px] font-medium text-(--accent)">
                            {tr('自动', 'Auto')}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 text-(--ink-2)">{c.surfaceId ?? c.face}</td>
                      <td className="py-2.5 text-(--ink-2)">{c.shape}</td>
                      <td className="py-2.5 text-right font-mono-num">
                        {Math.round(c.widthMm)}×{Math.round(c.heightMm)}
                      </td>
                      <td className="py-2.5 text-right">
                        <span className={c.conflict ? 'font-semibold text-(--fail)' : 'font-medium text-(--pass)'}>
                          {c.conflict ? (c.conflictReason ?? tr('干涉', 'Clash')) : tr('正常', 'OK')}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
