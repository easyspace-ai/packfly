import { useState } from 'react';
import type { CellForm, CellSpec, PackSnapshot } from '../types/pack';
import type { PriceOverrides } from '../data/prices';
import {
  BMS_MODELS,
  bmsConfigForModel,
  bmsFeatureLabels,
  bmsModelTitle,
  bmsSeriesInRange,
  getBmsModel,
} from '../data/bmsLibrary';

const inputCls =
  'w-full rounded-md border border-(--border) bg-(--surface) px-2 py-1 text-xs text-(--ink) font-mono-num';
const labelCls = 'text-[11.5px] text-(--ink-2)';
const titleCls = 'text-[12.5px] font-semibold text-(--ink)';

function NumField(props: {
  label: string;
  value: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="space-y-0.5">
      <span className={labelCls}>{props.label}</span>
      <input
        type="number"
        className={inputCls}
        value={props.value}
        step={props.step ?? 1}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v)) props.onChange(v);
        }}
      />
    </label>
  );
}

export function CustomCellSection(props: {
  snapshot: PackSnapshot;
  onPatch: (patch: Partial<PackSnapshot>) => void;
}) {
  const cur = props.snapshot.customCell;
  const [form, setForm] = useState<CellForm>(cur?.form ?? 'cylindrical');
  const [name, setName] = useState(cur?.name ?? '自定义电芯');
  const [d1, setD1] = useState(cur?.diameterMm ?? 32);
  const [d2, setD2] = useState(cur?.depthMm ?? 72);
  const [height, setHeight] = useState(cur?.heightMm ?? 140);
  const [volt, setVolt] = useState(cur?.nominalVoltage ?? 3.2);
  const [ah, setAh] = useState(cur?.capacityAh ?? 15);
  const [weight, setWeight] = useState(cur?.weightG ?? 300);
  const [price, setPrice] = useState(cur?.unitPriceCny ?? 26);

  const apply = () => {
    const spec: CellSpec = {
      id: 'custom',
      name: name || '自定义电芯',
      shortName: name || '自定义',
      chemistry: '自定义',
      form,
      diameterMm: form === 'cylindrical' ? d1 : d2,
      widthMm: form === 'cylindrical' ? undefined : d1,
      depthMm: form === 'cylindrical' ? undefined : d2,
      heightMm: height,
      nominalVoltage: volt,
      capacityAh: ah,
      weightG: weight,
      internalResistanceMohm: 1,
      defaultGapMm: 2,
      oemSleeveColor: '#4f7ea8',
      oemSleeveLabel: name || 'CUSTOM',
      unitPriceCny: price,
    };
    props.onPatch({ customCell: spec, cellModelId: 'custom' });
  };

  return (
    <div className="space-y-2.5 border-t border-(--divider) pt-4">
      <div className="flex items-center justify-between">
        <span className={titleCls}>自定义电芯</span>
        {cur && <span className="text-[11.5px] font-medium text-(--pass-strong)">使用中：{cur.name}</span>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-0.5">
          <span className={labelCls}>名称</span>
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="space-y-0.5">
          <span className={labelCls}>形态</span>
          <select className={inputCls} value={form} onChange={(e) => setForm(e.target.value as CellForm)}>
            <option value="cylindrical">圆柱</option>
            <option value="prismatic">方形铝壳</option>
            <option value="blade">刀片</option>
            <option value="pouch">软包</option>
          </select>
        </label>
        <NumField label={form === 'cylindrical' ? '直径 mm' : '宽 mm'} value={d1} onChange={setD1} />
        {form !== 'cylindrical' && <NumField label="厚 mm" value={d2} onChange={setD2} />}
        <NumField label="高 mm" value={height} onChange={setHeight} />
        <NumField label="电压 V" value={volt} step={0.05} onChange={setVolt} />
        <NumField label="容量 Ah" value={ah} step={0.5} onChange={setAh} />
        <NumField label="重量 g" value={weight} onChange={setWeight} />
        <NumField label="单价 ¥" value={price} step={0.5} onChange={setPrice} />
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={apply}
          className="rounded-md border border-(--accent-border) bg-(--accent-soft) py-1.5 text-xs font-semibold text-(--accent)"
        >
          应用自定义电芯
        </button>
        <button
          type="button"
          disabled={!cur}
          onClick={() => props.onPatch({ customCell: undefined, cellModelId: '32140' })}
          className="rounded-md border border-(--border) bg-(--surface) py-1.5 text-xs font-medium text-(--ink-2) disabled:opacity-40"
        >
          清除自定义
        </button>
      </div>
    </div>
  );
}

export function BmsHolderWrapSection(props: {
  snapshot: PackSnapshot;
  seriesCount: number;
  loadCurrentA: number;
  onPatch: (patch: Partial<PackSnapshot>) => void;
}) {
  const bms = props.snapshot.bms ?? {
    series: props.seriesCount || 12,
    currentA: 100,
    balanceMa: 50,
    tempProbes: 2,
  };
  const holder = props.snapshot.holder ?? { wallMm: 1.2, heightMm: 12, material: 'pc-abs' as const };
  const wrap = props.snapshot.wrap ?? { epoxyMm: 0.5, foamMm: 2, filmMm: 0.2 };
  const seriesOk = bms.series === props.seriesCount;
  const currentOk = bms.currentA >= props.loadCurrentA;
  return (
    <div className="space-y-4 border-t border-(--divider) pt-4">
      <div className="space-y-2">
        <span className={titleCls}>BMS 型号库 · 选型</span>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => props.onPatch({ bms: { ...bms, modelId: undefined } })}
            className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
              !bms.modelId
                ? 'border-(--accent) bg-(--accent-soft)'
                : 'border-(--border) bg-(--surface) hover:border-(--accent-border) hover:bg-(--accent-soft)'
            }`}
          >
            <div className="text-[11.5px] font-semibold text-(--ink)">手动参数</div>
            <div className="text-[11px] text-(--muted)">不选型号，下方数值自定</div>
          </button>
          {BMS_MODELS.map((m) => {
            const active = bms.modelId === m.id;
            const inRange = bmsSeriesInRange(m, props.seriesCount);
            const currentOk = m.currentA >= props.loadCurrentA;
            return (
              <button
                key={m.id}
                type="button"
                title={`${bmsModelTitle(m)} · ${bmsFeatureLabels(m).join(' · ')}`}
                onClick={() =>
                  props.onPatch({ bms: bmsConfigForModel(m, props.seriesCount || bms.series) })
                }
                className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                  active
                    ? 'border-(--accent) bg-(--accent-soft)'
                    : 'border-(--border) bg-(--surface) hover:border-(--accent-border) hover:bg-(--accent-soft)'
                } ${inRange && currentOk ? '' : 'opacity-60'}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold leading-tight text-(--ink)">
                    {m.brand === '蚂蚁 ANT' ? `蚂蚁 ${m.model}` : bmsModelTitle(m)}
                  </span>
                  <span className="shrink-0 text-[11px] font-semibold text-(--accent)">¥{m.priceCny}</span>
                </div>
                <div className="mt-0.5 text-[11px] text-(--muted) font-mono-num">
                  {m.seriesMin}–{m.seriesMax}S · {m.currentA}A · {m.dimsMm.l}×{m.dimsMm.w}×{m.dimsMm.t}mm
                </div>
                <div className="truncate text-[11px] text-(--muted)">
                  {bmsFeatureLabels(m).join(' · ')}
                </div>
                {(!inRange || !currentOk) && (
                  <div className="text-[11px] font-medium text-(--fail-strong)">
                    {!inRange ? `串数不匹配（方案 ${props.seriesCount}S）` : `电流不足（负载 ${props.loadCurrentA}A）`}
                  </div>
                )}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] leading-relaxed text-(--faint)">
          型号尺寸/重量/价格为行业通用值（待供应商校准）；选中后 3D 板子按型号尺寸成形，BOM 按型号计价，串数范围与电流档进 DFM 校验。
          {getBmsModel(bms.modelId) ? ` 当前：${bmsModelTitle(getBmsModel(bms.modelId)!)}。` : ''}
        </p>
        <span className={titleCls}>BMS 参数与采样校验</span>
        <div className="grid grid-cols-2 gap-2">
          <NumField label="BMS 串数 S" value={bms.series} onChange={(v) => props.onPatch({ bms: { ...bms, series: v } })} />
          <NumField label="持续电流 A" value={bms.currentA} onChange={(v) => props.onPatch({ bms: { ...bms, currentA: v } })} />
          <NumField label="均衡电流 mA" value={bms.balanceMa} onChange={(v) => props.onPatch({ bms: { ...bms, balanceMa: v } })} />
          <NumField label="温度探头" value={bms.tempProbes} onChange={(v) => props.onPatch({ bms: { ...bms, tempProbes: v } })} />
        </div>
        <p className={`text-[11.5px] leading-relaxed ${seriesOk && currentOk ? 'text-(--pass-strong)' : 'text-(--fail-strong)'}`}>
          {seriesOk
            ? `采样线 B0–B${bms.series} 共 ${bms.series + 1} 根，与 ${props.seriesCount}S 串组匹配。`
            : `⚠ BMS ${bms.series}S 与方案 ${props.seriesCount}S 不匹配，采样线序会错位。`}
          {currentOk ? '' : ` ⚠ BMS 额定 ${bms.currentA}A 小于负载 ${props.loadCurrentA}A。`}
        </p>
      </div>
      <div className="space-y-2">
        <span className={titleCls}>定位支架参数</span>
        <div className="grid grid-cols-3 gap-2">
          <NumField label="壁厚 mm" value={holder.wallMm} step={0.1} onChange={(v) => props.onPatch({ holder: { ...holder, wallMm: v } })} />
          <NumField label="高度 mm" value={holder.heightMm} onChange={(v) => props.onPatch({ holder: { ...holder, heightMm: v } })} />
          <label className="space-y-0.5">
            <span className={labelCls}>材料</span>
            <select
              className={inputCls}
              value={holder.material}
              onChange={(e) =>
                props.onPatch({ holder: { ...holder, material: e.target.value as typeof holder.material } })
              }
            >
              <option value="pc-abs">PC/ABS 阻燃</option>
              <option value="pa66-gf">PA66+玻纤</option>
              <option value="fr4">FR4</option>
            </select>
          </label>
        </div>
        <p className="text-[11.5px] text-(--muted)">支架 STL 在「体检·BOM」弹窗的分件导出中；直排/错排由电芯排布决定。</p>
      </div>
      <div className="space-y-2">
        <span className={titleCls}>包覆绝缘层</span>
        <div className="grid grid-cols-3 gap-2">
          <NumField label="环氧板 mm" value={wrap.epoxyMm} step={0.1} onChange={(v) => props.onPatch({ wrap: { ...wrap, epoxyMm: v } })} />
          <NumField label="泡棉 mm" value={wrap.foamMm} step={0.5} onChange={(v) => props.onPatch({ wrap: { ...wrap, foamMm: v } })} />
          <NumField label="外膜 mm" value={wrap.filmMm} step={0.1} onChange={(v) => props.onPatch({ wrap: { ...wrap, filmMm: v } })} />
        </div>
      </div>
    </div>
  );
}

export function PriceSection(props: {
  prices: PriceOverrides;
  onChange: (p: PriceOverrides) => void;
}) {
  const p = props.prices;
  const set = (patch: Partial<PriceOverrides>) => props.onChange({ ...p, ...patch });
  return (
    <div className="space-y-2 border-t border-(--divider) pt-4">
      <span className={titleCls}>价格库（本地保存，覆盖默认价）</span>
      <div className="grid grid-cols-2 gap-2">
        <NumField label="电芯单价 ¥/支" value={p.cellUnitPriceCny ?? 0} step={0.5} onChange={(v) => set({ cellUnitPriceCny: v || undefined })} />
        <NumField label="紫铜排 ¥/kg" value={p.busbarPricePerKg?.copper ?? 0} onChange={(v) => set({ busbarPricePerKg: { ...p.busbarPricePerKg, copper: v || undefined } })} />
        <NumField label="纯镍排 ¥/kg" value={p.busbarPricePerKg?.nickel ?? 0} onChange={(v) => set({ busbarPricePerKg: { ...p.busbarPricePerKg, nickel: v || undefined } })} />
        <NumField label="人工 ¥/焊点" value={p.laborPerWeldCny ?? 0} step={0.05} onChange={(v) => set({ laborPerWeldCny: v || undefined })} />
        <NumField label="BMS 基础价 ¥" value={p.bmsBaseCny ?? 0} onChange={(v) => set({ bmsBaseCny: v || undefined })} />
        <NumField label="支架单价 ¥/片" value={p.holderUnitCny ?? 0} step={0.5} onChange={(v) => set({ holderUnitCny: v || undefined })} />
      </div>
      <p className="text-[11.5px] text-(--muted)">填 0 表示用系统默认价。修改即时反映到 BOM 与报价。</p>
    </div>
  );
}
