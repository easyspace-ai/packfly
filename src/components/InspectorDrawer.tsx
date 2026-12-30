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

const BUSBAR_OPTIONS: Array<{ id: BusbarMaterialType; label: string; swatch: string }> = [
  { id: 'copper', label: '紫铜排', swatch: '#c97b4c' },
  { id: 'nickel', label: '纯镍排', swatch: '#d5dce4' },
  { id: 'tinned', label: '镀锡铜', swatch: '#b8c2cd' },
];

const SHAPE_OPTIONS: Array<{ id: EnclosureShape; label: string; desc: string }> = [
  { id: 'standard', label: '标准钣金', desc: '加强筋+安装耳' },
  { id: 'chamfered', label: '八角重型', desc: '切角+防撞护角' },
  { id: 'rack', label: '机架抽拉', desc: '前挂耳法兰' },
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
const CUTOUT_FACE_OPTIONS: Array<{ id: CutoutFace; label: string }> = [
  { id: 'front', label: '前面' },
  { id: 'back', label: '后面' },
  { id: 'left', label: '左面' },
  { id: 'right', label: '右面' },
  { id: 'top', label: '顶面' },
  { id: 'bottom', label: '底面' },
];
const CELL_FORM_LABELS: Record<CellForm, string> = {
  cylindrical: '圆柱',
  prismatic: '方形',
  blade: '刀片',
  pouch: '软包',
};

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
      aria-label="参数与设计面板"
      className={
        props.embedded
          ? 'flex h-full w-full flex-col overflow-hidden bg-(--surface)'
          : 'fixed bottom-4 right-4 top-[3.75rem] z-30 flex w-[340px] flex-col overflow-hidden rounded-xl border border-(--border) bg-(--surface) shadow-[0_14px_38px_rgba(23,33,43,0.14)]'
      }
    >
      {/* Header (hidden when embedded in Dock panel header) */}
      {!props.embedded && (
        <div className="flex items-center justify-between border-b border-(--divider) px-4 py-3">
          <span className="text-sm font-semibold text-(--ink)">工程参数</span>
          <button
            type="button"
            onClick={props.onClose}
            title="关闭面板"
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
            { id: 'box', label: '电池箱' },
            { id: 'layout', label: '电芯排布' },
            { id: 'hardware', label: '汇流排' },
            { id: 'guide', label: '设计方案' },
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
                <span className="text-[12.5px] font-semibold text-(--ink)">箱体形态</span>
                <button
                  type="button"
                  onClick={props.onToggleEnclosureAutoFit}
                  className={`rounded-md border px-2 py-0.5 text-[11.5px] font-medium transition-colors ${
                    props.enclosureAutoFit
                      ? 'border-(--pass-strong) bg-(--pass-soft) text-(--pass-strong)'
                      : 'border-(--border) bg-(--surface) text-(--ink-2)'
                  }`}
                >
                  {props.enclosureAutoFit ? '自适应：开' : '自适应：关'}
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
                      <span className="text-xs font-semibold">{opt.label}</span>
                      <span className="mt-0.5 text-[11.5px] text-(--muted)">{opt.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Irregular outline */}
            <div className="space-y-2 border-t border-(--divider) pt-4">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-(--ink)">异形仓轮廓</span>
                <span className="text-[11.5px] text-(--muted)">
                  {props.outline ? `${props.outline.length} 顶点 · 禁布区 ${props.keepOutCount ?? 0}` : '矩形仓'}
                </span>
              </div>
              <button
                type="button"
                onClick={props.onOpenOutlineEditor}
                className="w-full rounded-lg border border-(--accent) px-3 py-2 text-[12.5px] font-semibold text-(--accent) transition-colors hover:bg-(--accent-soft)"
              >
                打开自由多边形编辑器（L/T/U/任意形状 + 禁布区）
              </button>
              <p className="text-[11.5px] leading-relaxed text-(--faint)">俯视拖顶点改形状，可一键按轮廓自动填充排布；越界与压禁布区会在体检中报警并可点击定位。</p>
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
                  {props.enclosureModeActive ? '3D 箱体拖拽中（7）' : '在 3D 里拖拽改形（7）'}
                </button>
                <button
                  type="button"
                  onClick={props.onToggleOutlineSnap}
                  title="拖拽吸附步长"
                  className={`rounded-lg border px-2.5 py-2 text-[12px] font-medium transition-colors ${
                    props.outlineSnap !== false
                      ? 'border-(--pass-strong) bg-(--pass-soft) text-(--pass-strong)'
                      : 'border-(--border) bg-(--surface) text-(--ink-2)'
                  }`}
                >
                  吸附 5mm{props.outlineSnap !== false ? '：开' : '：关'}
                </button>
              </div>
              <p className="text-[11.5px] leading-relaxed text-(--faint)">
                蓝球拖顶点 · 橙条拖侧壁改宽 · 绿锥拖箱高；双击橙条加顶点，选中蓝球按 Delete 删除。自交松手自动回退，Ctrl+Z 撤销。
              </p>
              <div className="flex gap-1.5">
                {(
                  [
                    { key: 'rightAngle', label: '直角锁定' },
                    { key: 'symmetry', label: '对称锁定' },
                  ] as const
                ).map((opt) => {
                  const on = !!props.outlineLocks?.[opt.key];
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => props.onToggleOutlineLock?.(opt.key)}
                      title={opt.key === 'rightAngle' ? '拖顶点/边时相邻边保持直角' : '左右镜像同步拖动'}
                      className={`flex-1 rounded-lg border px-2 py-1.5 text-[12px] font-medium transition-colors ${
                        on
                          ? 'border-(--pass-strong) bg-(--pass-soft) text-(--pass-strong)'
                          : 'border-(--border) bg-(--surface) text-(--ink-2)'
                      }`}
                    >
                      {opt.label}{on ? '：开' : '：关'}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-1.5">
                <button type="button" onClick={() => props.onAddKeepOut?.('rect')}
                  className="flex-1 rounded-lg border border-(--fail-border) bg-(--fail-soft) px-2 py-1.5 text-[12px] font-medium text-(--fail-strong) transition-colors hover:bg-(--fail-soft)">
                  + 矩形禁布区
                </button>
                <button type="button" onClick={() => props.onAddKeepOut?.('circle')}
                  className="flex-1 rounded-lg border border-(--fail-border) bg-(--fail-soft) px-2 py-1.5 text-[12px] font-medium text-(--fail-strong) transition-colors hover:bg-(--fail-soft)">
                  + 圆形禁布区
                </button>
              </div>
              <p className="text-[11.5px] leading-relaxed text-(--faint)">
                箱体模式下红块拖禁布区定位、拖红球改尺寸；紫条拖阶梯分割线，紫块/紫球拖凸盖区域，紫锥改盖高。电芯压禁布区实时标红。
              </p>
              {props.outlineSelection &&
                (() => {
                  const outline = props.outline ?? rectOutline(props.enclosure);
                  const sel = props.outlineSelection;
                  return (
                    <div className="space-y-2 rounded-lg border border-(--warn-border) bg-(--warn-soft) px-3 py-2.5">
                      <div className="text-[12.5px] font-semibold text-(--warn-strong)">
                        {outlineSelectionLabel(outline, sel, props.enclosure.innerH, { keepOuts: props.keepOuts, lid: props.lid })}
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
                            <Trash2 className="h-3.5 w-3.5" /> 删除此顶点（Delete）
                          </button>
                        </>
                      )}
                      {sel.kind === 'edge' && (
                        <div className="flex gap-2">
                          <OutlineNumberInput
                            label="边长"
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
                                <OutlineNumberInput label="中心X" value={zone.x}
                                  onCommit={(v) => props.onUpdateKeepOut?.(zone.id, { x: v })} />
                                <OutlineNumberInput label="中心Z" value={zone.z}
                                  onCommit={(v) => props.onUpdateKeepOut?.(zone.id, { z: v })} />
                              </div>
                              <div className="flex gap-2">
                                <OutlineNumberInput label={zone.shape === 'circle' ? '直径' : '宽'} value={zone.w}
                                  onCommit={(v) => props.onUpdateKeepOut?.(zone.id, { w: v })} />
                                {zone.shape !== 'circle' && (
                                  <OutlineNumberInput label="深" value={zone.d}
                                    onCommit={(v) => props.onUpdateKeepOut?.(zone.id, { d: v })} />
                                )}
                              </div>
                              <button type="button" onClick={() => props.onDeleteKeepOut?.(zone.id)}
                                className="flex items-center gap-1 text-[12px] font-medium text-(--fail) hover:underline">
                                <Trash2 className="h-3.5 w-3.5" /> 删除此禁布区（Delete）
                              </button>
                            </>
                          );
                        })()}
                      {(sel.kind === 'stepSplit' || sel.kind === 'stepHeight' ||
                        sel.kind === 'dome' || sel.kind === 'domeHeight') && (
                        <p className="text-[11.5px] text-(--warn-strong)">
                          拖紫条/紫块改盖型区域，拖紫锥改高度；也可用下方盖型滑杆精确调整。
                        </p>
                      )}
                      {sel.kind === 'height' && (
                        <p className="text-[11.5px] text-(--warn-strong)">拖绿锥或用下方内高滑杆精确调整。</p>
                      )}
                    </div>
                  );
                })()}
            </div>


            {/* Lid type: flat / stepped / dome */}
            <div className="space-y-2.5 border-t border-(--divider) pt-4">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-(--ink)">盖型</span>
                <span className="text-[11.5px] text-(--muted)">法兰沉头 M4</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'flat', label: '平盖', desc: '平齐合箱' },
                    { id: 'stepped', label: '阶梯盖', desc: '高低两区' },
                    { id: 'dome', label: '凸盖', desc: '局部凸包' },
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
                            沿 {a.toUpperCase()} 分割
                          </button>
                        ))}
                      </div>
                      {(
                        [
                          { key: 'stepSplitMm', label: '分割位置', min: -Math.round(span / 2) + 30, max: Math.round(span / 2) - 30 },
                          { key: 'stepHeightMm', label: '阶梯高度差（负=降低）', min: -100, max: 120 },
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
                        组件可拖到阶梯区顶面（TOP2）与立面；低区电芯净高不足会在体检中报警定位。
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
                          { key: 'domeCenterXMm', label: '凸包中心 U（X）', min: -Math.round(props.enclosure.innerW / 2), max: Math.round(props.enclosure.innerW / 2) },
                          { key: 'domeCenterZMm', label: '凸包中心 V（Z）', min: -Math.round(props.enclosure.innerD / 2), max: Math.round(props.enclosure.innerD / 2) },
                          { key: 'domeWidthMm', label: '凸包宽度', min: 80, max: Math.round(props.enclosure.innerW) },
                          { key: 'domeDepthMm', label: '凸包深度', min: 80, max: Math.round(props.enclosure.innerD) },
                          { key: 'domeHeightMm', label: '凸起高度', min: 10, max: 140 },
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
                        组件/贴标可拖到凸盖顶面；凸包下方平盖区为禁布，冲突会红框报警。
                      </p>
                    </div>
                  );
                })()}
            </div>

            {/* Inner dimensions + Auto-fit */}
            <div className="space-y-2.5 border-t border-(--divider) pt-4">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-(--ink)">尺寸（或直接拖 3D 三轴手柄）</span>
                <button
                  type="button"
                  onClick={props.onAutoFitEnclosure}
                  className="flex items-center gap-1 text-[11.5px] font-medium text-(--accent) hover:underline"
                >
                  <Maximize2 className="h-3 w-3" />
                  <span>一键贴合</span>
                </button>
              </div>
              {(
                [
                  { key: 'innerW', label: '内宽 W', min: 140, max: 960 },
                  { key: 'innerD', label: '内深 D', min: 120, max: 960 },
                  { key: 'innerH', label: '内高 H', min: 80, max: 320 },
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
              <div className="text-[12.5px] font-semibold text-(--ink)">箱体配色（实色 / 剖切模式最明显）</div>
              <div className="grid grid-cols-5 gap-1.5">
                {ENCLOSURE_COLOR_PRESETS.map((preset) => {
                  const isActive =
                    props.enclosureColors.bodyHex.toLowerCase() === preset.colors.bodyHex.toLowerCase() &&
                    props.enclosureColors.lidHex.toLowerCase() === preset.colors.lidHex.toLowerCase();
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      title={preset.label}
                      onClick={() => props.onChangeEnclosureColors({ ...preset.colors })}
                      className={`flex flex-col items-center gap-1 rounded-md border p-1 transition-colors ${
                        isActive ? 'border-(--ink) bg-(--muted-bg)' : 'border-(--divider) hover:border-(--border-strong)'
                      }`}
                    >
                      <span className="flex h-4 w-full overflow-hidden rounded-sm border border-black/15">
                        <span className="flex-1" style={{ backgroundColor: preset.colors.bodyHex }} />
                        <span className="w-2.5" style={{ backgroundColor: preset.colors.lidHex }} />
                      </span>
                      <span className="truncate text-[11.5px] text-(--ink-2)">{preset.label.slice(0, 2)}</span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="flex items-center justify-between rounded-md border border-(--border) bg-(--surface) px-2 py-1 text-[11.5px] text-(--ink-2)">
                  <span>箱体</span>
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
                  <span>顶盖</span>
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
                  <span>胶条</span>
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
                <span className="text-[12.5px] font-semibold text-(--ink)">绝缘包覆与丝印 Logo</span>
                <button
                  type="button"
                  onClick={() => props.onToggleVisibility('wrap')}
                  className={`rounded-md border px-2 py-0.5 text-[11.5px] font-medium transition-colors ${
                    props.visibility.wrap
                      ? 'border-(--pass-strong) bg-(--pass-soft) text-(--pass-strong)'
                      : 'border-(--border) bg-(--surface) text-(--ink-2)'
                  }`}
                >
                  {props.visibility.wrap ? '包覆绝缘：开' : '包覆绝缘：关'}
                </button>
              </div>
              <label className="flex items-center gap-2 text-xs">
                <span className="whitespace-nowrap text-(--ink-2)">箱体 Logo</span>
                <input
                  type="text"
                  maxLength={24}
                  value={props.logoText}
                  onChange={(e) => props.onChangeLogoText(e.target.value)}
                  placeholder="留空隐藏前板标识"
                  className="flex-1 rounded-md border border-(--border) bg-(--surface) px-2.5 py-1 text-xs text-(--ink) placeholder:text-(--faint) focus:border-(--ink) focus:outline-none"
                />
              </label>
            </div>

            {/* 6-Face Enclosure Cutouts */}
            <div className="space-y-2.5 border-t border-(--divider) pt-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-semibold text-(--ink)">
                  箱体开孔 ({props.cutouts.length} · 自动 {props.cutouts.filter((c) => c.auto).length} / 手动 {props.cutouts.filter((c) => !c.auto).length})
                </span>
                <select
                  value={cutoutFace}
                  onChange={(e) => setCutoutFace(e.target.value as CutoutFace)}
                  className="rounded border border-(--border) bg-(--surface) px-2 py-0.5 text-[11.5px] text-(--ink)"
                >
                  {CUTOUT_FACE_OPTIONS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => props.onAddCutout(cutoutFace, 'circle', 34, 34, '圆形通风孔')}
                  className="rounded-md border border-(--border) bg-(--surface) px-2 py-1.5 text-[11.5px] font-medium text-(--ink) transition-colors hover:border-(--accent-border) hover:bg-(--accent-soft)"
                >
                  + 圆形通风
                </button>
                <button
                  type="button"
                  onClick={() => props.onAddCutout(cutoutFace, 'rect', 56, 36, '矩形检修口')}
                  className="rounded-md border border-(--border) bg-(--surface) px-2 py-1.5 text-[11.5px] font-medium text-(--ink) transition-colors hover:border-(--accent-border) hover:bg-(--accent-soft)"
                >
                  + 矩形开孔
                </button>
                <button
                  type="button"
                  onClick={() => props.onAddCutout(cutoutFace, 'polygon', 48, 38, '异形多边口')}
                  className="rounded-md border border-(--border) bg-(--surface) px-2 py-1.5 text-[11.5px] font-medium text-(--ink) transition-colors hover:border-(--accent-border) hover:bg-(--accent-soft)"
                >
                  + 异形多边
                </button>
              </div>
              {props.cutouts.length > 0 && (
                <div className="space-y-1">
                  {props.cutouts.map((c) => {
                    const faceLabel = CUTOUT_FACE_OPTIONS.find((f) => f.id === c.face)?.label ?? c.face;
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
                              组件自动孔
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
                                  ['宽', 'widthMm'],
                                  ['高', 'heightMm'],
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
                            <span className="text-[11.5px] font-semibold text-(--fail-strong)">冲突</span>
                          )}
                          {!c.auto && (
                          <button
                            type="button"
                            onClick={() => props.onDeleteCutout(c.id)}
                            title="删除开孔"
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
                    {COMPONENT_SPECS[selectedComp.type].name}
                  </span>
                  <span className="text-[11.5px] text-(--ink-2) font-mono-num">
                    {selectedComp.u}, {selectedComp.v}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-(--ink-2)">安装面</span>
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
                        {surfaceLabel(surf)}
                      </option>
                    ))}
                  </select>
                </div>

                {COMPONENT_SPECS[selectedComp.type].variants && (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-(--ink-2)">规格</span>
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
                  <span className="text-(--ink-2)">位置 mm</span>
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
                  <span className="text-[11px] text-(--faint)">或在 3D 里拖到任意面</span>
                </div>

                {(() => {
                  const holeDesc = describeComponentCutouts(selectedComp);
                  if (!holeDesc) {
                    return (
                      <div className="text-[11.5px] text-(--muted)">
                        安装开孔：无（贴装件，不开孔）
                      </div>
                    );
                  }
                  const enabled = componentAutoCutoutEnabled(selectedComp);
                  return (
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-(--ink-2)">
                        自动开孔
                        <span className="ml-1.5 text-[11.5px] text-(--muted)">{holeDesc}</span>
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        title="开启后按规格自动生成安装孔，随组件移动/换规格同步，进展开 DXF"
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
                    <span>旋转 90°</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => props.onDeleteComponent(selectedComp.id)}
                    className="flex items-center justify-center gap-1 rounded-md border border-(--fail-border) bg-(--fail-soft) py-1.5 text-xs font-medium text-(--fail-strong) hover:bg-(--fail-soft)"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>移除组件</span>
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
                          内部深度干涉：需 {need}mm，当前仅剩 {v.availableDepthMm}mm
                        </span>
                      </div>
                    );
                  }
                  if (v.overlapsIds.length > 0) {
                    return (
                      <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-(--fail-strong)">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span>与同面其他组件重叠，请切至「组件」模式拖动</span>
                      </div>
                    );
                  }
                  return (
                    <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-(--pass-strong)">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        开孔与纵深校验通过（需 {need}mm / 可用 {v.availableDepthMm}mm）
                      </span>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* 合规标识与场景：贴标字段 + 用途场景（合规红线检查输入） */}
            {props.snapshot && props.onPatchSnapshot && (
              <div className="space-y-2.5 border-t border-(--divider) pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-[12.5px] font-semibold text-(--ink)">合规标识与场景</span>
                  <span className="text-[11px] text-(--faint)">一车一池一码预留</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-(--ink-2)">用途场景</span>
                  <select
                    value={props.snapshot.useCase ?? ''}
                    onChange={(e) =>
                      props.onPatchSnapshot!({ useCase: e.target.value || undefined })
                    }
                    className="max-w-[190px] rounded border border-(--border) bg-(--surface) px-2 py-1 text-xs text-(--ink)"
                  >
                    <option value="">未设置</option>
                    {['两轮车', '三轮车', '低速四轮', '叉车', '储能', '房车', '观光车', '船舶', '基站', '路灯', 'AGV/机器人', '无人机'].map(
                      (u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ),
                    )}
                  </select>
                </div>
                <label className="flex items-center gap-2 text-xs">
                  <span className="w-16 shrink-0 text-(--ink-2)">唯一编码</span>
                  <input
                    type="text"
                    placeholder="录入正式编码，或生成占位码"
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
                    生成占位码
                  </button>
                </label>
                {props.snapshot.labelInfo?.code && isPlaceholderCode(props.snapshot.labelInfo.code) && (
                  <div className="text-[11px] text-(--warn-strong)">当前为占位码，出厂前须替换为正式一车一池一码编码。</div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center gap-2 text-xs">
                    <span className="shrink-0 text-(--ink-2)">厂家</span>
                    <input
                      type="text"
                      placeholder="生产厂家"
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
                    <span className="shrink-0 text-(--ink-2)">生产日期</span>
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
                  型号/规格/电量由方案自动填充到参数贴标；编码与厂家同步 3D 贴标面。合规检查为框架筛查，标准条文以现行原文为准。
                </div>
              </div>
            )}

            {/* Component variant selection panel */}
            <div className="space-y-2.5 border-t border-(--divider) pt-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-semibold text-(--ink)">组件库 · 规格选型</span>
                <select
                  value={effectiveTargetSurfaceId}
                  onChange={(e) => setTargetSurfaceId(e.target.value)}
                  className="max-w-[170px] rounded border border-(--border) bg-(--surface) px-2 py-0.5 text-[11.5px] text-(--ink)"
                >
                  {surfaces.map((surf) => (
                    <option key={surf.id} value={surf.id}>
                      放到 {surfaceLabel(surf)}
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
                    {COMPONENT_SPECS[type].shortName}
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
                            {variant?.label ?? cs.name}
                          </div>
                          <div className="truncate text-[11px] text-(--muted)">
                            {variant?.sub ?? cs.description}
                          </div>
                          <div className="mt-0.5 text-[11px] text-(--muted) font-mono-num">
                            {w}×{h}mm · 深 {depth}mm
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
                规格为行业通用尺寸录入（待供应商校准）；添加后可在 3D 里拖到任意面片，含异形凹口壁与顶盖。
              </p>
            </div>

            {/* Mounted Components List */}
            <div className="space-y-1.5 border-t border-(--divider) pt-4">
              <div className="text-[12.5px] font-semibold text-(--ink)">
                已安装组件 ({components.length})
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
                          {COMPONENT_SPECS[c.type].shortName}
                        </span>
                        <span className="text-[11.5px] text-(--muted)">
                          {surfaceLabel(resolveComponentSurface(c, surfaces))}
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
                          ? '干涉'
                          : v?.status === 'edge'
                            ? '偏边'
                            : '正常'}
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
                      已选电芯 · 第 {selectedCell.seriesGroup} 串
                    </span>
                  </div>
                  <span className="text-[11.5px] text-(--ink-2) font-mono-num">
                    {selectedCell.x.toFixed(1)}, {selectedCell.z.toFixed(1)}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="text-(--ink-2)">所属串组</span>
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
                    <span>{selectedCell.polarity === 'pos_up' ? '正朝上 · 翻转' : '负朝上 · 翻转'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={props.onDeleteSelected}
                    className="flex items-center justify-center gap-1 rounded-md border border-(--fail-border) bg-(--fail-soft) py-1.5 text-xs font-medium text-(--fail-strong) hover:bg-(--fail-soft)"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>删除</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => props.onQuickCloneSelected('right')}
                    className="flex items-center justify-center gap-1 rounded-md bg-(--accent-bg) py-2 text-[12px] font-semibold text-white hover:bg-(--accent-bg-hover)"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>向右复制</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => props.onQuickCloneSelected('front')}
                    className="flex items-center justify-center gap-1 rounded-md bg-(--accent-bg) py-2 text-[12px] font-semibold text-white hover:bg-(--accent-bg-hover)"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>向前复制</span>
                  </button>
                </div>

                {props.onBatchCloneSelected && (
                  <div className="space-y-1.5 border-t border-(--divider) pt-2.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-(--ink-2)">
                      <span>整体批量复制</span>
                      <span className="font-normal text-(--muted)">或 3D 按住 Shift 拖</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => props.onBatchCloneSelected?.('column')}
                        className="flex items-center justify-center gap-1 rounded-md border border-(--accent-border) bg-(--accent-soft) py-1.5 text-[12px] font-semibold text-(--accent) transition-colors hover:bg-(--accent-bg) hover:text-white"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>复制整列 (+S)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => props.onBatchCloneSelected?.('row')}
                        className="flex items-center justify-center gap-1 rounded-md border border-(--accent-border) bg-(--accent-soft) py-1.5 text-[12px] font-semibold text-(--accent) transition-colors hover:bg-(--accent-bg) hover:text-white"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>复制整行 (+P)</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="border-b border-(--divider) pb-4 text-xs leading-relaxed text-(--ink-2)">
                点击 3D 视口中的任意电芯可编辑串组、极性与位置。开启底部「拖动 / 复制」模式可直接拖拽吸附。
              </div>
            )}

            <div className="space-y-2">
              <div className="text-[12.5px] font-semibold text-(--ink)">电芯型号（支持圆柱/方形/刀片/软包）</div>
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
                        <span className="truncate text-xs font-semibold">{s.name}</span>
                        <span className="shrink-0 rounded bg-(--muted-bg) px-1 py-0.5 text-[11.5px] font-medium text-(--ink-2)">
                          {CELL_FORM_LABELS[form]}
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
                <span className="text-[12.5px] font-semibold text-(--ink)">垂直叠层数</span>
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
                      {lv} 层
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-(--ink)">顶面编号贴纸<span className="ml-1.5 font-normal text-(--muted)">红环正极 · 蓝环负极</span></span>
                <button
                  type="button"
                  onClick={() => props.onToggleVisibility('numbers')}
                  className={`rounded-md border px-2.5 py-1 text-[11.5px] font-medium ${
                    props.visibility.numbers
                      ? 'border-(--accent-border) bg-(--accent-soft) text-(--accent)'
                      : 'border-(--border) bg-(--surface) text-(--muted)'
                  }`}
                >
                  {props.visibility.numbers ? '编号：显示' : '编号：隐藏'}
                </button>
              </div>
            </div>

            <div className="space-y-2.5 border-t border-(--divider) pt-4">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-(--ink)">快速生成阵列</span>
                <span className="text-[11.5px] text-(--muted) font-mono-num">
                  {sInput}S{pInput}P · {sInput * pInput} 支
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-[11.5px] text-(--ink-2)">串联 S</label>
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
                  <label className="text-[11.5px] text-(--ink-2)">并联 P</label>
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
                重建 {sInput}S{pInput}P 阵列并贴合箱体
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
                  矩形阵列
                </button>
                <button
                  type="button"
                  onClick={() => props.onChangeGridPattern('hex')}
                  className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                    props.gridPattern === 'hex' ? 'bg-(--surface) text-(--ink) shadow-xs' : 'text-(--muted)'
                  }`}
                >
                  蜂窝错位
                </button>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-(--ink-2)">电芯间隙</span>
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
                <span className="text-(--ink-2)">套管着色</span>
                <div className="flex items-center gap-0.5 rounded-md bg-(--muted-bg) p-0.5">
                  <button
                    type="button"
                    onClick={() => props.onChangeCellColorMode('series')}
                    className={`rounded px-2 py-1 text-[11.5px] font-medium ${
                      props.cellColorMode === 'series' ? 'bg-(--surface) text-(--ink) shadow-xs' : 'text-(--muted)'
                    }`}
                  >
                    串组色
                  </button>
                  <button
                    type="button"
                    onClick={() => props.onChangeCellColorMode('oem')}
                    className={`rounded px-2 py-1 text-[11.5px] font-medium ${
                      props.cellColorMode === 'oem' ? 'bg-(--surface) text-(--ink) shadow-xs' : 'text-(--muted)'
                    }`}
                  >
                    电芯本色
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
              <span>恢复默认演示方案</span>
            </button>
          </div>
        )}

        {tab === 'hardware' && (
          <div className="space-y-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-(--ink)">汇流排与极耳</span>
                <span className="text-[11.5px] text-(--muted) font-mono-num">
                  截面积 ≈ {stats.busbarAreaMm2} mm²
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
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-(--ink-2)">排厚</span>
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
                  {props.busbarConfig.showWelds ? '焊点：显示' : '焊点：隐藏'}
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
                  {props.visibility.holders ? '支架：显示' : '支架：隐藏'}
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
                {props.visibility.bms ? 'BMS 与采样线束：显示' : 'BMS 与采样线束：隐藏'}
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
                  手工走线连线 ({props.manualLinks.length})
                </span>
                {props.manualLinks.length > 0 && (
                  <button
                    type="button"
                    onClick={props.onClearManualLinks}
                    className="text-[11.5px] font-medium text-(--fail-strong) hover:underline"
                  >
                    全部清空
                  </button>
                )}
              </div>
              {props.manualLinks.length === 0 ? (
                <p className="text-[11.5px] leading-relaxed text-(--muted)">
                  点左侧工具栏的「手工走线」图标（或按 W 键），再依次点击 3D 里两支电芯的顶面，即可追加镀金跨接汇流排。点同一支可取消起点。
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
                          跨接 #{idx + 1} · {ml.fromCellId.slice(-4)} → {ml.toCellId.slice(-4)}
                          {ml.waypoints?.length ? ` · ${ml.waypoints.length} 拐点` : ''}
                        </span>
                        {props.onUpdateManualLink && (
                          <span className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-(--muted)">
                            <label className="flex items-center gap-0.5">
                              宽
                              <input
                                type="number"
                                className="w-12 rounded border border-(--border) bg-(--surface) px-1 py-0.5 font-mono-num"
                                value={ml.widthMm ?? 20}
                                onChange={(e) => props.onUpdateManualLink?.(ml.id, { widthMm: Number(e.target.value) || 20 })}
                              />
                            </label>
                            <label className="flex items-center gap-0.5">
                              厚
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
                              <option value="copper">紫铜</option>
                              <option value="nickel">纯镍</option>
                              <option value="tinned">镀锡铜</option>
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
                              +拐点(中心)
                            </button>
                            {(ml.waypoints?.length ?? 0) > 0 && (
                              <button
                                type="button"
                                className="rounded border border-(--border) bg-(--surface) px-1.5 py-0.5 hover:border-(--fail-border)"
                                onClick={() => props.onUpdateManualLink?.(ml.id, { waypoints: [] })}
                              >
                                清拐点
                              </button>
                            )}
                          </span>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => props.onDeleteManualLink(ml.id)}
                        title="删除连线"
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
                  <span>过流温升估算</span>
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
                  <span className="text-(--ink-2)">目标持续电流</span>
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
                  <span className="text-(--muted)">电流密度</span>
                  <span className="font-mono-num text-(--ink)">{props.thermal.currentDensityAmm2} A/mm²</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-(--muted)">焦耳损耗</span>
                  <span className="font-mono-num text-(--ink)">{props.thermal.totalJouleLossW} W</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-(--muted)">电阻率 ρ</span>
                  <span className="font-mono-num text-(--ink)">{props.thermal.resistivityOhmMm2M} Ω·mm²/m</span>
                </div>
              </div>
              <p className="text-[11px] leading-relaxed text-(--faint)">{props.thermal.formulaNote}</p>
              <button
                type="button"
                onClick={() => props.onOpenBomModal('dfm')}
                className="flex w-full items-center justify-center gap-1.5 rounded-md border border-(--accent) bg-(--accent-soft) py-2 text-[12px] font-semibold text-(--accent) transition-colors hover:bg-(--accent-bg) hover:text-white"
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                <span>打开完整 DFM 体检与 BOM</span>
              </button>
            </div>

            <div className="space-y-2.5 border-t border-(--divider) pt-4">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-(--ink)">箱体余量校核</span>
                {clearance.status === 'collision' ? (
                  <span className="flex items-center gap-1 text-[11.5px] font-semibold text-(--fail-strong)">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    存在干涉
                  </span>
                ) : clearance.status === 'tight' ? (
                  <span className="flex items-center gap-1 text-[11.5px] font-semibold text-(--warn-strong)">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    余量偏紧
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-[11.5px] font-semibold text-(--pass-strong)">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    余量充足
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-(--muted)">左侧余量</span>
                  <span className="font-mono-num text-(--ink)">{clearance.left.toFixed(1)} mm</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-(--muted)">右侧余量</span>
                  <span className="font-mono-num text-(--ink)">{clearance.right.toFixed(1)} mm</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-(--muted)">前侧余量</span>
                  <span className="font-mono-num text-(--ink)">{clearance.front.toFixed(1)} mm</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-(--muted)">后侧余量</span>
                  <span className="font-mono-num text-(--ink)">{clearance.back.toFixed(1)} mm</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-(--muted)">顶部余量</span>
                  <span className="font-mono-num text-(--ink)">{clearance.top.toFixed(1)} mm</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-(--muted)">预估总重</span>
                  <span className="font-mono-num text-(--ink)">{stats.totalWeightKg} kg</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'guide' && (
          <div className="space-y-4 text-xs leading-relaxed text-(--ink-soft)">
            <p className="text-(--ink-2)">
              电池箱与面板组件功能调研结论——建议从以下四个层次建设，避免做成“只能贴皮不能加工”的摆设模型：
            </p>

            <div className="space-y-1">
              <div className="font-semibold text-(--ink)">1. 双坐标绑定（组件随箱体自动贴合）</div>
              <p>
                所有显示面板、开关、安德森口、提手均以<strong>所属箱面 + 局部 UV 坐标（mm）</strong>存储。箱体自适应放大、缩小或拖拽改尺寸时，组件始终紧贴外壁，绝不悬空或沉陷。
              </p>
            </div>

            <div className="space-y-1">
              <div className="font-semibold text-(--ink)">2. 三重实时工程校验（最关键 UX）</div>
              <p>
                每个组件定义开孔尺寸与<strong>箱内纵深（如开关 26mm、安德森口 24mm）</strong>，在拖动时同步检测：① 边距是否越界；② 与同面组件是否重叠；③ 后方接线端是否撞到内部电芯。
              </p>
            </div>

            <div className="space-y-1">
              <div className="font-semibold text-(--ink)">3. 形态预设 + 双色工业涂装</div>
              <p>
                将箱体抽象为可参数化模板（标准钣金、八角防撞、19寸机架耳），并拆分为<strong>箱体主色 / 顶盖配色 / 密封胶条强调色</strong>三组材质槽，既好看也方便对接喷涂色卡。
              </p>
            </div>

            <div className="space-y-1">
              <div className="font-semibold text-(--ink)">4. 制造导出</div>
              <p>
                在「体检·BOM」弹窗可导出分件 STL（zip）、STEP 装配（faceted 壳）、钣金展开 DXF（矩形六面 / 异形仓底盖板+侧壁条逐段，含折弯线与开孔轮廓）、报价单
                PDF。STL/STEP 为包络几何，开孔未做布尔切除，加工以展开 DXF 的 CUT 图层为准。
              </p>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
