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

const MODES: Array<{ id: InteractionMode; label: string; hint: string; icon: typeof MousePointer2 }> = [
  { id: 'orbit', label: '视角', hint: '1', icon: MousePointer2 },
  { id: 'move', label: '拖动', hint: '2', icon: Move },
  { id: 'copy', label: '复制', hint: '3', icon: Copy },
  { id: 'polarity', label: '极性', hint: '4', icon: RefreshCw },
  { id: 'wiring', label: '走线', hint: 'W', icon: Route },
  { id: 'component', label: '组件', hint: '5', icon: Box },
];

const BOX_MODES: Array<{ id: EnclosureMode; label: string }> = [
  { id: 'xray', label: '透视' },
  { id: 'solid', label: '实体' },
  { id: 'cutaway', label: '剖切' },
  { id: 'hidden', label: '隐藏' },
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
  return (
    <div
      className={`pointer-events-none fixed bottom-4 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center transition-transform duration-200 ease-out ${
        collapsed ? 'translate-y-[calc(100%-1.75rem)]' : 'translate-y-0'
      }`}
      style={{ maxWidth: 'min(1080px, 96vw)' }}
    >
      {/* Inline X/Z cutaway plane control when cutaway mode is active */}
      {enclosureMode === 'cutaway' && !collapsed && (
        <div className="pointer-events-auto mb-1.5 flex items-center gap-2.5 rounded-lg border border-[#cfd8e3] bg-[#fffffff6] px-3 py-1.5 text-xs shadow-sm">
          <span className="font-medium text-[#526072] whitespace-nowrap">剖切轴</span>
          <div className="flex items-center gap-0.5 rounded-md bg-[#eef2f7] p-0.5">
            {(['z', 'x'] as const).map((ax) => (
              <button
                key={ax}
                type="button"
                onClick={() => onChangeSectionAxis(ax)}
                className={`rounded px-2 py-0.5 text-[11px] font-semibold uppercase transition-colors ${
                  sectionAxis === ax ? 'bg-[#17212b] text-white' : 'text-[#526072] hover:text-[#17212b]'
                }`}
              >
                沿 {ax.toUpperCase()}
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
            aria-label="剖切位置比例"
            className="cad-slider w-32"
          />
          <span className="w-9 text-right font-mono-num text-[11px] font-semibold text-[#17212b]">
            {sectionPct}%
          </span>
        </div>
      )}

      {/* Attached collapse handle */}
      <button
        type="button"
        onClick={onToggleCollapse}
        title="显示或收起工具栏 (快捷键 H)"
        className="pointer-events-auto -mb-px flex items-center gap-1 rounded-t-lg border border-b-0 border-[#cfd8e3] bg-[#ffffff] px-3 py-1 text-[11px] font-medium text-[#475668] shadow-xs transition-colors hover:bg-[#f4f7fb] hover:text-[#17212b] whitespace-nowrap shrink-0"
      >
        {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        <span>{collapsed ? '展开工具栏' : '收起'}</span>
      </button>

      {/* Main horizontal control dock — solid crisp surface (no backdrop-blur over WebGL) */}
      <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-x-2.5 gap-y-2 rounded-xl border border-[#cfd8e3] bg-[#fffffff5] px-3 py-2 shadow-[0_8px_28px_rgba(23,33,43,0.12)]">
        {/* 1. Interaction Mode */}
        <div className="flex items-center gap-0.5 rounded-lg bg-[#eef2f7] p-0.5">
          {MODES.map((m) => {
            const Icon = m.icon;
            const active = interactionMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeMode(m.id)}
                title={`${m.label}模式 (快捷键 ${m.hint})`}
                className={`flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#17212b] text-white shadow-xs'
                    : 'text-[#475668] hover:bg-white/70 hover:text-[#17212b]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>

        <div className="h-5 w-px bg-[#dce3ec]" aria-hidden="true" />

        {/* 2. Exploded view slider */}
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-medium text-[#526072] whitespace-nowrap shrink-0">爆炸</span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(explodeAmount * 100)}
            onChange={(e) => onChangeExplode(Number(e.target.value) / 100)}
            aria-label="爆炸视图比例"
            className="cad-slider w-20"
          />
          <span className="w-8 text-right text-[11px] font-medium text-[#334155] font-mono-num whitespace-nowrap shrink-0">
            {Math.round(explodeAmount * 100)}%
          </span>
        </div>

        <div className="h-5 w-px bg-[#dce3ec]" aria-hidden="true" />

        {/* 3. Enclosure mode */}
        <div className="flex items-center gap-0.5 rounded-lg bg-[#eef2f7] p-0.5">
          {BOX_MODES.map((bm) => {
            const active = enclosureMode === bm.id;
            return (
              <button
                key={bm.id}
                type="button"
                onClick={() => onChangeEnclosureMode(bm.id)}
                className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-[#17212b] shadow-xs'
                    : 'text-[#526072] hover:text-[#17212b]'
                }`}
              >
                {bm.label}
              </button>
            );
          })}
        </div>

        <div className="h-5 w-px bg-[#dce3ec]" aria-hidden="true" />

        {/* 4. Layer toggles */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onToggleVisibility('busbars')}
            title="切换汇流排显示"
            className={`flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              visibility.busbars
                ? 'border-[#b9c6d6] bg-[#f1f5fa] text-[#17212b]'
                : 'border-transparent text-[#718096] hover:bg-[#f4f7fb]'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>汇流排</span>
          </button>
          <button
            type="button"
            onClick={() => onToggleVisibility('bms')}
            title="切换 BMS 与采样线束显示"
            className={`flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              visibility.bms
                ? 'border-[#067647] bg-[#ecfdf3] text-[#067647]'
                : 'border-transparent text-[#718096] hover:bg-[#f4f7fb]'
            }`}
          >
            <Cpu className="h-3.5 w-3.5" />
            <span>BMS</span>
          </button>
          <button
            type="button"
            onClick={() => onToggleVisibility('currentFlow')}
            title="切换电流路径动画"
            className={`flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              visibility.currentFlow
                ? 'border-[#0284c7] bg-[#e0f2fe] text-[#0369a1]'
                : 'border-transparent text-[#718096] hover:bg-[#f4f7fb]'
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            <span>电流</span>
          </button>
          <button
            type="button"
            onClick={() => onToggleVisibility('numbers')}
            title="切换电芯编号贴纸（红环正极 / 蓝环负极）"
            className={`flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              visibility.numbers
                ? 'border-[#b9c6d6] bg-[#f1f5fa] text-[#17212b]'
                : 'border-transparent text-[#718096] hover:bg-[#f4f7fb]'
            }`}
          >
            <Hash className="h-3.5 w-3.5" />
            <span>编号</span>
          </button>
          <button
            type="button"
            onClick={() => onToggleVisibility('dimensions')}
            title="切换箱体尺寸标注"
            className={`flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              visibility.dimensions
                ? 'border-[#b9c6d6] bg-[#f1f5fa] text-[#17212b]'
                : 'border-transparent text-[#718096] hover:bg-[#f4f7fb]'
            }`}
          >
            <Ruler className="h-3.5 w-3.5" />
            <span>标注</span>
          </button>
        </div>

        <div className="h-5 w-px bg-[#dce3ec]" aria-hidden="true" />

        {/* 5. Quick pack actions */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onAutoFitEnclosure}
            title="自动贴合箱体尺寸"
            className="flex items-center gap-1 rounded-md border border-[#cfd8e3] bg-white px-2.5 py-1.5 text-xs font-medium text-[#17212b] transition-colors hover:bg-[#f4f7fb] whitespace-nowrap shrink-0"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span>贴合箱体</span>
          </button>
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="撤销 (Ctrl+Z)"
            className="rounded-md p-1.5 text-[#475668] transition-colors hover:bg-[#f1f5fa] disabled:opacity-35"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="重做 (Ctrl+Y)"
            className="rounded-md p-1.5 text-[#475668] transition-colors hover:bg-[#f1f5fa] disabled:opacity-35"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
