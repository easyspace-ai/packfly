import { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  Lock,
  LockOpen,
  Plus,
  Save,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CellModelId,
  SavedPackProject,
  PackStats,
  VisibilityConfig,
  EnclosureMode,
} from '../types/pack';
import { DfmCheckItem } from '../utils/packEngineering';
import { useI18n } from '../contexts/I18nContext';

export type { SavedPackProject };

export interface PresetTemplate {
  id: string;
  name: string;
  spec: string;
  modelId: CellModelId;
  series: number;
  parallel: number;
  layers?: number;
  gapMm?: number;
}

export const STUDIO_PRESETS: PresetTemplate[] = [
  { id: 'demo_12s4p', name: '演示动力包', spec: '12S4P · 32140 LFP', modelId: '32140', series: 12, parallel: 4, layers: 1 },
  { id: 'forklift_16s13p', name: '叉车动力包', spec: '16S13P · 32140 · 9.98 kWh', modelId: '32140', series: 16, parallel: 13, layers: 1, gapMm: 1.5 },
  { id: 'ess_4s1p', name: '储能方壳模组', spec: '4S1P · EVE 280Ah', modelId: 'eve280', series: 4, parallel: 1, layers: 1 },
  { id: 'blade_6s1p', name: '刀片电池包', spec: '6S1P · 600mm 刀片', modelId: 'blade600', series: 6, parallel: 1, layers: 1 },
  { id: 'pouch_8s2p', name: '软包叠层模组', spec: '8S2P · 50Ah 软包', modelId: 'pouch50', series: 8, parallel: 2, layers: 1 },
  { id: 'ebike_13s5p', name: '两轮车 48V 包', spec: '13S5P · 21700 NCM', modelId: '21700', series: 13, parallel: 5, layers: 1 },
];

const PRESET_LABELS_EN: Record<string, { name: string; spec: string }> = {
  demo_12s4p: { name: 'Demo Power Pack', spec: '12S4P · 32140 LFP' },
  forklift_16s13p: { name: 'Forklift Pack', spec: '16S13P · 32140 · 9.98 kWh' },
  ess_4s1p: { name: 'ESS Prismatic Module', spec: '4S1P · EVE 280Ah' },
  blade_6s1p: { name: 'Blade Battery Pack', spec: '6S1P · 600mm Blade' },
  pouch_8s2p: { name: 'Pouch Module', spec: '8S2P · 50Ah Pouch' },
  ebike_13s5p: { name: 'E-Bike 48V Pack', spec: '13S5P · 21700 NMC' },
};

interface LayersDockPanelProps {
  visibility: VisibilityConfig;
  enclosureMode: EnclosureMode;
  cellsLocked: boolean;
  onToggleVisibility: (key: keyof VisibilityConfig) => void;
  onToggleEnclosureVisible: () => void;
  onToggleCellsLocked: () => void;
  onFocusTab: (tab: 'layout' | 'box' | 'hardware') => void;
}

export function LayersDockPanel({
  visibility,
  enclosureMode,
  cellsLocked,
  onToggleVisibility,
  onToggleEnclosureVisible,
  onToggleCellsLocked,
  onFocusTab,
}: LayersDockPanelProps) {
  const { tr } = useI18n();
  const boxVisible = enclosureMode !== 'hidden';
  const rows: Array<{
    id: string;
    label: string;
    visible: boolean;
    locked?: boolean;
    onToggle: () => void;
    onLock?: () => void;
    tab: 'layout' | 'box' | 'hardware';
    dot: string;
  }> = [
    { id: 'cells', label: tr('电芯阵列', 'Cell Array'), visible: visibility.cells !== false, locked: cellsLocked, onToggle: () => onToggleVisibility('cells'), onLock: onToggleCellsLocked, tab: 'layout', dot: '#2563eb' },
    { id: 'holders', label: tr('定位支架', 'Cell Holders'), visible: visibility.holders, onToggle: () => onToggleVisibility('holders'), tab: 'layout', dot: '#64748b' },
    { id: 'busbars', label: tr('汇流排 / 焊点', 'Busbars / Welds'), visible: visibility.busbars, onToggle: () => onToggleVisibility('busbars'), tab: 'hardware', dot: '#c97b4c' },
    { id: 'bms', label: tr('采样线 / BMS', 'Harness / BMS'), visible: visibility.bms, onToggle: () => onToggleVisibility('bms'), tab: 'hardware', dot: '#059669' },
    { id: 'wrap', label: tr('包覆绝缘层', 'Insulation Wrap'), visible: visibility.wrap, onToggle: () => onToggleVisibility('wrap'), tab: 'box', dot: '#d97706' },
    { id: 'enclosure', label: tr('电池箱体 / 开孔', 'Enclosure / Cutouts'), visible: boxVisible, onToggle: onToggleEnclosureVisible, tab: 'box', dot: '#475569' },
    { id: 'numbers', label: tr('顶面编号贴纸', 'Number Stickers'), visible: visibility.numbers, onToggle: () => onToggleVisibility('numbers'), tab: 'layout', dot: '#111827' },
    { id: 'dimensions', label: tr('尺寸标注', 'Dimensions'), visible: visibility.dimensions, onToggle: () => onToggleVisibility('dimensions'), tab: 'box', dot: '#6366f1' },
    { id: 'currentFlow', label: tr('电流路径动画', 'Current Flow'), visible: visibility.currentFlow, onToggle: () => onToggleVisibility('currentFlow'), tab: 'hardware', dot: '#0284c7' },
  ];

  return (
    <div className="divide-y divide-(--divider) py-1">
      {rows.map((row) => (
        <div
          key={row.id}
          onClick={() => onFocusTab(row.tab)}
          className="group flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-[12.5px] transition-colors hover:bg-(--header)"
        >
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`h-2 w-2 shrink-0 rounded-full transition-opacity ${
                row.visible ? 'opacity-100' : 'opacity-25'
              }`}
              style={{ backgroundColor: row.dot }}
            />
            <span
              className={`truncate font-medium transition-colors ${
                row.visible ? 'text-(--ink)' : 'text-(--faint)'
              }`}
            >
              {row.label}
            </span>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            {row.id !== 'cells' && (
              <button
                type="button"
                title={row.visible ? tr('隐藏图层', 'Hide layer') : tr('显示图层', 'Show layer')}
                onClick={(e) => {
                  e.stopPropagation();
                  row.onToggle();
                }}
                className={`rounded-md p-1 transition-colors hover:bg-(--chip) ${
                  row.visible ? 'text-(--ink-2)' : 'text-(--faint)'
                }`}
              >
                {row.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              </button>
            )}
            {row.onLock && (
              <button
                type="button"
                title={
                  row.locked
                    ? tr('已锁定：点击解锁电芯编辑', 'Locked: click to unlock cell editing')
                    : tr('锁定电芯防止误拖/误删', 'Lock cells to prevent accidental drag/delete')
                }
                onClick={(e) => {
                  e.stopPropagation();
                  row.onLock?.();
                }}
                className={`rounded-md p-1 transition-colors hover:bg-(--chip) ${
                  row.locked ? 'text-(--warn) bg-(--warn-soft)' : 'text-(--muted)'
                }`}
              >
                {row.locked ? <Lock className="h-3.5 w-3.5" /> : <LockOpen className="h-3.5 w-3.5" />}
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

interface ProjectsDockPanelProps {
  projectName: string;
  onChangeProjectName: (name: string) => void;
  projects: SavedPackProject[];
  onSaveProject: () => void;
  onLoadProject: (proj: SavedPackProject) => void;
  onDeleteProject: (id: string) => void;
  onApplyPreset: (preset: PresetTemplate) => void;
  onExportJson: () => void;
  onImportJson: (text: string) => void;
  stats: PackStats;
}

export function ProjectsDockPanel({
  projectName,
  onChangeProjectName,
  projects,
  onSaveProject,
  onLoadProject,
  onDeleteProject,
  onApplyPreset,
  onExportJson,
  onImportJson,
  stats,
}: ProjectsDockPanelProps) {
  const { isEn, tr } = useI18n();
  const fileRef = useRef<HTMLInputElement>(null);
  const [showPresets, setShowPresets] = useState(false);

  return (
    <div className="space-y-3 p-3 text-[12.5px]">
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={projectName}
          onChange={(e) => onChangeProjectName(e.target.value)}
          placeholder={tr('输入方案名称', 'Project name')}
          className="min-w-0 flex-1 rounded-lg border border-(--border) bg-(--surface-2) px-2.5 py-1.5 text-[12.5px] font-medium text-(--ink) transition-colors focus:border-(--accent) focus:bg-(--surface) focus:outline-none"
        />
        <button
          type="button"
          onClick={onSaveProject}
          className="flex shrink-0 items-center gap-1 rounded-lg bg-(--accent-bg) px-3 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-(--accent-bg-hover)"
        >
          <Save className="h-3.5 w-3.5" />
          <span>{tr('保存', 'Save')}</span>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => setShowPresets((v) => !v)}
          className={`flex items-center justify-center gap-1 rounded-lg border py-1.5 text-[12px] font-medium transition-colors ${
            showPresets
              ? 'border-(--accent-border) bg-(--accent-soft) text-(--accent)'
              : 'border-(--border) bg-(--surface) text-(--ink) hover:bg-(--header)'
          }`}
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{tr('方案模板', 'Templates')}</span>
        </button>
        <button
          type="button"
          onClick={onExportJson}
          className="flex items-center justify-center gap-1 rounded-lg border border-(--border) bg-(--surface) py-1.5 text-[12px] font-medium text-(--ink) transition-colors hover:bg-(--header)"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{tr('导出 JSON', 'Export JSON')}</span>
        </button>
      </div>

      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-(--border-strong) bg-(--surface-2) py-1.5 text-[12px] font-medium text-(--ink-2) transition-colors hover:border-(--accent) hover:bg-(--accent-soft) hover:text-(--accent)"
      >
        <Upload className="h-3.5 w-3.5" />
        <span>{tr('导入方案 / 旧版 JSON', 'Import project / JSON')}</span>
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === 'string') onImportJson(reader.result);
          };
          reader.readAsText(f);
          e.target.value = '';
        }}
      />

      {showPresets && (
        <div className="space-y-1.5 rounded-lg border border-(--accent-border) bg-(--accent-soft) p-2">
          <div className="px-1 text-[11px] font-semibold text-(--accent)">
            {tr('快速切换标准包模板', 'Standard pack templates')}
          </div>
          {STUDIO_PRESETS.map((p) => {
            const en = PRESET_LABELS_EN[p.id];
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  onApplyPreset(p);
                  setShowPresets(false);
                }}
                className="flex w-full flex-col rounded-md border border-transparent bg-(--surface) px-2.5 py-1.5 text-left transition-colors hover:border-(--accent-border) hover:shadow-xs"
              >
                <span className="text-[12px] font-semibold text-(--ink)">
                  {isEn && en ? en.name : p.name}
                </span>
                <span className="text-[11px] text-(--muted) font-mono-num">
                  {isEn && en ? en.spec : p.spec}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="space-y-1.5 border-t border-(--divider) pt-2.5">
        <div className="flex items-center justify-between text-[11.5px] text-(--muted)">
          <span className="flex items-center gap-1.5 font-medium">
            <FolderOpen className="h-3.5 w-3.5" />
            {tr(`本地存档 (${projects.length})`, `Saved (${projects.length})`)}
          </span>
          <span className="font-mono-num font-semibold text-(--ink-soft)">{stats.energyKwh} kWh</span>
        </div>
        {projects.length === 0 ? (
          <p className="rounded-lg bg-(--header) px-3 py-2.5 text-[11.5px] leading-relaxed text-(--muted)">
            {tr(
              '工程库暂无存档。点击上方「保存」即可存入浏览器本地空间。',
              'No saved projects yet. Click Save above to store locally.',
            )}
          </p>
        ) : (
          <div className="space-y-1.5">
            {projects.map((p) => (
              <div
                key={p.id}
                onClick={() => onLoadProject(p)}
                className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-(--divider) bg-(--surface-2) px-2.5 py-2 transition-all hover:border-(--accent-border) hover:bg-(--surface)"
              >
                <div className="min-w-0">
                  <div className="truncate text-[12.5px] font-semibold text-(--ink)">{p.name}</div>
                  <div className="truncate text-[11px] text-(--muted) font-mono-num">{p.summary}</div>
                </div>
                <button
                  type="button"
                  title={tr('删除存档', 'Delete')}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteProject(p.id);
                  }}
                  className="rounded-md p-1 text-(--faint) transition-colors hover:bg-(--fail-soft) hover:text-(--fail)"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface HealthDockPanelProps {
  checks: DfmCheckItem[];
  onOpenModal: (tab: 'dfm' | 'bom') => void;
  onLocate?: (cellIds: string[] | undefined, title: string, componentIds?: string[]) => void;
}

export function HealthDockPanel({ checks, onOpenModal, onLocate }: HealthDockPanelProps) {
  const { tr } = useI18n();
  const fails = checks.filter((c) => c.status === 'fail');
  const warns = checks.filter((c) => c.status === 'warn');
  const compliance = checks.filter((c) => c.category === '合规红线');
  const complianceFails = compliance.filter((c) => c.status === 'fail').length;
  const complianceWarns = compliance.filter((c) => c.status === 'warn').length;

  return (
    <div className="space-y-2.5 p-3 text-[12px]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              fails.length > 0 ? 'bg-(--fail)' : warns.length > 0 ? 'bg-(--warn)' : 'bg-(--pass)'
            }`}
          />
          <span className="font-semibold text-(--ink)">
            {fails.length > 0
              ? tr(`${fails.length} 项阻断`, `${fails.length} blocking`)
              : warns.length > 0
                ? tr(`${warns.length} 项警告`, `${warns.length} warnings`)
                : tr('全部通过', 'All passed')}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onOpenModal('dfm')}
          className="flex shrink-0 items-center gap-1 rounded-md border border-(--border) bg-(--surface) px-2.5 py-1 text-[11.5px] font-medium text-(--ink) transition-colors hover:border-(--accent-border) hover:bg-(--accent-soft) hover:text-(--accent)"
        >
          <ClipboardCheck className="h-3.5 w-3.5" />
          <span>{tr('完整报告', 'Full report')}</span>
        </button>
      </div>

      {compliance.length > 0 && (
        <button
          type="button"
          onClick={() => onOpenModal('dfm')}
          className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11.5px] font-medium transition-colors ${
            complianceFails > 0
              ? 'border-(--fail-border) bg-(--fail-soft) text-(--fail-strong)'
              : complianceWarns > 0
                ? 'border-(--warn-border) bg-(--warn-soft) text-(--warn-strong)'
                : 'border-(--pass-border) bg-(--pass-soft) text-(--pass-strong)'
          }`}
        >
          <span>{tr(`合规红线 ${compliance.length} 项`, `Compliance (${compliance.length})`)}</span>
          <span>
            {complianceFails > 0
              ? tr(`阻断 ${complianceFails}`, `${complianceFails} blocking`)
              : complianceWarns > 0
                ? tr(`警告 ${complianceWarns}`, `${complianceWarns} warnings`)
                : tr('全部通过', 'All passed')}
          </span>
        </button>
      )}

      <div className="space-y-1">
        {checks.map((item) => {
          const isFail = item.status === 'fail';
          const isWarn = item.status === 'warn';
          return (
            <div
              key={item.id}
              onClick={() => (item.cellIds?.length || item.componentIds?.length ? onLocate?.(item.cellIds, item.title, item.componentIds) : onOpenModal('dfm'))}
              title={item.cellIds?.length ? tr('点击在 3D 中定位问题电芯', 'Click to locate affected cells in 3D') : undefined}
              className="flex cursor-pointer items-start gap-2 rounded-lg border border-transparent px-2 py-1.5 transition-colors hover:border-(--divider) hover:bg-(--header)"
            >
              <div className="mt-0.5 shrink-0">
                {isFail ? (
                  <ShieldAlert className="h-3.5 w-3.5 text-(--fail)" />
                ) : isWarn ? (
                  <AlertTriangle className="h-3.5 w-3.5 text-(--warn)" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 text-(--pass)" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12px] font-semibold text-(--ink)">{item.title}</div>
                <div className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-(--muted)">{item.detail}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
