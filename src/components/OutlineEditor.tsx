import { useMemo, useRef, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type { CellInstance, CellSpec, EnclosureDims, KeepOutZone, OutlinePoint } from '../types/pack';
import { getCellFootprintMm } from '../utils/packMath';
import { isSimplePolygon, outlinePresets, polygonArea, rectOutline } from '../utils/outline';
import { useI18n } from '../contexts/I18nContext';

interface OutlineEditorProps {
  open: boolean;
  enclosure: EnclosureDims;
  outline?: OutlinePoint[];
  keepOuts?: KeepOutZone[];
  cells: CellInstance[];
  spec: CellSpec;
  onClose: () => void;
  onApply: (outline: OutlinePoint[] | undefined, keepOuts: KeepOutZone[]) => void;
  onFill: (outline: OutlinePoint[], keepOuts: KeepOutZone[]) => void;
}

const W = 760;
const H = 560;

export function OutlineEditor({ open, enclosure, outline, keepOuts, cells, spec, onClose, onApply, onFill }: OutlineEditorProps) {
  const { tr } = useI18n();
  const [pts, setPts] = useState<OutlinePoint[]>(() => outline ?? rectOutline(enclosure));
  const [zones, setZones] = useState<KeepOutZone[]>(() => keepOuts ?? []);
  const [snap, setSnap] = useState(true);
  const [sel, setSel] = useState<number | null>(null);
  const [selZone, setSelZone] = useState<string | null>(null);
  const dragRef = useRef<{ kind: 'pt' | 'zone'; idx: number; id?: string } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const view = useMemo(() => {
    const xs = pts.map((p) => p.x);
    const zs = pts.map((p) => p.z);
    const minX = Math.min(-enclosure.innerW / 2, ...xs) - 40;
    const maxX = Math.max(enclosure.innerW / 2, ...xs) + 40;
    const minZ = Math.min(-enclosure.innerD / 2, ...zs) - 40;
    const maxZ = Math.max(enclosure.innerD / 2, ...zs) + 40;
    const scale = Math.min(W / (maxX - minX), H / (maxZ - minZ));
    return { minX, minZ, scale };
  }, [pts, enclosure]);
  const px = (x: number) => (x - view.minX) * view.scale;
  const py = (z: number) => (z - view.minZ) * view.scale;
  const toMm = (e: React.PointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    let x = ((e.clientX - r.left) / r.width) * W / view.scale + view.minX;
    let z = ((e.clientY - r.top) / r.height) * H / view.scale + view.minZ;
    if (snap) {
      x = Math.round(x / 5) * 5;
      z = Math.round(z / 5) * 5;
    }
    return { x: Math.round(x), z: Math.round(z) };
  };

  if (!open) return null;
  const simple = isSimplePolygon(pts);
  const fp = getCellFootprintMm(spec);
  const presets = outlinePresets(enclosure);

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/45 p-4" onClick={onClose}>
      <div className="flex max-h-[92vh] w-[1120px] max-w-full flex-col overflow-hidden rounded-2xl bg-(--surface) shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-(--divider) px-5 py-3.5">
          <div>
            <div className="text-[15px] font-bold text-(--ink)">{tr('异形仓轮廓编辑（俯视图）', 'Custom outline editor (top view)')}</div>
            <div className="text-[12px] text-(--muted)">
              {tr(
                '拖顶点改形状 · 点边中点加顶点 · 双击顶点删除 · 红区为禁布区（轮拱/线束）',
                'Drag vertices to reshape · click edge midpoint to add · double-click vertex to delete · red zones are keep-outs',
              )}
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-(--muted) hover:bg-(--muted-bg)"><X className="h-5 w-5" /></button>
        </div>
        <div className="flex min-h-0 flex-1">
          <div className="min-w-0 flex-1 bg-(--surface-2) p-3">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${W} ${H}`}
              className="h-full w-full touch-none select-none"
              onPointerMove={(e) => {
                const d = dragRef.current;
                if (!d) return;
                const m = toMm(e);
                if (d.kind === 'pt') setPts((prev) => prev.map((p, i) => (i === d.idx ? m : p)));
                else setZones((prev) => prev.map((z) => (z.id === d.id ? { ...z, x: m.x, z: m.z } : z)));
              }}
              onPointerUp={() => (dragRef.current = null)}
            >
              {cells.map((c) =>
                spec.form === 'cylindrical' ? (
                  <circle key={c.id} cx={px(c.x)} cy={py(c.z)} r={(fp.w / 2) * view.scale} fill="#bfdbfe" stroke="#93c5fd" strokeWidth={0.6} />
                ) : (
                  <rect key={c.id} x={px(c.x - fp.w / 2)} y={py(c.z - fp.d / 2)} width={fp.w * view.scale} height={fp.d * view.scale} fill="#bfdbfe" stroke="#93c5fd" strokeWidth={0.6} />
                ),
              )}
              <polygon
                points={pts.map((p) => `${px(p.x)},${py(p.z)}`).join(' ')}
                fill={simple ? 'rgba(29,78,216,0.06)' : 'rgba(220,38,38,0.10)'}
                stroke={simple ? '#1d4ed8' : '#dc2626'}
                strokeWidth={2}
              />
              {zones.map((z) =>
                z.shape === 'circle' ? (
                  <circle key={z.id} cx={px(z.x)} cy={py(z.z)} r={(z.w / 2) * view.scale} fill="rgba(220,38,38,0.18)" stroke="#dc2626" strokeDasharray="5 3" className="cursor-move"
                    onPointerDown={(e) => { e.preventDefault(); setSelZone(z.id); dragRef.current = { kind: 'zone', idx: 0, id: z.id }; }} />
                ) : (
                  <rect key={z.id} x={px(z.x - z.w / 2)} y={py(z.z - z.d / 2)} width={z.w * view.scale} height={z.d * view.scale} fill="rgba(220,38,38,0.18)" stroke="#dc2626" strokeDasharray="5 3" className="cursor-move"
                    onPointerDown={(e) => { e.preventDefault(); setSelZone(z.id); dragRef.current = { kind: 'zone', idx: 0, id: z.id }; }} />
                ),
              )}
              {pts.map((p, i) => {
                const q = pts[(i + 1) % pts.length];
                return (
                  <circle key={`mid-${i}`} cx={px((p.x + q.x) / 2)} cy={py((p.z + q.z) / 2)} r={5} fill="#fff" stroke="#1d4ed8" strokeWidth={1.4} className="cursor-copy"
                    onClick={() => setPts((prev) => [...prev.slice(0, i + 1), { x: Math.round((p.x + q.x) / 2), z: Math.round((p.z + q.z) / 2) }, ...prev.slice(i + 1)])}>
                    <title>{tr('点击加顶点', 'Click to add vertex')}</title>
                  </circle>
                );
              })}
              {pts.map((p, i) => (
                <g key={i}>
                  <circle cx={px(p.x)} cy={py(p.z)} r={sel === i ? 9 : 7} fill={sel === i ? '#1d4ed8' : '#fff'} stroke="#1d4ed8" strokeWidth={2} className="cursor-grab"
                    onPointerDown={(e) => { e.preventDefault(); setSel(i); dragRef.current = { kind: 'pt', idx: i }; }}
                    onDoubleClick={() => pts.length > 3 && setPts((prev) => prev.filter((_, j) => j !== i))} />
                  <text x={px(p.x) + 10} y={py(p.z) - 8} fontSize={11} fill="#334155">{i + 1} ({p.x},{p.z})</text>
                </g>
              ))}
            </svg>
          </div>
          <div className="w-[280px] shrink-0 space-y-4 overflow-y-auto border-l border-(--divider) p-4 text-[12.5px]">
            <div>
              <div className="mb-1.5 font-bold text-(--ink)">{tr('形状预设', 'Shape presets')}</div>
              <div className="flex flex-wrap gap-1.5">
                {([
                  [tr('矩形', 'Rect'), rectOutline(enclosure)],
                  [tr('L 形', 'L-shape'), presets.l],
                  [tr('T 形', 'T-shape'), presets.t],
                  [tr('U 形', 'U-shape'), presets.u],
                  [tr('切角', 'Chamfer'), presets.chamfer],
                ] as const).map(([label, shape]) => (
                  <button key={label} type="button" onClick={() => setPts(shape)} className="rounded-lg border border-(--border) px-2.5 py-1.5 font-medium hover:border-(--accent-border) hover:bg-(--accent-soft)">{label}</button>
                ))}
              </div>
              <label className="mt-2 flex items-center gap-1.5 text-(--ink-2)">
                <input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} /> {tr('5mm 吸附', 'Snap to 5mm')}
              </label>
              <div className={`mt-2 rounded-lg px-2.5 py-2 ${simple ? 'bg-(--pass-soft) text-(--pass-strong)' : 'bg-(--fail-soft) text-(--fail-strong)'}`}>
                {simple
                  ? tr(
                      `轮廓合法 · 面积 ${(polygonArea(pts) / 10000).toFixed(1)} dm² · ${pts.length} 顶点`,
                      `Valid outline · ${(polygonArea(pts) / 10000).toFixed(1)} dm² · ${pts.length} vertices`,
                    )
                  : tr('轮廓自交，修正后才能应用', 'Self-intersecting polygon — fix before applying')}
              </div>
            </div>
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-bold text-(--ink)">{tr(`禁布区 (${zones.length})`, `Keep-out zones (${zones.length})`)}</span>
                <span className="flex gap-1">
                  <button type="button" className="rounded-md border border-(--border) px-2 py-1 hover:bg-(--header)" onClick={() => setZones((z) => [...z, { id: `ko_${Date.now()}`, shape: 'rect', x: 0, z: 0, w: 120, d: 80, label: tr('禁布区', 'Keep-out') }])}><Plus className="inline h-3.5 w-3.5" /> {tr('矩形', 'Rect')}</button>
                  <button type="button" className="rounded-md border border-(--border) px-2 py-1 hover:bg-(--header)" onClick={() => setZones((z) => [...z, { id: `ko_${Date.now()}`, shape: 'circle', x: 0, z: 0, w: 100, d: 100, label: tr('禁布区', 'Keep-out') }])}><Plus className="inline h-3.5 w-3.5" /> {tr('圆形', 'Circle')}</button>
                </span>
              </div>
              {zones.map((z) => (
                <div key={z.id} className={`mb-1.5 rounded-lg border px-2.5 py-2 ${selZone === z.id ? 'border-(--fail-border) bg-(--fail-soft)' : 'border-(--divider)'}`}>
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{z.shape === 'circle' ? tr('圆形', 'Circle') : tr('矩形', 'Rect')} ({z.x},{z.z})</span>
                    <button type="button" onClick={() => setZones((prev) => prev.filter((v) => v.id !== z.id))} className="text-(--fail)"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                  <div className="mt-1 flex gap-2">
                    <label className="flex items-center gap-1">{tr('宽', 'W')}<input type="number" value={z.w} className="w-16 rounded border border-(--border) px-1.5 py-0.5" onChange={(e) => setZones((prev) => prev.map((v) => (v.id === z.id ? { ...v, w: Math.max(10, Number(e.target.value) || 10), d: v.shape === 'circle' ? Math.max(10, Number(e.target.value) || 10) : v.d } : v)))} /></label>
                    {z.shape === 'rect' && <label className="flex items-center gap-1">{tr('深', 'D')}<input type="number" value={z.d} className="w-16 rounded border border-(--border) px-1.5 py-0.5" onChange={(e) => setZones((prev) => prev.map((v) => (v.id === z.id ? { ...v, d: Math.max(10, Number(e.target.value) || 10) } : v)))} /></label>}
                  </div>
                </div>
              ))}
            </div>
            {sel !== null && pts[sel] && (
              <div>
                <div className="mb-1.5 font-bold text-(--ink)">{tr(`顶点 ${sel + 1} 坐标 (mm)`, `Vertex ${sel + 1} (mm)`)}</div>
                <div className="flex gap-2">
                  <label className="flex items-center gap-1">x<input type="number" value={pts[sel].x} className="w-20 rounded border border-(--border) px-1.5 py-1" onChange={(e) => setPts((prev) => prev.map((p, i) => (i === sel ? { ...p, x: Number(e.target.value) || 0 } : p)))} /></label>
                  <label className="flex items-center gap-1">z<input type="number" value={pts[sel].z} className="w-20 rounded border border-(--border) px-1.5 py-1" onChange={(e) => setPts((prev) => prev.map((p, i) => (i === sel ? { ...p, z: Number(e.target.value) || 0 } : p)))} /></label>
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="flex items-center justify-between border-t border-(--divider) px-5 py-3">
          <button type="button" className="text-[12.5px] font-medium text-(--muted) hover:text-(--fail)" onClick={() => { onApply(undefined, []); onClose(); }}>{tr('恢复矩形仓', 'Reset to rectangle')}</button>
          <div className="flex gap-2">
            <button type="button" disabled={!simple} onClick={() => { onFill(pts, zones); onClose(); }} className="rounded-lg border border-(--accent) px-4 py-2 text-[13px] font-semibold text-(--accent) disabled:opacity-40 hover:bg-(--accent-soft)">{tr('应用并自动填充排布', 'Apply & auto-fill cells')}</button>
            <button type="button" disabled={!simple} onClick={() => { onApply(pts, zones); onClose(); }} className="rounded-lg bg-(--accent-bg) px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-40 hover:bg-(--accent-bg-hover)">{tr('应用轮廓', 'Apply outline')}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
