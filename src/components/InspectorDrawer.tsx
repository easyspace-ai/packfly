import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Flame,
  Maximize2,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  BusbarConfig,
  BusbarMaterialType,
  CellColorMode,
  CellForm,
  CellInstance,
  CellModelId,
  ClearanceReport,
  CutoutFace,
  CutoutShape,
  EnclosureColors,
  EnclosureComponentInstance,
  EnclosureComponentType,
  EnclosureComponentValidation,
  EnclosureCutout,
  EnclosureDims,
  EnclosureFace,
  EnclosureShape,
  GridPattern,
  LidConfig,
  ManualBusbarLink,
  OutlineSelection,
  PackStats,
  VisibilityConfig,
} from '../types/pack';
import {
  COMPONENT_SPECS,
  ENCLOSURE_COLOR_PRESETS,
  FACE_LABELS,
  getComponentVariant,
  getEffectiveSpec,
} from '../utils/enclosureComponents';
import { generateLabelCode, isPlaceholderCode } from '../utils/compliance';
import {
  deriveSurfaces,
  mountableSurfaces,
  resolveComponentSurface,
  surfaceLabel,
} from '../utils/surfaces';
import { ThermalBusbarEstimate } from '../utils/packEngineering';
import { normalizeLid } from '../utils/lid';
import { edgeLength, outlineSelectionLabel } from '../utils/outlineDrag';
import { rectOutline } from '../utils/outline';
import {
  componentAutoCutoutEnabled,
  describeComponentCutouts,
} from '../utils/componentCutouts';
import { CELL_SPECS, getSeriesColor } from '../utils/packMath';
import type { PackSnapshot } from '../types/pack';
import type { PriceOverrides } from '../data/prices';
import { BmsHolderWrapSection, CustomCellSection, PriceSection } from './ParamSections';
import { ComponentThumb } from './ComponentThumb';
import { useI18n } from '../contexts/I18nContext';
import {
  fmtCellName,
  fmtComponentDesc,
  fmtOutlineSelectionLabel,
  fmtVariantLabel,
  fmtVariantSub,
} from '../utils/i18nData';

interface InspectorDrawerProps {
  open: boolean;
  onClose: () => void;
  cellModelId: CellModelId;
  onSelectCellModel: (id: CellModelId) => void;
  gridPattern: GridPattern;
  onChangeGridPattern: (pattern: GridPattern) => void;
  gapMm: number;
  onChangeGap: (gap: number) => void;
  cellColorMode: CellColorMode;
  onChangeCellColorMode: (mode: CellColorMode) => void;
  genSeries: number;
  genParallel: number;
  onRegenerateMatrix: (s: number, p: number) => void;
  selectedCell: CellInstance | null;
  maxSeriesGroup: number;
  onChangeSelectedSeries: (g: number) => void;
  onFlipSelected: () => void;
  onQuickCloneSelected: (dir: 'right' | 'front') => void;
  onBatchCloneSelected?: (axis: 'column' | 'row') => void;
  onDeleteSelected: () => void;
  busbarConfig: BusbarConfig;
  onChangeBusbarConfig: (cfg: BusbarConfig) => void;
  enclosure: EnclosureDims;
  onChangeEnclosure: (dims: EnclosureDims) => void;
  enclosureShape: EnclosureShape;
  outline?: import('../types/pack').OutlinePoint[];
  lid?: LidConfig;
  onChangeLid?: (lid: LidConfig) => void;
  keepOutCount?: number;
  onOpenOutlineEditor?: () => void;
  outlineSelection?: OutlineSelection;
  outlineSnap?: boolean;
  onToggleOutlineSnap?: () => void;
  onEnterEnclosureMode?: () => void;
  enclosureModeActive?: boolean;
  onOutlineNumericVertex?: (index: number, x: number, z: number) => void;
  onOutlineNumericEdge?: (index: number, lenMm: number) => void;
  onDeleteOutlineVertex?: (index: number) => void;
  onSelectOutline?: (sel: OutlineSelection) => void;
  outlineLocks?: { rightAngle: boolean; symmetry: boolean };
  onToggleOutlineLock?: (key: 'rightAngle' | 'symmetry') => void;
  keepOuts?: import('../types/pack').KeepOutZone[];
  onAddKeepOut?: (shape: 'rect' | 'circle') => void;
  onDeleteKeepOut?: (id: string) => void;
  onUpdateKeepOut?: (id: string, patch: Partial<import('../types/pack').KeepOutZone>) => void;
  onChangeEnclosureShape: (s: EnclosureShape) => void;
  enclosureColors: EnclosureColors;
  onChangeEnclosureColors: (c: EnclosureColors) => void;
  enclosureAutoFit: boolean;
  onToggleEnclosureAutoFit: () => void;
  onAutoFitEnclosure: () => void;
  components: EnclosureComponentInstance[];
  componentValidations: Record<string, EnclosureComponentValidation>;
  selectedComponentId: string | null;
  onSelectComponent: (id: string | null) => void;
  onAddComponent: (type: EnclosureComponentType, surfaceId: string, variantId?: string) => void;
  onUpdateComponent: (id: string, patch: Partial<EnclosureComponentInstance>) => void;
  onDeleteComponent: (id: string) => void;
  visibility: VisibilityConfig;
  onToggleVisibility: (key: keyof VisibilityConfig) => void;
  clearance: ClearanceReport;
  stats: PackStats;
  loadCurrentA: number;
  onChangeLoadCurrent: (amps: number) => void;
  thermal: ThermalBusbarEstimate;
  onOpenBomModal: (tab?: 'dfm' | 'bom') => void;
  layers: number;
  onChangeLayers: (layers: number) => void;
  logoText: string;
  onChangeLogoText: (text: string) => void;
  cutouts: EnclosureCutout[];
  onAddCutout: (face: CutoutFace, shape: CutoutShape, widthMm: number, heightMm: number, label: string) => void;
  onDeleteCutout: (id: string) => void;
  manualLinks: ManualBusbarLink[];
  onDeleteManualLink: (id: string) => void;
  onClearManualLinks: () => void;
  activeTab?: InspectorTabId;
  onChangeTab?: (tab: InspectorTabId) => void;
  embedded?: boolean;
  onResetDemo: () => void;
  snapshot?: PackSnapshot;
  onPatchSnapshot?: (patch: Partial<PackSnapshot>) => void;
  prices?: PriceOverrides;
  onChangePrices?: (p: PriceOverrides) => void;
  onUpdateCutout?: (id: string, patch: Partial<EnclosureCutout>) => void;
  onUpdateManualLink?: (id: string, patch: Partial<ManualBusbarLink>) => void;
}

export type InspectorTabId = 'layout' | 'box' | 'hardware' | 'guide';

const BUSBAR_OPTIONS: Array<{ id: BusbarMaterialType; label: string; labelEn: string; swatch: string }> = [
  { id: 'copper', label: '紫铜排', labelEn: 'Copper', swatch: '#c97b4c' },
  { id: 'nickel', label: '纯镍排', labelEn: 'Nickel', swatch: '#d5dce4' },
  { id: 'tinned', label: '镀锡铜', labelEn: 'Tinned Cu', swatch: '#b8c2cd' },
];

const SHAPE_OPTIONS: Array<{ id: EnclosureShape; label: string; labelEn: string; desc: string; descEn: string }> = [
  { id: 'standard', label: '标准钣金', labelEn: 'Standard', desc: '加强筋+安装耳', descEn: 'Ribs + lugs' },
  { id: 'chamfered', label: '八角重型', labelEn: 'Chamfered', desc: '切角+防撞护角', descEn: 'Corner guards' },
  { id: 'rack', label: '机架抽拉', labelEn: 'Rackmount', desc: '前挂耳法兰', descEn: 'Front ears' },
];

const COMPONENT_ORDER: EnclosureComponentType[] = [
  'soc_display',
  'voltmeter',
  'power_switch',
  'hv_connector',
  'anderson',
  'charge_port',
  'waterproof_gland',
  'estop_switch',
  'handle',
  'breather',
  'label',
];
const COMPONENT_SHORT_EN: Record<EnclosureComponentType, string> = {
  soc_display: 'SOC',
  voltmeter: 'Voltmeter',
  power_switch: 'Switch',
  hv_connector: 'HV Conn',
  anderson: 'Anderson',
  charge_port: 'Charge',
  waterproof_gland: 'Gland',
  estop_switch: 'E-Stop',
  handle: 'Handle',
  breather: 'Breather',
  label: 'Label',
};
const COMPONENT_NAME_EN: Record<EnclosureComponentType, string> = {
  soc_display: 'SOC Display',
  voltmeter: 'Digital Voltmeter',
  power_switch: 'Main Power Switch',
  hv_connector: 'HV Connector',
  anderson: 'Anderson Connector',
  charge_port: 'Charging Port',
  waterproof_gland: 'Waterproof Gland',
  estop_switch: 'Emergency Stop',
  handle: 'Carry Handle',
  breather: 'Pressure Breather',
  label: 'Spec / Compliance Label',
};
const CUTOUT_FACE_OPTIONS: Array<{ id: CutoutFace; label: string; labelEn: string }> = [
  { id: 'front', label: '前面', labelEn: 'Front' },
  { id: 'back', label: '后面', labelEn: 'Back' },
  { id: 'left', label: '左面', labelEn: 'Left' },
  { id: 'right', label: '右面', labelEn: 'Right' },
  { id: 'top', label: '顶面', labelEn: 'Top' },
  { id: 'bottom', label: '底面', labelEn: 'Bottom' },
];
const CELL_FORM_LABELS: Record<CellForm, string> = {
  cylindrical: '圆柱',
  prismatic: '方形',
  blade: '刀片',
  pouch: '软包',
};
const CELL_FORM_LABELS_EN: Record<CellForm, string> = {
  cylindrical: 'Cyl',
  prismatic: 'Prism',
  blade: 'Blade',
  pouch: 'Pouch',
};
const USE_CASE_OPTIONS: Array<{ value: string; en: string }> = [
  { value: '两轮车', en: 'E-Bike / Scooter' },
  { value: '三轮车', en: 'E-Trike' },
  { value: '低速四轮', en: 'Low-Speed EV' },
  { value: '叉车', en: 'Forklift' },
  { value: '储能', en: 'Energy Storage' },
  { value: '房车', en: 'RV / Marine House' },
  { value: '观光车', en: 'Golf / Shuttle Cart' },
  { value: '船舶', en: 'Marine' },
  { value: '基站', en: 'Telecom Tower' },
  { value: '路灯', en: 'Solar Streetlight' },
  { value: 'AGV/机器人', en: 'AGV / Robotics' },
  { value: '无人机', en: 'UAV / Drone' },
];
const COLOR_PRESET_EN: Record<string, string> = {
  industrial_grey: 'Grey',
  safety_orange: 'Orange',
  stealth_black: 'Black',
  olive_mil: 'Olive',
  marine_blue: 'Blue',
};

function fmtSurfaceLabel(label: string, surfId: string, isEn: boolean): string {
  if (!isEn) return label;
  const baseMap: Record<string, string> = {
    前面: 'Front',
    后面: 'Back',
    左面: 'Left',
    右面: 'Right',
    顶面: 'Top',
    底面: 'Bottom',
    阶梯顶面: 'Step Top',
    阶梯立面: 'Step Wall',
    凸盖顶面: 'Dome Top',
  };
  for (const [zh, en] of Object.entries(baseMap)) {
    if (label.startsWith(zh)) return label.replace(zh, en);
  }
  return label.includes('侧壁') ? surfId : label;
}

function OutlineNumberInput({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: number;
  onCommit: (v: number) => void;
}) {
  const [text, setText] = useState(String(Math.round(value)));
  useEffect(() => setText(String(Math.round(value))), [value]);
  const commit = () => {
    const v = Number(text);
    if (Number.isFinite(v) && Math.round(v) !== Math.round(value)) onCommit(v);
    else setText(String(Math.round(value)));
  };
  return (
    <label className="flex flex-1 items-center gap-1.5 text-xs text-(--ink-2)">
      <span className="shrink-0">{label}</span>
      <input
        type="number"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
        className="w-full min-w-0 rounded-md border border-(--border) bg-(--surface) px-2 py-1 font-mono-num text-[12.5px] text-(--ink) outline-none focus:border-(--accent)"
      />
      <span className="shrink-0 text-(--faint)">mm</span>
    </label>
  );
}

export function InspectorDrawer(props: InspectorDrawerProps) {
  const { isEn, tr } = useI18n();
  const [localTab, setLocalTab] = useState<InspectorTabId>('box');
  const tab = props.activeTab ?? localTab;
  const setTab = (next: InspectorTabId) => {
    setLocalTab(next);
    props.onChangeTab?.(next);
  };
  const [sInput, setSInput] = useState(props.genSeries);
  const [pInput, setPInput] = useState(props.genParallel);
  const [targetSurfaceId, setTargetSurfaceId] = useState<string>('');
  const [paletteType, setPaletteType] = useState<EnclosureComponentType>('handle');
  const [cutoutFace, setCutoutFace] = useState<CutoutFace>('front');

  useEffect(() => {
    setSInput(props.genSeries);
    setPInput(props.genParallel);
  }, [props.genSeries, props.genParallel]);

  if (!props.open) return null;

  const { stats, clearance, selectedCell, components, componentValidations, selectedComponentId } = props;
  const selectedComp = components.find((c) => c.id === selectedComponentId) ?? null;
  const surfaces = mountableSurfaces(deriveSurfaces(props.enclosure, props.outline, props.lid));
  const effectiveTargetSurfaceId =
    surfaces.find((x) => x.id === targetSurfaceId)?.id ??
    surfaces.find((x) => x.legacyFace === 'front')?.id ??
    surfaces[0]?.id ??
    'TOP';

  return (
    <aside
      aria-label={tr('参数与设计面板', 'Parameters and design panel')}
      className={
        props.embedded
          ? 'flex h-full w-full flex-col overflow-hidden bg-(--surface)'
          : 'fixed bottom-4 right-4 top-[3.75rem] z-30 flex w-[340px] flex-col overflow-hidden rounded-xl border border-(--border) bg-(--surface) shadow-[0_14px_38px_rgba(23,33,43,0.14)]'
      }
    >
      {/* Header (hidden when embedded in Dock panel header) */}
      {!props.embedded && (
        <div className="flex items-center justify-between border-b border-(--divider) px-4 py-3">
          <span className="text-sm font-semibold text-(--ink)">{tr('工程参数', 'Properties')}</span>
          <button
            type="button"
            onClick={props.onClose}
            title={tr('关闭面板', 'Close panel')}
            className="rounded-md p-1 text-(--muted) transition-colors hover:bg-(--muted-bg) hover:text-(--ink)"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 4 Clean Tabs */}
      <div className="grid grid-cols-4 gap-1 border-b border-(--divider) bg-(--muted-bg) p-1">
        {(
          [
            { id: 'box', label: tr('电池箱', 'Enclosure') },
            { id: 'layout', label: tr('电芯排布', 'Cells') },
            { id: 'hardware', label: tr('汇流排', 'Busbars') },
            { id: 'guide', label: tr('设计方案', 'Notes') },
          ] as Array<{ id: InspectorTabId; label: string }>
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === t.id ? 'bg-(--surface) text-(--accent) font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.08)]' : 'text-(--ink-2) hover:text-(--ink)'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Scrollable Body */}
      <div className="cad-scroll flex-1 overflow-y-auto px-4 py-4">
        {tab === 'box' && (
          <div className="space-y-5">
            {/* Shape Selector */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-(--ink)">{tr('箱体形态', 'Enclosure style')}</span>
                <button
                  type="button"
                  onClick={props.onToggleEnclosureAutoFit}
                  className={`rounded-md border px-2 py-0.5 text-[11.5px] font-medium transition-colors ${
                    props.enclosureAutoFit
                      ? 'border-(--pass-strong) bg-(--pass-soft) text-(--pass-strong)'
                      : 'border-(--border) bg-(--surface) text-(--ink-2)'
                  }`}
                >
                  {props.enclosureAutoFit ? tr('自适应：开', 'Auto-fit: On') : tr('自适应：关', 'Auto-fit: Off')}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {SHAPE_OPTIONS.map((opt) => {
                  const active = props.enclosureShape === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => props.onChangeEnclosureShape(opt.id)}
                      className={`flex flex-col items-start rounded-lg border px-2.5 py-2 text-left transition-colors ${
                        active
                          ? 'border-(--accent-border) bg-(--accent-soft) text-(--accent)'
                          : 'border-(--border) bg-(--surface) text-(--ink-2) hover:border-(--border-strong)'
                      }`}
                    >
                      <span className="text-xs font-semibold">{isEn ? opt.labelEn : opt.label}</span>
                      <span className="mt-0.5 text-[11.5px] text-(--muted)">{isEn ? opt.descEn : opt.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Irregular outline */}
            <div className="space-y-2 border-t border-(--divider) pt-4">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-(--ink)">{tr('异形仓轮廓', 'Custom outline')}</span>
                <span className="text-[11.5px] text-(--muted)">
                  {props.outline
                    ? tr(
                        `${props.outline.length} 顶点 · 禁布区 ${props.keepOutCount ?? 0}`,
                        `${props.outline.length} pts · ${props.keepOutCount ?? 0} keep-outs`,
                      )
                    : tr('矩形仓', 'Rectangle')}
                </span>
              </div>
              <button
                type="button"
                onClick={props.onOpenOutlineEditor}
                className="w-full rounded-lg border border-(--accent) px-3 py-2 text-[12.5px] font-semibold text-(--accent) transition-colors hover:bg-(--accent-soft)"
              >
                {tr('打开自由多边形编辑器（L/T/U/任意形状 + 禁布区）', 'Open polygon outline editor (L/T/U + keep-outs)')}
              </button>
              <p className="text-[11.5px] leading-relaxed text-(--faint)">
                {tr(
                  '俯视拖顶点改形状，可一键按轮廓自动填充排布；越界与压禁布区会在体检中报警并可点击定位。',
                  'Drag vertices in top view and auto-fill cells to fit. Out-of-bounds and keep-out violations are flagged in DFM.',
                )}
              </p>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={props.onEnterEnclosureMode}
                  className={`flex-1 rounded-lg border px-3 py-2 text-[12.5px] font-semibold transition-colors ${
                    props.enclosureModeActive
                      ? 'border-(--warn) bg-(--warn-soft) text-(--warn-strong)'
                      : 'border-(--border) bg-(--surface) text-(--ink-soft) hover:border-(--warn) hover:text-(--warn-strong)'
                  }`}
                >
                  {props.enclosureModeActive
                    ? tr('3D 箱体拖拽中（7）', '3D reshape active (7)')
                    : tr('在 3D 里拖拽改形（7）', 'Reshape in 3D (7)')}
                </button>
                <button
                  type="button"
                  onClick={props.onToggleOutlineSnap}
                  title={tr('拖拽吸附步长', 'Drag snap increment')}
                  className={`rounded-lg border px-2.5 py-2 text-[12px] font-medium transition-colors ${
                    props.outlineSnap !== false
                      ? 'border-(--pass-strong) bg-(--pass-soft) text-(--pass-strong)'
                      : 'border-(--border) bg-(--surface) text-(--ink-2)'
                  }`}
                >
                  {props.outlineSnap !== false ? tr('吸附 5mm：开', 'Snap 5mm: On') : tr('吸附 5mm：关', 'Snap 5mm: Off')}
                </button>
              </div>
              <p className="text-[11.5px] leading-relaxed text-(--faint)">
                {tr(
                  '蓝球拖顶点 · 橙条拖侧壁改宽 · 绿锥拖箱高；双击橙条加顶点，选中蓝球按 Delete 删除。自交松手自动回退，Ctrl+Z 撤销。',
                  'Blue handles move vertices · orange bars move walls · green cone sets height. Double-click a bar to add a vertex; Delete removes selected.',
                )}
              </p>
              <div className="flex gap-1.5">
                {(
                  [
                    { key: 'rightAngle', label: tr('直角锁定', '90° lock'), tip: tr('拖顶点/边时相邻边保持直角', 'Keep adjacent edges orthogonal') },
                    { key: 'symmetry', label: tr('对称锁定', 'Symmetry'), tip: tr('左右镜像同步拖动', 'Mirror left/right edits') },
                  ] as const
                ).map((opt) => {
                  const on = !!props.outlineLocks?.[opt.key];
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => props.onToggleOutlineLock?.(opt.key)}
                      title={opt.tip}
                      className={`flex-1 rounded-lg border px-2 py-1.5 text-[12px] font-medium transition-colors ${
                        on
                          ? 'border-(--pass-strong) bg-(--pass-soft) text-(--pass-strong)'
                          : 'border-(--border) bg-(--surface) text-(--ink-2)'
                      }`}
                    >
                      {opt.label}{on ? tr('：开', ': On') : tr('：关', ': Off')}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-1.5">
                <button type="button" onClick={() => props.onAddKeepOut?.('rect')}
                  className="flex-1 rounded-lg border border-(--fail-border) bg-(--fail-soft) px-2 py-1.5 text-[12px] font-medium text-(--fail-strong) transition-colors hover:bg-(--fail-soft)">
                  {tr('+ 矩形禁布区', '+ Rect keep-out')}
                </button>
                <button type="button" onClick={() => props.onAddKeepOut?.('circle')}
                  className="flex-1 rounded-lg border border-(--fail-border) bg-(--fail-soft) px-2 py-1.5 text-[12px] font-medium text-(--fail-strong) transition-colors hover:bg-(--fail-soft)">
                  {tr('+ 圆形禁布区', '+ Circle keep-out')}
                </button>
              </div>
              <p className="text-[11.5px] leading-relaxed text-(--faint)">
                {tr(
                  '箱体模式下红块拖禁布区定位、拖红球改尺寸；紫条拖阶梯分割线，紫块/紫球拖凸盖区域，紫锥改盖高。电芯压禁布区实时标红。',
                  'In reshape mode: red handles move/resize keep-outs; purple handles adjust stepped/dome lid zones. Overlapping cells highlight red.',
                )}
              </p>
              {props.outlineSelection &&
                (() => {
                  const outline = props.outline ?? rectOutline(props.enclosure);
                  const sel = props.outlineSelection;
                  return (
                    <div className="space-y-2 rounded-lg border border-(--warn-border) bg-(--warn-soft) px-3 py-2.5">
                      <div className="text-[12.5px] font-semibold text-(--warn-strong)">
                        {fmtOutlineSelectionLabel(outline, sel, props.enclosure.innerH, { keepOuts: props.keepOuts, lid: props.lid }, isEn)}
                      </div>
                      {sel.kind === 'vertex' && outline[sel.index] && (
                        <>
                          <div className="flex gap-2">
                            <OutlineNumberInput
                              label="X"
                              value={outline[sel.index].x}
                              onCommit={(v) =>
                                props.onOutlineNumericVertex?.(sel.index, v, outline[sel.index].z)
                              }
                            />
                            <OutlineNumberInput
                              label="Z"
                              value={outline[sel.index].z}
                              onCommit={(v) =>
                                props.onOutlineNumericVertex?.(sel.index, outline[sel.index].x, v)
                              }
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => props.onDeleteOutlineVertex?.(sel.index)}
                            className="flex items-center gap-1 text-[12px] font-medium text-(--fail) hover:underline"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> {tr('删除此顶点（Delete）', 'Delete vertex (Delete)')}
                          </button>
                        </>
                      )}
                      {sel.kind === 'edge' && (
                        <div className="flex gap-2">
                          <OutlineNumberInput
                            label={tr('边长', 'Length')}
                            value={edgeLength(outline, sel.index)}
                            onCommit={(v) => props.onOutlineNumericEdge?.(sel.index, v)}
                          />
                        </div>
                      )}
                      {sel.kind === 'keepout' &&
                        (() => {
                          const zone = (props.keepOuts ?? []).find((k) => k.id === sel.id);
                          if (!zone) return null;
                          return (
                            <>
                              <div className="flex gap-2">
                                <OutlineNumberInput label={tr('中心X', 'CX')} value={zone.x}
                                  onCommit={(v) => props.onUpdateKeepOut?.(zone.id, { x: v })} />
                                <OutlineNumberInput label={tr('中心Z', 'CZ')} value={zone.z}
                                  onCommit={(v) => props.onUpdateKeepOut?.(zone.id, { z: v })} />
                              </div>
                              <div className="flex gap-2">
                                <OutlineNumberInput label={zone.shape === 'circle' ? tr('直径', 'Dia') : tr('宽', 'W')} value={zone.w}
                                  onCommit={(v) => props.onUpdateKeepOut?.(zone.id, { w: v })} />
                                {zone.shape !== 'circle' && (
                                  <OutlineNumberInput label={tr('深', 'D')} value={zone.d}
                                    onCommit={(v) => props.onUpdateKeepOut?.(zone.id, { d: v })} />
                                )}
                              </div>
                              <button type="button" onClick={() => props.onDeleteKeepOut?.(zone.id)}
                                className="flex items-center gap-1 text-[12px] font-medium text-(--fail) hover:underline">
                                <Trash2 className="h-3.5 w-3.5" /> {tr('删除此禁布区（Delete）', 'Delete keep-out (Delete)')}
                              </button>
                            </>
                          );
                        })()}
                      {(sel.kind === 'stepSplit' || sel.kind === 'stepHeight' ||
                        sel.kind === 'dome' || sel.kind === 'domeHeight') && (
                        <p className="text-[11.5px] text-(--warn-strong)">
                          {tr(
                            '拖紫条/紫块改盖型区域，拖紫锥改高度；也可用下方盖型滑杆精确调整。',
                            'Drag purple handles to reshape lid zone or height, or use the sliders below.',
                          )}
                        </p>
                      )}
                      {sel.kind === 'height' && (
                        <p className="text-[11.5px] text-(--warn-strong)">
                          {tr('拖绿锥或用下方内高滑杆精确调整。', 'Drag the green cone or use the height slider below.')}
                        </p>
                      )}
                    </div>
                  );
                })()}
            </div>


            {/* Lid type: flat / stepped / dome */}
            <div className="space-y-2.5 border-t border-(--divider) pt-4">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-(--ink)">{tr('盖型', 'Lid style')}</span>
                <span className="text-[11.5px] text-(--muted)">{tr('法兰沉头 M4', 'Countersunk M4')}</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'flat', label: tr('平盖', 'Flat'), desc: tr('平齐合箱', 'Flush lid') },
                    { id: 'stepped', label: tr('阶梯盖', 'Stepped'), desc: tr('高低两区', 'Two heights') },
                    { id: 'dome', label: tr('凸盖', 'Dome'), desc: tr('局部凸包', 'Raised bay') },
                  ] as const
                ).map((opt) => {
                  const lid = normalizeLid(props.lid);
                  const active = lid.type === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        props.onChangeLid?.(
                          opt.id === 'flat'
                            ? { type: 'flat' }
                            : opt.id === 'stepped'
                              ? { type: 'stepped', stepAxis: 'x', stepSplitMm: 0, stepHeightMm: 45 }
                              : {
                                  type: 'dome',
                                  domeCenterXMm: 0,
                                  domeCenterZMm: 0,
                                  domeWidthMm: Math.round(props.enclosure.innerW * 0.55),
                                  domeDepthMm: Math.round(props.enclosure.innerD * 0.6),
                                  domeHeightMm: 45,
                                },
                        )
                      }
                      className={`flex flex-col items-start rounded-lg border px-2.5 py-2 text-left transition-colors ${
                        active
                          ? 'border-(--accent-border) bg-(--accent-soft) text-(--accent)'
                          : 'border-(--border) bg-(--surface) text-(--ink-2) hover:border-(--border-strong)'
                      }`}
                    >
                      <span className="text-xs font-semibold">{opt.label}</span>
                      <span className="mt-0.5 text-[11.5px] text-(--muted)">{opt.desc}</span>
                    </button>
                  );
                })}
              </div>
              {normalizeLid(props.lid).type === 'stepped' &&
                (() => {
                  const lid = normalizeLid(props.lid);
                  const axis = lid.stepAxis ?? 'x';
                  const span = axis === 'x' ? props.enclosure.innerW : props.enclosure.innerD;
                  return (
                    <div className="space-y-2.5">
                      <div className="flex gap-1.5">
                        {(['x', 'z'] as const).map((a) => (
                          <button
                            key={a}
                            type="button"
                            onClick={() => props.onChangeLid?.({ ...lid, stepAxis: a, stepSplitMm: 0 })}
                            className={`flex-1 rounded-md border px-2 py-1 text-xs ${axis === a ? 'border-(--accent-border) bg-(--accent-soft) font-semibold text-(--accent)' : 'border-(--border) text-(--ink-2)'}`}
                          >
                            {tr(`沿 ${a.toUpperCase()} 分割`, `Split along ${a.toUpperCase()}`)}
                          </button>
                        ))}
                      </div>
                      {(
                        [
                          { key: 'stepSplitMm', label: tr('分割位置', 'Split offset'), min: -Math.round(span / 2) + 30, max: Math.round(span / 2) - 30 },
                          { key: 'stepHeightMm', label: tr('阶梯高度差（负=降低）', 'Step delta (− = lower)'), min: -100, max: 120 },
                        ] as const
                      ).map((item) => (
                        <div key={item.key} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-(--ink-2)">{item.label}</span>
                            <span className="font-mono-num font-medium text-(--ink)">
                              {Math.round(lid[item.key] ?? 0)} mm
                            </span>
                          </div>
                          <input
                            type="range"
                            min={item.min}
                            max={item.max}
                            step={5}
                            value={Math.round(lid[item.key] ?? 0)}
                            onChange={(e) => props.onChangeLid?.({ ...lid, [item.key]: Number(e.target.value) })}
                            className="cad-slider w-full"
                          />
                        </div>
                      ))}
                      <p className="text-[11.5px] leading-relaxed text-(--faint)">
                        {tr(
                          '组件可拖到阶梯区顶面（TOP2）与立面；低区电芯净高不足会在体检中报警定位。',
                          'Parts mount onto TOP2 and step risers. Low headroom is flagged in DFM.',
                        )}
                      </p>
                    </div>
                  );
                })()}
              {normalizeLid(props.lid).type === 'dome' &&
                (() => {
                  const lid = normalizeLid(props.lid);
                  return (
                    <div className="space-y-2.5">
                      {(
                        [
                          { key: 'domeCenterXMm', label: tr('凸包中心 U（X）', 'Dome center X'), min: -Math.round(props.enclosure.innerW / 2), max: Math.round(props.enclosure.innerW / 2) },
                          { key: 'domeCenterZMm', label: tr('凸包中心 V（Z）', 'Dome center Z'), min: -Math.round(props.enclosure.innerD / 2), max: Math.round(props.enclosure.innerD / 2) },
                          { key: 'domeWidthMm', label: tr('凸包宽度', 'Dome width'), min: 80, max: Math.round(props.enclosure.innerW) },
                          { key: 'domeDepthMm', label: tr('凸包深度', 'Dome depth'), min: 80, max: Math.round(props.enclosure.innerD) },
                          { key: 'domeHeightMm', label: tr('凸起高度', 'Dome height'), min: 10, max: 140 },
                        ] as const
                      ).map((item) => (
                        <div key={item.key} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-(--ink-2)">{item.label}</span>
                            <span className="font-mono-num font-medium text-(--ink)">
                              {Math.round(lid[item.key] ?? 0)} mm
                            </span>
                          </div>
                          <input
                            type="range"
                            min={item.min}
                            max={item.max}
                            step={5}
                            value={Math.round(lid[item.key] ?? 0)}
                            onChange={(e) => props.onChangeLid?.({ ...lid, [item.key]: Number(e.target.value) })}
                            className="cad-slider w-full"
                          />
                        </div>
                      ))}
                      <p className="text-[11.5px] leading-relaxed text-(--faint)">
                        {tr(
                          '组件/贴标可拖到凸盖顶面；凸包下方平盖区为禁布，冲突会红框报警。',
                          'Parts mount on the dome top. Flat zone underneath is restricted.',
                        )}
                      </p>
                    </div>
                  );
                })()}
            </div>

            {/* Inner dimensions + Auto-fit */}
            <div className="space-y-2.5 border-t border-(--divider) pt-4">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-(--ink)">{tr('尺寸（或直接拖 3D 三轴手柄）', 'Inner size (or drag 3D handles)')}</span>
                <button
                  type="button"
                  onClick={props.onAutoFitEnclosure}
                  className="flex items-center gap-1 text-[11.5px] font-medium text-(--accent) hover:underline"
                >
                  <Maximize2 className="h-3 w-3" />
                  <span>{tr('一键贴合', 'Auto-fit')}</span>
                </button>
              </div>
              {(
                [
                  { key: 'innerW', label: tr('内宽 W', 'Inner W'), min: 140, max: 960 },
                  { key: 'innerD', label: tr('内深 D', 'Inner D'), min: 120, max: 960 },
                  { key: 'innerH', label: tr('内高 H', 'Inner H'), min: 80, max: 320 },
                ] as const
              ).map((item) => (
                <div key={item.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-(--ink-2)">{item.label}</span>
                    <span className="font-mono-num font-medium text-(--ink)">
                      {Math.round(props.enclosure[item.key])} mm
                    </span>
                  </div>
                  <input
                    type="range"
                    min={item.min}
                    max={item.max}
                    step={2}
                    value={Math.round(props.enclosure[item.key])}
                    onChange={(e) =>
                      props.onChangeEnclosure({ ...props.enclosure, [item.key]: Number(e.target.value) })
                    }
                    className="cad-slider w-full"
                  />
                </div>
              ))}
            </div>

            {/* Color presets & custom two-tone pickers */}
            <div className="space-y-3 border-t border-(--divider) pt-4">
              <div className="text-[12.5px] font-semibold text-(--ink)">{tr('箱体配色（实色 / 剖切模式最明显）', 'Enclosure finish')}</div>
              <div className="grid grid-cols-5 gap-1.5">
                {ENCLOSURE_COLOR_PRESETS.map((preset) => {
                  const isActive =
                    props.enclosureColors.bodyHex.toLowerCase() === preset.colors.bodyHex.toLowerCase() &&
                    props.enclosureColors.lidHex.toLowerCase() === preset.colors.lidHex.toLowerCase();
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      title={isEn ? (COLOR_PRESET_EN[preset.id] ?? preset.id) : preset.label}
                      onClick={() => props.onChangeEnclosureColors({ ...preset.colors })}
                      className={`flex flex-col items-center gap-1 rounded-md border p-1 transition-colors ${
                        isActive ? 'border-(--ink) bg-(--muted-bg)' : 'border-(--divider) hover:border-(--border-strong)'
                      }`}
                    >
                      <span className="flex h-4 w-full overflow-hidden rounded-sm border border-black/15">
                        <span className="flex-1" style={{ backgroundColor: preset.colors.bodyHex }} />
                        <span className="w-2.5" style={{ backgroundColor: preset.colors.lidHex }} />
                      </span>
                      <span className="truncate text-[11.5px] text-(--ink-2)">
                        {isEn ? (COLOR_PRESET_EN[preset.id] ?? preset.id.slice(0, 4)) : preset.label.slice(0, 2)}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="flex items-center justify-between rounded-md border border-(--border) bg-(--surface) px-2 py-1 text-[11.5px] text-(--ink-2)">
                  <span>{tr('箱体', 'Body')}</span>
                  <input
                    type="color"
                    value={props.enclosureColors.bodyHex}
                    onChange={(e) =>
                      props.onChangeEnclosureColors({ ...props.enclosureColors, bodyHex: e.target.value })
                    }
                    className="h-4 w-5 cursor-pointer border-0 bg-transparent p-0"
                  />
                </label>
                <label className="flex items-center justify-between rounded-md border border-(--border) bg-(--surface) px-2 py-1 text-[11.5px] text-(--ink-2)">
                  <span>{tr('顶盖', 'Lid')}</span>
                  <input
                    type="color"
                    value={props.enclosureColors.lidHex}
                    onChange={(e) =>
                      props.onChangeEnclosureColors({ ...props.enclosureColors, lidHex: e.target.value })
                    }
                    className="h-4 w-5 cursor-pointer border-0 bg-transparent p-0"
                  />
                </label>
                <label className="flex items-center justify-between rounded-md border border-(--border) bg-(--surface) px-2 py-1 text-[11.5px] text-(--ink-2)">
                  <span>{tr('胶条', 'Seal')}</span>
                  <input
                    type="color"
                    value={props.enclosureColors.accentHex}
                    onChange={(e) =>
                      props.onChangeEnclosureColors({ ...props.enclosureColors, accentHex: e.target.value })
                    }
                    className="h-4 w-5 cursor-pointer border-0 bg-transparent p-0"
                  />
                </label>
              </div>
            </div>

            {/* Insulation Wrap & Logo Decal */}
            <div className="space-y-2.5 border-t border-(--divider) pt-4">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-(--ink)">{tr('绝缘包覆与丝印 Logo', 'Insulation wrap & logo')}</span>
                <button
                  type="button"
                  onClick={() => props.onToggleVisibility('wrap')}
                  className={`rounded-md border px-2 py-0.5 text-[11.5px] font-medium transition-colors ${
                    props.visibility.wrap
                      ? 'border-(--pass-strong) bg-(--pass-soft) text-(--pass-strong)'
                      : 'border-(--border) bg-(--surface) text-(--ink-2)'
                  }`}
                >
                  {props.visibility.wrap ? tr('包覆绝缘：开', 'Wrap: On') : tr('包覆绝缘：关', 'Wrap: Off')}
                </button>
              </div>
              <label className="flex items-center gap-2 text-xs">
                <span className="whitespace-nowrap text-(--ink-2)">{tr('箱体 Logo', 'Front logo')}</span>
                <input
                  type="text"
                  maxLength={24}
                  value={props.logoText}
                  onChange={(e) => props.onChangeLogoText(e.target.value)}
                  placeholder={tr('留空隐藏前板标识', 'Leave blank to hide')}
                  className="flex-1 rounded-md border border-(--border) bg-(--surface) px-2.5 py-1 text-xs text-(--ink) placeholder:text-(--faint) focus:border-(--ink) focus:outline-none"
                />
              </label>
            </div>

            {/* 6-Face Enclosure Cutouts */}
            <div className="space-y-2.5 border-t border-(--divider) pt-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-semibold text-(--ink)">
                  {tr(
                    `箱体开孔 (${props.cutouts.length} · 自动 ${props.cutouts.filter((c) => c.auto).length} / 手动 ${props.cutouts.filter((c) => !c.auto).length})`,
                    `Cutouts (${props.cutouts.length} · ${props.cutouts.filter((c) => c.auto).length} auto / ${props.cutouts.filter((c) => !c.auto).length} manual)`,
                  )}
                </span>
                <select
                  value={cutoutFace}
                  onChange={(e) => setCutoutFace(e.target.value as CutoutFace)}
                  className="rounded border border-(--border) bg-(--surface) px-2 py-0.5 text-[11.5px] text-(--ink)"
                >
                  {CUTOUT_FACE_OPTIONS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {isEn ? f.labelEn : f.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => props.onAddCutout(cutoutFace, 'circle', 34, 34, tr('圆形通风孔', 'Round vent'))}
                  className="rounded-md border border-(--border) bg-(--surface) px-2 py-1.5 text-[11.5px] font-medium text-(--ink) transition-colors hover:border-(--accent-border) hover:bg-(--accent-soft)"
                >
                  {tr('+ 圆形通风', '+ Round')}
                </button>
                <button
                  type="button"
                  onClick={() => props.onAddCutout(cutoutFace, 'rect', 56, 36, tr('矩形检修口', 'Rect hatch'))}
                  className="rounded-md border border-(--border) bg-(--surface) px-2 py-1.5 text-[11.5px] font-medium text-(--ink) transition-colors hover:border-(--accent-border) hover:bg-(--accent-soft)"
                >
                  {tr('+ 矩形开孔', '+ Rect')}
                </button>
                <button
                  type="button"
                  onClick={() => props.onAddCutout(cutoutFace, 'polygon', 48, 38, tr('异形多边口', 'Polygon cutout'))}
                  className="rounded-md border border-(--border) bg-(--surface) px-2 py-1.5 text-[11.5px] font-medium text-(--ink) transition-colors hover:border-(--accent-border) hover:bg-(--accent-soft)"
                >
                  {tr('+ 异形多边', '+ Poly')}
                </button>
              </div>
              {props.cutouts.length > 0 && (
                <div className="space-y-1">
                  {props.cutouts.map((c) => {
                    const faceOpt = CUTOUT_FACE_OPTIONS.find((f) => f.id === c.face);
                    const faceLabel = faceOpt ? (isEn ? faceOpt.labelEn : faceOpt.label) : c.face;
                    return (
                      <div
                        key={c.id}
                        className={`flex items-center justify-between rounded-md border px-2.5 py-1.5 text-xs ${
                          c.conflict
                            ? 'border-(--fail-border) bg-(--fail-soft)'
                            : 'border-(--divider) bg-(--surface-2)'
                        }`}
                      >
                        <div className="min-w-0">
                          <span className="font-medium text-(--ink)">
                            {c.label || c.shape}
                          </span>
                          <span className="ml-1.5 text-[11.5px] text-(--muted)">
                            {c.surfaceId ?? faceLabel}
                          </span>
                          {c.auto && (
                            <span className="ml-1.5 rounded bg-(--accent-soft) px-1 py-px text-[10.5px] font-medium text-(--accent)">
                              {tr('组件自动孔', 'Auto')}
                            </span>
                          )}
                          {c.conflict && c.conflictReason && (
                            <span className="mt-0.5 block text-[11px] text-(--fail-strong)">
                              {c.conflictReason}
                            </span>
                          )}
                          {!c.auto && props.onUpdateCutout && (
                            <span className="mt-1 flex items-center gap-1 text-[11px] text-(--muted)">
                              {(
                                [
                                  [tr('宽', 'W'), 'widthMm'],
                                  [tr('高', 'H'), 'heightMm'],
                                  ['u', 'u'],
                                  ['v', 'v'],
                                ] as Array<[string, 'widthMm' | 'heightMm' | 'u' | 'v']>
                              ).map(([label, key]) => (
                                <label key={key} className="flex items-center gap-0.5">
                                  {label}
                                  <input
                                    type="number"
                                    className="w-14 rounded border border-(--border) bg-(--surface) px-1 py-0.5 font-mono-num text-[11px]"
                                    value={Math.round(c[key])}
                                    onChange={(e) => {
                                      const v = Number(e.target.value);
                                      if (Number.isFinite(v)) props.onUpdateCutout?.(c.id, { [key]: v });
                                    }}
                                  />
                                </label>
                              ))}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {c.conflict && (
                            <span className="text-[11.5px] font-semibold text-(--fail-strong)">{tr('冲突', 'Clash')}</span>
                          )}
                          {!c.auto && (
                          <button
                            type="button"
                            onClick={() => props.onDeleteCutout(c.id)}
                            title={tr('删除开孔', 'Delete cutout')}
                            className="rounded p-0.5 text-(--muted) hover:bg-(--fail-soft) hover:text-(--fail-strong)"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Selected Mounted Component Quick Editor */}
            {selectedComp && (
              <div className="space-y-2.5 rounded-lg border border-(--border) bg-(--surface-2) p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[12.5px] font-semibold text-(--ink)">
                    {isEn ? COMPONENT_NAME_EN[selectedComp.type] : COMPONENT_SPECS[selectedComp.type].name}
                  </span>
                  <span className="text-[11.5px] text-(--ink-2) font-mono-num">
                    {selectedComp.u}, {selectedComp.v}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-(--ink-2)">{tr('安装面', 'Mount face')}</span>
                  <select
                    value={resolveComponentSurface(selectedComp, surfaces).id}
                    onChange={(e) => {
                      const surf = surfaces.find((x) => x.id === e.target.value);
                      props.onUpdateComponent(selectedComp.id, {
                        surfaceId: e.target.value,
                        face: surf?.legacyFace && surf.legacyFace !== 'bottom'
                          ? surf.legacyFace
                          : selectedComp.face,
                        u: surf ? (surf.uMin + surf.uMax) / 2 : 0,
                        v: surf && surf.kind !== 'top' ? 0 : surf ? (surf.vMin + surf.vMax) / 2 : 0,
                      });
                    }}
                    className="max-w-[190px] rounded border border-(--border) bg-(--surface) px-2 py-1 text-xs text-(--ink)"
                  >
                    {surfaces.map((surf) => (
                      <option key={surf.id} value={surf.id}>
                        {fmtSurfaceLabel(surfaceLabel(surf), surf.id, isEn)}
                      </option>
                    ))}
                  </select>
                </div>

                {COMPONENT_SPECS[selectedComp.type].variants && (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-(--ink-2)">{tr('规格', 'Variant')}</span>
                    <select
                      value={getComponentVariant(selectedComp)?.id ?? ''}
                      onChange={(e) =>
                        props.onUpdateComponent(selectedComp.id, { variantId: e.target.value })
                      }
                      className="max-w-[210px] rounded border border-(--border) bg-(--surface) px-2 py-1 text-xs text-(--ink)"
                    >
                      {COMPONENT_SPECS[selectedComp.type].variants!.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                          {v.sub ? ` · ${v.sub}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="flex items-center gap-2 text-xs">
                  <span className="text-(--ink-2)">{tr('位置 mm', 'Pos mm')}</span>
                  {(['u', 'v'] as const).map((key) => (
                    <label key={key} className="flex items-center gap-1 text-(--muted)">
                      {key}
                      <input
                        type="number"
                        className="w-16 rounded border border-(--border) bg-(--surface) px-1.5 py-1 font-mono-num text-[11.5px] text-(--ink)"
                        value={Math.round(selectedComp[key])}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (Number.isFinite(val)) {
                            props.onUpdateComponent(selectedComp.id, { [key]: val });
                          }
                        }}
                      />
                    </label>
                  ))}
                  <span className="text-[11px] text-(--faint)">{tr('或在 3D 里拖到任意面', 'or drag in 3D')}</span>
                </div>

                {(() => {
                  const holeDesc = describeComponentCutouts(selectedComp);
                  if (!holeDesc) {
                    return (
                      <div className="text-[11.5px] text-(--muted)">
                        {tr('安装开孔：无（贴装件，不开孔）', 'Cutout: None (surface-mounted)')}
                      </div>
                    );
                  }
                  const enabled = componentAutoCutoutEnabled(selectedComp);
                  return (
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-(--ink-2)">
                        {tr('自动开孔', 'Auto cutout')}
                        <span className="ml-1.5 text-[11.5px] text-(--muted)">{holeDesc}</span>
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        title={tr(
                          '开启后按规格自动生成安装孔，随组件移动/换规格同步，进展开 DXF',
                          'Automatically generate synced mounting cutouts exported to DXF',
                        )}
                        onClick={() =>
                          props.onUpdateComponent(selectedComp.id, { autoCutout: !enabled })
                        }
                        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${enabled ? 'bg-(--accent-bg)' : 'bg-(--chip)'}`}
                      >
                        <span
                          className={`absolute top-0.5 h-4 w-4 rounded-full bg-(--surface) shadow transition-all ${enabled ? 'left-[18px]' : 'left-0.5'}`}
                        />
                      </button>
                    </div>
                  );
                })()}

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      props.onUpdateComponent(selectedComp.id, {
                        rotDeg: (selectedComp.rotDeg + 90) % 360,
                      })
                    }
                    className="flex items-center justify-center gap-1 rounded-md border border-(--border) bg-(--surface) py-1.5 text-xs font-medium text-(--ink) hover:bg-(--muted-bg)"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    <span>{tr('旋转 90°', 'Rotate 90°')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => props.onDeleteComponent(selectedComp.id)}
                    className="flex items-center justify-center gap-1 rounded-md border border-(--fail-border) bg-(--fail-soft) py-1.5 text-xs font-medium text-(--fail-strong) hover:bg-(--fail-soft)"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{tr('移除组件', 'Remove')}</span>
                  </button>
                </div>

                {(() => {
                  const v = componentValidations[selectedComp.id];
                  const need = getEffectiveSpec(selectedComp).internalDepthMm;
                  if (!v) return null;
                  if (v.internalConflict) {
                    return (
                      <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-(--fail-strong)">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          {tr(
                            `内部深度干涉：需 ${need}mm，当前仅剩 ${v.availableDepthMm}mm`,
                            `Depth clash: needs ${need}mm, only ${v.availableDepthMm}mm clear`,
                          )}
                        </span>
                      </div>
                    );
                  }
                  if (v.overlapsIds.length > 0) {
                    return (
                      <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-(--fail-strong)">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span>{tr('与同面其他组件重叠，请切至「组件」模式拖动', 'Overlaps another part — switch to Parts mode to drag')}</span>
                      </div>
                    );
                  }
                  return (
                    <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-(--pass-strong)">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {tr(
                          `开孔与纵深校验通过（需 ${need}mm / 可用 ${v.availableDepthMm}mm）`,
                          `Depth OK (needs ${need}mm / ${v.availableDepthMm}mm clear)`,
                        )}
                      </span>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* 合规标识与场景 */}
            {props.snapshot && props.onPatchSnapshot && (
              <div className="space-y-2.5 border-t border-(--divider) pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-[12.5px] font-semibold text-(--ink)">{tr('合规标识与场景', 'Compliance & label')}</span>
                  <span className="text-[11px] text-(--faint)">{tr('一车一池一码预留', 'Traceability ID')}</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-(--ink-2)">{tr('用途场景', 'Application')}</span>
                  <select
                    value={props.snapshot.useCase ?? ''}
                    onChange={(e) =>
                      props.onPatchSnapshot!({ useCase: e.target.value || undefined })
                    }
                    className="max-w-[190px] rounded border border-(--border) bg-(--surface) px-2 py-1 text-xs text-(--ink)"
                  >
                    <option value="">{tr('未设置', 'Not set')}</option>
                    {USE_CASE_OPTIONS.map((u) => (
                      <option key={u.value} value={u.value}>
                        {isEn ? u.en : u.value}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="flex items-center gap-2 text-xs">
                  <span className="w-16 shrink-0 text-(--ink-2)">{tr('唯一编码', 'Serial ID')}</span>
                  <input
                    type="text"
                    placeholder={tr('录入正式编码，或生成占位码', 'Enter ID or generate draft')}
                    value={props.snapshot.labelInfo?.code ?? ''}
                    onChange={(e) =>
                      props.onPatchSnapshot!({
                        labelInfo: { ...props.snapshot!.labelInfo, code: e.target.value },
                      })
                    }
                    className="min-w-0 flex-1 rounded border border-(--border) bg-(--surface) px-2 py-1 font-mono-num text-[11.5px] text-(--ink)"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      props.onPatchSnapshot!({
                        labelInfo: { ...props.snapshot!.labelInfo, code: generateLabelCode() },
                      })
                    }
                    className="shrink-0 rounded-md border border-(--border) bg-(--surface) px-2 py-1 text-[11.5px] text-(--ink) hover:bg-(--muted-bg)"
                  >
                    {tr('生成占位码', 'Generate')}
                  </button>
                </label>
                {props.snapshot.labelInfo?.code && isPlaceholderCode(props.snapshot.labelInfo.code) && (
                  <div className="text-[11px] text-(--warn-strong)">
                    {tr('当前为占位码，出厂前须替换为正式一车一池一码编码。', 'Placeholder ID — replace with production serial before shipping.')}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center gap-2 text-xs">
                    <span className="shrink-0 text-(--ink-2)">{tr('厂家', 'OEM')}</span>
                    <input
                      type="text"
                      placeholder={tr('生产厂家', 'Manufacturer')}
                      value={props.snapshot.labelInfo?.manufacturer ?? ''}
                      onChange={(e) =>
                        props.onPatchSnapshot!({
                          labelInfo: { ...props.snapshot!.labelInfo, manufacturer: e.target.value },
                        })
                      }
                      className="min-w-0 flex-1 rounded border border-(--border) bg-(--surface) px-2 py-1 text-[11.5px] text-(--ink)"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-xs">
                    <span className="shrink-0 text-(--ink-2)">{tr('生产日期', 'Date')}</span>
                    <input
                      type="date"
                      value={props.snapshot.labelInfo?.productionDate ?? ''}
                      onChange={(e) =>
                        props.onPatchSnapshot!({
                          labelInfo: { ...props.snapshot!.labelInfo, productionDate: e.target.value },
                        })
                      }
                      className="min-w-0 flex-1 rounded border border-(--border) bg-(--surface) px-2 py-1 font-mono-num text-[11.5px] text-(--ink)"
                    />
                  </label>
                </div>
                <div className="text-[11px] leading-relaxed text-(--faint)">
                  {tr(
                    '型号/规格/电量由方案自动填充到参数贴标；编码与厂家同步 3D 贴标面。合规检查为框架筛查，标准条文以现行原文为准。',
                    'Specs auto-populate the 3D nameplate. Compliance checks are engineering screening guidelines.',
                  )}
                </div>
              </div>
            )}

            {/* Component variant selection panel */}
            <div className="space-y-2.5 border-t border-(--divider) pt-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-semibold text-(--ink)">{tr('组件库 · 规格选型', 'Component library')}</span>
                <select
                  value={effectiveTargetSurfaceId}
                  onChange={(e) => setTargetSurfaceId(e.target.value)}
                  className="max-w-[170px] rounded border border-(--border) bg-(--surface) px-2 py-0.5 text-[11.5px] text-(--ink)"
                >
                  {surfaces.map((surf) => (
                    <option key={surf.id} value={surf.id}>
                      {tr('放到 ', 'Mount: ')}{fmtSurfaceLabel(surfaceLabel(surf), surf.id, isEn)}
                    </option>
                  ))}
                </select>
              </div>
              {/* type tabs */}
              <div className="flex flex-wrap gap-1">
                {COMPONENT_ORDER.map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setPaletteType(type)}
                    className={`rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                      paletteType === type
                        ? 'border-(--accent) bg-(--accent-bg) text-white'
                        : 'border-(--border) bg-(--surface) text-(--ink-soft) hover:bg-(--muted-bg)'
                    }`}
                  >
                    {isEn ? COMPONENT_SHORT_EN[type] : COMPONENT_SPECS[type].shortName}
                  </button>
                ))}
              </div>
              {/* variant cards */}
              <div className="grid grid-cols-2 gap-1.5">
                {(COMPONENT_SPECS[paletteType].variants ?? [undefined]).map((variant) => {
                  const cs = COMPONENT_SPECS[paletteType];
                  const w = variant?.widthMm ?? cs.widthMm;
                  const h = variant?.heightMm ?? cs.heightMm;
                  const depth = variant?.internalDepthMm ?? cs.internalDepthMm;
                  return (
                    <button
                      key={variant?.id ?? 'default'}
                      type="button"
                      onClick={() =>
                        props.onAddComponent(paletteType, effectiveTargetSurfaceId, variant?.id)
                      }
                      className="rounded-lg border border-(--border) bg-(--surface) px-2 py-2 text-left transition-colors hover:border-(--accent-border) hover:bg-(--accent-soft)"
                    >
                      <ComponentThumb type={paletteType} variantId={variant?.id} />
                      <div className="mt-1.5 flex items-start justify-between gap-1">
                        <div className="min-w-0">
                          <div className="truncate text-[11.5px] font-semibold text-(--ink)">
                            {variant
                              ? fmtVariantLabel(variant.id, variant.label, isEn)
                              : (isEn ? COMPONENT_NAME_EN[paletteType] : cs.name)}
                          </div>
                          <div className="truncate text-[11px] text-(--muted)">
                            {variant
                              ? fmtVariantSub(variant.id, variant.sub, isEn)
                              : fmtComponentDesc(paletteType, isEn)}
                          </div>
                          <div className="mt-0.5 text-[11px] text-(--muted) font-mono-num">
                            {w}×{h}mm · {tr('深 ', 'D ')}{depth}mm
                            {variant?.priceCny !== undefined ? ` · ¥${variant.priceCny}` : ''}
                          </div>
                        </div>
                        <Plus className="mt-0.5 h-3.5 w-3.5 shrink-0 text-(--ink-2)" />
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] leading-relaxed text-(--faint)">
                {tr(
                  '规格为行业通用尺寸录入（待供应商校准）；添加后可在 3D 里拖到任意面片，含异形凹口壁与顶盖。',
                  'Typical industry footprints. After adding, drag onto any wall or lid face in 3D.',
                )}
              </p>
            </div>

            {/* Mounted Components List */}
            <div className="space-y-1.5 border-t border-(--divider) pt-4">
              <div className="text-[12.5px] font-semibold text-(--ink)">
                {tr(`已安装组件 (${components.length})`, `Mounted parts (${components.length})`)}
              </div>
              <div className="space-y-1">
                {components.map((c) => {
                  const v = componentValidations[c.id];
                  const active = c.id === selectedComponentId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => props.onSelectComponent(c.id)}
                      className={`flex w-full items-center justify-between rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors ${
                        active
                          ? 'border-(--accent-border) bg-(--accent-soft)'
                          : 'border-transparent bg-(--surface-2) hover:border-(--border)'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="truncate font-medium text-(--ink)">
                          {isEn ? COMPONENT_SHORT_EN[c.type] : COMPONENT_SPECS[c.type].shortName}
                        </span>
                        <span className="text-[11.5px] text-(--muted)">
                          {fmtSurfaceLabel(surfaceLabel(resolveComponentSurface(c, surfaces)), c.surfaceId ?? c.face, isEn)}
                          {getComponentVariant(c) ? ` · ${getComponentVariant(c)!.label}` : ''}
                        </span>
                      </div>
                      <span
                        className={`text-[11.5px] font-medium ${
                          v?.status === 'conflict'
                            ? 'text-(--fail-strong)'
                            : v?.status === 'edge'
                              ? 'text-(--warn-strong)'
                              : 'text-(--pass-strong)'
                        }`}
                      >
                        {v?.status === 'conflict'
                          ? tr('干涉', 'Clash')
                          : v?.status === 'edge'
                            ? tr('偏边', 'Edge')
                            : tr('正常', 'OK')}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {tab === 'layout' && (
          <div className="space-y-5">
            {selectedCell ? (
              <div className="space-y-3 rounded-lg border border-(--border) bg-(--surface-2) p-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-sm"
                      style={{ backgroundColor: getSeriesColor(selectedCell.seriesGroup) }}
                    />
                    <span className="text-[12.5px] font-semibold text-(--ink)">
                      {tr(`已选电芯 · 第 ${selectedCell.seriesGroup} 串`, `Selected cell · Group S${selectedCell.seriesGroup}`)}
                    </span>
                  </div>
                  <span className="text-[11.5px] text-(--ink-2) font-mono-num">
                    {selectedCell.x.toFixed(1)}, {selectedCell.z.toFixed(1)}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="text-(--ink-2)">{tr('所属串组', 'Series group')}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => props.onChangeSelectedSeries(Math.max(1, selectedCell.seriesGroup - 1))}
                      className="h-6 w-6 rounded border border-(--border) bg-(--surface) text-xs font-semibold hover:bg-(--muted-bg)"
                    >
                      −
                    </button>
                    <span className="w-8 text-center font-mono-num font-medium">
                      S{selectedCell.seriesGroup}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        props.onChangeSelectedSeries(
                          Math.min(props.maxSeriesGroup + 1, selectedCell.seriesGroup + 1),
                        )
                      }
                      className="h-6 w-6 rounded border border-(--border) bg-(--surface) text-xs font-semibold hover:bg-(--muted-bg)"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={props.onFlipSelected}
                    className="flex items-center justify-center gap-1 rounded-md border border-(--border) bg-(--surface) py-1.5 text-xs font-medium text-(--ink) hover:bg-(--muted-bg)"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>
                      {selectedCell.polarity === 'pos_up'
                        ? tr('正朝上 · 翻转', '+Up · Flip')
                        : tr('负朝上 · 翻转', '−Up · Flip')}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={props.onDeleteSelected}
                    className="flex items-center justify-center gap-1 rounded-md border border-(--fail-border) bg-(--fail-soft) py-1.5 text-xs font-medium text-(--fail-strong) hover:bg-(--fail-soft)"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{tr('删除', 'Delete')}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => props.onQuickCloneSelected('right')}
                    className="flex items-center justify-center gap-1 rounded-md bg-(--accent-bg) py-2 text-[12px] font-semibold text-white hover:bg-(--accent-bg-hover)"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>{tr('向右复制', 'Clone +X')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => props.onQuickCloneSelected('front')}
                    className="flex items-center justify-center gap-1 rounded-md bg-(--accent-bg) py-2 text-[12px] font-semibold text-white hover:bg-(--accent-bg-hover)"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>{tr('向前复制', 'Clone +Z')}</span>
                  </button>
                </div>

                {props.onBatchCloneSelected && (
                  <div className="space-y-1.5 border-t border-(--divider) pt-2.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-(--ink-2)">
                      <span>{tr('整体批量复制', 'Batch clone')}</span>
                      <span className="font-normal text-(--muted)">{tr('或 3D 按住 Shift 拖', 'or Shift+drag in 3D')}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => props.onBatchCloneSelected?.('column')}
                        className="flex items-center justify-center gap-1 rounded-md border border-(--accent-border) bg-(--accent-soft) py-1.5 text-[12px] font-semibold text-(--accent) transition-colors hover:bg-(--accent-bg) hover:text-white"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>{tr('复制整列 (+S)', 'Clone col (+S)')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => props.onBatchCloneSelected?.('row')}
                        className="flex items-center justify-center gap-1 rounded-md border border-(--accent-border) bg-(--accent-soft) py-1.5 text-[12px] font-semibold text-(--accent) transition-colors hover:bg-(--accent-bg) hover:text-white"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>{tr('复制整行 (+P)', 'Clone row (+P)')}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="border-b border-(--divider) pb-4 text-xs leading-relaxed text-(--ink-2)">
                {tr(
                  '点击 3D 视口中的任意电芯可编辑串组、极性与位置。开启底部「拖动 / 复制」模式可直接拖拽吸附。',
                  'Click any cell in the 3D viewport to edit its series group, polarity, or position.',
                )}
              </div>
            )}

            <div className="space-y-2">
              <div className="text-[12.5px] font-semibold text-(--ink)">{tr('电芯型号（支持圆柱/方形/刀片/软包）', 'Cell model')}</div>
              <div className="grid grid-cols-1 gap-1.5">
                {(Object.keys(CELL_SPECS) as CellModelId[]).map((id) => {
                  const s = CELL_SPECS[id];
                  const form = s.form ?? 'cylindrical';
                  const active = props.cellModelId === id;
                  const dimText =
                    form === 'cylindrical'
                      ? `Ø${s.diameterMm}×${s.heightMm}`
                      : `${s.widthMm ?? s.diameterMm}×${s.depthMm ?? s.diameterMm}×${s.heightMm}`;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => props.onSelectCellModel(id)}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                        active
                          ? 'border-(--accent-border) bg-(--accent-soft) text-(--accent)'
                          : 'border-(--border) bg-(--surface) text-(--ink-2) hover:border-(--border-strong)'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-xs font-semibold">{fmtCellName(s, isEn)}</span>
                        <span className="shrink-0 rounded bg-(--muted-bg) px-1 py-0.5 text-[11.5px] font-medium text-(--ink-2)">
                          {isEn ? CELL_FORM_LABELS_EN[form] : CELL_FORM_LABELS[form]}
                        </span>
                      </div>
                      <span className="shrink-0 text-[11.5px] text-(--muted) font-mono-num">
                        {dimText}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {props.snapshot && props.onPatchSnapshot && (
              <CustomCellSection snapshot={props.snapshot} onPatch={props.onPatchSnapshot} />
            )}

            <div className="space-y-2.5 border-t border-(--divider) pt-4">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-(--ink)">{tr('垂直叠层数', 'Stack layers')}</span>
                <div className="grid grid-cols-3 gap-0.5 rounded-md bg-(--muted-bg) p-0.5">
                  {[1, 2, 3].map((lv) => (
                    <button
                      key={lv}
                      type="button"
                      onClick={() => props.onChangeLayers(lv)}
                      className={`rounded px-2.5 py-1 text-[11.5px] font-medium font-mono-num ${
                        props.layers === lv
                          ? 'bg-(--surface) text-(--ink) shadow-xs'
                          : 'text-(--muted) hover:text-(--ink)'
                      }`}
                    >
                      {tr(`${lv} 层`, `${lv}L`)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-(--ink)">
                  {tr('顶面编号贴纸', 'Cell labels')}
                  <span className="ml-1.5 font-normal text-(--muted)">{tr('红环正极 · 蓝环负极', 'Red + · Blue −')}</span>
                </span>
                <button
                  type="button"
                  onClick={() => props.onToggleVisibility('numbers')}
                  className={`rounded-md border px-2.5 py-1 text-[11.5px] font-medium ${
                    props.visibility.numbers
                      ? 'border-(--accent-border) bg-(--accent-soft) text-(--accent)'
                      : 'border-(--border) bg-(--surface) text-(--muted)'
                  }`}
                >
                  {props.visibility.numbers ? tr('编号：显示', 'On') : tr('编号：隐藏', 'Off')}
                </button>
              </div>
            </div>

            <div className="space-y-2.5 border-t border-(--divider) pt-4">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-(--ink)">{tr('快速生成阵列', 'Generate array')}</span>
                <span className="text-[11.5px] text-(--muted) font-mono-num">
                  {sInput}S{pInput}P · {sInput * pInput} {tr('支', 'cells')}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-[11.5px] text-(--ink-2)">{tr('串联 S', 'Series S')}</label>
                  <div className="flex items-center justify-between rounded-md border border-(--border) bg-(--surface) px-1 py-0.5">
                    <button
                      type="button"
                      onClick={() => setSInput((v) => Math.max(2, v - 1))}
                      className="h-6 w-6 rounded text-xs font-semibold hover:bg-(--muted-bg)"
                    >
                      −
                    </button>
                    <span className="text-xs font-semibold font-mono-num">{sInput}</span>
                    <button
                      type="button"
                      onClick={() => setSInput((v) => Math.min(20, v + 1))}
                      className="h-6 w-6 rounded text-xs font-semibold hover:bg-(--muted-bg)"
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[11.5px] text-(--ink-2)">{tr('并联 P', 'Parallel P')}</label>
                  <div className="flex items-center justify-between rounded-md border border-(--border) bg-(--surface) px-1 py-0.5">
                    <button
                      type="button"
                      onClick={() => setPInput((v) => Math.max(1, v - 1))}
                      className="h-6 w-6 rounded text-xs font-semibold hover:bg-(--muted-bg)"
                    >
                      −
                    </button>
                    <span className="text-xs font-semibold font-mono-num">{pInput}</span>
                    <button
                      type="button"
                      onClick={() => setPInput((v) => Math.min(12, v + 1))}
                      className="h-6 w-6 rounded text-xs font-semibold hover:bg-(--muted-bg)"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => props.onRegenerateMatrix(sInput, pInput)}
                className="w-full rounded-md bg-(--accent-bg) py-2 text-[12.5px] font-semibold text-white transition-colors hover:bg-(--accent-bg-hover)"
              >
                {tr(`重建 ${sInput}S${pInput}P 阵列并贴合箱体`, `Rebuild ${sInput}S${pInput}P array & fit`)}
              </button>
            </div>

            <div className="space-y-3 border-t border-(--divider) pt-4">
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-(--muted-bg) p-0.5">
                <button
                  type="button"
                  onClick={() => props.onChangeGridPattern('rect')}
                  className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                    props.gridPattern === 'rect' ? 'bg-(--surface) text-(--ink) shadow-xs' : 'text-(--muted)'
                  }`}
                >
                  {tr('矩形阵列', 'Rect grid')}
                </button>
                <button
                  type="button"
                  onClick={() => props.onChangeGridPattern('hex')}
                  className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                    props.gridPattern === 'hex' ? 'bg-(--surface) text-(--ink) shadow-xs' : 'text-(--muted)'
                  }`}
                >
                  {tr('蜂窝错位', 'Hex staggered')}
                </button>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-(--ink-2)">{tr('电芯间隙', 'Cell gap')}</span>
                  <span className="font-mono-num font-medium text-(--ink)">{props.gapMm.toFixed(1)} mm</span>
                </div>
                <input
                  type="range"
                  min={0.8}
                  max={8.0}
                  step={0.2}
                  value={props.gapMm}
                  onChange={(e) => props.onChangeGap(Number(e.target.value))}
                  className="cad-slider w-full"
                />
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-(--ink-2)">{tr('套管着色', 'Sleeve color')}</span>
                <div className="flex items-center gap-0.5 rounded-md bg-(--muted-bg) p-0.5">
                  <button
                    type="button"
                    onClick={() => props.onChangeCellColorMode('series')}
                    className={`rounded px-2 py-1 text-[11.5px] font-medium ${
                      props.cellColorMode === 'series' ? 'bg-(--surface) text-(--ink) shadow-xs' : 'text-(--muted)'
                    }`}
                  >
                    {tr('串组色', 'By series')}
                  </button>
                  <button
                    type="button"
                    onClick={() => props.onChangeCellColorMode('oem')}
                    className={`rounded px-2 py-1 text-[11.5px] font-medium ${
                      props.cellColorMode === 'oem' ? 'bg-(--surface) text-(--ink) shadow-xs' : 'text-(--muted)'
                    }`}
                  >
                    {tr('电芯本色', 'OEM')}
                  </button>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={props.onResetDemo}
              className="flex w-full items-center justify-center gap-1.5 rounded-md border border-(--border) bg-(--surface) py-2 text-xs font-medium text-(--ink-2) hover:bg-(--header) hover:text-(--ink)"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{tr('恢复默认演示方案', 'Reset to default pack')}</span>
            </button>
          </div>
        )}

        {tab === 'hardware' && (
          <div className="space-y-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-(--ink)">{tr('汇流排与极耳', 'Busbars & tabs')}</span>
                <span className="text-[11.5px] text-(--muted) font-mono-num">
                  {tr('截面积', 'Area')} ≈ {stats.busbarAreaMm2} mm²
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {BUSBAR_OPTIONS.map((opt) => {
                  const active = props.busbarConfig.material === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => props.onChangeBusbarConfig({ ...props.busbarConfig, material: opt.id })}
                      className={`flex flex-col items-center gap-1.5 rounded-lg border py-2 text-[11.5px] font-medium transition-colors ${
                        active
                          ? 'border-(--accent-border) bg-(--accent-soft) text-(--accent)'
                          : 'border-(--border) bg-(--surface) text-(--ink-2) hover:border-(--border-strong)'
                      }`}
                    >
                      <span
                        className="h-3.5 w-7 rounded-sm border border-black/10"
                        style={{ backgroundColor: opt.swatch }}
                      />
                      <span>{isEn ? opt.labelEn : opt.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-(--ink-2)">{tr('排厚', 'Thickness')}</span>
                  <span className="font-mono-num font-medium text-(--ink)">
                    {props.busbarConfig.thicknessMm.toFixed(1)} mm
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={3.0}
                  step={0.1}
                  value={props.busbarConfig.thicknessMm}
                  onChange={(e) =>
                    props.onChangeBusbarConfig({ ...props.busbarConfig, thicknessMm: Number(e.target.value) })
                  }
                  className="cad-slider w-full"
                />
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    props.onChangeBusbarConfig({
                      ...props.busbarConfig,
                      showWelds: !props.busbarConfig.showWelds,
                    })
                  }
                  className={`rounded-md border py-1.5 text-xs font-medium ${
                    props.busbarConfig.showWelds
                      ? 'border-(--accent-border) bg-(--accent-soft) text-(--accent)'
                      : 'border-(--border) bg-(--surface) text-(--muted)'
                  }`}
                >
                  {props.busbarConfig.showWelds ? tr('焊点：显示', 'Welds: On') : tr('焊点：隐藏', 'Welds: Off')}
                </button>
                <button
                  type="button"
                  onClick={() => props.onToggleVisibility('holders')}
                  className={`rounded-md border py-1.5 text-xs font-medium ${
                    props.visibility.holders
                      ? 'border-(--accent-border) bg-(--accent-soft) text-(--accent)'
                      : 'border-(--border) bg-(--surface) text-(--muted)'
                  }`}
                >
                  {props.visibility.holders ? tr('支架：显示', 'Holders: On') : tr('支架：隐藏', 'Holders: Off')}
                </button>
              </div>
              <button
                type="button"
                onClick={() => props.onToggleVisibility('bms')}
                className={`w-full rounded-md border py-1.5 text-xs font-medium ${
                  props.visibility.bms
                    ? 'border-(--pass-strong) bg-(--pass-soft) text-(--pass-strong)'
                    : 'border-(--border) bg-(--surface) text-(--muted)'
                }`}
              >
                {props.visibility.bms ? tr('BMS 与采样线束：显示', 'BMS & harness: On') : tr('BMS 与采样线束：隐藏', 'BMS & harness: Off')}
              </button>
            </div>

            {props.snapshot && props.onPatchSnapshot && (
              <BmsHolderWrapSection
                snapshot={props.snapshot}
                seriesCount={stats.seriesCount}
                loadCurrentA={props.loadCurrentA}
                onPatch={props.onPatchSnapshot}
              />
            )}
            {props.prices && props.onChangePrices && (
              <PriceSection prices={props.prices} onChange={props.onChangePrices} />
            )}

            {/* Manual Busbar Wiring Links */}
            <div className="space-y-2 border-t border-(--divider) pt-4">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-(--ink)">
                  {tr(`手工走线连线 (${props.manualLinks.length})`, `Manual jumpers (${props.manualLinks.length})`)}
                </span>
                {props.manualLinks.length > 0 && (
                  <button
                    type="button"
                    onClick={props.onClearManualLinks}
                    className="text-[11.5px] font-medium text-(--fail-strong) hover:underline"
                  >
                    {tr('全部清空', 'Clear all')}
                  </button>
                )}
              </div>
              {props.manualLinks.length === 0 ? (
                <p className="text-[11.5px] leading-relaxed text-(--muted)">
                  {tr(
                    '点左侧工具栏的「手工走线」图标（或按 W 键），再依次点击 3D 里两支电芯的顶面，即可追加镀金跨接汇流排。点同一支可取消起点。',
                    'Select the Wire tool (or press W) and click two cell tops in 3D to add a custom bridge busbar.',
                  )}
                </p>
              ) : (
                <div className="space-y-1">
                  {props.manualLinks.map((ml, idx) => (
                    <div
                      key={ml.id}
                      className="flex items-center justify-between rounded-md border border-(--divider) bg-(--surface-2) px-2.5 py-1.5 text-xs"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-mono-num text-(--ink)">
                          {tr(`跨接 #${idx + 1}`, `Link #${idx + 1}`)} · {ml.fromCellId.slice(-4)} → {ml.toCellId.slice(-4)}
                          {ml.waypoints?.length ? tr(` · ${ml.waypoints.length} 拐点`, ` · ${ml.waypoints.length} wp`) : ''}
                        </span>
                        {props.onUpdateManualLink && (
                          <span className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-(--muted)">
                            <label className="flex items-center gap-0.5">
                              {tr('宽', 'W')}
                              <input
                                type="number"
                                className="w-12 rounded border border-(--border) bg-(--surface) px-1 py-0.5 font-mono-num"
                                value={ml.widthMm ?? 20}
                                onChange={(e) => props.onUpdateManualLink?.(ml.id, { widthMm: Number(e.target.value) || 20 })}
                              />
                            </label>
                            <label className="flex items-center gap-0.5">
                              {tr('厚', 'T')}
                              <input
                                type="number"
                                step={0.1}
                                className="w-12 rounded border border-(--border) bg-(--surface) px-1 py-0.5 font-mono-num"
                                value={ml.thicknessMm ?? 1.5}
                                onChange={(e) => props.onUpdateManualLink?.(ml.id, { thicknessMm: Number(e.target.value) || 1.5 })}
                              />
                            </label>
                            <select
                              className="rounded border border-(--border) bg-(--surface) px-1 py-0.5"
                              value={ml.material ?? 'copper'}
                              onChange={(e) =>
                                props.onUpdateManualLink?.(ml.id, { material: e.target.value as BusbarMaterialType })
                              }
                            >
                              <option value="copper">{tr('紫铜', 'Copper')}</option>
                              <option value="nickel">{tr('纯镍', 'Nickel')}</option>
                              <option value="tinned">{tr('镀锡铜', 'Tinned')}</option>
                            </select>
                            <button
                              type="button"
                              className="rounded border border-(--border) bg-(--surface) px-1.5 py-0.5 hover:border-(--accent-border)"
                              onClick={() =>
                                props.onUpdateManualLink?.(ml.id, {
                                  waypoints: [...(ml.waypoints ?? []), { x: 0, z: 0 }],
                                })
                              }
                            >
                              {tr('+拐点(中心)', '+Waypoint')}
                            </button>
                            {(ml.waypoints?.length ?? 0) > 0 && (
                              <button
                                type="button"
                                className="rounded border border-(--border) bg-(--surface) px-1.5 py-0.5 hover:border-(--fail-border)"
                                onClick={() => props.onUpdateManualLink?.(ml.id, { waypoints: [] })}
                              >
                                {tr('清拐点', 'Clear wp')}
                              </button>
                            )}
                          </span>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => props.onDeleteManualLink(ml.id)}
                        title={tr('删除连线', 'Delete link')}
                        className="rounded p-0.5 text-(--muted) hover:bg-(--fail-soft) hover:text-(--fail-strong)"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Load Current & Busbar Thermal Rise */}
            <div className="space-y-2.5 border-t border-(--divider) pt-4">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-(--ink)">
                  <Flame className="h-3.5 w-3.5 text-(--orange)" />
                  <span>{tr('过流温升估算', 'Thermal estimate')}</span>
                </span>
                <span
                  className={`text-[11.5px] font-semibold font-mono-num ${
                    props.thermal.status === 'hot'
                      ? 'text-(--fail-strong)'
                      : props.thermal.status === 'warm'
                        ? 'text-(--warn-strong)'
                        : 'text-(--pass-strong)'
                  }`}
                >
                  ΔT +{props.thermal.estTempRiseC}°C
                </span>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-(--ink-2)">{tr('目标持续电流', 'Continuous load')}</span>
                  <span className="font-mono-num font-medium text-(--ink)">{props.loadCurrentA} A</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={250}
                  step={5}
                  value={props.loadCurrentA}
                  onChange={(e) => props.onChangeLoadCurrent(Number(e.target.value))}
                  className="cad-slider w-full"
                />
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-(--muted)">{tr('电流密度', 'Current density')}</span>
                  <span className="font-mono-num text-(--ink)">{props.thermal.currentDensityAmm2} A/mm²</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-(--muted)">{tr('焦耳损耗', 'Joule loss')}</span>
                  <span className="font-mono-num text-(--ink)">{props.thermal.totalJouleLossW} W</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-(--muted)">{tr('电阻率 ρ', 'Resistivity ρ')}</span>
                  <span className="font-mono-num text-(--ink)">{props.thermal.resistivityOhmMm2M} Ω·mm²/m</span>
                </div>
              </div>
              {!isEn && <p className="text-[11px] leading-relaxed text-(--faint)">{props.thermal.formulaNote}</p>}
              <button
                type="button"
                onClick={() => props.onOpenBomModal('dfm')}
                className="flex w-full items-center justify-center gap-1.5 rounded-md border border-(--accent) bg-(--accent-soft) py-2 text-[12px] font-semibold text-(--accent) transition-colors hover:bg-(--accent-bg) hover:text-white"
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                <span>{tr('打开完整 DFM 体检与 BOM', 'Open full DFM & BOM')}</span>
              </button>
            </div>

            <div className="space-y-2.5 border-t border-(--divider) pt-4">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-(--ink)">{tr('箱体余量校核', 'Clearance check')}</span>
                {clearance.status === 'collision' ? (
                  <span className="flex items-center gap-1 text-[11.5px] font-semibold text-(--fail-strong)">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {tr('存在干涉', 'Collision')}
                  </span>
                ) : clearance.status === 'tight' ? (
                  <span className="flex items-center gap-1 text-[11.5px] font-semibold text-(--warn-strong)">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {tr('余量偏紧', 'Tight')}
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-[11.5px] font-semibold text-(--pass-strong)">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {tr('余量充足', 'OK')}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-(--muted)">{tr('左侧余量', 'Left')}</span>
                  <span className="font-mono-num text-(--ink)">{clearance.left.toFixed(1)} mm</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-(--muted)">{tr('右侧余量', 'Right')}</span>
                  <span className="font-mono-num text-(--ink)">{clearance.right.toFixed(1)} mm</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-(--muted)">{tr('前侧余量', 'Front')}</span>
                  <span className="font-mono-num text-(--ink)">{clearance.front.toFixed(1)} mm</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-(--muted)">{tr('后侧余量', 'Back')}</span>
                  <span className="font-mono-num text-(--ink)">{clearance.back.toFixed(1)} mm</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-(--muted)">{tr('顶部余量', 'Top')}</span>
                  <span className="font-mono-num text-(--ink)">{clearance.top.toFixed(1)} mm</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-(--muted)">{tr('预估总重', 'Est. weight')}</span>
                  <span className="font-mono-num text-(--ink)">{stats.totalWeightKg} kg</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'guide' && (
          <div className="space-y-4 text-xs leading-relaxed text-(--ink-soft)">
            <p className="text-(--ink-2)">
              {tr(
                '电池箱与面板组件功能调研结论——建议从以下四个层次建设，避免做成“只能贴皮不能加工”的摆设模型：',
                'Key engineering architecture principles behind the enclosure & component workflow:',
              )}
            </p>

            <div className="space-y-1">
              <div className="font-semibold text-(--ink)">
                {tr('1. 双坐标绑定（组件随箱体自动贴合）', '1. Parametric Surface Binding')}
              </div>
              <p>
                {tr(
                  '所有显示面板、开关、安德森口、提手均以所属箱面 + 局部 UV 坐标（mm）存储。箱体自适应放大、缩小或拖拽改尺寸时，组件始终紧贴外壁，绝不悬空或沉陷。',
                  'Every mounted display, switch, port, and handle is stored by host face + local UV (mm) coordinates, keeping parts flush when the enclosure resizes.',
                )}
              </p>
            </div>

            <div className="space-y-1">
              <div className="font-semibold text-(--ink)">
                {tr('2. 三重实时工程校验（最关键 UX）', '2. Live 3-Layer Engineering Checks')}
              </div>
              <p>
                {tr(
                  '每个组件定义开孔尺寸与箱内纵深（如开关 26mm、安德森口 24mm），在拖动时同步检测：① 边距是否越界；② 与同面组件是否重叠；③ 后方接线端是否撞到内部电芯。',
                  'Each part defines cutout size and internal protrusion depth to validate edge margin, part overlap, and cell clearance in real time while dragging.',
                )}
              </p>
            </div>

            <div className="space-y-1">
              <div className="font-semibold text-(--ink)">
                {tr('3. 形态预设 + 双色工业涂装', '3. Industrial Styles & Finishes')}
              </div>
              <p>
                {tr(
                  '将箱体抽象为可参数化模板（标准钣金、八角防撞、19寸机架耳），并拆分为箱体主色 / 顶盖配色 / 密封胶条强调色三组材质槽，既好看也方便对接喷涂色卡。',
                  'Parametric sheet-metal presets with separate body, lid, and gasket color slots simplify production coating specs.',
                )}
              </p>
            </div>

            <div className="space-y-1">
              <div className="font-semibold text-(--ink)">
                {tr('4. 制造导出', '4. Manufacturing Exports')}
              </div>
              <p>
                {tr(
                  '在「体检·BOM」弹窗可导出分件 STL（zip）、STEP 装配（faceted 壳）、钣金展开 DXF（矩形六面 / 异形仓底盖板+侧壁条逐段，含折弯线与开孔轮廓）、报价单 PDF。STL/STEP 为包络几何，开孔未做布尔切除，加工以展开 DXF 的 CUT 图层为准。',
                  'Use DFM & BOM to export part STLs (zip), faceted STEP assembly, flat-pattern DXF with bend lines & cutouts, and quote PDF.',
                )}
              </p>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
