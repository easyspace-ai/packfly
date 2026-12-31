import {
  Box,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  Hash,
  Layers,
  Maximize2,
  MousePointer2,
  Move,
  Redo2,
  RefreshCw,
  Route,
  Ruler,
  Undo2,
  Zap,
} from 'lucide-react';
import { EnclosureMode, InteractionMode, SectionAxis, VisibilityConfig } from '../types/pack';
import { useI18n } from '../contexts/I18nContext';

interface BottomDockProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  interactionMode: InteractionMode;
  onChangeMode: (mode: InteractionMode) => void;
  explodeAmount: number;
  onChangeExplode: (val: number) => void;
  enclosureMode: EnclosureMode;
  onChangeEnclosureMode: (mode: EnclosureMode) => void;
  sectionAxis: SectionAxis;
  onChangeSectionAxis: (axis: SectionAxis) => void;
  sectionPct: number;
  onChangeSectionPct: (pct: number) => void;
  visibility: VisibilityConfig;
  onToggleVisibility: (key: keyof VisibilityConfig) => void;
  onAutoFitEnclosure: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

const MODES: Array<{ id: InteractionMode; label: string; labelEn: string; hint: string; icon: typeof MousePointer2 }> = [
  { id: 'orbit', label: '视角', labelEn: 'Orbit', hint: '1', icon: MousePointer2 },
  { id: 'move', label: '拖动', labelEn: 'Move', hint: '2', icon: Move },
  { id: 'copy', label: '复制', labelEn: 'Copy', hint: '3', icon: Copy },
  { id: 'polarity', label: '极性', labelEn: 'Polarity', hint: '4', icon: RefreshCw },
  { id: 'wiring', label: '走线', labelEn: 'Wire', hint: 'W', icon: Route },
  { id: 'component', label: '组件', labelEn: 'Parts', hint: '5', icon: Box },
];

const BOX_MODES: Array<{ id: EnclosureMode; label: string; labelEn: string }> = [
  { id: 'xray', label: '透视', labelEn: 'X-Ray' },
  { id: 'solid', label: '实体', labelEn: 'Solid' },
  { id: 'cutaway', label: '剖切', labelEn: 'Section' },
  { id: 'hidden', label: '隐藏', labelEn: 'Hidden' },
];

export function BottomDock({
  collapsed,
  onToggleCollapse,
  interactionMode,
  onChangeMode,
  explodeAmount,
  onChangeExplode,
  enclosureMode,
  onChangeEnclosureMode,
  sectionAxis,
  onChangeSectionAxis,
  sectionPct,
  onChangeSectionPct,
  visibility,
  onToggleVisibility,
  onAutoFitEnclosure,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}: BottomDockProps) {
  const { isEn, tr } = useI18n();

  return (
    <div
      className={`pointer-events-none fixed bottom-4 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center transition-transform duration-200 ease-out ${
        collapsed ? 'translate-y-[calc(100%-1.75rem)]' : 'translate-y-0'
      }`}
      style={{ maxWidth: 'min(1080px, 96vw)' }}
    >
      {enclosureMode === 'cutaway' && !collapsed && (
        <div className="pointer-events-auto mb-1.5 flex items-center gap-2.5 rounded-lg border border-(--border) bg-(--surface) px-3 py-1.5 text-xs shadow-sm">
          <span className="font-medium text-(--muted) whitespace-nowrap">
            {tr('剖切轴', 'Section axis')}
          </span>
          <div className="flex items-center gap-0.5 rounded-md bg-(--muted-bg) p-0.5">
            {(['z', 'x'] as const).map((ax) => (
              <button
                key={ax}
                type="button"
                onClick={() => onChangeSectionAxis(ax)}
                className={`rounded px-2 py-0.5 text-[11px] font-semibold uppercase transition-colors ${
                  sectionAxis === ax ? 'bg-(--ink-bg) text-(--on-ink-bg)' : 'text-(--muted) hover:text-(--ink)'
                }`}
              >
                {tr(`沿 ${ax.toUpperCase()}`, `Axis ${ax.toUpperCase()}`)}
              </button>
            ))}
          </div>
          <input
            type="range"
            min={10}
            max={90}
            step={1}
            value={sectionPct}
            onChange={(e) => onChangeSectionPct(Number(e.target.value))}
            aria-label={tr('剖切位置比例', 'Section cut position')}
            className="cad-slider w-32"
          />
          <span className="w-9 text-right font-mono-num text-[11px] font-semibold text-(--ink)">
            {sectionPct}%
          </span>
        </div>
      )}

      <button
        type="button"
        onClick={onToggleCollapse}
        title={tr('显示或收起工具栏 (快捷键 H)', 'Show or hide toolbar (H)')}
        className="pointer-events-auto -mb-px flex items-center gap-1 rounded-t-lg border border-b-0 border-(--border) bg-(--surface) px-3 py-1 text-[11px] font-medium text-(--ink-2) shadow-xs transition-colors hover:bg-(--header) hover:text-(--ink) whitespace-nowrap shrink-0"
      >
        {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        <span>{collapsed ? tr('展开工具栏', 'Show toolbar') : tr('收起', 'Hide')}</span>
      </button>

      <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-x-2.5 gap-y-2 rounded-xl border border-(--border) bg-(--surface) px-3 py-2 shadow-[0_8px_28px_rgba(23,33,43,0.12)]">
        <div className="flex items-center gap-0.5 rounded-lg bg-(--muted-bg) p-0.5">
          {MODES.map((m) => {
            const Icon = m.icon;
            const active = interactionMode === m.id;
            const label = isEn ? m.labelEn : m.label;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeMode(m.id)}
                title={tr(`${m.label}模式 (快捷键 ${m.hint})`, `${m.labelEn} mode (${m.hint})`)}
                className={`flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-(--ink-bg) text-(--on-ink-bg) shadow-xs'
                    : 'text-(--ink-2) hover:bg-(--surface)/70 hover:text-(--ink)'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div className="h-5 w-px bg-(--chip)" aria-hidden="true" />

        <div className="flex items-center gap-2">
          <span className="text-[11px] font-medium text-(--muted) whitespace-nowrap shrink-0">
            {tr('爆炸', 'Explode')}
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(explodeAmount * 100)}
            onChange={(e) => onChangeExplode(Number(e.target.value) / 100)}
            aria-label={tr('爆炸视图比例', 'Explode view ratio')}
            className="cad-slider w-20"
          />
          <span className="w-8 text-right text-[11px] font-medium text-(--ink-soft) font-mono-num whitespace-nowrap shrink-0">
            {Math.round(explodeAmount * 100)}%
          </span>
        </div>

        <div className="h-5 w-px bg-(--chip)" aria-hidden="true" />

        <div className="flex items-center gap-0.5 rounded-lg bg-(--muted-bg) p-0.5">
          {BOX_MODES.map((bm) => {
            const active = enclosureMode === bm.id;
            return (
              <button
                key={bm.id}
                type="button"
                onClick={() => onChangeEnclosureMode(bm.id)}
                className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-(--surface) text-(--ink) shadow-xs'
                    : 'text-(--muted) hover:text-(--ink)'
                }`}
              >
                {isEn ? bm.labelEn : bm.label}
              </button>
            );
          })}
        </div>

        <div className="h-5 w-px bg-(--chip)" aria-hidden="true" />

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onToggleVisibility('busbars')}
            title={tr('切换汇流排显示', 'Toggle busbars')}
            className={`flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              visibility.busbars
                ? 'border-(--border-strong) bg-(--muted-bg) text-(--ink)'
                : 'border-transparent text-(--muted) hover:bg-(--header)'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>{tr('汇流排', 'Busbars')}</span>
          </button>
          <button
            type="button"
            onClick={() => onToggleVisibility('bms')}
            title={tr('切换 BMS 与采样线束显示', 'Toggle BMS and harness')}
            className={`flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              visibility.bms
                ? 'border-(--pass-strong) bg-(--pass-soft) text-(--pass-strong)'
                : 'border-transparent text-(--muted) hover:bg-(--header)'
            }`}
          >
            <Cpu className="h-3.5 w-3.5" />
            <span>BMS</span>
          </button>
          <button
            type="button"
            onClick={() => onToggleVisibility('currentFlow')}
            title={tr('切换电流路径动画', 'Toggle current flow animation')}
            className={`flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              visibility.currentFlow
                ? 'border-(--cyan) bg-(--cyan-soft) text-(--cyan)'
                : 'border-transparent text-(--muted) hover:bg-(--header)'
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            <span>{tr('电流', 'Flow')}</span>
          </button>
          <button
            type="button"
            onClick={() => onToggleVisibility('numbers')}
            title={tr('切换电芯编号贴纸（红环正极 / 蓝环负极）', 'Toggle cell ID stickers')}
            className={`flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              visibility.numbers
                ? 'border-(--border-strong) bg-(--muted-bg) text-(--ink)'
                : 'border-transparent text-(--muted) hover:bg-(--header)'
            }`}
          >
            <Hash className="h-3.5 w-3.5" />
            <span>{tr('编号', 'IDs')}</span>
          </button>
          <button
            type="button"
            onClick={() => onToggleVisibility('dimensions')}
            title={tr('切换箱体尺寸标注', 'Toggle dimensions')}
            className={`flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              visibility.dimensions
                ? 'border-(--border-strong) bg-(--muted-bg) text-(--ink)'
                : 'border-transparent text-(--muted) hover:bg-(--header)'
            }`}
          >
            <Ruler className="h-3.5 w-3.5" />
            <span>{tr('标注', 'Dims')}</span>
          </button>
        </div>

        <div className="h-5 w-px bg-(--chip)" aria-hidden="true" />

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onAutoFitEnclosure}
            title={tr('自动贴合箱体尺寸', 'Auto-fit enclosure dimensions')}
            className="flex items-center gap-1 rounded-md border border-(--border) bg-(--surface) px-2.5 py-1.5 text-xs font-medium text-(--ink) transition-colors hover:bg-(--header) whitespace-nowrap shrink-0"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span>{tr('贴合箱体', 'Auto-fit')}</span>
          </button>
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title={tr('撤销 (Ctrl+Z)', 'Undo (Ctrl+Z)')}
            className="rounded-md p-1.5 text-(--ink-2) transition-colors hover:bg-(--muted-bg) disabled:opacity-35"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title={tr('重做 (Ctrl+Y)', 'Redo (Ctrl+Y)')}
            className="rounded-md p-1.5 text-(--ink-2) transition-colors hover:bg-(--muted-bg) disabled:opacity-35"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
