import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Layers,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import { PackViewport3D } from '../three/PackViewport3D';
import { useI18n } from '../contexts/I18nContext';
import {
  BusbarConfig,
  CameraViewPreset,
  CellColorMode,
  CellModelId,
  EnclosureColors,
  EnclosureFinish,
  EnclosureMode,
  GridPattern,
  PackSnapshot,
  VisibilityConfig,
} from '../types/pack';
import {
  CELL_SPECS,
  computeAutoFitEnclosure,
  computePackStats,
  evaluateClearances,
  generateMatrixCells,
  saveSnapshotToStorage,
} from '../utils/packMath';
import { computeBom } from '../utils/packEngineering';
import { createDefaultComponents, validateEnclosureComponents } from '../utils/enclosureComponents';
import { effectiveCutouts } from '../utils/componentCutouts';
import { validateCutouts } from '../three/extraMeshes';
import { computeQuoteBreakdown } from '../utils/pricing';

interface InteractivePackSandboxProps {
  onOpenWithSnapshot: () => void;
  hasSignedInUser: boolean;
}

interface PresetConfig {
  id: string;
  labelZh: string;
  labelEn: string;
  cellModelId: CellModelId;
  series: number;
  parallel: number;
  gridPattern: GridPattern;
  enclosureMode: EnclosureMode;
  finish: EnclosureFinish;
  colors: EnclosureColors;
  explode: number;
  loadCurrentA: number;
}

const SANDBOX_PRESETS: PresetConfig[] = [
  {
    id: 'ebike48',
    labelZh: '两轮动力 38V',
    labelEn: 'E-Bike 38V',
    cellModelId: '32140',
    series: 12,
    parallel: 4,
    gridPattern: 'rect',
    enclosureMode: 'xray',
    finish: 'silver',
    colors: { bodyHex: '#c6ced8', lidHex: '#aeb9c7', accentHex: '#d9753b' },
    explode: 0.28,
    loadCurrentA: 60,
  },
  {
    id: 'agv24',
    labelZh: 'AGV 机器人',
    labelEn: 'AGV Robotics',
    cellModelId: '21700',
    series: 13,
    parallel: 6,
    gridPattern: 'hex',
    enclosureMode: 'xray',
    finish: 'steel_blue',
    colors: { bodyHex: '#6c8aa6', lidHex: '#4f6d8a', accentHex: '#f59e0b' },
    explode: 0,
    loadCurrentA: 40,
  },
  {
    id: 'storage280',
    labelZh: '方壳储能 25V',
    labelEn: 'Storage 25V',
    cellModelId: 'eve280',
    series: 8,
    parallel: 1,
    gridPattern: 'rect',
    enclosureMode: 'xray',
    finish: 'charcoal',
    colors: { bodyHex: '#3f4752', lidHex: '#2c333c', accentHex: '#3b82f6' },
    explode: 0.32,
    loadCurrentA: 120,
  },
  {
    id: 'tool18650',
    labelZh: '便携电源',
    labelEn: 'Portable Power',
    cellModelId: '18650',
    series: 10,
    parallel: 5,
    gridPattern: 'hex',
    enclosureMode: 'solid',
    finish: 'silver',
    colors: { bodyHex: '#d4dce6', lidHex: '#b4bfcc', accentHex: '#1d4ed8' },
    explode: 0,
    loadCurrentA: 25,
  },
];

const MODEL_OPTIONS: Array<{
  id: CellModelId;
  labelZh: string;
  labelEn: string;
  defaultS: number;
  defaultP: number;
  maxS: number;
  maxP: number;
}> = [
  { id: '32140', labelZh: '32140 铁锂', labelEn: '32140 LFP', defaultS: 12, defaultP: 4, maxS: 20, maxP: 8 },
  { id: '21700', labelZh: '21700 三元', labelEn: '21700 NMC', defaultS: 13, defaultP: 6, maxS: 20, maxP: 10 },
  { id: '18650', labelZh: '18650 三元', labelEn: '18650 NMC', defaultS: 10, defaultP: 5, maxS: 20, maxP: 10 },
  { id: 'eve280', labelZh: '280Ah 方壳', labelEn: '280Ah Prismatic', defaultS: 8, defaultP: 1, maxS: 16, maxP: 3 },
];

const FINISH_OPTIONS: Array<{
  id: EnclosureFinish;
  labelZh: string;
  labelEn: string;
  swatch: string;
  colors: EnclosureColors;
}> = [
  {
    id: 'silver',
    labelZh: '阳极银',
    labelEn: 'Anodized Silver',
    swatch: '#c6ced8',
    colors: { bodyHex: '#c6ced8', lidHex: '#aeb9c7', accentHex: '#d9753b' },
  },
  {
    id: 'steel_blue',
    labelZh: '钢蓝',
    labelEn: 'Steel Blue',
    swatch: '#6c8aa6',
    colors: { bodyHex: '#6c8aa6', lidHex: '#4f6d8a', accentHex: '#f59e0b' },
  },
  {
    id: 'charcoal',
    labelZh: '深炭灰',
    labelEn: 'Charcoal',
    swatch: '#3f4752',
    colors: { bodyHex: '#3f4752', lidHex: '#2c333c', accentHex: '#3b82f6' },
  },
];

const CAMERA_PRESETS: Array<{ id: CameraViewPreset['id']; labelZh: string; labelEn: string }> = [
  { id: 'iso', labelZh: '等轴', labelEn: 'ISO' },
  { id: 'top', labelZh: '俯视', labelEn: 'Top' },
  { id: 'front', labelZh: '正视', labelEn: 'Front' },
  { id: 'right', labelZh: '侧视', labelEn: 'Side' },
];

class ViewportErrorBoundary extends React.Component<
  { children: React.ReactNode; fallback: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {
    // Graceful fallback handled by state
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

export function InteractivePackSandbox({
  onOpenWithSnapshot,
  hasSignedInUser,
}: InteractivePackSandboxProps) {
  const { isEn, tr } = useI18n();
  const [activePresetId, setActivePresetId] = useState<string>('ebike48');
  const [cellModelId, setCellModelId] = useState<CellModelId>('32140');
  const [series, setSeries] = useState(12);
  const [parallel, setParallel] = useState(4);
  const [gridPattern, setGridPattern] = useState<GridPattern>('rect');
  const [enclosureMode, setEnclosureMode] = useState<EnclosureMode>('xray');
  const [enclosureFinish, setEnclosureFinish] = useState<EnclosureFinish>('silver');
  const [enclosureColors, setEnclosureColors] = useState<EnclosureColors>({
    bodyHex: '#c6ced8',
    lidHex: '#aeb9c7',
    accentHex: '#d9753b',
  });
  const [cellColorMode, setCellColorMode] = useState<CellColorMode>('series');
  const [explodeAmount, setExplodeAmount] = useState(0.28);
  const [autoRotate, setAutoRotate] = useState(true);
  const [showBusbars, setShowBusbars] = useState(true);
  const [showHolders, setShowHolders] = useState(true);
  const [showBms, setShowBms] = useState(true);
  const [loadCurrentA, setLoadCurrentA] = useState(60);
  const [selectedCellId, setSelectedCellId] = useState<string | null>(null);
  const [cameraRequest, setCameraRequest] = useState<{
    preset: CameraViewPreset['id'];
    nonce: number;
  } | null>(null);

  const modelMeta = MODEL_OPTIONS.find((m) => m.id === cellModelId) ?? MODEL_OPTIONS[0];
  const spec = CELL_SPECS[cellModelId] ?? CELL_SPECS['32140'];
  const gapMm = spec.defaultGapMm ?? 2.0;

  const { snapshot, components, cutouts, clearance, stats, componentValidations, bom, quote } =
    useMemo(() => {
      const cells = generateMatrixCells(series, parallel, spec, gapMm, gridPattern, 1);
      const marginXY = spec.form === 'prismatic' ? 24 : 30;
      const marginTop = spec.form === 'prismatic' ? 38 : 32;
      const enclosure = computeAutoFitEnclosure(cells, spec, marginXY, marginTop, 3);
      const busbarConfig: BusbarConfig = {
        material: spec.form === 'prismatic' ? 'copper' : 'nickel',
        thicknessMm: spec.form === 'prismatic' ? 1.5 : 0.3,
        showWelds: true,
      };
      const defaultComponents = createDefaultComponents().filter((c) => {
        if (c.face === 'front' || c.face === 'back') {
          return Math.abs(c.u) <= Math.max(0, enclosure.innerW / 2 - 46);
        }
        if (c.face === 'left' || c.face === 'right') {
          return Math.abs(c.u) <= Math.max(0, enclosure.innerD / 2 - 46);
        }
        return true;
      });
      const snap: PackSnapshot = {
        cellModelId,
        gridPattern,
        gapMm,
        layers: 1,
        cells,
        enclosure,
        enclosureShape: 'standard',
        enclosureColors,
        enclosureAutoFit: false,
        logoText: 'OpenPack 3D',
        components: defaultComponents,
        cutouts: [],
        manualLinks: [],
        bms: {
          series,
          currentA: loadCurrentA,
          balanceMa: 500,
          tempProbes: 2,
        },
        wrap: { epoxyMm: 0.5, foamMm: 2, filmMm: 0.2 },
        labelInfo: { code: `OP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-DEMO` },
      };

      const derivedCutouts = validateCutouts(
        effectiveCutouts(snap, defaultComponents),
        enclosure,
        undefined,
        defaultComponents,
        undefined,
      );
      const clr = evaluateClearances(cells, spec, enclosure);
      const packStats = computePackStats(cells, spec, enclosure, busbarConfig.thicknessMm);
      const validations = validateEnclosureComponents(defaultComponents, enclosure, cells, spec);
      const bomSummary = computeBom({
        cells,
        spec,
        enclosure,
        busbarConfig,
        components: defaultComponents,
        stats: packStats,
        loadCurrentA,
      });
      const quoteSummary = computeQuoteBreakdown(bomSummary.grandTotalCny, {
        marginPct: 22,
        qty: 1,
        taxPct: 13,
        extraCny: 0,
      });

      return {
        snapshot: snap,
        components: defaultComponents,
        cutouts: derivedCutouts,
        clearance: clr,
        stats: packStats,
        componentValidations: validations,
        bom: bomSummary,
        quote: quoteSummary,
      };
    }, [cellModelId, series, parallel, gridPattern, enclosureColors, gapMm, loadCurrentA, spec]);

  const busbarConfig: BusbarConfig = useMemo(
    () => ({
      material: spec.form === 'prismatic' ? 'copper' : 'nickel',
      thicknessMm: spec.form === 'prismatic' ? 1.5 : 0.3,
      showWelds: true,
    }),
    [spec.form],
  );

  const visibility: VisibilityConfig = useMemo(
    () => ({
      cells: true,
      busbars: showBusbars,
      holders: showHolders,
      bms: showBms,
      wrap: false,
      dimensions: false,
      currentFlow: false,
      labels: false,
      numbers: false,
    }),
    [showBusbars, showHolders, showBms],
  );

  const selectedCell = useMemo(
    () => snapshot.cells.find((c) => c.id === selectedCellId) ?? null,
    [snapshot.cells, selectedCellId],
  );

  const applyPreset = (preset: PresetConfig) => {
    setActivePresetId(preset.id);
    setCellModelId(preset.cellModelId);
    setSeries(preset.series);
    setParallel(preset.parallel);
    setGridPattern(preset.gridPattern);
    setEnclosureMode(preset.enclosureMode);
    setEnclosureFinish(preset.finish);
    setEnclosureColors(preset.colors);
    setExplodeAmount(preset.explode);
    setLoadCurrentA(preset.loadCurrentA);
    setSelectedCellId(null);
    setCameraRequest((prev) => ({ preset: 'iso', nonce: (prev?.nonce ?? 0) + 1 }));
  };

  const handleModelChange = (nextId: CellModelId) => {
    const meta = MODEL_OPTIONS.find((m) => m.id === nextId);
    if (!meta) return;
    setActivePresetId('custom');
    setCellModelId(nextId);
    setSeries(meta.defaultS);
    setParallel(meta.defaultP);
    if (CELL_SPECS[nextId]?.form !== 'cylindrical') {
      setGridPattern('rect');
    }
    setSelectedCellId(null);
    setCameraRequest((prev) => ({ preset: 'iso', nonce: (prev?.nonce ?? 0) + 1 }));
  };

  const handleCameraPreset = (preset: CameraViewPreset['id']) => {
    setAutoRotate(false);
    setCameraRequest((prev) => ({ preset, nonce: (prev?.nonce ?? 0) + 1 }));
  };

  const handleOpenInEditor = () => {
    saveSnapshotToStorage(snapshot);
    onOpenWithSnapshot();
  };

  return (
    <section id="sandbox" className="border-t border-[#e2e8f0] bg-white py-16 lg:py-20">
      <div className="mx-auto max-w-[1200px] px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <div className="text-[13px] font-medium text-[#475569]">
              {tr('在线交互体验', 'Interactive Sandbox')}
            </div>
            <h2
              className="mt-2 text-[28px] font-bold leading-[1.2] tracking-tight text-[#0f172a] lg:text-[32px]"
              style={{ textWrap: 'balance' }}
            >
              {tr('无需登录，直接点击试配一台 3D 电池包', 'Configure a 3D battery pack right here—no sign-in needed')}
            </h2>
            <p className="mt-2.5 text-[14.5px] leading-[1.65] text-[#475569]">
              {tr(
                '拖拽旋转、滚轮缩放、切换电芯与串并数，实时查看结构尺寸、BOM 成本与含税预估报价；满意后可一键带入完整编辑器继续深化。',
                'Orbit, zoom, switch cell formats and S/P counts, and watch dimensions, BOM cost, and tax-included estimates update live. Launch directly into the full studio when ready.',
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-[#f1f5f9] p-1">
            {SANDBOX_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activePresetId === preset.id
                    ? 'bg-white text-[#0f172a] shadow-xs'
                    : 'text-[#475569] hover:text-[#0f172a]'
                }`}
              >
                {isEn ? preset.labelEn : preset.labelZh}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-8 grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12">
          {/* Left: Real 3D Viewport */}
          <div className="flex flex-col overflow-hidden rounded-xl border border-[#d8e0e8] bg-[#eef2f6] lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d8e0e8] bg-white px-4 py-2.5">
              <div className="flex items-center gap-1">
                {CAMERA_PRESETS.map((cam) => (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => handleCameraPreset(cam.id)}
                    className="rounded-md px-2.5 py-1 text-[12px] font-medium text-[#475569] transition-colors hover:bg-[#f1f5f9] hover:text-[#0f172a] whitespace-nowrap shrink-0"
                  >
                    {isEn ? cam.labelEn : cam.labelZh}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setExplodeAmount(0);
                    handleCameraPreset('iso');
                  }}
                  title={tr('复位视角与爆炸', 'Reset view & explode')}
                  className="ml-1 inline-flex items-center justify-center rounded-md p-1.5 text-[#475569] transition-colors hover:bg-[#f1f5f9] hover:text-[#0f172a]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center gap-0.5 rounded-md bg-[#f1f5f9] p-0.5">
                  {(
                    [
                      { id: 'xray', label: tr('透视', 'X-Ray') },
                      { id: 'solid', label: tr('实体', 'Solid') },
                      { id: 'hidden', label: tr('无壳', 'Hidden') },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setEnclosureMode(m.id)}
                      className={`rounded px-2 py-1 text-[11.5px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                        enclosureMode === m.id
                          ? 'bg-white text-[#0f172a] shadow-xs'
                          : 'text-[#475569] hover:text-[#0f172a]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setAutoRotate((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11.5px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    autoRotate
                      ? 'border-[#1d4ed8]/30 bg-[#eff6ff] text-[#1d4ed8]'
                      : 'border-[#cbd5e1] bg-white text-[#475569] hover:text-[#0f172a]'
                  }`}
                >
                  {autoRotate ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                  <span>{autoRotate ? tr('暂停', 'Pause') : tr('旋转', 'Spin')}</span>
                </button>
              </div>
            </div>

            <div className="relative h-[400px] w-full sm:h-[460px] lg:h-[500px]">
              <ViewportErrorBoundary
                fallback={
                  <div className="flex h-full w-full flex-col items-center justify-center bg-[#f1f5f9] p-6 text-center text-[#475569]">
                    <Layers className="h-9 w-9 text-[#1d4ed8]" />
                    <div className="mt-3 text-[14px] font-semibold text-[#0f172a]">
                      {tr('当前浏览器未启用 WebGL 3D 加速', 'WebGL 3D acceleration is unavailable')}
                    </div>
                    <p className="mt-1 max-w-sm text-[12.5px]">
                      {tr(
                        '你仍可在右侧切换电芯、串并数与外壳参数，实时查看尺寸、重量、BOM 成本与含税预估报价。',
                        'You can still adjust cells, S/P counts, and shell options on the right to calculate dimensions, weight, BOM, and estimated quote.',
                      )}
                    </p>
                  </div>
                }
              >
                <PackViewport3D
                  cells={snapshot.cells}
                  spec={spec}
                  gapMm={gapMm}
                  gridPattern={gridPattern}
                  enclosure={snapshot.enclosure}
                  enclosureMode={enclosureMode}
                  enclosureFinish={enclosureFinish}
                  enclosureShape="standard"
                  enclosureColors={enclosureColors}
                  logoText="OpenPack 3D"
                  labelInfo={snapshot.labelInfo}
                  cutouts={cutouts}
                  components={components}
                  componentValidations={componentValidations}
                  selectedComponentId={null}
                  stats={stats}
                  busbarConfig={busbarConfig}
                  cellColorMode={cellColorMode}
                  visibility={visibility}
                  interactionMode="orbit"
                  explodeAmount={explodeAmount}
                  autoRotate={autoRotate}
                  autoRotateSpeed={0.8}
                  selectedCellId={selectedCellId}
                  clearance={clearance}
                  cameraRequest={cameraRequest}
                  sectionAxis="x"
                  sectionPct={100}
                  theme="light"
                  onSelectCell={(id) => {
                    setSelectedCellId(id);
                    if (id) setAutoRotate(false);
                  }}
                  onMoveCell={() => {}}
                  onCopyCell={() => {}}
                  onFlipCell={() => {}}
                  onSelectComponent={() => {}}
                  onMoveComponent={() => {}}
                  onResizeEnclosure={() => {}}
                  onDragFeedback={() => {}}
                />
              </ViewportErrorBoundary>

              <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                <span className="rounded-md bg-white/90 px-2.5 py-1 text-[#334155] backdrop-blur-xs">
                  {selectedCell
                    ? isEn
                      ? `Selected cell: S${selectedCell.seriesGroup} · ${selectedCell.polarity === 'pos_up' ? 'Pos up' : 'Neg up'} · Open full studio to drag & edit`
                      : `已选中电芯：第 ${selectedCell.seriesGroup} 串 · ${selectedCell.polarity === 'pos_up' ? '正极朝上' : '负极朝上'} · 进入编辑器可拖拽复制`
                    : tr(
                        '左键旋转 · 滚轮缩放 · 点击电芯查看串组与极性',
                        'Drag to orbit · Scroll to zoom · Click any cell to inspect',
                      )}
                </span>
                <span className="rounded-md bg-white/90 px-2.5 py-1 font-mono-num text-[#334155] backdrop-blur-xs">
                  {stats.seriesCount}S{parallel}P · {stats.cellCount} {tr('支电芯', 'cells')}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#d8e0e8] bg-white px-4 py-3">
              <label className="flex min-w-[200px] flex-1 items-center gap-3 text-[12.5px]">
                <span className="font-medium text-[#334155] whitespace-nowrap">
                  {tr('爆炸视图', 'Explode')}
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(explodeAmount * 100)}
                  onChange={(e) => setExplodeAmount(Number(e.target.value) / 100)}
                  className="h-1.5 flex-1 cursor-pointer accent-[#1d4ed8]"
                />
                <span className="w-9 text-right font-mono-num text-[12px] text-[#475569]">
                  {Math.round(explodeAmount * 100)}%
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowBusbars((v) => !v)}
                  className={`rounded-md border px-2.5 py-1 text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    showBusbars
                      ? 'border-[#1d4ed8]/30 bg-[#eff6ff] text-[#1d4ed8]'
                      : 'border-[#e2e8f0] bg-white text-[#64748b]'
                  }`}
                >
                  {tr('汇流排', 'Busbars')}
                </button>
                <button
                  type="button"
                  onClick={() => setShowHolders((v) => !v)}
                  className={`rounded-md border px-2.5 py-1 text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    showHolders
                      ? 'border-[#1d4ed8]/30 bg-[#eff6ff] text-[#1d4ed8]'
                      : 'border-[#e2e8f0] bg-white text-[#64748b]'
                  }`}
                >
                  {tr('支架', 'Holders')}
                </button>
                <button
                  type="button"
                  onClick={() => setShowBms((v) => !v)}
                  className={`rounded-md border px-2.5 py-1 text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    showBms
                      ? 'border-[#1d4ed8]/30 bg-[#eff6ff] text-[#1d4ed8]'
                      : 'border-[#e2e8f0] bg-white text-[#64748b]'
                  }`}
                >
                  BMS
                </button>
                <button
                  type="button"
                  onClick={() => setCellColorMode((m) => (m === 'series' ? 'oem' : 'series'))}
                  className="rounded-md border border-[#e2e8f0] bg-white px-2.5 py-1 text-[12px] font-medium text-[#475569] transition-colors hover:border-[#cbd5e1] hover:text-[#0f172a] whitespace-nowrap shrink-0"
                >
                  {cellColorMode === 'series'
                    ? tr('串组配色', 'Series colors')
                    : tr('原厂套管', 'OEM sleeves')}
                </button>
              </div>
            </div>
          </div>

          {/* Right: Live Configurator & Quote Readout */}
          <div className="flex flex-col justify-between rounded-xl border border-[#d8e0e8] bg-[#f8fafc] p-5 lg:col-span-4">
            <div className="space-y-5">
              <div>
                <div className="text-[12px] font-medium text-[#475569]">
                  {tr('电芯型号', 'Cell format')}
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  {MODEL_OPTIONS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleModelChange(m.id)}
                      className={`rounded-lg border px-2.5 py-2 text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                        cellModelId === m.id
                          ? 'border-[#1d4ed8] bg-[#eff6ff] text-[#1d4ed8]'
                          : 'border-[#dbe3ec] bg-white text-[#334155] hover:border-[#cbd5e1]'
                      }`}
                    >
                      {isEn ? m.labelEn : m.labelZh}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-[12px] font-medium text-[#475569]">
                    {tr('串联数 (S)', 'Series (S)')}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between rounded-lg border border-[#dbe3ec] bg-white px-2 py-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setActivePresetId('custom');
                        setSeries((v) => Math.max(4, v - 1));
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-[16px] font-semibold text-[#334155] hover:bg-[#f1f5f9]"
                    >
                      −
                    </button>
                    <span className="font-mono-num text-[14px] font-bold text-[#0f172a]">
                      {series}S
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setActivePresetId('custom');
                        setSeries((v) => Math.min(modelMeta.maxS, v + 1));
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-[16px] font-semibold text-[#334155] hover:bg-[#f1f5f9]"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div>
                  <div className="text-[12px] font-medium text-[#475569]">
                    {tr('并联数 (P)', 'Parallel (P)')}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between rounded-lg border border-[#dbe3ec] bg-white px-2 py-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setActivePresetId('custom');
                        setParallel((v) => Math.max(1, v - 1));
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-[16px] font-semibold text-[#334155] hover:bg-[#f1f5f9]"
                    >
                      −
                    </button>
                    <span className="font-mono-num text-[14px] font-bold text-[#0f172a]">
                      {parallel}P
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setActivePresetId('custom');
                        setParallel((v) => Math.min(modelMeta.maxP, v + 1));
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-[16px] font-semibold text-[#334155] hover:bg-[#f1f5f9]"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-[12px] font-medium text-[#475569]">
                    {tr('排列方式', 'Array pattern')}
                  </div>
                  <div className="mt-1.5 flex items-center gap-1 rounded-lg bg-[#e9eef4] p-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setActivePresetId('custom');
                        setGridPattern('rect');
                      }}
                      className={`rounded-md px-3 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap ${
                        gridPattern === 'rect'
                          ? 'bg-white text-[#0f172a] shadow-xs'
                          : 'text-[#475569]'
                      }`}
                    >
                      {tr('矩形', 'Grid')}
                    </button>
                    <button
                      type="button"
                      disabled={spec.form !== 'cylindrical'}
                      onClick={() => {
                        setActivePresetId('custom');
                        setGridPattern('hex');
                      }}
                      className={`rounded-md px-3 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-40 ${
                        gridPattern === 'hex' && spec.form === 'cylindrical'
                          ? 'bg-white text-[#0f172a] shadow-xs'
                          : 'text-[#475569]'
                      }`}
                    >
                      {tr('错排', 'Hex')}
                    </button>
                  </div>
                </div>

                <div>
                  <div className="text-[12px] font-medium text-[#475569]">
                    {tr('外壳喷涂', 'Shell finish')}
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 py-1">
                    {FINISH_OPTIONS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        title={isEn ? f.labelEn : f.labelZh}
                        onClick={() => {
                          setEnclosureFinish(f.id);
                          setEnclosureColors(f.colors);
                        }}
                        className={`h-7 w-7 rounded-full border-2 transition-transform ${
                          enclosureFinish === f.id
                            ? 'scale-110 border-[#1d4ed8]'
                            : 'border-white shadow-xs hover:scale-105'
                        }`}
                        style={{ backgroundColor: f.swatch }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="border-t border-[#dbe3ec] pt-4">
                <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-[12.5px]">
                  <div>
                    <div className="text-[#64748b]">
                      {tr('标称电压 / 容量', 'Nominal V / Cap')}
                    </div>
                    <div className="mt-0.5 font-mono-num text-[15px] font-bold text-[#0f172a]">
                      {stats.nominalVoltage}V · {stats.capacityAh}Ah
                    </div>
                  </div>
                  <div>
                    <div className="text-[#64748b]">{tr('总能量', 'Energy')}</div>
                    <div className="mt-0.5 font-mono-num text-[15px] font-bold text-[#0f172a]">
                      {stats.energyKwh} kWh
                    </div>
                  </div>
                  <div>
                    <div className="text-[#64748b]">{tr('估算外尺寸', 'Outer dims')}</div>
                    <div className="mt-0.5 font-mono-num text-[13.5px] font-semibold text-[#1e293b]">
                      {Math.round(stats.outerDims.w)}×{Math.round(stats.outerDims.d)}×
                      {Math.round(stats.outerDims.h)} mm
                    </div>
                  </div>
                  <div>
                    <div className="text-[#64748b]">{tr('估算整包重量', 'Est. weight')}</div>
                    <div className="mt-0.5 font-mono-num text-[13.5px] font-semibold text-[#1e293b]">
                      {stats.totalWeightKg} kg
                    </div>
                  </div>
                </div>

                <div className="mt-4 border-t border-[#dbe3ec] pt-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[12.5px] text-[#64748b]">
                      {tr('BOM 估算成本', 'Est. BOM cost')}
                    </span>
                    <span className="font-mono-num text-[13.5px] font-semibold text-[#334155]">
                      ¥{Math.round(bom.grandTotalCny).toLocaleString()}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-baseline justify-between gap-2">
                    <span className="text-[13px] font-medium text-[#0f172a]">
                      {tr('含税参考报价', 'Est. quote (incl. tax)')}
                      <span className="ml-1 text-[11.5px] font-normal text-[#64748b]">
                        {tr('(毛利22%·税13%)', '(22% GM · 13% tax)')}
                      </span>
                    </span>
                    <span className="font-mono-num text-[22px] font-bold tracking-tight text-[#1d4ed8]">
                      ¥{Math.round(quote.unitInclTaxCny).toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-5">
              <button
                type="button"
                onClick={handleOpenInEditor}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1d4ed8] px-4 py-2.5 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#1e40af] whitespace-nowrap"
              >
                <span>
                  {hasSignedInUser
                    ? tr('带此配置进入完整编辑器', 'Open this pack in full studio')
                    : tr('登录后带此配置继续设计', 'Sign in to continue in studio')}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <div className="mt-2 text-center text-[11.5px] text-[#64748b]">
                {tr(
                  '完整编辑器支持异形轮廓拖拽、跨面开孔、DFM 体检与 DXF 导出',
                  'Full studio adds custom outlines, cutouts, DFM audit & DXF exports',
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
