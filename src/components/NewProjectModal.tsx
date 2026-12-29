import { useEffect, useState } from 'react';
import { Plus, Save, X } from 'lucide-react';
import { CellModelId } from '../types/pack';
import { CELL_SPECS } from '../utils/packMath';
import { PresetTemplate, STUDIO_PRESETS } from './StudioPanels';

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

const CELL_OPTIONS: Array<{ id: CellModelId; label: string; hint: string }> = [
  { id: '32140', label: '32140 圆柱', hint: 'LFP · 15Ah' },
  { id: '21700', label: '21700 圆柱', hint: 'NCM · 5Ah' },
  { id: '18650', label: '18650 圆柱', hint: 'NCM · 3.2Ah' },
  { id: 'eve280', label: 'EVE 280Ah 方壳', hint: 'LFP · 280Ah' },
  { id: 'blade600', label: '600mm 刀片', hint: 'LFP · 180Ah' },
  { id: 'pouch50', label: '50Ah 软包', hint: 'NCM · 50Ah' },
];

export function NewProjectModal({
  open,
  defaultName,
  currentProjectName,
  onClose,
  onCreate,
}: NewProjectModalProps) {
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
      setName(`${preset.name}`);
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
        className="w-full max-w-[540px] overflow-hidden rounded-2xl border border-[#d8e0e8] bg-white shadow-[0_20px_50px_rgba(15,23,42,0.22)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#e5ebf2] bg-[#f7f9fb] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#eef4ff] text-[#1d4ed8]">
              <Plus className="h-4 w-4" />
            </span>
            <h2 className="text-[14.5px] font-bold text-[#111827]">新建方案</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="rounded-lg p-1 text-[#64748b] transition-colors hover:bg-[#e5ebf2] hover:text-[#111827]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 p-5 text-[12.5px]">
          <label className="block space-y-1.5">
            <span className="font-semibold text-[#111827]">方案名称</span>
            <input
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：48V 叉车动力包 V2"
              className="w-full rounded-lg border border-[#d1dae5] bg-[#f8fafc] px-3 py-2 text-[13px] font-medium text-[#111827] transition-colors focus:border-[#1d4ed8] focus:bg-white focus:outline-none"
            />
          </label>

          {/* Mode Tabs */}
          <div className="flex rounded-lg border border-[#d8e0e8] bg-[#f1f5f9] p-0.5">
            <button
              type="button"
              onClick={() => setMode('preset')}
              className={`flex-1 rounded-md py-1.5 text-[12.5px] font-semibold transition-all ${
                mode === 'preset' ? 'bg-white text-[#1d4ed8] shadow-xs' : 'text-[#475569] hover:text-[#111827]'
              }`}
            >
              从标准模板新建
            </button>
            <button
              type="button"
              onClick={() => setMode('custom')}
              className={`flex-1 rounded-md py-1.5 text-[12.5px] font-semibold transition-all ${
                mode === 'custom' ? 'bg-white text-[#1d4ed8] shadow-xs' : 'text-[#475569] hover:text-[#111827]'
              }`}
            >
              自定义电芯与串并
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
                        ? 'border-[#1d4ed8] bg-[#eef4ff] ring-1 ring-[#bfdbfe]'
                        : 'border-[#e2e8f0] bg-[#f8fafc] hover:border-[#93c5fd] hover:bg-white'
                    }`}
                  >
                    <span className={`text-[13px] font-semibold ${active ? 'text-[#1d4ed8]' : 'text-[#111827]'}`}>
                      {preset.name}
                    </span>
                    <span className="mt-0.5 font-mono-num text-[11.5px] text-[#64748b]">{preset.spec}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-[#e5ebf2] bg-[#f8fafc] p-3.5">
              <div className="space-y-1.5">
                <span className="text-[12px] font-semibold text-[#475569]">电芯规格</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {CELL_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setModelId(opt.id)}
                      className={`flex flex-col rounded-lg border px-2.5 py-2 text-left transition-colors ${
                        modelId === opt.id
                          ? 'border-[#1d4ed8] bg-[#eef4ff] text-[#1d4ed8]'
                          : 'border-[#d8e0e8] bg-white text-[#111827] hover:bg-[#f1f5f9]'
                      }`}
                    >
                      <span className="text-[12px] font-semibold">{opt.label}</span>
                      <span className="font-mono-num text-[10.5px] text-[#64748b]">{opt.hint}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="text-[12px] font-medium text-[#475569]">串联数 (S)</span>
                  <input
                    type="number"
                    min={1}
                    max={32}
                    value={series}
                    onChange={(e) => setSeries(Math.max(1, Math.min(32, Number(e.target.value) || 1)))}
                    className="w-full rounded-lg border border-[#d1dae5] bg-white px-2.5 py-1.5 font-mono-num text-[13px] font-semibold text-[#111827] focus:border-[#1d4ed8] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[12px] font-medium text-[#475569]">并联数 (P)</span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={parallel}
                    onChange={(e) => setParallel(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                    className="w-full rounded-lg border border-[#d1dae5] bg-white px-2.5 py-1.5 font-mono-num text-[13px] font-semibold text-[#111827] focus:border-[#1d4ed8] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[12px] font-medium text-[#475569]">垂直叠层</span>
                  <select
                    value={layers}
                    onChange={(e) => setLayers(Number(e.target.value))}
                    className="w-full rounded-lg border border-[#d1dae5] bg-white px-2.5 py-1.5 font-mono-num text-[13px] font-semibold text-[#111827] focus:border-[#1d4ed8] focus:outline-none"
                  >
                    <option value={1}>1 层</option>
                    <option value={2}>2 层</option>
                    <option value={3}>3 层</option>
                  </select>
                </label>
              </div>
            </div>
          )}

          {/* Live Spec Preview Bar */}
          <div className="flex items-center justify-between rounded-xl border border-[#dbe7ff] bg-[#f4f8ff] px-3.5 py-2.5 font-mono-num text-[12px]">
            <span className="font-semibold text-[#1d4ed8]">
              {previewS}S{previewP}P{previewL > 1 ? ` · ${previewL}层` : ''}
            </span>
            <span className="text-[#334155]">
              共 <strong>{totalCells}</strong> 支 · <strong>{nomV}V</strong> · <strong>{kwh} kWh</strong>
            </span>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-[12.5px] text-[#475569]">
            <input
              type="checkbox"
              checked={saveCurrentFirst}
              onChange={(e) => setSaveCurrentFirst(e.target.checked)}
              className="h-4 w-4 rounded border-[#cbd5e1] accent-[#1d4ed8]"
            />
            <span className="flex items-center gap-1">
              <Save className="h-3.5 w-3.5 text-[#64748b]" />
              创建前将当前「{currentProjectName}」自动存入本地工程库
            </span>
          </label>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-[#e5ebf2] bg-[#f7f9fb] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#d8e0e8] bg-white px-4 py-1.5 text-[12.5px] font-medium text-[#475569] transition-colors hover:bg-[#f1f5f9] hover:text-[#111827]"
          >
            取消
          </button>
          <button
            type="submit"
            className="flex items-center gap-1.5 rounded-lg bg-[#1d4ed8] px-4 py-1.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#1e40af]"
          >
            <Plus className="h-4 w-4" />
            <span>立即创建</span>
          </button>
        </div>
      </form>
    </div>
  );
}
