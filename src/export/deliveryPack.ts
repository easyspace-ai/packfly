import type { BusbarConfig, CellSpec, PackSnapshot, PackStats } from '../types/pack';
import type { BomSummary } from '../utils/packEngineering';
import { computeBusbarSegments } from '../utils/packMath';
import { buildBusbarFlatDxf } from './busbarFlatDxf';
import { enclosureBoxes, holderBoxes, downloadBlob } from './delivery';
import { buildHolderDxf } from './holderDxf';
import { buildSamplingSvg } from './sampling';
import { buildStepFaceted } from './stepFaceted';
import { boxStl, cylinderStl } from './stl';
import { buildUnfoldDxf, unfoldMode } from './unfoldDxf';
import { makeZip } from './zipStore';
import { cutoutListText, effectiveCutouts, validateCutoutsSurface } from '../utils/componentCutouts';
import { normalizeComponents } from '../utils/surfaces';
import { lidDescription, normalizeLid } from '../utils/lid';
import { bmsFeatureLabels, bmsModelTitle, getBmsModel } from '../data/bmsLibrary';
import { complianceBlockers, complianceListText, runComplianceChecks } from '../utils/compliance';
import type { ComplianceCheckItem } from '../utils/compliance';

const MATERIAL_LABEL: Record<BusbarConfig['material'], string> = {
  copper: '紫铜排',
  nickel: '纯镍排',
  tinned: '镀锡铜排',
};

export function busbarFlatDxf(snapshot: PackSnapshot, spec: CellSpec, busbar: BusbarConfig): string {
  return buildBusbarFlatDxf(
    computeBusbarSegments(snapshot.cells, spec),
    spec,
    busbar.thicknessMm,
    MATERIAL_LABEL[busbar.material],
  );
}

export function holderDxf(snapshot: PackSnapshot, spec: CellSpec): string {
  return buildHolderDxf(snapshot.cells, spec, snapshot.enclosure, snapshot.holder, snapshot.outline);
}

export function samplingSvg(snapshot: PackSnapshot, spec: CellSpec): string {
  return buildSamplingSvg(snapshot.cells, spec, snapshot.enclosure, snapshot.outline);
}

/** 车间交付包：一键打包全部制造文件 */
export function exportDeliveryPack(params: {
  snapshot: PackSnapshot;
  spec: CellSpec;
  stats: PackStats;
  bom: BomSummary;
  busbar: BusbarConfig;
  label: string;
  /** 合规红线检查结果（DFM 合规分组）；缺省时按快照现算（无聚合项） */
  complianceItems?: ComplianceCheckItem[];
}): void {
  const { snapshot: snap, spec, stats, bom, busbar, label } = params;
  const complianceItems =
    params.complianceItems ??
    runComplianceChecks({
      components: normalizeComponents(snap.components ?? [], snap.enclosure, snap.outline, snap.lid),
      stats,
      bms: snap.bms,
      wrap: snap.wrap,
      labelInfo: snap.labelInfo,
      useCase: snap.useCase,
    });
  const complianceFails = complianceBlockers(complianceItems);
  const comps = normalizeComponents(snap.components ?? [], snap.enclosure, snap.outline, snap.lid);
  const cutouts = validateCutoutsSurface(
    effectiveCutouts(snap, comps),
    snap.enclosure,
    snap.outline,
    comps,
    snap.lid,
  );
  const enc = enclosureBoxes(snap);
  const cellStl = snap.cells
    .map((c) => {
      const y = (c.layerIndex ?? 0) * spec.heightMm + spec.heightMm / 2;
      return spec.form === 'cylindrical'
        ? cylinderStl(`cell_${c.id}`, c.x, y, c.z, spec.diameterMm / 2, spec.heightMm, 24)
        : boxStl(`cell_${c.id}`, c.x, y, c.z, spec.widthMm ?? spec.diameterMm, spec.heightMm, spec.depthMm ?? spec.diameterMm);
    })
    .join('\n');
  const bomCsv =
    '﻿类别,名称,规格,数量,单位,单价(元),小计(元),重量(kg)\n' +
    bom.items
      .map((i) => [i.category, i.name, `"${i.spec}"`, i.qty, i.unit, i.unitPriceCny, i.subtotalCny, i.weightKg].join(','))
      .join('\n');
  const files = [
    { name: '01_钣金展开.dxf', data: buildUnfoldDxf(snap.enclosure, cutouts, { bendRadiusMm: Math.max(1, snap.enclosure.wallT), kFactor: 0.44, outline: snap.outline, lid: snap.lid }) },
    { name: '02_汇流片展开.dxf', data: busbarFlatDxf(snap, spec, busbar) },
    { name: '03_支架孔位.dxf', data: holderDxf(snap, spec) },
    { name: '04_采样落点图.svg', data: samplingSvg(snap, spec) },
    { name: '05_BOM.csv', data: bomCsv },
    { name: '05b_开孔清单.txt', data: cutoutListText(cutouts, snap.enclosure, snap.outline, snap.lid) },
    { name: '05c_合规清单.txt', data: complianceListText(complianceItems, { label, labelInfo: snap.labelInfo }) },
    { name: '06_箱体.stl', data: enc.map((b, i) => boxStl(`enclosure_${i}`, b.cx, b.cy, b.cz, b.w, b.h, b.d)).join('\n') },
    { name: '07_支架.stl', data: holderBoxes(snap, spec).map((b, i) => boxStl(`holder_${i}`, b.cx, b.cy, b.cz, b.w, b.h, b.d)).join('\n') },
    { name: '08_电芯阵列.stl', data: cellStl },
    {
      name: '09_装配.step',
      data: buildStepFaceted([
        { name: 'enclosure', boxes: enc },
        { name: 'holders', boxes: holderBoxes(snap, spec) },
      ]),
    },
    {
      name: '00_交付说明.txt',
      data:
        `OpenPack 车间交付包 · ${label}\n${stats.seriesCount}S · ${stats.cellCount} 支 · ${stats.nominalVoltage}V · ${stats.capacityAh}Ah · ${stats.energyKwh}kWh\n生成 ${new Date().toISOString().slice(0, 10)}\n\n` +
        (unfoldMode(snap.outline) === 'one-piece'
          ? `01 钣金展开 DXF（异形仓·一体式净展开）：底板连四周翻边一整张下料，角部缺口已切，翻边折起成侧壁，盖板单独一块；参考口径（K=0.44），折弯表下料前与钣金厂核对。\n`
          : unfoldMode(snap.outline) === 'two-piece'
            ? `01 钣金展开 DXF（异形仓·两件式）：轮廓带凹角，一体翻边会干涉，故底/盖板按外轮廓 + 侧壁条按周长逐段展开，BEND 线标顶点内角（含凹角 >180°），接缝在 V1；参考口径（K=0.44），焊接/折弯表下料前与钣金厂核对，侧面开孔无匹配段时 DXF 内有 WARNING。\n`
            : `01 钣金展开 DXF：OUTLINE/BEND/CUT 图层，折弯扣除为参考口径（K=0.44），BACK/LEFT/TOP 面折叠后镜像，非对称开孔下料前核对。\n`) +
        `02 汇流片展开 DXF：条长=折线长+端部余量，焊点在 WELD 层，折弯件需加折弯余量。\n` +
        `03 支架孔位 DXF：孔径=电芯尺寸+0.5mm 间隙。\n` +
        `04 采样落点图：B0-Bn 期望电压为标称口径，插 BMS 前逐 pin 万用表复测。\n` +
        (() => {
          const m = getBmsModel(snap.bms?.modelId);
          return m
            ? `BMS 型号：${bmsModelTitle(m)}（${m.seriesMin}-${m.seriesMax}S · 持续 ${m.currentA}A · ${m.dimsMm.l}x${m.dimsMm.w}x${m.dimsMm.t}mm · ${bmsFeatureLabels(m).join(' · ')}）。接线要点：先接采样排线 B0-Bn 并逐 pin 复测电压递增，再接 B-/P- 主回路${m.portType === 'separate' ? '（分口：充电口 C- 与放电口 P- 分开接，勿短接）' : '（同口：充放电共用 P-）'}${m.bluetooth ? '；蓝牙天线区勿被金属盖板完全屏蔽' : ''}。型号尺寸/价格为行业通用值，下单前与供应商校准。\n`
            : `BMS：手动参数（${snap.bms?.series ?? stats.seriesCount}S / ${snap.bms?.currentA ?? '-'}A），未选型号库型号，接线前核对保护板规格。\n`;
        })() +
        `05b 开孔清单：组件自动孔 ${cutouts.filter((c) => c.auto).length} 个 + 手动孔 ${cutouts.filter((c) => !c.auto).length} 个，已随 01 展开 DXF 的 CUT 图层落孔；开孔尺寸为行业通用值，待供应商校准。\n` +
        `盖型：${lidDescription(snap.lid)}。` +
        (normalizeLid(snap.lid).type !== 'flat'
          ? `01 展开 DXF 末尾附盖板参考展开（盖面投影+立面/围边条，参考口径）：顶面孔已按投影落在主图 TOP 板，立面孔落在参考条带；折弯扣除/焊接方式下料前与钣金厂核对。\n`
          : `\n`) +
        `05c 合规清单：合规红线 ${complianceItems.length} 项（通过 ${complianceItems.filter((i) => i.status === 'pass').length} / 警告 ${complianceItems.filter((i) => i.status === 'warn').length} / 阻断 ${complianceFails.length}），框架筛查口径，标准条文以现行原文为准。\n` +
        (complianceFails.length > 0
          ? `⚠ 导出时存在合规阻断未整改（${complianceFails.map((i) => i.title).join('、')}），经确认继续导出，留痕于此与 05c 合规清单，出厂前必须整改复核。\n`
          : '') +
        `STL/STEP 为包络几何，开孔未布尔切除，加工以 DXF 为准。STEP 为 faceted 壳，非 B-rep。\n`,
    },
  ];
  downloadBlob(makeZip(files) as BlobPart, `OpenPack_车间交付包_${label}.zip`, 'application/zip');
}
