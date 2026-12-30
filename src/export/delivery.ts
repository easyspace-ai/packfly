import type { CellSpec, PackSnapshot } from '../types/pack';
import { boxStl, cylinderStl } from './stl';
import { buildStepFaceted } from './stepFaceted';
import { buildUnfoldDxf } from './unfoldDxf';
import { makeZip } from './zipStore';
import { effectiveCutouts } from '../utils/componentCutouts';
import { normalizeComponents } from '../utils/surfaces';
import { domeRect, normalizeLid } from '../utils/lid';

export function downloadBlob(data: BlobPart, filename: string, type: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

interface Box {
  cx: number;
  cy: number;
  cz: number;
  w: number;
  h: number;
  d: number;
}

/** Enclosure as 6 sheet boxes (bottom, lid, 4 walls), Y-up, origin at inner floor center. */
export function enclosureBoxes(snap: PackSnapshot): Box[] {
  const { innerW: w, innerD: d, innerH: h, wallT: t } = snap.enclosure;
  const lid = normalizeLid(snap.lid);
  const lidBoxes: Box[] = [];
  if (lid.type === 'stepped') {
    const axis = lid.stepAxis ?? 'x';
    const split = lid.stepSplitMm ?? 0;
    const stepH = lid.stepHeightMm ?? 0;
    if (axis === 'x') {
      const mainW = split + w / 2 + t;
      const stepW = w / 2 + t - split;
      lidBoxes.push(
        { cx: -w / 2 - t + mainW / 2, cy: h + t / 2, cz: 0, w: mainW, h: t, d: d + 2 * t },
        { cx: split + stepW / 2, cy: h + stepH + t / 2, cz: 0, w: stepW, h: t, d: d + 2 * t },
        { cx: split, cy: h + stepH / 2, cz: 0, w: t, h: Math.abs(stepH), d: d + 2 * t },
      );
    } else {
      const mainD = split + d / 2 + t;
      const stepD = d / 2 + t - split;
      lidBoxes.push(
        { cx: 0, cy: h + t / 2, cz: -d / 2 - t + mainD / 2, w: w + 2 * t, h: t, d: mainD },
        { cx: 0, cy: h + stepH + t / 2, cz: split + stepD / 2, w: w + 2 * t, h: t, d: stepD },
        { cx: 0, cy: h + stepH / 2, cz: split, w: w + 2 * t, h: Math.abs(stepH), d: t },
      );
    }
  } else if (lid.type === 'dome') {
    const rect = domeRect(lid)!;
    lidBoxes.push(
      { cx: 0, cy: h + t / 2, cz: 0, w: w + 2 * t, h: t, d: d + 2 * t },
      {
        cx: (rect.xMin + rect.xMax) / 2,
        cy: h + t + rect.heightMm / 2,
        cz: (rect.zMin + rect.zMax) / 2,
        w: rect.xMax - rect.xMin,
        h: rect.heightMm,
        d: rect.zMax - rect.zMin,
      },
    );
  } else {
    lidBoxes.push({ cx: 0, cy: h + t / 2, cz: 0, w: w + 2 * t, h: t, d: d + 2 * t });
  }
  return [
    { cx: 0, cy: -t / 2, cz: 0, w: w + 2 * t, h: t, d: d + 2 * t },
    ...lidBoxes,
    { cx: 0, cy: h / 2, cz: -d / 2 - t / 2, w: w + 2 * t, h, d: t },
    { cx: 0, cy: h / 2, cz: d / 2 + t / 2, w: w + 2 * t, h, d: t },
    { cx: -w / 2 - t / 2, cy: h / 2, cz: 0, w: t, h, d },
    { cx: w / 2 + t / 2, cy: h / 2, cz: 0, w: t, h, d },
  ];
}

export function holderBoxes(snap: PackSnapshot, spec: CellSpec): Box[] {
  const holder = snap.holder ?? { wallMm: 1.2, heightMm: 12, material: 'pc-abs' as const };
  const layers = snap.layers ?? 1;
  const boxes: Box[] = [];
  for (let l = 0; l < layers; l++) {
    const baseY = l * spec.heightMm;
    for (const y of [baseY + holder.heightMm / 2, baseY + spec.heightMm - holder.heightMm / 2]) {
      boxes.push({
        cx: 0,
        cy: y,
        cz: 0,
        w: snap.enclosure.innerW,
        h: holder.heightMm,
        d: snap.enclosure.innerD,
      });
    }
  }
  return boxes;
}

/** 分件 STL ZIP：箱体 / 支架 / 电芯阵列 / 盖板 */
export function exportStlZip(snap: PackSnapshot, spec: CellSpec, label: string): void {
  const enc = enclosureBoxes(snap);
  const files: Array<{ name: string; data: string }> = [
    {
      name: 'enclosure.stl',
      data: enc.map((b, i) => boxStl(`enclosure_${i}`, b.cx, b.cy, b.cz, b.w, b.h, b.d)).join('\n'),
    },
    {
      name: 'lid.stl',
      data: boxStl('lid', enc[1].cx, enc[1].cy, enc[1].cz, enc[1].w, enc[1].h, enc[1].d),
    },
    {
      name: 'holders.stl',
      data: holderBoxes(snap, spec)
        .map((b, i) => boxStl(`holder_${i}`, b.cx, b.cy, b.cz, b.w, b.h, b.d))
        .join('\n'),
    },
  ];
  const cellParts: string[] = [];
  for (const c of snap.cells) {
    const y = (c.layerIndex ?? 0) * spec.heightMm + spec.heightMm / 2;
    if (spec.form === 'cylindrical') {
      cellParts.push(cylinderStl(`cell_${c.id}`, c.x, y, c.z, spec.diameterMm / 2, spec.heightMm, 24));
    } else {
      cellParts.push(
        boxStl(`cell_${c.id}`, c.x, y, c.z, spec.widthMm ?? spec.diameterMm, spec.heightMm, spec.depthMm ?? spec.diameterMm),
      );
    }
  }
  files.push({ name: 'cells.stl', data: cellParts.join('\n') });
  files.push({
    name: 'README.txt',
    data: `OpenPack 分件 STL（单位 mm，Y 向上）\n方案 ${label}\n注意：支架为包络盒、箱体为六面钣金盒，开孔未做布尔切除；开孔轮廓见展开 DXF。\n`,
  });
  downloadBlob(makeZip(files) as BlobPart, `OpenPack_STL分件_${label}.zip`, 'application/zip');
}

export function exportStep(snap: PackSnapshot, spec: CellSpec, label: string): void {
  const cellBoxes: Box[] = snap.cells.map((c) => ({
    cx: c.x,
    cy: (c.layerIndex ?? 0) * spec.heightMm + spec.heightMm / 2,
    cz: c.z,
    w: spec.form === 'cylindrical' ? spec.diameterMm : (spec.widthMm ?? spec.diameterMm),
    h: spec.heightMm,
    d: spec.form === 'cylindrical' ? spec.diameterMm : (spec.depthMm ?? spec.diameterMm),
  }));
  const step = buildStepFaceted([
    { name: 'enclosure', boxes: enclosureBoxes(snap) },
    { name: 'holders', boxes: holderBoxes(snap, spec) },
    { name: 'cells', boxes: cellBoxes },
  ]);
  downloadBlob(step, `OpenPack_${label}.step`, 'application/step');
}

export function exportUnfoldDxf(snap: PackSnapshot, label: string): void {
  const comps = normalizeComponents(snap.components ?? [], snap.enclosure, snap.outline, snap.lid);
  const dxf = buildUnfoldDxf(snap.enclosure, effectiveCutouts(snap, comps), {
    bendRadiusMm: Math.max(1, snap.enclosure.wallT),
    kFactor: 0.44,
    outline: snap.outline,
    lid: snap.lid,
  });
  downloadBlob(dxf, `OpenPack_钣金展开_${label}.dxf`, 'application/dxf');
}

/** A4 报价单/工程报告：新窗口打印为 PDF（浏览器原生，中文无字体问题） */
export function openQuoteReport(htmlBody: string, title: string): boolean {
  const win = window.open('', '_blank');
  if (!win) return false;
  win.document.write(
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${title}</title>` +
      `<style>@page{size:A4;margin:16mm}body{font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#111827;font-size:13px}` +
      `h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:20px 0 8px;border-bottom:2px solid #111827;padding-bottom:4px}` +
      `table{width:100%;border-collapse:collapse}th,td{border:1px solid #d1d5db;padding:6px 8px;text-align:left}` +
      `th{background:#f3f4f6}.r{text-align:right}.muted{color:#6b7280}.total{font-weight:700;font-size:15px}</style></head><body>${htmlBody}` +
      `<script>window.onload=()=>setTimeout(()=>window.print(),300)</script></body></html>`,
  );
  win.document.close();
  return true;
}
