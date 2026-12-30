import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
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
  CellModelId,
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
import { CELL_SPECS, getCellFootprintMm } from '../utils/packMath';
import { exportStep, exportStlZip, exportUnfoldDxf, downloadBlob } from '../export/delivery';
import { busbarFlatDxf, exportDeliveryPack, holderDxf, samplingSvg } from '../export/deliveryPack';
import { unfoldMode } from '../export/unfoldDxf';

/* ---------- 1. Intake Desk (Reverse-engineer Pack from Requirements) ---------- */
interface IntakeDeskProps {
  onApplyRecommendation: (modelId: CellModelId, series: number, parallel: number, layers: number, name: string) => void;
}

export function IntakeDesk({ onApplyRecommendation }: IntakeDeskProps) {
  const [targetVoltage, setTargetVoltage] = useState(48);
  const [targetAh, setTargetAh] = useState(60);
  const [maxW, setMaxW] = useState(520);
  const [maxD, setMaxD] = useState(420);
  const [maxH, setMaxH] = useState(260);
  const [orderName, setOrderName] = useState('客户定制动力包');

  const candidates = useMemo(() => {
    return (Object.keys(CELL_SPECS) as CellModelId[]).map((id) => {
      const s = CELL_SPECS[id];
      const series = Math.max(2, Math.round(targetVoltage / s.nominalVoltage));
      const parallel = Math.max(1, Math.ceil(targetAh / s.capacityAh));
      const totalCells = series * parallel;
      const fp = getCellFootprintMm(s);
      const pitchW = fp.w + s.defaultGapMm;
      const pitchD = fp.d + s.defaultGapMm;
      const estW = Math.round(series * pitchW + 60);
      const estD = Math.round(parallel * pitchD + 60);
      const layers = estD > maxD && s.heightMm * 2 + 65 <= maxH ? 2 : 1;
      const effD = layers === 2 ? Math.round(Math.ceil(parallel / 2) * pitchD + 60) : estD;
      const estH = Math.round(layers * (s.heightMm + 16) + 42);
      const fitsBox = estW <= maxW && effD <= maxD && estH <= maxH;
      const actualV = Number((series * s.nominalVoltage).toFixed(1));
      const actualAh = Number((parallel * s.capacityAh).toFixed(1));
      const energyKwh = Number(((actualV * actualAh) / 1000).toFixed(2));
      const weightKg = Number(((totalCells * s.weightG) / 1000 * 1.18).toFixed(1));
      const estPrice = Math.round(totalCells * (s.unitPriceCny ?? 16) * 1.28);
      return {
        id,
        spec: s,
        series,
        parallel,
        layers,
        totalCells,
        estW,
        estD: effD,
        estH,
        fitsBox,
        actualV,
        actualAh,
        energyKwh,
        weightKg,
        estPrice,
      };
    });
  }, [targetVoltage, targetAh, maxW, maxD, maxH]);

  return (
    <div className="cad-scroll h-full overflow-y-auto bg-(--bg) p-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[20px] font-bold tracking-tight text-(--ink)">接单反推 · 需求快速选型</h1>
            <p className="mt-1 text-[13px] text-(--ink-2)">
              输入目标电压、容量与最大安装空间，实时比对 6 款主流电芯并一键生成 3D 方案。
            </p>
          </div>
          <input
            type="text"
            value={orderName}
            onChange={(e) => setOrderName(e.target.value)}
            placeholder="项目 / 客户名称"
            className="rounded-lg border border-(--border) bg-(--surface) px-3.5 py-2 text-[13px] font-medium text-(--ink) shadow-xs focus:border-(--accent) focus:outline-none"
          />
        </div>

        <div className="studio-panel grid grid-cols-2 gap-3.5 rounded-xl p-5 sm:grid-cols-5">
          {[
            { label: '目标电压 (V)', value: targetVoltage, set: setTargetVoltage, min: 12, max: 120, step: 1 },
            { label: '目标容量 (Ah)', value: targetAh, set: setTargetAh, min: 5, max: 400, step: 5 },
            { label: '最大内宽 W (mm)', value: maxW, set: setMaxW, min: 180, max: 1200, step: 10 },
            { label: '最大内深 D (mm)', value: maxD, set: setMaxD, min: 140, max: 1200, step: 10 },
            { label: '最大内高 H (mm)', value: maxH, set: setMaxH, min: 100, max: 500, step: 10 },
          ].map((f) => (
            <label key={f.label} className="space-y-1.5">
              <span className="text-[12px] font-medium text-(--ink-2)">{f.label}</span>
              <input
                type="number"
                value={f.value}
                min={f.min}
                max={f.max}
                step={f.step}
                onChange={(e) => f.set(Number(e.target.value) || f.min)}
                className="w-full rounded-lg border border-(--border) bg-(--surface-2) px-3 py-2 text-[14px] font-semibold font-mono-num text-(--ink) transition-colors focus:border-(--accent) focus:bg-(--surface) focus:outline-none"
              />
            </label>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {candidates.map((c) => (
            <div
              key={c.id}
              className="studio-panel flex flex-col justify-between rounded-xl p-5 transition-all hover:border-(--accent-border) hover:shadow-sm"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[14px] font-bold text-(--ink)">{c.spec.name}</div>
                    <div className="mt-0.5 text-[12px] text-(--muted) font-mono-num">
                      {c.spec.chemistry} · {c.series}S{c.parallel}P{c.layers > 1 ? ` · ${c.layers}层` : ''}（{c.totalCells}支）
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                      c.fitsBox ? 'bg-(--pass-soft) text-(--pass)' : 'bg-(--fail-soft) text-(--fail)'
                    }`}
                  >
                    {c.fitsBox ? '空间可装' : '超出边界'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-(--divider) pt-3 text-[12.5px]">
                  <div className="flex justify-between">
                    <span className="text-(--muted)">标称电压</span>
                    <span className="font-mono-num font-semibold text-(--ink)">{c.actualV} V</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-(--muted)">总容量</span>
                    <span className="font-mono-num font-semibold text-(--ink)">{c.actualAh} Ah</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-(--muted)">总能量</span>
                    <span className="font-mono-num font-semibold text-(--ink)">{c.energyKwh} kWh</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-(--muted)">预估重量</span>
                    <span className="font-mono-num font-semibold text-(--ink)">{c.weightKg} kg</span>
                  </div>
                  <div className="col-span-2 flex justify-between pt-0.5">
                    <span className="text-(--muted)">估算箱内尺寸</span>
                    <span className="font-mono-num font-medium text-(--ink-soft)">
                      {c.estW}×{c.estD}×{c.estH} mm
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-(--divider) pt-3.5">
                <div className="font-mono-num text-[16px] font-bold text-(--ink)">
                  ¥{c.estPrice.toLocaleString('zh-CN')}
                </div>
                <button
                  type="button"
                  onClick={() => onApplyRecommendation(c.id, c.series, c.parallel, c.layers, orderName)}
                  className="flex items-center gap-1.5 rounded-lg bg-(--accent-bg) px-3.5 py-2 text-[12.5px] font-semibold text-white transition-colors hover:bg-(--accent-bg-hover)"
                >
                  <span>导入设计</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------- 2. Quote Desk (BOM + Commercial Margin Calculator) ---------- */
interface QuoteDeskProps {
  bom: BomSummary;
  stats: PackStats;
  packLabel: string;
  projectName: string;
  onNotify: (msg: string) => void;
}

export function QuoteDesk({ bom, stats, packLabel, projectName, onNotify }: QuoteDeskProps) {
  const [marginPct, setMarginPct] = useState(22);
  const [qty, setQty] = useState(10);
  const [extraCny, setExtraCny] = useState(80);

  const unitCost = bom.grandTotalCny + extraCny;
  const unitQuote = Math.round(unitCost / Math.max(0.1, 1 - marginPct / 100));
  const profitPerUnit = unitQuote - unitCost;
  const batchTotal = unitQuote * qty;

  return (
    <div className="cad-scroll h-full overflow-y-auto bg-(--bg) p-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-[20px] font-bold tracking-tight text-(--ink)">
              报价核算 · {projectName}（{packLabel}）
            </h1>
            <p className="mt-1 text-[13px] text-(--ink-2)">
              实时联动 3D BOM 物料、焊点与箱体尺寸 · {stats.nominalVoltage}V · {stats.capacityAh}Ah · {stats.energyKwh} kWh
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              exportBomCsv(bom, packLabel);
              onNotify(`已导出报价明细 BOM：OpenPack_BOM_${packLabel}.csv`);
            }}
            className="flex items-center gap-1.5 rounded-lg bg-(--accent-bg) px-4 py-2 text-[12.5px] font-semibold text-white transition-colors hover:bg-(--accent-bg-hover)"
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>导出 BOM (.csv)</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
          <div className="studio-panel rounded-xl p-4">
            <div className="text-[12px] text-(--muted)">单套总成本（含附加）</div>
            <div className="mt-1.5 text-[22px] font-bold font-mono-num text-(--ink)">
              ¥{unitCost.toFixed(0)}
            </div>
          </div>
          <div className="rounded-xl bg-(--accent-bg) p-4 text-white shadow-sm">
            <div className="text-[12px] text-white/80">建议含税单价</div>
            <div className="mt-1.5 text-[22px] font-bold font-mono-num">
              ¥{unitQuote.toLocaleString('zh-CN')}
            </div>
          </div>
          <div className="studio-panel rounded-xl p-4">
            <div className="text-[12px] text-(--muted)">单套毛利</div>
            <div className="mt-1.5 text-[22px] font-bold font-mono-num text-(--pass)">
              ¥{profitPerUnit.toFixed(0)}
            </div>
          </div>
          <div className="studio-panel rounded-xl p-4">
            <div className="text-[12px] text-(--muted)">批量总额（{qty} 套）</div>
            <div className="mt-1.5 text-[22px] font-bold font-mono-num text-(--ink)">
              ¥{batchTotal.toLocaleString('zh-CN')}
            </div>
          </div>
        </div>

        <div className="studio-panel grid grid-cols-1 gap-5 rounded-xl p-5 sm:grid-cols-3">
          <label className="space-y-2">
            <div className="flex justify-between text-[12.5px]">
              <span className="font-medium text-(--ink-2)">目标毛利率</span>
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
              <span className="font-medium text-(--ink-2)">报价套数</span>
              <span className="font-mono-num font-semibold text-(--ink)">{qty} 套</span>
            </div>
            <input
              type="range"
              min={1}
              max={200}
              value={qty}
              onChange={(e) => setQty(Number(e.target.value))}
              className="cad-slider w-full"
            />
          </label>
          <label className="space-y-2">
            <div className="flex justify-between text-[12.5px]">
              <span className="font-medium text-(--ink-2)">老化测试 / 包装费</span>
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
                <th className="px-4 py-3">类别</th>
                <th className="px-4 py-3">物料与规格</th>
                <th className="px-4 py-3 text-right">数量</th>
                <th className="px-4 py-3 text-right">单价</th>
                <th className="px-4 py-3 text-right">小计</th>
                <th className="px-4 py-3 text-right">重量</th>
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

/* ---------- 3. Workshop Delivery Desk ---------- */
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
  return (
    <div className="cad-scroll h-full overflow-y-auto bg-(--bg) p-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-[20px] font-bold tracking-tight text-(--ink)">
              <Wrench className="h-5 w-5 text-(--accent)" />
              <span>车间交付中心 · {packLabel}</span>
            </h1>
            <p className="mt-1 text-[13px] text-(--ink-2)">
              一键车间交付包（钣金展开/汇流片展开/支架孔位/采样落点/BOM/STL/STEP），也可单独下载每份文件。
            </p>
          </div>
          <span className="rounded-lg border border-(--border) bg-(--surface) px-3 py-1.5 text-[12px] font-mono-num font-medium text-(--ink-soft)">
            汇流排温升 ΔT +{thermal.estTempRiseC}°C · 焊点 {bom.weldPointsCount} 个
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
          {[
            {
              icon: FileSpreadsheet,
              color: 'text-(--pass)',
              title: 'BOM 物料清单 (.csv)',
              desc: '含单价、重量与工费',
              onClick: () => {
                exportBomCsv(bom, packLabel);
                onNotify(`已导出 BOM：OpenPack_BOM_${packLabel}.csv`);
              },
            },
            {
              icon: FileCode2,
              color: 'text-(--accent)',
              title: '电芯排布图 (.dxf)',
              desc: '直接导入 CAD / 激光机',
              onClick: () => {
                exportLayoutDxf(cells, spec, enclosure, packLabel);
                onNotify(`已导出排布图：OpenPack_排布图_${packLabel}.dxf`);
              },
            },
            {
              icon: ImageIcon,
              color: 'text-(--warn)',
              title: '产线 SOP 图 (.svg)',
              desc: '极性 / 串组防错指导',
              onClick: () => {
                exportSopSvg(cells, spec, enclosure, stats, packLabel);
                onNotify(`已导出 SOP 极性图：OpenPack_SOP摆芯图_${packLabel}.svg`);
              },
            },
            {
              icon: Download,
              color: 'text-(--purple)',
              title: '车间交付包 (.zip)',
              desc: '展开/汇流片/支架/采样/BOM/STL/STEP 全套',
              onClick: () => {
                const fails = dfmChecks.filter((c) => c.category === '合规红线' && c.status === 'fail');
                if (
                  fails.length > 0 &&
                  !window.confirm(
                    `⚠ 合规红线存在 ${fails.length} 项阻断未整改：\n${fails.map((c) => `· ${c.title}`).join('\n')}\n\n仍要导出车间交付包吗？阻断项将留痕在交付说明与合规清单中。`,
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
                onNotify(`已导出车间交付包：OpenPack_车间交付包_${packLabel}.zip`);
              },
            },
            {
              icon: FileCode2,
              color: 'text-(--warn-strong)',
              title: '钣金展开图 (.dxf)',
              desc: unfoldMode(snapshot.outline) === 'one-piece' ? '一体式净展开：底板连翻边，角部缺口' : unfoldMode(snapshot.outline) === 'two-piece' ? '两件式：底/盖板+侧壁条（凹轮廓）' : '六面展开+折弯线+开孔',
              onClick: () => {
                exportUnfoldDxf(snapshot, packLabel);
                onNotify('已导出钣金展开 DXF');
              },
            },
            {
              icon: FileCode2,
              color: 'text-(--orange)',
              title: '汇流片展开 (.dxf)',
              desc: '激光下料条+焊点位',
              onClick: () => {
                downloadBlob(busbarFlatDxf(snapshot, spec, busbarConfig), `OpenPack_汇流片展开_${packLabel}.dxf`, 'application/dxf');
                onNotify('已导出汇流片展开 DXF');
              },
            },
            {
              icon: FileCode2,
              color: 'text-(--cyan)',
              title: '支架孔位图 (.dxf)',
              desc: '支架板外形+全部孔位',
              onClick: () => {
                downloadBlob(holderDxf(snapshot, spec), `OpenPack_支架孔位_${packLabel}.dxf`, 'application/dxf');
                onNotify('已导出支架孔位 DXF');
              },
            },
            {
              icon: ImageIcon,
              color: 'text-(--fail)',
              title: '采样落点图 (.svg)',
              desc: 'B0–Bn 落点+期望电压表',
              onClick: () => {
                downloadBlob(samplingSvg(snapshot, spec), `OpenPack_采样落点_${packLabel}.svg`, 'image/svg+xml');
                onNotify('已导出采样落点图，插 BMS 前逐 pin 复测');
              },
            },
            {
              icon: Download,
              color: 'text-(--purple)',
              title: '分件 STL (.zip)',
              desc: '箱体/盖板/支架/电芯',
              onClick: () => {
                exportStlZip(snapshot, spec, packLabel);
                onNotify('已导出分件 STL');
              },
            },
            {
              icon: Download,
              color: 'text-(--ink-2)',
              title: 'STEP 装配',
              desc: 'faceted 壳，客户评审用',
              onClick: () => {
                exportStep(snapshot, spec, packLabel);
                onNotify('已导出 STEP（faceted 壳）');
              },
            },
            {
              icon: FileText,
              color: 'text-(--ink-2)',
              title: '工程存档 (.json)',
              desc: '含开孔 / 跨接 / 叠层',
              onClick: () => {
                exportProjectJson(snapshot, stats, bom, packLabel);
                onNotify(`已导出工程方案：OpenPack_方案_${packLabel}.json`);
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
                  <Download className="h-3.5 w-3.5" /> 下载文件
                </span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="studio-panel rounded-xl p-5">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[13.5px] font-bold text-(--ink)">出厂 DFM 放行检查</span>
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
              <span className="text-[13.5px] font-bold text-(--ink)">钣金开孔清单 ({cutouts.length} · 自动 {cutouts.filter((c) => c.auto).length} / 手动 {cutouts.filter((c) => !c.auto).length})</span>
              <span className="text-[12px] text-(--muted) font-mono-num">
                {Math.round(enclosure.innerW)}×{Math.round(enclosure.innerD)}×{Math.round(enclosure.innerH)} mm
              </span>
            </div>
            {cutouts.length === 0 ? (
              <p className="rounded-lg bg-(--header) px-4 py-8 text-center text-[12.5px] text-(--muted)">
                当前无开孔。放置组件会自动生成安装孔，也可在「设计 → 属性 → 电池箱 → 箱体开孔」中手动添加。
              </p>
            ) : (
              <table className="w-full text-left text-[12.5px]">
                <thead>
                  <tr className="border-b border-(--divider) text-[11.5px] font-semibold text-(--ink-2)">
                    <th className="py-2">标签</th>
                    <th className="py-2">箱面</th>
                    <th className="py-2">形状</th>
                    <th className="py-2 text-right">尺寸 (mm)</th>
                    <th className="py-2 text-right">状态</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-(--divider)">
                  {cutouts.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2.5 font-semibold text-(--ink)">
                        {c.label || c.id}
                        {c.auto && (
                          <span className="ml-1.5 rounded bg-(--accent-soft) px-1 py-px text-[10.5px] font-medium text-(--accent)">
                            自动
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
                          {c.conflict ? (c.conflictReason ?? '干涉') : '正常'}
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
