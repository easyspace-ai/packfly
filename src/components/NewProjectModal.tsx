import { useEffect, useState } from 'react';
import { Plus, Save, X } from 'lucide-react';
import { CellModelId } from '../types/pack';
import { CELL_SPECS } from '../utils/packMath';
import { PresetTemplate, STUDIO_PRESETS } from './StudioPanels';
import { useI18n } from '../contexts/I18nContext';

export interface NewProjectPayload {
  name: string;
  modelId: CellModelId;
  series: number;
  parallel: number;
  layers: number;
  gapMm?: number;
  saveCurrentFirst: boolean;
}

interface NewProjectModalProps {
  open: boolean;
  defaultName: string;
  currentProjectName: string;
  onClose: () => void;
  onCreate: (payload: NewProjectPayload) => void;
}

const CELL_OPTIONS: Array<{ id: CellModelId; label: string; labelEn: string; hint: string }> = [
  { id: '32140', label: '32140 圆柱', labelEn: '32140 Cyl', hint: 'LFP · 15Ah' },
  { id: '21700', label: '21700 圆柱', labelEn: '21700 Cyl', hint: 'NCM · 5Ah' },
  { id: '18650', label: '18650 圆柱', labelEn: '18650 Cyl', hint: 'NCM · 3.2Ah' },
  { id: 'eve280', label: 'EVE 280Ah 方壳', labelEn: 'EVE 280Ah', hint: 'LFP · 280Ah' },
  { id: 'blade600', label: '600mm 刀片', labelEn: '600mm Blade', hint: 'LFP · 180Ah' },
  { id: 'pouch50', label: '50Ah 软包', labelEn: '50Ah Pouch', hint: 'NCM · 50Ah' },
];

const PRESET_NAME_EN: Record<string, string> = {
  '32140-12s4p': '32140 E-Forklift',
  '21700-14s6p': '21700 Scooter',
  '18650-13s5p': '18650 E-Bike',
  'eve280-16s1p': '48V ESS Rack',
  'blade-16s1p': 'Blade Pack',
  'pouch-12s2p': 'Pouch Module',
};

export function NewProjectModal({
  open,
  defaultName,
  currentProjectName,
  onClose,
  onCreate,
}: NewProjectModalProps) {
  const { isEn, tr } = useI18n();
  const [name, setName] = useState(defaultName);
  const [mode, setMode] = useState<'preset' | 'custom'>('preset');
  const [selectedPresetId, setSelectedPresetId] = useState<string>(STUDIO_PRESETS[0].id);
  const [modelId, setModelId] = useState<CellModelId>('32140');
  const [series, setSeries] = useState(12);
  const [parallel, setParallel] = useState(4);
  const [layers, setLayers] = useState(1);
  const [saveCurrentFirst, setSaveCurrentFirst] = useState(true);

  useEffect(() => {
    if (open) {
      setName(defaultName);
      setSaveCurrentFirst(true);
    }
  }, [open, defaultName]);

  if (!open) return null;

  const activePreset: PresetTemplate =
    STUDIO_PRESETS.find((p) => p.id === selectedPresetId) ?? STUDIO_PRESETS[0];

  const handleSelectPreset = (preset: PresetTemplate) => {
    setSelectedPresetId(preset.id);
    setModelId(preset.modelId);
    setSeries(preset.series);
    setParallel(preset.parallel);
    setLayers(preset.layers ?? 1);
    if (!name.trim() || name === defaultName) {
      setName(isEn ? (PRESET_NAME_EN[preset.id] ?? preset.name) : preset.name);
    }
  };

  const previewSpec = CELL_SPECS[mode === 'preset' ? activePreset.modelId : modelId];
  const previewS = mode === 'preset' ? activePreset.series : series;
  const previewP = mode === 'preset' ? activePreset.parallel : parallel;
  const previewL = mode === 'preset' ? (activePreset.layers ?? 1) : layers;
  const totalCells = previewS * previewP * previewL;
  const nomV = (previewS * previewSpec.nominalVoltage).toFixed(1);
  const kwh = ((previewS * previewSpec.nominalVoltage * previewP * previewL * previewSpec.capacityAh) / 1000).toFixed(2);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = name.trim() || defaultName;
    if (mode === 'preset') {
      onCreate({
        name: finalName,
        modelId: activePreset.modelId,
        series: activePreset.series,
        parallel: activePreset.parallel,
        layers: activePreset.layers ?? 1,
        gapMm: activePreset.gapMm,
        saveCurrentFirst,
      });
    } else {
      onCreate({
        name: finalName,
        modelId,
        series: Math.max(1, Math.min(32, series)),
        parallel: Math.max(1, Math.min(20, parallel)),
        layers: Math.max(1, Math.min(3, layers)),
        saveCurrentFirst,
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/35 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[540px] overflow-hidden rounded-2xl border border-(--border) bg-(--surface) shadow-[0_20px_50px_rgba(15,23,42,0.22)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-(--divider) bg-(--header) px-5 py-3.5">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-(--accent-soft) text-(--accent)">
              <Plus className="h-4 w-4" />
            </span>
            <h2 className="text-[14.5px] font-bold text-(--ink)">{tr('新建方案', 'New project')}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('关闭', 'Close')}
            className="rounded-lg p-1 text-(--muted) transition-colors hover:bg-(--chip) hover:text-(--ink)"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 p-5 text-[12.5px]">
          <label className="block space-y-1.5">
            <span className="font-semibold text-(--ink)">{tr('方案名称', 'Project name')}</span>
            <input
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={tr('例如：48V 叉车动力包 V2', 'e.g. 48V Forklift Pack V2')}
              className="w-full rounded-lg border border-(--border) bg-(--surface-2) px-3 py-2 text-[13px] font-medium text-(--ink) transition-colors focus:border-(--accent) focus:bg-(--surface) focus:outline-none"
            />
          </label>

          {/* Mode Tabs */}
          <div className="flex rounded-lg border border-(--border) bg-(--muted-bg) p-0.5">
            <button
              type="button"
              onClick={() => setMode('preset')}
              className={`flex-1 rounded-md py-1.5 text-[12.5px] font-semibold transition-all ${
                mode === 'preset' ? 'bg-(--surface) text-(--accent) shadow-xs' : 'text-(--ink-2) hover:text-(--ink)'
              }`}
            >
              {tr('从标准模板新建', 'Start from template')}
            </button>
            <button
              type="button"
              onClick={() => setMode('custom')}
              className={`flex-1 rounded-md py-1.5 text-[12.5px] font-semibold transition-all ${
                mode === 'custom' ? 'bg-(--surface) text-(--accent) shadow-xs' : 'text-(--ink-2) hover:text-(--ink)'
              }`}
            >
              {tr('自定义电芯与串并', 'Custom cell & S/P')}
            </button>
          </div>

          {mode === 'preset' ? (
            <div className="grid grid-cols-2 gap-2">
              {STUDIO_PRESETS.map((preset) => {
                const active = preset.id === selectedPresetId;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    className={`flex flex-col rounded-xl border p-3 text-left transition-all ${
                      active
                        ? 'border-(--accent) bg-(--accent-soft) ring-1 ring-(--accent-border)'
                        : 'border-(--divider) bg-(--surface-2) hover:border-(--accent-border) hover:bg-(--surface)'
                    }`}
                  >
                    <span className={`text-[13px] font-semibold ${active ? 'text-(--accent)' : 'text-(--ink)'}`}>
                      {isEn ? (PRESET_NAME_EN[preset.id] ?? preset.name) : preset.name}
                    </span>
                    <span className="mt-0.5 font-mono-num text-[11.5px] text-(--muted)">{preset.spec}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-(--divider) bg-(--surface-2) p-3.5">
              <div className="space-y-1.5">
                <span className="text-[12px] font-semibold text-(--ink-2)">{tr('电芯规格', 'Cell model')}</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {CELL_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setModelId(opt.id)}
                      className={`flex flex-col rounded-lg border px-2.5 py-2 text-left transition-colors ${
                        modelId === opt.id
                          ? 'border-(--accent) bg-(--accent-soft) text-(--accent)'
                          : 'border-(--border) bg-(--surface) text-(--ink) hover:bg-(--muted-bg)'
                      }`}
                    >
                      <span className="text-[12px] font-semibold">{isEn ? opt.labelEn : opt.label}</span>
                      <span className="font-mono-num text-[10.5px] text-(--muted)">{opt.hint}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="text-[12px] font-medium text-(--ink-2)">{tr('串联数 (S)', 'Series (S)')}</span>
                  <input
                    type="number"
                    min={1}
                    max={32}
                    value={series}
                    onChange={(e) => setSeries(Math.max(1, Math.min(32, Number(e.target.value) || 1)))}
                    className="w-full rounded-lg border border-(--border) bg-(--surface) px-2.5 py-1.5 font-mono-num text-[13px] font-semibold text-(--ink) focus:border-(--accent) focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[12px] font-medium text-(--ink-2)">{tr('并联数 (P)', 'Parallel (P)')}</span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={parallel}
                    onChange={(e) => setParallel(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                    className="w-full rounded-lg border border-(--border) bg-(--surface) px-2.5 py-1.5 font-mono-num text-[13px] font-semibold text-(--ink) focus:border-(--accent) focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[12px] font-medium text-(--ink-2)">{tr('垂直叠层', 'Layers')}</span>
                  <select
                    value={layers}
                    onChange={(e) => setLayers(Number(e.target.value))}
                    className="w-full rounded-lg border border-(--border) bg-(--surface) px-2.5 py-1.5 font-mono-num text-[13px] font-semibold text-(--ink) focus:border-(--accent) focus:outline-none"
                  >
                    <option value={1}>{tr('1 层', '1 Layer')}</option>
                    <option value={2}>{tr('2 层', '2 Layers')}</option>
                    <option value={3}>{tr('3 层', '3 Layers')}</option>
                  </select>
                </label>
              </div>
            </div>
          )}

          {/* Live Spec Preview Bar */}
          <div className="flex items-center justify-between rounded-xl border border-(--accent-border) bg-(--accent-soft) px-3.5 py-2.5 font-mono-num text-[12px]">
            <span className="font-semibold text-(--accent)">
              {previewS}S{previewP}P{previewL > 1 ? tr(` · ${previewL}层`, ` · ${previewL}L`) : ''}
            </span>
            <span className="text-(--ink-soft)">
              {tr('共 ', 'Total ')}<strong>{totalCells}</strong>{tr(' 支 · ', ' cells · ')}<strong>{nomV}V</strong> · <strong>{kwh} kWh</strong>
            </span>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-[12.5px] text-(--ink-2)">
            <input
              type="checkbox"
              checked={saveCurrentFirst}
              onChange={(e) => setSaveCurrentFirst(e.target.checked)}
              className="h-4 w-4 rounded border-(--border-strong) accent-(--accent)"
            />
            <span className="flex items-center gap-1">
              <Save className="h-3.5 w-3.5 text-(--muted)" />
              {tr(
                `创建前将当前「${currentProjectName}」自动存入本地工程库`,
                `Save "${currentProjectName}" to local library first`,
              )}
            </span>
          </label>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-(--divider) bg-(--header) px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-(--border) bg-(--surface) px-4 py-1.5 text-[12.5px] font-medium text-(--ink-2) transition-colors hover:bg-(--muted-bg) hover:text-(--ink)"
          >
            {tr('取消', 'Cancel')}
          </button>
          <button
            type="submit"
            className="flex items-center gap-1.5 rounded-lg bg-(--accent-bg) px-4 py-1.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-(--accent-bg-hover)"
          >
            <Plus className="h-4 w-4" />
            <span>{tr('立即创建', 'Create project')}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
