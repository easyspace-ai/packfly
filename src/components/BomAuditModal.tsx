import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Flame,
  Image as ImageIcon,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  BomSummary,
  DfmCheckItem,
  ThermalBusbarEstimate,
  exportBomCsv,
  exportLayoutDxf,
  exportProjectJson,
  exportSopSvg,
} from '../utils/packEngineering';
import { exportStep, exportStlZip, exportUnfoldDxf, openQuoteReport } from '../export/delivery';
import { buildQuoteHtml } from '../export/quoteReport';
import {
  BusbarConfig,
  CellInstance,
  CellSpec,
  EnclosureDims,
  PackSnapshot,
  PackStats,
} from '../types/pack';
import { useI18n } from '../contexts/I18nContext';
import { fmtCellShortName } from '../utils/i18nData';

interface BomAuditModalProps {
  open: boolean;
  onClose: () => void;
  initialTab?: 'dfm' | 'bom';
  dfmChecks: DfmCheckItem[];
  thermal: ThermalBusbarEstimate;
  loadCurrentA: number;
  onChangeLoadCurrent: (amps: number) => void;
  bom: BomSummary;
  snapshot: PackSnapshot;
  cells: CellInstance[];
  spec: CellSpec;
  enclosure: EnclosureDims;
  busbarConfig: BusbarConfig;
  stats: PackStats;
  packLabel: string;
  onNotify: (msg: string) => void;
  onLocate?: (cellIds: string[] | undefined, title: string, componentIds?: string[]) => void;
}

const CATEGORY_EN: Record<string, string> = {
  合规红线: 'Compliance',
  电气安全: 'Electrical Safety',
  热与过流: 'Thermal & Current',
  结构装配: 'Mechanical & Assembly',
  箱体与开孔: 'Enclosure & Cutouts',
};

export function BomAuditModal({
  open,
  onClose,
  initialTab = 'dfm',
  dfmChecks,
  thermal,
  loadCurrentA,
  onChangeLoadCurrent,
  bom,
  snapshot,
  cells,
  spec,
  enclosure,
  busbarConfig,
  stats,
  packLabel,
  onNotify,
  onLocate,
}: BomAuditModalProps) {
  const { isEn, tr } = useI18n();
  const [tab, setTab] = useState<'dfm' | 'bom'>(initialTab);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, initialTab, onClose]);

  if (!open) return null;

  const passCount = dfmChecks.filter((c) => c.status === 'pass').length;
  const warnCount = dfmChecks.filter((c) => c.status === 'warn').length;
  const failCount = dfmChecks.filter((c) => c.status === 'fail').length;
  const matName =
    busbarConfig.material === 'copper'
      ? tr('紫铜排', 'Copper busbar')
      : busbarConfig.material === 'nickel'
        ? tr('纯镍排', 'Nickel strip')
        : tr('镀锡铜排', 'Tinned copper');
  const complianceFails = dfmChecks.filter((c) => c.category === '合规红线' && c.status === 'fail');
  const confirmCompliance = (action: string): boolean => {
    if (complianceFails.length === 0) return true;
    return window.confirm(
      tr(
        `⚠ 合规红线存在 ${complianceFails.length} 项阻断未整改：\n${complianceFails.map((c) => `· ${c.title}`).join('\n')}\n\n仍要${action}吗？阻断项将留痕在交付说明/合规清单中。`,
        `⚠ ${complianceFails.length} compliance blocker(s) remain unresolved:\n${complianceFails.map((c) => `· ${c.title}`).join('\n')}\n\nContinue to ${action}?`,
      ),
    );
  };
  const CATEGORY_ORDER = ['合规红线', '电气安全', '热与过流', '结构装配', '箱体与开孔'] as const;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/35 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tr('DFM 体检与 BOM 导出', 'DFM audit and BOM export')}
        className="flex max-h-[86vh] w-full max-w-[820px] flex-col overflow-hidden rounded-xl border border-(--border) bg-(--surface) shadow-[0_24px_64px_rgba(15,23,42,0.22)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-(--divider) px-5 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <h2 className="text-[15px] font-bold text-(--ink) whitespace-nowrap">
              {tr('工程体检与 BOM 报价', 'DFM Audit & BOM')}
            </h2>
            <span className="truncate text-xs text-(--muted) font-mono-num">
              {packLabel} · {stats.cellCount} {fmtCellShortName(spec, isEn)} · {stats.nominalVoltage}V · {stats.energyKwh} kWh
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('关闭窗口', 'Close dialog')}
            className="rounded-md p-1.5 text-(--muted) transition-colors hover:bg-(--muted-bg) hover:text-(--ink)"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs + status summary */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--divider) bg-(--surface-2) px-5 py-2">
          <div className="flex items-center gap-1 rounded-lg bg-(--chip) p-0.5">
            <button
              type="button"
              onClick={() => setTab('dfm')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === 'dfm' ? 'bg-(--surface) text-(--ink) shadow-xs' : 'text-(--muted) hover:text-(--ink)'
              }`}
            >
              {tr('DFM 规则体检', 'DFM checks')}
            </button>
            <button
              type="button"
              onClick={() => setTab('bom')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === 'bom' ? 'bg-(--surface) text-(--ink) shadow-xs' : 'text-(--muted) hover:text-(--ink)'
              }`}
            >
              {tr('BOM 清单与图纸导出', 'BOM & exports')}
            </button>
          </div>

          <div className="flex items-center gap-3 text-xs font-medium font-mono-num">
            <span className="flex items-center gap-1 text-(--pass)">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {tr(`通过 ${passCount}`, `Pass ${passCount}`)}
            </span>
            {warnCount > 0 && (
              <span className="flex items-center gap-1 text-(--warn)">
                <AlertTriangle className="h-3.5 w-3.5" />
                {tr(`警告 ${warnCount}`, `Warn ${warnCount}`)}
              </span>
            )}
            {failCount > 0 && (
              <span className="flex items-center gap-1 text-(--fail)">
                <ShieldAlert className="h-3.5 w-3.5" />
                {tr(`阻断 ${failCount}`, `Fail ${failCount}`)}
              </span>
            )}
          </div>
        </div>

        {/* Content */}
        <div className="cad-scroll flex-1 overflow-y-auto px-5 py-4">
          {tab === 'dfm' ? (
            <div className="space-y-5">
              {/* Busbar Current & Thermal Rise Card */}
              <div className="rounded-lg border border-(--border) bg-(--surface-2) p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-(--ink)">
                    <Flame className="h-4 w-4 text-(--orange)" />
                    <span>
                      {tr(
                        `汇流排持续过流与温升估算（${matName} ${busbarConfig.thicknessMm.toFixed(1)}mm）`,
                        `Busbar current & thermal rise (${matName} ${busbarConfig.thicknessMm.toFixed(1)}mm)`,
                      )}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-(--muted)">{tr('目标持续电流', 'Continuous load')}</span>
                    <input
                      type="range"
                      min={10}
                      max={250}
                      step={5}
                      value={loadCurrentA}
                      onChange={(e) => onChangeLoadCurrent(Number(e.target.value))}
                      className="cad-slider w-28"
                    />
                    <span className="w-12 text-right font-mono-num font-semibold text-(--ink)">
                      {loadCurrentA} A
                    </span>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-md border border-(--divider) bg-(--surface) px-3 py-2">
                    <div className="text-[12px] text-(--muted)">{tr('汇流排截面积', 'Cross-section')}</div>
                    <div className="mt-0.5 text-sm font-semibold text-(--ink) font-mono-num">
                      {thermal.busbarAreaMm2} mm²
                    </div>
                  </div>
                  <div className="rounded-md border border-(--divider) bg-(--surface) px-3 py-2">
                    <div className="text-[12px] text-(--muted)">{tr('电流密度', 'Current density')}</div>
                    <div
                      className={`mt-0.5 text-sm font-semibold font-mono-num ${
                        thermal.status === 'hot'
                          ? 'text-(--fail)'
                          : thermal.status === 'warm'
                            ? 'text-(--warn)'
                            : 'text-(--pass)'
                      }`}
                    >
                      {thermal.currentDensityAmm2} A/mm²
                    </div>
                  </div>
                  <div className="rounded-md border border-(--divider) bg-(--surface) px-3 py-2">
                    <div className="text-[12px] text-(--muted)">{tr('焦耳热功耗', 'Joule loss')}</div>
                    <div className="mt-0.5 text-sm font-semibold text-(--ink) font-mono-num">
                      {thermal.totalJouleLossW} W
                    </div>
                  </div>
                  <div className="rounded-md border border-(--divider) bg-(--surface) px-3 py-2">
                    <div className="text-[12px] text-(--muted)">{tr('预估稳态温升 ΔT', 'Est. temp rise ΔT')}</div>
                    <div
                      className={`mt-0.5 text-sm font-semibold font-mono-num ${
                        thermal.status === 'hot'
                          ? 'text-(--fail)'
                          : thermal.status === 'warm'
                            ? 'text-(--warn)'
                            : 'text-(--pass)'
                      }`}
                    >
                      +{thermal.estTempRiseC} °C
                    </div>
                  </div>
                </div>
              </div>

              {/* DFM Checklist grouped by category */}
              {CATEGORY_ORDER.map((cat) => {
                const groupItems = dfmChecks.filter((i) => i.category === cat);
                if (groupItems.length === 0) return null;
                const gFail = groupItems.filter((i) => i.status === 'fail').length;
                const gWarn = groupItems.filter((i) => i.status === 'warn').length;
                return (
                  <div key={cat} className="space-y-1.5">
                    <div className="flex items-center gap-2 px-0.5">
                      <span className={`text-[12.5px] font-bold ${cat === '合规红线' ? 'text-(--fail-strong)' : 'text-(--ink)'}`}>
                        {isEn ? (CATEGORY_EN[cat] ?? cat) : cat}
                      </span>
                      <span className="text-[11px] text-(--muted)">
                        {groupItems.length} {tr('项', 'items')}
                        {gFail > 0 ? tr(` · 阻断 ${gFail}`, ` · ${gFail} fail`) : ''}
                        {gWarn > 0 ? tr(` · 警告 ${gWarn}`, ` · ${gWarn} warn`) : ''}
                      </span>
                      {cat === '合规红线' && (
                        <span className="text-[11px] text-(--faint)">
                          {tr('框架筛查，标准条文以现行原文为准', 'Screening only — verify against active standards')}
                        </span>
                      )}
                    </div>
                    <div className={`divide-y divide-(--divider) rounded-lg border bg-(--surface) ${cat === '合规红线' ? 'border-(--fail-border)' : 'border-(--border)'}`}>
                      {groupItems.map((item) => {
                        const isFail = item.status === 'fail';
                        const isWarn = item.status === 'warn';
                        return (
                          <div
                            key={item.id}
                            className={`flex items-start gap-3 px-4 py-3 ${item.cellIds?.length || item.componentIds?.length ? 'cursor-pointer hover:bg-(--header)' : ''}`}
                            title={
                              item.cellIds?.length
                                ? tr('点击在 3D 中定位问题电芯', 'Click to highlight affected cells in 3D')
                                : item.componentIds?.length
                                  ? tr('点击定位问题组件', 'Click to highlight affected parts in 3D')
                                  : undefined
                            }
                            onClick={() => (item.cellIds?.length || item.componentIds?.length) && onLocate?.(item.cellIds, item.title, item.componentIds)}
                          >
                            <div className="mt-0.5 shrink-0">
                              {isFail ? (
                                <ShieldAlert className="h-4 w-4 text-(--fail)" />
                              ) : isWarn ? (
                                <AlertTriangle className="h-4 w-4 text-(--warn)" />
                              ) : (
                                <CheckCircle2 className="h-4 w-4 text-(--pass)" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-(--ink)">{item.title}</span>
                                <span className={`text-[12px] font-semibold ${isFail ? 'text-(--fail)' : isWarn ? 'text-(--warn)' : 'text-(--pass)'}`}>
                                  {isFail ? tr('阻断', 'Fail') : isWarn ? tr('警告', 'Warn') : tr('通过', 'Pass')}
                                </span>
                              </div>
                              <p className="mt-1 text-xs leading-relaxed text-(--ink-2)">{item.detail}</p>
                              {item.basis && (
                                <p className="mt-0.5 text-[11px] leading-relaxed text-(--faint)">
                                  {tr('依据：', 'Basis: ')}{item.basis}
                                </p>
                              )}
                              {item.advice && item.status !== 'pass' && (
                                <p className="mt-0.5 text-[11px] leading-relaxed text-(--warn-strong)">
                                  {tr('整改：', 'Action: ')}{item.advice}
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Cost & Weight KPI Strip */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-(--border) bg-(--surface-2) px-3.5 py-2.5">
                  <div className="text-[12px] text-(--muted)">{tr('物料小计', 'Materials')}</div>
                  <div className="mt-0.5 text-base font-bold text-(--ink) font-mono-num">
                    ¥{bom.materialTotalCny.toLocaleString(isEn ? 'en-US' : 'zh-CN', { minimumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="rounded-lg border border-(--border) bg-(--surface-2) px-3.5 py-2.5">
                  <div className="text-[12px] text-(--muted)">
                    {tr(`点焊组装工费（${bom.weldPointsCount}点）`, `Welding labor (${bom.weldPointsCount} pts)`)}
                  </div>
                  <div className="mt-0.5 text-base font-bold text-(--ink) font-mono-num">
                    ¥{bom.laborAndWeldingCny.toLocaleString(isEn ? 'en-US' : 'zh-CN', { minimumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="rounded-lg border border-(--ink) bg-(--accent-bg) px-4 py-3 text-white">
                  <div className="text-[12px] text-white/75">{tr('预估总成本', 'Est. total cost')}</div>
                  <div className="mt-0.5 text-base font-bold font-mono-num">
                    ¥{bom.grandTotalCny.toLocaleString(isEn ? 'en-US' : 'zh-CN', { minimumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="rounded-lg border border-(--border) bg-(--surface-2) px-3.5 py-2.5">
                  <div className="text-[12px] text-(--muted)">{tr('单位成本 / 总重', 'Unit cost / Weight')}</div>
                  <div className="mt-0.5 text-sm font-bold text-(--ink) font-mono-num">
                    ¥{bom.costPerWhCny}/Wh · {bom.totalWeightKg}kg
                  </div>
                </div>
              </div>

              {/* Itemized BOM Table */}
              <div className="overflow-x-auto rounded-lg border border-(--border)">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-(--divider) bg-(--header) text-[12px] font-semibold text-(--muted)">
                      <th className="px-3 py-2">{tr('类别', 'Category')}</th>
                      <th className="px-3 py-2">{tr('名称与规格', 'Item & spec')}</th>
                      <th className="px-3 py-2 text-right">{tr('数量', 'Qty')}</th>
                      <th className="px-3 py-2 text-right">{tr('单价', 'Unit')}</th>
                      <th className="px-3 py-2 text-right">{tr('小计', 'Subtotal')}</th>
                      <th className="px-3 py-2 text-right">{tr('重量', 'Weight')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-(--divider)">
                    {bom.items.map((row) => (
                      <tr key={row.id} className="hover:bg-(--surface-2)">
                        <td className="px-3 py-2 text-(--muted) whitespace-nowrap">{row.category}</td>
                        <td className="px-3 py-2">
                          <div className="font-medium text-(--ink)">{row.name}</div>
                          <div className="text-[12px] text-(--muted)">{row.spec}</div>
                        </td>
                        <td className="px-3 py-2 text-right font-mono-num whitespace-nowrap text-(--ink)">
                          {row.qty} {row.unit}
                        </td>
                        <td className="px-3 py-2 text-right font-mono-num whitespace-nowrap text-(--muted)">
                          ¥{row.unitPriceCny.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono-num whitespace-nowrap font-semibold text-(--ink)">
                          ¥{row.subtotalCny.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono-num whitespace-nowrap text-(--muted)">
                          {row.weightKg.toFixed(2)} kg
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Client-Side Engineering Exports */}
              <div className="space-y-2 border-t border-(--divider) pt-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-(--ink)">
                  <Download className="h-3.5 w-3.5" />
                  <span>{tr('导出工程与生产交付文件（浏览器本地生成）', 'Export manufacturing files (generated locally)')}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <button
                    type="button"
                    onClick={() => {
                      exportBomCsv(bom, packLabel);
                      onNotify(tr(`已导出 BOM 表格：OpenPack_BOM_${packLabel}.csv`, `Exported BOM CSV (${packLabel})`));
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-(--border) bg-(--surface) px-3 py-2 text-xs font-medium text-(--ink) transition-colors hover:border-(--accent-border) hover:bg-(--accent-soft)"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-(--pass)" />
                    <span>BOM (.csv)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportLayoutDxf(cells, spec, enclosure, packLabel);
                      onNotify(tr(`已导出激光排布图：OpenPack_排布图_${packLabel}.dxf`, `Exported layout DXF (${packLabel})`));
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-(--border) bg-(--surface) px-3 py-2 text-xs font-medium text-(--ink) transition-colors hover:border-(--accent-border) hover:bg-(--accent-soft)"
                  >
                    <FileCode2 className="h-3.5 w-3.5 text-(--accent)" />
                    <span>{tr('排布图 (.dxf)', 'Layout (.dxf)')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportSopSvg(cells, spec, enclosure, stats, packLabel);
                      onNotify(tr(`已导出产线 SOP 极性图：OpenPack_SOP摆芯图_${packLabel}.svg`, `Exported SOP SVG (${packLabel})`));
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-(--border) bg-(--surface) px-3 py-2 text-xs font-medium text-(--ink) transition-colors hover:border-(--accent-border) hover:bg-(--accent-soft)"
                  >
                    <ImageIcon className="h-3.5 w-3.5 text-(--orange)" />
                    <span>{tr('SOP 图 (.svg)', 'SOP (.svg)')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportProjectJson(snapshot, stats, bom, packLabel);
                      onNotify(tr(`已导出方案存档：OpenPack_方案_${packLabel}.json`, `Exported project JSON (${packLabel})`));
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-(--border) bg-(--surface) px-3 py-2 text-xs font-medium text-(--ink) transition-colors hover:border-(--accent-border) hover:bg-(--accent-soft)"
                  >
                    <FileText className="h-3.5 w-3.5 text-(--ink-2)" />
                    <span>{tr('方案 (.json)', 'Project (.json)')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportStlZip(snapshot, spec, packLabel);
                      onNotify(tr(`已导出分件 STL：OpenPack_STL分件_${packLabel}.zip`, `Exported STL zip (${packLabel})`));
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-(--border) bg-(--surface) px-3 py-2 text-xs font-medium text-(--ink) transition-colors hover:border-(--accent-border) hover:bg-(--accent-soft)"
                  >
                    <Download className="h-3.5 w-3.5 text-(--purple)" />
                    <span>{tr('分件 STL (.zip)', 'STL Parts (.zip)')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportStep(snapshot, spec, packLabel);
                      onNotify(tr(`已导出 STEP（faceted 壳）：OpenPack_${packLabel}.step`, `Exported STEP (${packLabel})`));
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-(--border) bg-(--surface) px-3 py-2 text-xs font-medium text-(--ink) transition-colors hover:border-(--accent-border) hover:bg-(--accent-soft)"
                  >
                    <Download className="h-3.5 w-3.5 text-(--purple)" />
                    <span>{tr('STEP 装配', 'STEP Shell')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportUnfoldDxf(snapshot, packLabel);
                      onNotify(tr(`已导出钣金展开图：OpenPack_钣金展开_${packLabel}.dxf`, `Exported unfold DXF (${packLabel})`));
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-(--border) bg-(--surface) px-3 py-2 text-xs font-medium text-(--ink) transition-colors hover:border-(--accent-border) hover:bg-(--accent-soft)"
                  >
                    <FileCode2 className="h-3.5 w-3.5 text-(--warn-strong)" />
                    <span>{tr('钣金展开 (.dxf)', 'Unfold (.dxf)')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!confirmCompliance(tr('导出报价单', 'export the quote PDF'))) return;
                      const ok = openQuoteReport(
                        buildQuoteHtml({
                          projectName: packLabel,
                          snapshot,
                          stats,
                          bom,
                          terms: { marginPct: 15, qty: 1, taxPct: 13, extraCny: 0 },
                          includeCosts: true,
                        }),
                        tr(`${packLabel} 报价单`, `${packLabel} Quote`),
                      );
                      onNotify(
                        ok
                          ? tr('报价单已打开，打印对话框选「另存为 PDF」', 'Quote opened — choose Save as PDF in print dialog')
                          : tr('浏览器拦截了新窗口，请允许弹窗后重试', 'Popup blocked — allow popups and retry'),
                      );
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-(--border) bg-(--surface) px-3 py-2 text-xs font-medium text-(--ink) transition-colors hover:border-(--accent-border) hover:bg-(--accent-soft)"
                  >
                    <FileText className="h-3.5 w-3.5 text-(--fail)" />
                    <span>{tr('报价单 PDF', 'Quote PDF')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!confirmCompliance(tr('导出客户报价单', 'export the client quote'))) return;
                      const ok = openQuoteReport(
                        buildQuoteHtml({
                          projectName: packLabel,
                          snapshot,
                          stats,
                          bom,
                          terms: { marginPct: 15, qty: 1, taxPct: 13, extraCny: 0 },
                          includeCosts: false,
                        }),
                        tr(`${packLabel} 客户报价单`, `${packLabel} Client Quote`),
                      );
                      onNotify(
                        ok
                          ? tr('客户版报价单已打开（不含成本明细）', 'Client quote opened (cost breakdown hidden)')
                          : tr('浏览器拦截了新窗口，请允许弹窗后重试', 'Popup blocked — allow popups and retry'),
                      );
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-(--border) bg-(--surface) px-3 py-2 text-xs font-medium text-(--ink) transition-colors hover:border-(--accent-border) hover:bg-(--accent-soft)"
                  >
                    <FileText className="h-3.5 w-3.5 text-(--pass)" />
                    <span>{tr('客户报价单', 'Client Quote')}</span>
                  </button>
                </div>
                <p className="text-[11px] leading-relaxed text-(--muted)">
                  {tr(
                    'STL/STEP 为包络几何（支架包络盒、箱体六面盒，开孔未布尔切除）；开孔轮廓在钣金展开 DXF 的 CUT 图层。STEP 为 faceted 曲面壳，非 B-rep 实体。',
                    'STL/STEP are envelope meshes without boolean cutouts. Refer to the CUT layer in the unfold DXF for fabrication holes.',
                  )}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
