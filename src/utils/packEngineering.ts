import {
  BusbarConfig,
  BusbarMaterialType,
  CellInstance,
  CellSpec,
  ClearanceReport,
  EnclosureComponentInstance,
  EnclosureComponentValidation,
  EnclosureCutout,
  EnclosureDims,
  KeepOutZone,
  LidConfig,
  OutlinePoint,
  PackSnapshot,
  PackStats,
} from '../types/pack';
import { COMPONENT_SPECS, getComponentVariant, getEffectiveSpec } from './enclosureComponents';
import { computeBusbarSegments, getCellFootprintMm, getLayerStepMm, getSeriesColor, round2 } from './packMath';
import { lidDescription, lidExtraAreaMm2, lidHeightAt, normalizeLid, validateLid } from './lid';
import { effectiveOutline, offsetOutlineMm } from './surfaces';
import { cellFitsOutline, isSimplePolygon, polygonArea } from './outline';
import type { PriceOverrides } from '../data/prices';
import { bmsFeatureLabels, bmsModelTitle, bmsSeriesInRange, getBmsModel } from '../data/bmsLibrary';
import { runComplianceChecks } from './compliance';
import type { LabelInfo, WrapConfig } from '../types/pack';
import {
  fmtBmsFeatureLabels,
  fmtBmsModelTitle,
  fmtCellName,
  fmtComponentName,
  fmtComponentShortName,
  fmtVariantLabel,
} from './i18nData';

export interface DfmCheckItem {
  id: string;
  category: '电气安全' | '热与过流' | '结构装配' | '箱体与开孔' | '合规红线';
  title: string;
  detail: string;
  status: 'pass' | 'warn' | 'fail';
  /** 问题电芯 id（3D 定位高亮用）；无具体电芯时省略 */
  cellIds?: string[];
  /** 问题组件 id（点击定位选中组件用）；无具体组件时省略 */
  componentIds?: string[];
  /** 依据口径（合规红线项必填，标注框架/惯例口径） */
  basis?: string;
  /** 整改建议（合规红线项） */
  advice?: string;
}

export interface ThermalBusbarEstimate {
  currentDensityAmm2: number;
  busbarAreaMm2: number;
  resistanceMohmPerSeg: number;
  totalJouleLossW: number;
  estTempRiseC: number;
  status: 'ok' | 'warm' | 'hot';
  /** 电阻率口径 Ω·mm²/m（20°C） */
  resistivityOhmMm2M: number;
  /** 计算口径说明（UI 明示，工程师可追溯） */
  formulaNote: string;
}

export interface BomLineItem {
  id: string;
  category: string;
  name: string;
  spec: string;
  qty: number;
  unit: string;
  unitPriceCny: number;
  subtotalCny: number;
  weightKg: number;
}

export interface BomSummary {
  items: BomLineItem[];
  materialTotalCny: number;
  laborAndWeldingCny: number;
  grandTotalCny: number;
  costPerWhCny: number;
  totalWeightKg: number;
  weldPointsCount: number;
}

const RESISTIVITY_OHM_MM2_M: Record<BusbarMaterialType, number> = {
  copper: 0.0172,
  tinned: 0.0185,
  nickel: 0.069,
};

const BUSBAR_PRICE_PER_KG: Record<BusbarMaterialType, number> = {
  copper: 98,
  tinned: 108,
  nickel: 260,
};

const BUSBAR_DENSITY_G_CM3: Record<BusbarMaterialType, number> = {
  copper: 8.96,
  tinned: 8.9,
  nickel: 8.91,
};

const CELL_UNIT_PRICE_CNY: Record<string, number> = {
  '32140': 26,
  '21700': 14.5,
  '18650': 11,
};

export function estimateBusbarThermal(
  loadCurrentA: number,
  spec: CellSpec,
  busbarConfig: BusbarConfig,
  seriesCount: number,
): ThermalBusbarEstimate {
  const widthMm = spec.diameterMm * 0.58;
  const areaMm2 = Math.max(0.5, widthMm * busbarConfig.thicknessMm);
  const density = loadCurrentA / areaMm2;
  const rho = RESISTIVITY_OHM_MM2_M[busbarConfig.material];
  // Avg inter-series bridge length ~ (diameter + 2mm)
  const segLenM = (spec.diameterMm + 2.5) / 1000;
  const rPerSegOhm = (rho * segLenM) / areaMm2;
  const segCount = Math.max(1, seriesCount - 1);
  const totalLossW = loadCurrentA * loadCurrentA * rPerSegOhm * segCount;
  // Simplified natural convection empirical rise for enclosed pack busbar strip
  const estTempRiseC = Math.min(120, density * density * (busbarConfig.material === 'nickel' ? 1.45 : 0.42));

  let status: 'ok' | 'warm' | 'hot' = 'ok';
  if (estTempRiseC >= 42 || density >= 8.5) status = 'hot';
  else if (estTempRiseC >= 22 || density >= 5.0) status = 'warm';

  return {
    currentDensityAmm2: round2(density),
    busbarAreaMm2: round2(areaMm2),
    resistanceMohmPerSeg: round2(rPerSegOhm * 1000),
    totalJouleLossW: round2(totalLossW),
    estTempRiseC: round2(estTempRiseC),
    status,
    resistivityOhmMm2M: rho,
    formulaNote: `口径：排宽=电芯直径×0.58，截面积=排宽×排厚；单段电阻=ρ(${rho} Ω·mm²/m)×段长/截面积，焦耳损耗=I²R×串间段数；温升=电流密度²×${busbarConfig.material === 'nickel' ? '1.45' : '0.42'}（密闭包内自然对流经验系数，筛查口径不替代实测）。`,
  };
}

export function runDfmAudit(params: {
  cells: CellInstance[];
  spec: CellSpec;
  gapMm: number;
  enclosure: EnclosureDims;
  clearance: ClearanceReport;
  busbarConfig: BusbarConfig;
  loadCurrentA: number;
  components: EnclosureComponentInstance[];
  componentValidations: Record<string, EnclosureComponentValidation>;
  stats: PackStats;
  /** 电芯膨胀率 %；缺省按形态：方壳 3、刀片 2、软包 5、圆柱 0.5 */
  swellingPct?: number;
  /** BMS 额定串数；提供时校验采样线序 */
  bmsSeries?: number;
  /** BMS 选型库型号 id；提供时校验串数范围/电流档/外形装配 */
  bmsModelId?: string;
  /** 自由多边形异形仓轮廓；提供时新增轮廓/禁布区检查 */
  outline?: OutlinePoint[];
  keepOuts?: KeepOutZone[];
  /** 生效开孔（手动 + 组件自动孔，已校验 conflict）；提供时新增开孔检查 */
  cutouts?: EnclosureCutout[];
  /** 盖型；非平盖时新增盖型几何 + 区域净高检查 */
  lid?: LidConfig;
  /** 绝缘包覆层；合规红线检查用 */
  wrap?: WrapConfig;
  /** 参数贴标标识字段；合规红线检查用 */
  labelInfo?: LabelInfo;
  /** 用途场景；合规场景匹配用（可由关联询盘推导） */
  useCase?: string;
  /** BMS 配置存在性；缺省时合规按无 BMS 报警（与 bmsSeries 区分） */
  hasBms?: boolean;
  bmsTempProbes?: number;
  bmsCurrentA?: number;
  /** 输出语言，默认 'zh' */
  lang?: 'zh' | 'en';
}): DfmCheckItem[] {
  const {
    cells,
    spec,
    gapMm,
    enclosure,
    clearance,
    busbarConfig,
    loadCurrentA,
    components,
    componentValidations,
    stats,
  } = params;

  const isEn = params.lang === 'en';
  const t = (zh: string, en: string) => (isEn ? en : zh);
  const items: DfmCheckItem[] = [];

  const groups = new Map<number, CellInstance[]>();
  for (const c of cells) {
    const arr = groups.get(c.seriesGroup) ?? [];
    arr.push(c);
    groups.set(c.seriesGroup, arr);
  }

  // 1. Parallel balance across series groups
  const imbalanced = stats.minParallel !== stats.maxParallel;
  const typicalParallel = Math.max(1, Math.round(stats.avgParallel));
  const abnormalCellIds: string[] = [];
  if (imbalanced) {
    groups.forEach((list) => {
      if (list.length !== typicalParallel) abnormalCellIds.push(...list.map((c) => c.id));
    });
  }
  items.push({
    id: 'sp_balance',
    category: '电气安全',
    title: t('串并容量一致性', 'Series/Parallel Balance'),
    detail: imbalanced
      ? t(
          `检测到各串并联支数不一致（${stats.minParallel}P ~ ${stats.maxParallel}P），会导致木桶效应过充过放。`,
          `Unbalanced parallel counts detected (${stats.minParallel}P–${stats.maxParallel}P), risking overcharge/over-discharge.`,
        )
      : t(
          `全部 ${stats.seriesCount} 串均为 ${stats.minParallel}P，支数完全均衡。`,
          `All ${stats.seriesCount} series groups are evenly balanced at ${stats.minParallel}P.`,
        ),
    status: imbalanced ? 'fail' : 'pass',
    cellIds: abnormalCellIds.length > 0 ? abnormalCellIds : undefined,
  });

  // 2. Polarity consistency inside each series group (prevents dead short!)
  const mixedGroups: number[] = [];
  groups.forEach((list, gid) => {
    const pols = new Set(list.map((c) => c.polarity));
    if (pols.size > 1) mixedGroups.push(gid);
  });
  items.push({
    id: 'polarity_short',
    category: '电气安全',
    title: t('同串极性防误短接', 'Same-Group Polarity Check'),
    detail:
      mixedGroups.length > 0
        ? t(
            `第 ${mixedGroups.join(', ')} 串内存在正负朝向混装，直接并联汇流排将导致短路！`,
            `Mixed polarity orientations inside group(s) ${mixedGroups.join(', ')} — busbar welding will dead-short!`,
          )
        : t(
            '所有串联组内电芯朝向一致，未发现误短接风险。',
            'All cells share consistent orientation within each series group.',
          ),
    status: mixedGroups.length > 0 ? 'fail' : 'pass',
    cellIds:
      mixedGroups.length > 0
        ? mixedGroups.flatMap((gid) => (groups.get(gid) ?? []).map((c) => c.id))
        : undefined,
  });

  // 3. Busbar current density & temperature rise
  const thermal = estimateBusbarThermal(loadCurrentA, spec, busbarConfig, stats.seriesCount);
  const matLabel =
    busbarConfig.material === 'copper'
      ? t('紫铜', 'Copper')
      : busbarConfig.material === 'nickel'
        ? t('纯镍', 'Nickel')
        : t('镀锡铜', 'Tinned copper');
  items.push({
    id: 'busbar_thermal',
    category: '热与过流',
    title: t(
      `汇流排过流温升（${loadCurrentA}A 持续）`,
      `Busbar Thermal Rise (${loadCurrentA}A cont.)`,
    ),
    detail:
      thermal.status === 'hot'
        ? t(
            `${matLabel} ${busbarConfig.thicknessMm.toFixed(1)}mm 电流密度达 ${thermal.currentDensityAmm2} A/mm²，预估温升 +${thermal.estTempRiseC}°C，建议换用紫铜或加厚。`,
            `${matLabel} ${busbarConfig.thicknessMm.toFixed(1)}mm reaches ${thermal.currentDensityAmm2} A/mm² (+${thermal.estTempRiseC}°C rise). Use thicker copper.`,
          )
        : thermal.status === 'warm'
          ? t(
              `电流密度 ${thermal.currentDensityAmm2} A/mm²，预估温升 +${thermal.estTempRiseC}°C，功耗 ${thermal.totalJouleLossW}W。`,
              `Current density ${thermal.currentDensityAmm2} A/mm², est. rise +${thermal.estTempRiseC}°C, loss ${thermal.totalJouleLossW}W.`,
            )
          : t(
              `截面积 ${thermal.busbarAreaMm2} mm²，电流密度 ${thermal.currentDensityAmm2} A/mm²，温升 +${thermal.estTempRiseC}°C（充裕）。`,
              `Area ${thermal.busbarAreaMm2} mm², density ${thermal.currentDensityAmm2} A/mm², rise +${thermal.estTempRiseC}°C (healthy margin).`,
            ),
    status: thermal.status === 'hot' ? 'fail' : thermal.status === 'warm' ? 'warn' : 'pass',
  });

  // 4. Cell gap / holder wall thickness
  items.push({
    id: 'holder_wall',
    category: '结构装配',
    title: t('电芯间隙与支架壁厚', 'Cell Gap & Holder Wall'),
    detail:
      gapMm < 1.0
        ? t(
            `当前间隙仅 ${gapMm.toFixed(1)} mm，注塑支架筋壁过薄易断裂，建议 ≥ 1.2 mm。`,
            `Gap is only ${gapMm.toFixed(1)} mm — molded holder ribs may crack. Recommend ≥ 1.2 mm.`,
          )
        : gapMm < 1.5
          ? t(
              `间隙 ${gapMm.toFixed(1)} mm，建议优先使用阻燃 PC/ABS 高刚性料或增加散热风道。`,
              `Gap ${gapMm.toFixed(1)} mm — use rigid flame-retardant PC/ABS or add airflow channels.`,
            )
          : t(
              `间隙 ${gapMm.toFixed(1)} mm，兼顾定位强度与模组散热裕度。`,
              `Gap ${gapMm.toFixed(1)} mm provides strong holder ribs and cooling margin.`,
            ),
    status: gapMm < 1.0 ? 'fail' : gapMm < 1.5 ? 'warn' : 'pass',
  });

  // 5. Cell-to-cell & cell-to-wall clearance
  const hasCellCollision = clearance.collidingCellIds.size > 0;
  const hasOob = clearance.outOfBoundsCellIds.size > 0;
  items.push({
    id: 'cell_enclosure_clearance',
    category: '箱体与开孔',
    title: t('电芯与箱体内壁余量', 'Cell-to-Wall Clearance'),
    detail: hasCellCollision
      ? t(
          `发现 ${clearance.collidingCellIds.size} 支电芯存在几何重叠，请拖动分开。`,
          `${clearance.collidingCellIds.size} cell(s) overlap geometrically — drag to separate.`,
        )
      : hasOob
        ? t(
            `${clearance.outOfBoundsCellIds.size} 支电芯超出箱体内壁，请点击「贴合箱体」或扩大尺寸。`,
            `${clearance.outOfBoundsCellIds.size} cell(s) exceed inner walls — click Auto-Fit or enlarge enclosure.`,
          )
        : clearance.top < 0
          ? t(
              `箱体内高不足（顶余量 ${clearance.top.toFixed(1)} mm），无法容纳汇流排与绝缘盖。`,
              `Insufficient inner height (top clearance ${clearance.top.toFixed(1)} mm) for busbar & lid.`,
            )
          : t(
              `水平最小余量 ${clearance.minHorizontal.toFixed(1)} mm · 顶部 ${clearance.top.toFixed(1)} mm。`,
              `Min horizontal ${clearance.minHorizontal.toFixed(1)} mm · Top ${clearance.top.toFixed(1)} mm.`,
            ),
    status: hasCellCollision || hasOob || clearance.top < 0 ? 'fail' : clearance.status === 'tight' ? 'warn' : 'pass',
    cellIds:
      hasCellCollision || hasOob
        ? [...new Set([...clearance.collidingCellIds, ...clearance.outOfBoundsCellIds])]
        : undefined,
  });

  // 6. Mounted panel components depth / overlap check
  const conflictComps = components.filter((c) => componentValidations[c.id]?.status === 'conflict');
  const edgeComps = components.filter((c) => componentValidations[c.id]?.status === 'edge');
  items.push({
    id: 'panel_components',
    category: '箱体与开孔',
    title: t('箱体面板组件纵深与间距', 'Panel Component Depth & Spacing'),
    detail:
      conflictComps.length > 0
        ? t(
            `${conflictComps.length} 个组件存在内部深度碰撞或重叠（${conflictComps.map((c) => COMPONENT_SPECS[c.type].shortName).join('、')}）。`,
            `${conflictComps.length} component(s) have internal depth clash or overlap (${conflictComps.map((c) => fmtComponentShortName(c.type, true)).join(', ')}).`,
          )
        : edgeComps.length > 0
          ? t(
              `${edgeComps.length} 个组件靠近箱体折弯边缘，建议内移 ≥ 5 mm 避开焊缝/胶条。`,
              `${edgeComps.length} component(s) near bend edge — move inward ≥ 5 mm from weld seam/gasket.`,
            )
          : t(
              `全部 ${components.length} 个面板组件开孔间距与内部接线深度校验通过。`,
              `All ${components.length} mounted component(s) pass spacing and internal depth checks.`,
            ),
    status: conflictComps.length > 0 ? 'fail' : edgeComps.length > 0 ? 'warn' : 'pass',
  });

  // 6b. Enclosure cutouts (manual + component auto holes)
  if (params.cutouts) {
    const cuts = params.cutouts;
    const bad = cuts.filter((c) => c.conflict);
    const autoCount = cuts.filter((c) => c.auto).length;
    const badCompIds = [...new Set(bad.map((c) => c.componentId).filter(Boolean))] as string[];
    items.push({
      id: 'enclosure_cutouts',
      category: '箱体与开孔',
      title: t('箱体开孔校验', 'Enclosure Cutout Check'),
      detail:
        bad.length > 0
          ? t(
              `${bad.length} 个开孔冲突：${bad.slice(0, 3).map((c) => `「${c.label}」${c.conflictReason ?? '越界/重叠'}`).join('；')}${bad.length > 3 ? '…' : ''}。开孔尺寸为行业通用值，待供应商校准。`,
              `${bad.length} cutout clash(es): ${bad.slice(0, 3).map((c) => `"${c.label}" ${c.conflictReason ?? 'OOB/overlap'}`).join('; ')}${bad.length > 3 ? '…' : ''}. Standard hole sizes — verify with vendor.`,
            )
          : cuts.length === 0
            ? t(
                '当前无箱体开孔（组件自动开孔未开启或无组件）。',
                'No cutouts defined (auto-cutout disabled or no components placed).',
              )
            : t(
                `全部 ${cuts.length} 个开孔（组件自动孔 ${autoCount} · 手动孔 ${cuts.length - autoCount}）边界与间距校验通过，随展开 DXF 落孔。开孔尺寸为行业通用值，待供应商校准。`,
                `All ${cuts.length} cutout(s) (${autoCount} auto · ${cuts.length - autoCount} manual) pass edge & spacing checks. Verify specs with vendor.`,
              ),
      status: bad.length > 0 ? 'fail' : 'pass',
      componentIds: badCompIds.length > 0 ? badCompIds : undefined,
    });
  }


  // 6c. Lid geometry (stepped / dome) + regional net-height
  if (params.lid && normalizeLid(params.lid).type !== 'flat') {
    const innerPoly = effectiveOutline(enclosure, params.outline);
    const issues = validateLid(params.lid, innerPoly, enclosure.innerH);
    const fp = getCellFootprintMm(spec);
    const hw = fp.w / 2;
    const hd = fp.d / 2;
    const tightIds: string[] = [];
    let minAllow = Infinity;
    for (const c of cells) {
      const cellTop = spec.heightMm + (c.layerIndex ?? 0) * getLayerStepMm(spec) + 12;
      const delta = Math.min(
        lidHeightAt(params.lid, c.x - hw, c.z - hd),
        lidHeightAt(params.lid, c.x + hw, c.z - hd),
        lidHeightAt(params.lid, c.x - hw, c.z + hd),
        lidHeightAt(params.lid, c.x + hw, c.z + hd),
      );
      const allow = enclosure.innerH + delta - cellTop;
      if (allow < minAllow) minAllow = allow;
      if (allow < 0) tightIds.push(c.id);
    }
    const failIssues = issues.filter((i) => i.level === 'fail');
    const warnIssues = issues.filter((i) => i.level === 'warn');
    const desc = lidDescription(params.lid);
    items.push({
      id: 'lid_geometry',
      category: '箱体与开孔',
      title: t('盖型几何与区域净高', 'Lid Geometry & Clearance'),
      detail:
        failIssues.length > 0
          ? `${desc}。${failIssues.map((i) => i.message).join('；')}`
          : tightIds.length > 0
            ? t(
                `${desc}。${tightIds.length} 支电芯在盖面低区净高不足（最小顶余量 ${minAllow.toFixed(1)} mm，含支架/汇流排 12mm 预留），请移入高区、加大阶梯/凸起或增高内高。`,
                `${tightIds.length} cell(s) lack headroom under lower lid zone (min ${minAllow.toFixed(1)} mm incl. 12mm allowance). Raise lid or inner height.`,
              )
            : warnIssues.length > 0
              ? t(
                  `${desc}。${warnIssues.map((i) => i.message).join('；')}区域最小顶余量 ${Number.isFinite(minAllow) ? minAllow.toFixed(1) : '—'} mm。`,
                  `${warnIssues.map((i) => i.message).join('; ')} Min zone headroom: ${Number.isFinite(minAllow) ? minAllow.toFixed(1) : '—'} mm.`,
                )
              : t(
                  `${desc}。区域净高校验通过，最小顶余量 ${Number.isFinite(minAllow) ? minAllow.toFixed(1) : '—'} mm（含 12mm 预留）。`,
                  `Lid zone headroom OK — min ${Number.isFinite(minAllow) ? minAllow.toFixed(1) : '—'} mm (incl. 12mm allowance).`,
                ),
      status:
        failIssues.length > 0 || tightIds.length > 0
          ? 'fail'
          : warnIssues.length > 0 || minAllow < 8
            ? 'warn'
            : 'pass',
      cellIds: tightIds.length > 0 ? tightIds : undefined,
    });
  }

  // 7. Swelling clearance (worst-case envelope growth vs inner cavity)
  const defaultSwelling: Record<CellSpec['form'], number> = {
    prismatic: 3,
    blade: 2,
    pouch: 5,
    cylindrical: 0.5,
  };
  const swellingPct = params.swellingPct ?? defaultSwelling[spec.form];
  const r = swellingPct / 100;
  const marginW = enclosure.innerW - stats.cellBounds.width * (1 + r);
  const marginD = enclosure.innerD - stats.cellBounds.depth * (1 + r);
  const stackH = stats.layerCount * spec.heightMm;
  const marginH = enclosure.innerH - stackH * (1 + r);
  const minSwellMargin = Math.min(marginW, marginD, marginH);
  items.push({
    id: 'swelling_clearance',
    category: '结构装配',
    title: t(`膨胀余量校核（${swellingPct}%）`, `Swelling Clearance (${swellingPct}%)`),
    detail:
      minSwellMargin < 0
        ? t(
            `膨胀后包络超出内腔 ${Math.abs(minSwellMargin).toFixed(1)} mm（宽余量 ${marginW.toFixed(1)} / 深 ${marginD.toFixed(1)} / 高 ${marginH.toFixed(1)} mm），盖不上盖或挤压电芯。口径：阵列包络按膨胀率等比放大的最不利估算，未计泡棉压缩吸收。`,
            `Swelled pack exceeds cavity by ${Math.abs(minSwellMargin).toFixed(1)} mm (W ${marginW.toFixed(1)} / D ${marginD.toFixed(1)} / H ${marginH.toFixed(1)} mm). Worst-case uniform scaling without foam absorption.`,
          )
        : minSwellMargin < 3
          ? t(
              `膨胀后最小余量仅 ${minSwellMargin.toFixed(1)} mm（宽 ${marginW.toFixed(1)} / 深 ${marginD.toFixed(1)} / 高 ${marginH.toFixed(1)} mm），建议预留泡棉压缩量复核。口径：包络等比放大最不利估算，未计泡棉吸收。`,
              `Min swelled margin is ${minSwellMargin.toFixed(1)} mm (W ${marginW.toFixed(1)} / D ${marginD.toFixed(1)} / H ${marginH.toFixed(1)} mm). Verify foam compression buffer.`,
            )
          : t(
              `膨胀 ${swellingPct}% 后最小余量 ${minSwellMargin.toFixed(1)} mm（宽 ${marginW.toFixed(1)} / 深 ${marginD.toFixed(1)} / 高 ${marginH.toFixed(1)} mm）。口径：包络等比放大最不利估算，未计泡棉吸收。`,
              `Min margin at ${swellingPct}% swelling: ${minSwellMargin.toFixed(1)} mm (W ${marginW.toFixed(1)} / D ${marginD.toFixed(1)} / H ${marginH.toFixed(1)} mm). Worst-case estimate.`,
            ),
    status: minSwellMargin < 0 ? 'fail' : minSwellMargin < 3 ? 'warn' : 'pass',
  });

  // 8. BMS sampling order (series match)
  if (params.bmsSeries !== undefined) {
    const match = params.bmsSeries === stats.seriesCount;
    items.push({
      id: 'sampling_order',
      category: '电气安全',
      title: t('BMS 采样线序', 'BMS Sense Wire Order'),
      detail: match
        ? t(
            `BMS ${params.bmsSeries}S 与方案 ${stats.seriesCount}S 一致，采样线 B0–B${stats.seriesCount} 共 ${stats.seriesCount + 1} 根，逐根对应串组电位节点。`,
            `BMS ${params.bmsSeries}S matches ${stats.seriesCount}S pack (${stats.seriesCount + 1} sense leads B0–B${stats.seriesCount}).`,
          )
        : t(
            `BMS 额定 ${params.bmsSeries}S 与方案 ${stats.seriesCount}S 不匹配：采样线 B0–B${params.bmsSeries} 与串组电位节点错位，接线将导致采样电压错序、烧板甚至起火风险，必须更换 ${stats.seriesCount}S 保护板。`,
            `BMS ${params.bmsSeries}S mismatches ${stats.seriesCount}S pack — sense taps will mis-wire and damage BMS. Switch to a ${stats.seriesCount}S BMS.`,
          ),
      status: match ? 'pass' : 'fail',
    });
  }

  // 8b. BMS 型号匹配（串数范围 / 电流档 / 外形能否装进内腔）
  const bmsModel = getBmsModel(params.bmsModelId);
  if (bmsModel) {
    const titleStr = isEn ? fmtBmsModelTitle(bmsModel, true) : bmsModelTitle(bmsModel);
    const featStr = (isEn ? fmtBmsFeatureLabels(bmsModel, true) : bmsFeatureLabels(bmsModel)).join(' · ');
    const inRange = bmsSeriesInRange(bmsModel, stats.seriesCount);
    const currentOk = bmsModel.currentA >= loadCurrentA;
    const fitsBox =
      bmsModel.dimsMm.l <= enclosure.innerW && bmsModel.dimsMm.w <= enclosure.innerD;
    const problems: string[] = [];
    if (!inRange) {
      problems.push(
        t(
          `方案 ${stats.seriesCount}S 超出 ${titleStr} 串数范围 ${bmsModel.seriesMin}–${bmsModel.seriesMax}S，采样排线针数不匹配，必须换型号`,
          `${stats.seriesCount}S is outside ${titleStr} range (${bmsModel.seriesMin}–${bmsModel.seriesMax}S). Select a matching BMS`,
        ),
      );
    }
    if (!currentOk) {
      problems.push(
        t(
          `型号持续电流 ${bmsModel.currentA}A 小于负载 ${loadCurrentA}A，满载会过流保护/烧 MOS，请升一档`,
          `BMS continuous rating (${bmsModel.currentA}A) is below load (${loadCurrentA}A). Upgrade current tier`,
        ),
      );
    }
    if (!fitsBox) {
      problems.push(
        t(
          `板子外形 ${bmsModel.dimsMm.l}×${bmsModel.dimsMm.w}mm 超出内腔 ${Math.round(enclosure.innerW)}×${Math.round(enclosure.innerD)}mm，装不下（3D 按真实尺寸成形，请核对）`,
          `Board ${bmsModel.dimsMm.l}×${bmsModel.dimsMm.w}mm exceeds cavity ${Math.round(enclosure.innerW)}×${Math.round(enclosure.innerD)}mm`,
        ),
      );
    }
    items.push({
      id: 'bms_model_match',
      category: '电气安全',
      title: t(`BMS 型号匹配（${titleStr}）`, `BMS Model Match (${titleStr})`),
      detail:
        problems.length > 0
          ? problems.join(isEn ? '; ' : '；') + (isEn ? '.' : '。')
          : t(
              `${titleStr}：${stats.seriesCount}S 在 ${bmsModel.seriesMin}–${bmsModel.seriesMax}S 范围内，持续 ${bmsModel.currentA}A ≥ 负载 ${loadCurrentA}A，外形 ${bmsModel.dimsMm.l}×${bmsModel.dimsMm.w}×${bmsModel.dimsMm.t}mm 可装入内腔；${featStr}。型号尺寸/价格为行业通用值，待供应商校准。`,
              `${titleStr}: ${stats.seriesCount}S fits ${bmsModel.seriesMin}–${bmsModel.seriesMax}S, ${bmsModel.currentA}A ≥ ${loadCurrentA}A load, ${bmsModel.dimsMm.l}×${bmsModel.dimsMm.w}×${bmsModel.dimsMm.t}mm fits cavity (${featStr}).`,
            ),
      status: !inRange || !currentOk ? 'fail' : !fitsBox ? 'warn' : 'pass',
    });
  }

  // 9. Irregular outline / keep-out clearance
  if (params.outline) {
    const outline = params.outline;
    if (!isSimplePolygon(outline)) {
      items.push({
        id: 'outline_clearance',
        category: '箱体与开孔',
        title: t('异形仓轮廓与禁布区', 'Custom Outline & Keep-Out'),
        detail: t(
          '仓体轮廓存在自交、重复顶点或退化边，无法可靠判定电芯落位与下料边界，请先修正轮廓。',
          'Enclosure outline self-intersects or has degenerate edges — fix outline before placing cells.',
        ),
        status: 'fail',
      });
    } else {
      const badCells = cells.filter(
        (cell) => !cellFitsOutline(cell, spec, outline, params.keepOuts ?? [], 0),
      );
      const outlineArea = polygonArea(outline);
      const fp = getCellFootprintMm(spec);
      const footprintArea =
        spec.form === 'cylindrical'
          ? Math.PI * (spec.diameterMm / 2) ** 2
          : fp.w * fp.d;
      const layerCount = Math.max(1, ...cells.map((cell) => (cell.layerIndex ?? 0) + 1));
      const utilization =
        outlineArea > 0 ? (footprintArea * cells.length) / (outlineArea * layerCount) : 0;
      items.push({
        id: 'outline_clearance',
        category: '箱体与开孔',
        title: t('异形仓轮廓与禁布区', 'Custom Outline & Keep-Out'),
        detail:
          badCells.length > 0
            ? t(
                `发现 ${badCells.length} 支电芯超出异形轮廓或压入禁布区，请点击本项定位并移入可用区域。`,
                `${badCells.length} cell(s) fall outside outline or enter a keep-out zone — click to locate.`,
              )
            : t(
                `全部 ${cells.length} 支电芯均在异形轮廓内且避开禁布区；单层面积利用率约 ${(utilization * 100).toFixed(1)}%（电芯 footprint 总面积/轮廓面积${layerCount > 1 ? `，按 ${layerCount} 层摊算` : ''}）。`,
                `All ${cells.length} cell(s) fit cleanly inside outline & keep-outs (~${(utilization * 100).toFixed(1)}% area utilization${layerCount > 1 ? ` across ${layerCount} layers` : ''}).`,
              ),
        status: badCells.length > 0 ? 'fail' : 'pass',
        cellIds: badCells.length > 0 ? badCells.map((cell) => cell.id) : undefined,
      });
    }
  }

  // 10. 合规红线分组（框架筛查，聚合已有检查不重复计算）
  for (const c of runComplianceChecks({
    components,
    stats,
    bms: params.hasBms
      ? {
          series: params.bmsSeries ?? stats.seriesCount,
          currentA: params.bmsCurrentA ?? loadCurrentA,
          balanceMa: 0,
          tempProbes: params.bmsTempProbes ?? 0,
          modelId: params.bmsModelId,
        }
      : undefined,
    wrap: params.wrap,
    labelInfo: params.labelInfo,
    useCase: params.useCase,
    dfmItems: items,
    lang: params.lang,
  })) {
    items.push({ ...c, category: '合规红线' });
  }

  return items;
}

export function computeBom(params: {
  cells: CellInstance[];
  spec: CellSpec;
  enclosure: EnclosureDims;
  busbarConfig: BusbarConfig;
  components: EnclosureComponentInstance[];
  stats: PackStats;
  loadCurrentA: number;
  prices?: PriceOverrides;
  holderUnitPriceCny?: number;
  /** 盖型；非平盖时盖板展开面积增量计入箱体材料 */
  lid?: LidConfig;
  outline?: OutlinePoint[];
  /** BMS 选型库型号 id；提供时 BOM 按型号计价/计重 */
  bmsModelId?: string;
  /** 输出语言，默认 'zh' */
  lang?: 'zh' | 'en';
}): BomSummary {
  const { cells, spec, enclosure, busbarConfig, components, stats, loadCurrentA } = params;
  const isEn = params.lang === 'en';
  const t = (zh: string, en: string) => (isEn ? en : zh);
  const items: BomLineItem[] = [];

  // 1. Cells
  const cellUnitPrice = params.prices?.cellUnitPriceCny ?? spec.unitPriceCny ?? CELL_UNIT_PRICE_CNY[spec.id] ?? 20;
  items.push({
    id: 'bom_cells',
    category: t('电芯', 'Cells'),
    name: fmtCellName(spec, isEn),
    spec: `${spec.chemistry} · ${spec.nominalVoltage}V · ${spec.capacityAh}Ah`,
    qty: cells.length,
    unit: t('支', 'pcs'),
    unitPriceCny: cellUnitPrice,
    subtotalCny: round2(cells.length * cellUnitPrice),
    weightKg: round2((cells.length * spec.weightG) / 1000),
  });

  // 2. Upper & Lower Cell Holders
  const holderUnit = params.holderUnitPriceCny ?? params.prices?.holderUnitCny ?? round2(12 + cells.length * 0.45);
  items.push({
    id: 'bom_holders',
    category: t('结构与绝缘', 'Structure & Insulation'),
    name: t('上下定位支架（阻燃 PC/ABS）', 'Top/Bottom Cell Holders (FR PC/ABS)'),
    spec: t(`匹配 ${cells.length} 孔阵列 · UL94 V-0`, `${cells.length}-cell array · UL94 V-0`),
    qty: 2,
    unit: t('片', 'pcs'),
    unitPriceCny: holderUnit,
    subtotalCny: round2(holderUnit * 2),
    weightKg: round2(cells.length * 0.008),
  });

  // 3. FR4 Epoxy Insulation Liner
  const areaM2 = (enclosure.innerW * enclosure.innerD) / 1_000_000;
  const fr4Price = round2(18 + areaM2 * 95);
  items.push({
    id: 'bom_fr4',
    category: t('结构与绝缘', 'Structure & Insulation'),
    name: t('FR4 环氧绝缘垫板', 'FR4 Epoxy Insulation Liner'),
    spec: `${Math.round(enclosure.innerW)}×${Math.round(enclosure.innerD)}×1.5 mm`,
    qty: 1,
    unit: t('套', 'set'),
    unitPriceCny: fr4Price,
    subtotalCny: fr4Price,
    weightKg: round2(areaM2 * 2.8),
  });

  // 4. Stamped Busbars (Top + Bottom + Bridges)
  const segments = computeBusbarSegments(cells, spec);
  const density = BUSBAR_DENSITY_G_CM3[busbarConfig.material];
  const pricePerKg = params.prices?.busbarPricePerKg?.[busbarConfig.material] ?? BUSBAR_PRICE_PER_KG[busbarConfig.material];
  let busbarVolCm3 = 0;
  const barWmm = spec.diameterMm * 0.56;
  for (const s of segments) {
    for (let i = 0; i < s.points.length - 1; i++) {
      const lenMm = Math.hypot(s.points[i + 1].x - s.points[i].x, s.points[i + 1].z - s.points[i].z) + spec.diameterMm * 0.4;
      busbarVolCm3 += (lenMm * barWmm * busbarConfig.thicknessMm) / 1000;
    }
  }
  const busbarWeightKg = round2(Math.max(0.08, (busbarVolCm3 * density) / 1000));
  const busbarMatName =
    busbarConfig.material === 'copper'
      ? t('紫铜', 'Copper')
      : busbarConfig.material === 'nickel'
        ? t('纯镍', 'Nickel')
        : t('镀锡铜', 'Tinned Copper');
  const busbarCost = round2(busbarWeightKg * pricePerKg + 24);
  items.push({
    id: 'bom_busbar',
    category: t('汇流系统', 'Busbar System'),
    name: t(`${busbarMatName}冲压汇流排`, `Stamped ${busbarMatName} Busbar Set`),
    spec: t(
      `排厚 ${busbarConfig.thicknessMm.toFixed(1)}mm · 含 B+/B− 极耳`,
      `${busbarConfig.thicknessMm.toFixed(1)}mm thick · incl. B+/B− tabs`,
    ),
    qty: 1,
    unit: t('套', 'set'),
    unitPriceCny: busbarCost,
    subtotalCny: busbarCost,
    weightKg: busbarWeightKg,
  });

  // 5. Smart BMS Board + Sampling Harness + NTC
  const bmsModel = getBmsModel(params.bmsModelId);
  const bmsTierA = loadCurrentA <= 60 ? 60 : loadCurrentA <= 100 ? 100 : loadCurrentA <= 150 ? 150 : 200;
  const bmsPrice =
    params.prices?.bmsBaseCny ??
    (bmsModel ? bmsModel.priceCny : round2(115 + stats.seriesCount * 8.5 + bmsTierA * 1.4));
  items.push({
    id: 'bom_bms',
    category: t('BMS 与线束', 'BMS & Harness'),
    name: bmsModel
      ? t(
          `保护板 BMS ${bmsModelTitle(bmsModel)}（${stats.seriesCount}S / ${bmsModel.currentA}A）`,
          `BMS ${fmtBmsModelTitle(bmsModel, true)} (${stats.seriesCount}S / ${bmsModel.currentA}A)`,
        )
      : t(
          `智能保护板 BMS（${stats.seriesCount}S / ${bmsTierA}A）`,
          `Smart BMS (${stats.seriesCount}S / ${bmsTierA}A)`,
        ),
    spec: bmsModel
      ? t(
          `${bmsModel.seriesMin}–${bmsModel.seriesMax}S · ${bmsModel.dimsMm.l}×${bmsModel.dimsMm.w}×${bmsModel.dimsMm.t}mm · ${bmsFeatureLabels(bmsModel).join(' · ')}（尺寸/价格待供应商校准）`,
          `${bmsModel.seriesMin}–${bmsModel.seriesMax}S · ${bmsModel.dimsMm.l}×${bmsModel.dimsMm.w}×${bmsModel.dimsMm.t}mm · ${fmtBmsFeatureLabels(bmsModel, true).join(' · ')}`,
        )
      : t(`含铝散热片 · 均衡采样 · 蓝牙/CAN`, `Heatsink · Balance leads · BT/CAN`),
    qty: 1,
    unit: t('块', 'pc'),
    unitPriceCny: bmsPrice,
    subtotalCny: bmsPrice,
    weightKg: bmsModel ? round2(bmsModel.weightG / 1000) : round2(0.32 + bmsTierA * 0.002),
  });

  const harnessPrice = round2(14 + stats.seriesCount * 1.8);
  items.push({
    id: 'bom_harness',
    category: t('BMS 与线束', 'BMS & Harness'),
    name: t(`B0–B${stats.seriesCount} 采样排线 + NTC 探头`, `B0–B${stats.seriesCount} Sense Harness + NTC`),
    spec: t(
      `${stats.seriesCount + 1} 路硅胶线 + 2 路 10K NTC`,
      `${stats.seriesCount + 1}-pin silicone leads + 2× 10K NTC`,
    ),
    qty: 1,
    unit: t('套', 'set'),
    unitPriceCny: harnessPrice,
    subtotalCny: harnessPrice,
    weightKg: 0.14,
  });

  // 6. Enclosure Shell (Aluminum Sheet Metal)
  const ow = enclosure.innerW + enclosure.wallT * 2;
  const od = enclosure.innerD + enclosure.wallT * 2;
  const oh = enclosure.innerH + enclosure.wallT * 2;
  const lidExtraM2 =
    params.lid && normalizeLid(params.lid).type !== 'flat'
      ? lidExtraAreaMm2(
          params.lid,
          offsetOutlineMm(effectiveOutline(enclosure, params.outline), Math.max(2, enclosure.wallT)),
        ) / 1_000_000
      : 0;
  const shellAreaM2 = (2 * (ow * od + ow * oh + od * oh)) / 1_000_000 + lidExtraM2;
  const shellKg = round2(shellAreaM2 * (enclosure.wallT / 1000) * 2700);
  const shellPrice = round2(95 + shellKg * 46 + (lidExtraM2 > 0 ? 18 : 0));
  items.push({
    id: 'bom_shell',
    category: t('箱体与密封', 'Enclosure & Seal'),
    name: t('铝合金钣金箱体 + 顶盖 + 胶条', 'Aluminum Enclosure + Lid + Gasket'),
    spec:
      t(
        `外尺寸 ${Math.round(ow)}×${Math.round(od)}×${Math.round(oh)} mm · 壁厚 ${enclosure.wallT}mm`,
        `Outer ${Math.round(ow)}×${Math.round(od)}×${Math.round(oh)} mm · Wall ${enclosure.wallT}mm`,
      ) +
      (lidExtraM2 > 0
        ? t(
            ` · ${lidDescription(params.lid)}，盖板展开增量 ${(lidExtraM2 * 1_000_000).toFixed(0)} mm²（参考口径）`,
            ` · Extra lid area ${(lidExtraM2 * 1_000_000).toFixed(0)} mm²`,
          )
        : ''),
    qty: 1,
    unit: t('套', 'set'),
    unitPriceCny: shellPrice,
    subtotalCny: shellPrice,
    weightKg: shellKg,
  });

  // 7. Mounted Panel Components aggregated by type + variant
  const compPrices: Record<string, { price: number; kg: number }> = {
    soc_display: { price: 48, kg: 0.09 },
    power_switch: { price: 18, kg: 0.05 },
    estop_switch: { price: 32, kg: 0.08 },
    anderson: { price: 28, kg: 0.11 },
    charge_port: { price: 22, kg: 0.06 },
    handle: { price: 26, kg: 0.24 },
    breather: { price: 14, kg: 0.02 },
    voltmeter: { price: 35, kg: 0.12 },
    waterproof_gland: { price: 8, kg: 0.05 },
    hv_connector: { price: 68, kg: 0.18 },
    label: { price: 3, kg: 0.01 },
  };
  const compGroups = new Map<string, { qty: number; sample: (typeof components)[number] }>();
  for (const c of components) {
    const key = `${c.type}:${c.variantId ?? ''}`;
    const g = compGroups.get(key);
    if (g) g.qty += 1;
    else compGroups.set(key, { qty: 1, sample: c });
  }
  compGroups.forEach(({ qty, sample }, key) => {
    const cs = getEffectiveSpec(sample);
    const variant = getComponentVariant(sample);
    const meta = compPrices[sample.type] ?? { price: 20, kg: 0.05 };
    const unitPrice = variant?.priceCny ?? meta.price;
    const unitKg = variant?.weightKg ?? meta.kg;
    const baseName = fmtComponentName(sample.type, isEn);
    items.push({
      id: `bom_comp_${key}`,
      category: t('面板组件', 'Panel Components'),
      name: variant ? `${baseName} · ${fmtVariantLabel(variant.id, variant.label, isEn)}` : baseName,
      spec: t(
        `开孔 ${cs.widthMm}×${cs.heightMm} mm · 纵深 ${cs.internalDepthMm}mm`,
        `Cutout ${cs.widthMm}×${cs.heightMm} mm · Depth ${cs.internalDepthMm}mm`,
      ),
      qty,
      unit: t('件', 'pcs'),
      unitPriceCny: unitPrice,
      subtotalCny: round2(qty * unitPrice),
      weightKg: round2(qty * unitKg),
    });
  });

  const materialTotalCny = round2(items.reduce((sum, it) => sum + it.subtotalCny, 0));
  const totalWeightKg = round2(items.reduce((sum, it) => sum + it.weightKg, 0));
  const weldPointsCount = cells.length * 4; // 2 welds top + 2 welds bottom per cell
  const laborAndWeldingCny = round2(120 + weldPointsCount * (params.prices?.laborPerWeldCny ?? 0.35) + components.length * 12);
  const grandTotalCny = round2(materialTotalCny + laborAndWeldingCny);
  const wh = Math.max(1, stats.energyKwh * 1000);

  return {
    items,
    materialTotalCny,
    laborAndWeldingCny,
    grandTotalCny,
    costPerWhCny: round2(grandTotalCny / wh),
    totalWeightKg,
    weldPointsCount,
  };
}

function triggerDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportBomCsv(bom: BomSummary, label: string) {
  const header = ['类别', '名称', '规格', '数量', '单位', '单价(元)', '小计(元)', '重量(kg)'].join(',');
  const rows = bom.items.map((it) =>
    [it.category, it.name, `"${it.spec}"`, it.qty, it.unit, it.unitPriceCny, it.subtotalCny, it.weightKg].join(','),
  );
  rows.push(['汇总', '物料小计', '', '', '', '', bom.materialTotalCny, bom.totalWeightKg].join(','));
  rows.push(['汇总', '点焊/组装/气密工费', `"${bom.weldPointsCount} 个焊点"`, 1, '套', '', bom.laborAndWeldingCny, ''].join(','));
  rows.push(['汇总', '预估出厂总成本', `"约 ¥${bom.costPerWhCny}/Wh"`, '', '', '', bom.grandTotalCny, bom.totalWeightKg].join(','));
  // Add UTF-8 BOM so Microsoft Excel opens Chinese cleanly
  triggerDownload(`OpenPack_BOM_${label}.csv`, `\uFEFF${[header, ...rows].join('\n')}`, 'text/csv;charset=utf-8');
}

export function exportProjectJson(snapshot: PackSnapshot, stats: PackStats, bom: BomSummary, label: string) {
  const payload = {
    schema: 'openpack-3d-v2',
    exportedAt: new Date().toISOString(),
    summary: stats,
    bomTotalCny: bom.grandTotalCny,
    snapshot,
  };
  triggerDownload(
    `OpenPack_方案_${label}.json`,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8',
  );
}

/**
 * Generates a real ASCII AutoCAD R12 DXF drawing containing CELLS, ENCLOSURE,
 * and BUSBAR layers in true millimeter units for laser-cutting / CAM review.
 */
export function exportLayoutDxf(
  cells: CellInstance[],
  spec: CellSpec,
  enclosure: EnclosureDims,
  label: string,
) {
  const lines: string[] = ['0', 'SECTION', '2', 'ENTITIES'];
  const addRect = (layer: string, x1: number, y1: number, x2: number, y2: number) => {
    const pts = [
      [x1, y1, x2, y1],
      [x2, y1, x2, y2],
      [x2, y2, x1, y2],
      [x1, y2, x1, y1],
    ];
    for (const [ax, ay, bx, by] of pts) {
      lines.push('0', 'LINE', '8', layer, '10', ax.toFixed(2), '20', ay.toFixed(2), '11', bx.toFixed(2), '21', by.toFixed(2));
    }
  };

  // Outer & Inner enclosure boundaries
  const hw = enclosure.innerW / 2;
  const hd = enclosure.innerD / 2;
  addRect('ENCLOSURE_INNER', -hw, -hd, hw, hd);
  addRect('ENCLOSURE_OUTER', -(hw + enclosure.wallT), -(hd + enclosure.wallT), hw + enclosure.wallT, hd + enclosure.wallT);

  // Cell circles
  const r = spec.diameterMm / 2;
  for (const c of cells) {
    lines.push('0', 'CIRCLE', '8', 'CELLS', '10', c.x.toFixed(2), '20', (-c.z).toFixed(2), '40', r.toFixed(2));
    // Polarity cross marker
    lines.push('0', 'LINE', '8', c.polarity === 'pos_up' ? 'POL_POS' : 'POL_NEG', '10', (c.x - 4).toFixed(2), '20', (-c.z).toFixed(2), '11', (c.x + 4).toFixed(2), '21', (-c.z).toFixed(2));
    if (c.polarity === 'pos_up') {
      lines.push('0', 'LINE', '8', 'POL_POS', '10', c.x.toFixed(2), '20', (-c.z - 4).toFixed(2), '11', c.x.toFixed(2), '21', (-c.z + 4).toFixed(2));
    }
  }

  // Busbar centerline routing
  const segs = computeBusbarSegments(cells, spec);
  for (const s of segs) {
    const layer = s.layer === 'top' ? 'BUSBAR_TOP' : 'BUSBAR_BOTTOM';
    for (let i = 0; i < s.points.length - 1; i++) {
      lines.push(
        '0', 'LINE', '8', layer,
        '10', s.points[i].x.toFixed(2), '20', (-s.points[i].z).toFixed(2),
        '11', s.points[i + 1].x.toFixed(2), '21', (-s.points[i + 1].z).toFixed(2),
      );
    }
  }

  lines.push('0', 'ENDSEC', '0', 'EOF');
  triggerDownload(`OpenPack_排布图_${label}.dxf`, lines.join('\n'), 'application/dxf');
}

/**
 * Generates a crisp printable SOP polarity & welding diagram (SVG) for assembly stations.
 */
export function exportSopSvg(
  cells: CellInstance[],
  spec: CellSpec,
  enclosure: EnclosureDims,
  stats: PackStats,
  label: string,
) {
  const pad = 44;
  const vbW = enclosure.innerW + pad * 2;
  const vbH = enclosure.innerD + pad * 2 + 54;
  const cx0 = vbW / 2;
  const cy0 = (enclosure.innerD + pad * 2) / 2 + 24;
  const segs = computeBusbarSegments(cells, spec);
  const r = spec.diameterMm / 2;

  const topBars = segs
    .filter((s) => s.layer === 'top' && s.points.length >= 2)
    .map((s) => {
      const d = s.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${(cx0 + p.x).toFixed(1)} ${(cy0 + p.z).toFixed(1)}`).join(' ');
      return `<path d="${d}" fill="none" stroke="${s.kind === 'terminal_pos' ? '#c93a32' : s.kind === 'terminal_neg' ? '#255a8a' : '#c97b4c'}" stroke-width="${(spec.diameterMm * 0.48).toFixed(1)}" stroke-linecap="round" opacity="0.45"/>`;
    })
    .join('\n');

  const cellSvg = cells
    .map((c, idx) => {
      const px = cx0 + c.x;
      const py = cy0 + c.z;
      const fill = getSeriesColor(c.seriesGroup);
      const pol = c.polarity === 'pos_up' ? '+' : '−';
      return `<g>
        <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${r.toFixed(1)}" fill="${fill}" fill-opacity="0.22" stroke="${fill}" stroke-width="1.5"/>
        <text x="${px.toFixed(1)}" y="${(py - 2).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="bold" fill="${c.polarity === 'pos_up' ? '#b42318' : '#1d4ed8'}">${pol}</text>
        <text x="${px.toFixed(1)}" y="${(py + 9).toFixed(1)}" text-anchor="middle" font-size="7" fill="#334155">S${c.seriesGroup}-${idx + 1}</text>
      </g>`;
    })
    .join('\n');

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vbW} ${vbH}" width="${Math.max(800, vbW * 1.6)}" height="${Math.max(600, vbH * 1.6)}" style="background:#fff;font-family:sans-serif">
  <text x="${pad}" y="26" font-size="16" font-weight="bold" fill="#0f172a">OpenPack SOP 摆芯极性与顶面汇流图 — ${label}</text>
  <text x="${pad}" y="44" font-size="11" fill="#475569">${stats.cellCount} 支 ${spec.name} · ${stats.nominalVoltage}V · ${stats.capacityAh}Ah · 内腔 ${Math.round(enclosure.innerW)}×${Math.round(enclosure.innerD)}×${Math.round(enclosure.innerH)} mm（俯视顶面）</text>
  <rect x="${cx0 - enclosure.innerW / 2}" y="${cy0 - enclosure.innerD / 2}" width="${enclosure.innerW}" height="${enclosure.innerD}" rx="8" fill="#f8fafc" stroke="#334155" stroke-width="2" stroke-dasharray="6,3"/>
  ${topBars}
  ${cellSvg}
</svg>`;

  triggerDownload(`OpenPack_SOP摆芯图_${label}.svg`, svg, 'image/svg+xml;charset=utf-8');
}
