/**
 * BMS sampling (balance lead) pin map + top-view wiring diagram SVG.
 *
 * Pin convention: B0 = pack negative (0 V reference, tapped at the first
 * series group's negative node), Bk = cumulative node after series group k,
 * expected voltage = k * nominal cell voltage (screening value at nominal
 * SOC, not a substitute for measuring each pin before plugging in the BMS).
 */
import type { CellInstance, CellSpec, EnclosureDims } from '../types/pack';

export interface SamplingPin {
  pin: string;
  /** 0 for B0 (pack negative), k for Bk */
  seriesGroup: number;
  expectedVoltage: number;
  cellIds: string[];
}

export function buildSamplingPins(cells: CellInstance[], spec: CellSpec): SamplingPin[] {
  if (cells.length === 0) return [];
  const groups = new Map<number, CellInstance[]>();
  for (const c of cells) {
    const arr = groups.get(c.seriesGroup) ?? [];
    arr.push(c);
    groups.set(c.seriesGroup, arr);
  }
  const groupIds = [...groups.keys()].sort((a, b) => a - b);
  const maxGroup = groupIds[groupIds.length - 1];
  const pins: SamplingPin[] = [
    {
      pin: 'B0',
      seriesGroup: 0,
      expectedVoltage: 0,
      cellIds: (groups.get(groupIds[0]) ?? []).map((c) => c.id),
    },
  ];
  for (let k = 1; k <= maxGroup; k++) {
    pins.push({
      pin: `B${k}`,
      seriesGroup: k,
      expectedVoltage: Math.round(k * spec.nominalVoltage * 100) / 100,
      cellIds: (groups.get(k) ?? []).map((c) => c.id),
    });
  }
  return pins;
}

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
}

/** Representative tap cell for a pin: first cell of its group (B0 -> first group). */
function tapCell(pin: SamplingPin, cells: CellInstance[]): CellInstance | undefined {
  const group = pin.seriesGroup === 0 ? Math.min(...cells.map((c) => c.seriesGroup)) : pin.seriesGroup;
  return cells.find((c) => c.seriesGroup === group);
}

export function buildSamplingSvg(
  cells: CellInstance[],
  spec: CellSpec,
  enclosure: EnclosureDims,
  outline?: Array<{ x: number; z: number }>,
): string {
  const pins = buildSamplingPins(cells, spec);
  const W = 980;
  const H = 640;
  const pad = 46;
  const tableW = 250;
  const plotW = W - tableW - pad * 2;
  const plotH = H - pad * 2 - 30;
  const scale = Math.min(plotW / enclosure.innerW, plotH / enclosure.innerD);
  const ox = pad + (plotW - enclosure.innerW * scale) / 2;
  const oy = pad + 30 + (plotH - enclosure.innerD * scale) / 2;
  const px = (x: number) => ox + (x + enclosure.innerW / 2) * scale;
  const py = (z: number) => oy + (z + enclosure.innerD / 2) * scale;

  const fpW = spec.form === 'cylindrical' ? spec.diameterMm : (spec.widthMm ?? spec.diameterMm);
  const fpD = spec.form === 'cylindrical' ? spec.diameterMm : (spec.depthMm ?? spec.diameterMm);

  let body = '';
  body +=
    outline && outline.length >= 3
      ? `<polygon points="${outline.map((p) => `${px(p.x)},${py(p.z)}`).join(' ')}" fill="#f8fafc" stroke="#334155" stroke-width="1.5"/>`
      : `<rect x="${ox}" y="${oy}" width="${enclosure.innerW * scale}" height="${enclosure.innerD * scale}" fill="#f8fafc" stroke="#334155" stroke-width="1.5"/>`;
  cells.forEach((c, i) => {
    const cx = px(c.x);
    const cy = py(c.z);
    if (spec.form === 'cylindrical') {
      body += `<circle cx="${cx}" cy="${cy}" r="${(spec.diameterMm / 2) * scale}" fill="${c.polarity === 'pos_up' ? '#dbeafe' : '#fee2e2'}" stroke="#475569"/>`;
    } else {
      body += `<rect x="${cx - (fpW / 2) * scale}" y="${cy - (fpD / 2) * scale}" width="${fpW * scale}" height="${fpD * scale}" fill="${c.polarity === 'pos_up' ? '#dbeafe' : '#fee2e2'}" stroke="#475569"/>`;
    }
    body += `<text x="${cx}" y="${cy + 3}" font-size="9" text-anchor="middle" fill="#111827">${i + 1}</text>`;
    body += `<text x="${cx}" y="${cy + 13}" font-size="7" text-anchor="middle" fill="#64748b">S${c.seriesGroup}${c.polarity === 'pos_up' ? '+' : '−'}</text>`;
  });

  // Sampling tap markers + leader labels
  for (const pin of pins) {
    const cell = tapCell(pin, cells);
    if (!cell) continue;
    const cx = px(cell.x);
    const cy = py(cell.z) - (fpD / 2) * scale - 6;
    body += `<circle cx="${cx}" cy="${cy}" r="7" fill="#b45309" stroke="#fff" stroke-width="1.5"/>`;
    body += `<text x="${cx}" y="${cy - 10}" font-size="10" font-weight="700" text-anchor="middle" fill="#92400e">${pin.pin}</text>`;
  }

  // Expected-voltage table
  const tx = W - tableW - pad / 2;
  let table = `<text x="${tx}" y="${pad + 8}" font-size="14" font-weight="700" fill="#111827">采样线期望电压表</text>`;
  table += `<text x="${tx}" y="${pad + 26}" font-size="10" fill="#64748b">对 B0 测量 · 标称电压口径 · 插 BMS 前逐 pin 复测</text>`;
  pins.forEach((pin, i) => {
    const y = pad + 48 + i * 20;
    table += `<text x="${tx}" y="${y}" font-size="12" font-family="monospace" fill="#111827">${pin.pin}</text>`;
    table += `<text x="${tx + 60}" y="${y}" font-size="12" font-family="monospace" fill="#111827">${pin.expectedVoltage.toFixed(2)} V</text>`;
    table += `<text x="${tx + 140}" y="${y}" font-size="11" fill="#64748b">${pin.seriesGroup === 0 ? '总负' : `第 ${pin.seriesGroup} 串后`} · ${pin.cellIds.length} 支</text>`;
  });

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    `<rect width="${W}" height="${H}" fill="#ffffff"/>` +
    `<text x="${pad}" y="${pad - 14}" font-size="16" font-weight="700" fill="#111827">BMS 采样线落点图（俯视）</text>` +
    `<text x="${pad}" y="${pad + 4}" font-size="11" fill="#64748b">${esc(spec.name)} · ${pins.length - 1}S · 内腔 ${enclosure.innerW}×${enclosure.innerD}mm · 蓝=正极朝上 红=负极朝上 · 橙点=采样落点</text>` +
    body +
    table +
    `</svg>`
  );
}
