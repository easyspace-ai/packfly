import type {
  CellInstance,
  CellSpec,
  EnclosureComponentInstance,
  EnclosureComponentType,
  PackSnapshot,
  PackStats,
  ParsedRequirement,
  Polarity,
} from '../types/pack';
import { generateLabelCode } from './compliance';
import {
  CELL_SPECS,
  computePackStats,
  getCellFootprintMm,
  getLayerStepMm,
  getPitch,
  round2,
} from './packMath';
import { FEATURE_COMPONENT } from './inquiryParse';
import { COMPONENT_SPECS } from './enclosureComponents';
import { bmsConfigForModel, bmsModelTitle, recommendBms } from '../data/bmsLibrary';

/**
 * 询盘一键生成方案（纯函数）：结构化需求 -> 选电芯/定串并/排布/箱体/预置组件。
 *
 * 选型口径：全电芯库打分——形态/品牌/型号线索/化学体系硬过滤优先，
 * 电压误差、容量富余、电芯支数、箱体面积、是否装进客户尺寸约束综合排序。
 * 排布口径：物理网格（cols×rows×layers）与串并解耦，串组按蛇形顺序连续编号，
 * 保证汇流排/采样逻辑与手动排布一致。约束装不下时明确报差多少，不静默失败。
 */

export interface PlanCandidate {
  spec: CellSpec;
  series: number;
  parallel: number;
  layers: number;
  cols: number;
  rows: number;
  cellCount: number;
  nominalVoltage: number;
  capacityAh: number;
  energyKwh: number;
  outerDims: { w: number; d: number; h: number };
  fitsConstraint: boolean;
  overflowMm: { w: number; d: number; h: number };
  score: number;
  reason: string;
}

export interface PlanResult {
  snapshot: PackSnapshot;
  candidate: PlanCandidate;
  alternatives: PlanCandidate[];
  stats: PackStats;
  warnings: string[];
  /** 约束核对逐项说明（装得下/差多少） */
  constraintReport: string[];
  summary: string;
}

const MARGIN_XY = 32; // 兼顾前面板组件内部深度（船型开关 26mm）
const MARGIN_TOP = 34;
const WALL_T = 3;
const LID_ALLOWANCE = 14;

function chemistryOf(spec: CellSpec): 'lfp' | 'nmc' {
  return /lfp|磷酸|铁锂/i.test(spec.chemistry) ? 'lfp' : 'nmc';
}

function brandMatches(spec: CellSpec, brand: string): boolean {
  const hay = `${spec.name} ${spec.oemSleeveLabel}`;
  const aliases: Record<string, string[]> = {
    宁德时代: ['宁德', 'CATL'],
    宁德: ['宁德', 'CATL'],
    亿纬: ['亿纬', 'EVE'],
    中创新航: ['中创', 'CALB'],
    中创: ['中创', 'CALB'],
    鹏辉: ['鹏辉'],
    力神: ['力神', 'LISHEN'],
    比亚迪: ['比亚迪', '刀片'],
  };
  return (aliases[brand] ?? [brand]).some((a) => hay.toLowerCase().includes(a.toLowerCase()));
}

/** 目标电压/串数 -> 该电芯串数（客户给了串数优先；电压按标称就近，常见平台电压对齐） */
export function seriesForSpec(req: ParsedRequirement, spec: CellSpec): number {
  if (req.series && req.series >= 1) return Math.round(req.series);
  const v = req.voltageV ?? 48;
  return Math.max(1, Math.round(v / spec.nominalVoltage));
}

export function parallelForSpec(req: ParsedRequirement, spec: CellSpec, series: number): number {
  let targetAh = req.capacityAh;
  if (targetAh === undefined && req.energyWh) {
    targetAh = req.energyWh / (series * spec.nominalVoltage);
  }
  if (targetAh === undefined) targetAh = 50;
  return Math.max(1, Math.ceil(targetAh / spec.capacityAh - 1e-6));
}

interface LayoutOption {
  cols: number;
  rows: number;
  layers: number;
  innerW: number;
  innerD: number;
  innerH: number;
  outer: { w: number; d: number; h: number };
}

/** 为 S×P 总支数枚举物理网格（cols×rows×layers >= 总支数，尽量满格） */
function layoutOptions(spec: CellSpec, total: number): LayoutOption[] {
  const gap = spec.defaultGapMm;
  const { pitchX, pitchZ } = getPitch(spec, gap, 'rect');
  const fp = getCellFootprintMm(spec);
  const out: LayoutOption[] = [];
  for (let layers = 1; layers <= 3; layers++) {
    const perLayer = Math.ceil(total / layers);
    for (let cols = 1; cols <= perLayer; cols++) {
      const rows = Math.ceil(perLayer / cols);
      if (cols * rows * layers < total) continue;
      // 空位太多不考虑（浪费箱体）
      if (cols * rows * layers - total > Math.max(2, total * 0.12)) continue;
      const innerW = Math.ceil((cols - 1) * pitchX + fp.w + MARGIN_XY * 2);
      const innerD = Math.ceil((rows - 1) * pitchZ + fp.d + MARGIN_XY * 2);
      const innerH = Math.ceil(spec.heightMm + (layers - 1) * getLayerStepMm(spec) + MARGIN_TOP);
      out.push({
        cols,
        rows,
        layers,
        innerW,
        innerD,
        innerH,
        outer: { w: innerW + WALL_T * 2, d: innerD + WALL_T * 2, h: innerH + LID_ALLOWANCE },
      });
    }
    if (layers === 1 && total <= 24) break; // 小包单层足够
  }
  return out;
}

function overflowOf(
  outer: { w: number; d: number; h: number },
  max?: { w?: number; d?: number; h?: number },
): { w: number; d: number; h: number } {
  return {
    w: max?.w ? Math.max(0, Math.round(outer.w - max.w)) : 0,
    d: max?.d ? Math.max(0, Math.round(outer.d - max.d)) : 0,
    h: max?.h ? Math.max(0, Math.round(outer.h - max.h)) : 0,
  };
}

export function rankCandidates(req: ParsedRequirement): PlanCandidate[] {
  const targetV = req.voltageV;
  const targetAh = req.capacityAh ?? (req.energyWh && targetV ? req.energyWh / targetV : undefined);
  const candidates: PlanCandidate[] = [];

  for (const spec of Object.values(CELL_SPECS)) {
    // 硬过滤：形态/型号线索/品牌/化学体系（有线索时只留匹配的，匹配不到再放宽由调用方处理）
    if (req.cellModelHint && !spec.id.includes(req.cellModelHint) && !spec.name.includes(req.cellModelHint)) {
      // 型号线索是强偏好：不匹配直接跳过（库里有该型号时）
      if (Object.values(CELL_SPECS).some((s) => s.id.includes(req.cellModelHint!) || s.name.includes(req.cellModelHint!))) {
        continue;
      }
    }
    if (req.cellForm && spec.form !== req.cellForm) {
      if (Object.values(CELL_SPECS).some((s) => s.form === req.cellForm)) continue;
    }
    if (req.chemistry && chemistryOf(spec) !== req.chemistry) {
      if (Object.values(CELL_SPECS).some((s) => chemistryOf(s) === req.chemistry)) continue;
    }
    if (req.cellBrand && !brandMatches(spec, req.cellBrand)) {
      if (Object.values(CELL_SPECS).some((s) => brandMatches(s, req.cellBrand!))) continue;
    }

    const series = seriesForSpec(req, spec);
    const parallel = parallelForSpec(req, spec, series);
    const total = series * parallel;
    if (total > 2000) continue;
    const nominalVoltage = round2(series * spec.nominalVoltage);
    const capacityAh = round2(parallel * spec.capacityAh);
    const energyKwh = round2((nominalVoltage * capacityAh) / 1000);

    // 该电芯最优布局：先装得下，再面积小、层数少、长宽比合理
    let best: (LayoutOption & { score: number }) | null = null;
    for (const opt of layoutOptions(spec, total)) {
      const ov = overflowOf(opt.outer, req.maxDimsMm);
      const overflowTotal = ov.w + ov.d + ov.h;
      const area = opt.outer.w * opt.outer.d;
      const aspect = Math.max(opt.outer.w, opt.outer.d) / Math.max(1, Math.min(opt.outer.w, opt.outer.d));
      const score =
        overflowTotal * 100000 + area / 100 + (opt.layers - 1) * 4000 + Math.max(0, aspect - 2.2) * 3000;
      if (!best || score < best.score) best = { ...opt, score };
    }
    if (!best) continue;
    const ov = overflowOf(best.outer, req.maxDimsMm);
    const fits = ov.w + ov.d + ov.h === 0;

    const vErr = targetV ? Math.abs(nominalVoltage - targetV) / targetV : 0;
    const ahOver = targetAh ? Math.max(0, capacityAh - targetAh) / targetAh : 0;
    const cellCost = total * (spec.unitPriceCny ?? 20);
    // 场景偏好：两轮/三轮振动环境不优先软包；大容量单并软包/刀片降权（无冗余）
    let scenePenalty = 0;
    if (!req.cellForm && spec.form === 'pouch' && req.useCase && /两轮|三轮|叉车/.test(req.useCase)) {
      scenePenalty += 9000;
    }
    if (parallel === 1 && (spec.form === 'pouch' || spec.form === 'blade') && total >= 12) {
      scenePenalty += 2500;
    }
    const score =
      (fits ? 0 : 1_000_000 + (ov.w + ov.d + ov.h) * 1000) +
      vErr * 200000 +
      ahOver * 60000 +
      total * 12 +
      cellCost / 50 +
      scenePenalty +
      best.score / 100;

    const reasons: string[] = [];
    if (req.cellModelHint) reasons.push(`匹配型号线索 ${req.cellModelHint}`);
    if (req.cellBrand) reasons.push(`匹配品牌 ${req.cellBrand}`);
    if (req.cellForm) reasons.push('形态匹配');
    if (fits && req.maxDimsMm) reasons.push('装进客户尺寸约束');
    if (vErr < 0.03 && targetV) reasons.push('电压贴合');
    candidates.push({
      spec,
      series,
      parallel,
      layers: best.layers,
      cols: best.cols,
      rows: best.rows,
      cellCount: total,
      nominalVoltage,
      capacityAh,
      energyKwh,
      outerDims: best.outer,
      fitsConstraint: fits,
      overflowMm: ov,
      score,
      reason: reasons.join(' · ') || '综合成本/体积最优',
    });
  }
  return candidates.sort((a, b) => a.score - b.score);
}

/** 物理网格排布：蛇形顺序编号，串组连续（每 parallel 支一组） */
export function generatePlanCells(cand: PlanCandidate): CellInstance[] {
  const { spec, series, parallel, cols, rows, layers } = cand;
  const gap = spec.defaultGapMm;
  const { pitchX, pitchZ } = getPitch(spec, gap, 'rect');
  const total = series * parallel;
  const cells: CellInstance[] = [];
  let idx = 0;
  for (let l = 0; l < layers && idx < total; l++) {
    for (let r = 0; r < rows && idx < total; r++) {
      const colOrder = r % 2 === 0 ? [...Array(cols).keys()] : [...Array(cols).keys()].reverse();
      for (const c of colOrder) {
        if (idx >= total) break;
        const group = Math.floor(idx / parallel) + 1;
        const polarity: Polarity = group % 2 === 1 ? 'pos_up' : 'neg_up';
        cells.push({
          id: `cell_${idx + 1}_${l}_${group}_${(idx % parallel) + 1}`,
          x: round2((c - (cols - 1) / 2) * pitchX),
          z: round2((r - (rows - 1) / 2) * pitchZ),
          layerIndex: l,
          seriesGroup: group,
          polarity,
        });
        idx++;
      }
    }
  }
  return cells;
}

/** 按特殊要求预置组件（位置按箱宽均布，面片由 App 归一化补齐） */
export function presetComponents(
  req: ParsedRequirement,
  outerW: number,
  outerD: number,
): EnclosureComponentInstance[] {
  // 默认只预置显示屏+开关，其余按客户特殊要求加，避免前面板拥挤重叠
  const wanted = new Set<EnclosureComponentType>(['soc_display', 'power_switch']);
  for (const f of req.features) {
    const t = FEATURE_COMPONENT[f];
    if (t) wanted.add(t as EnclosureComponentType);
    if (f === 'waterproof') wanted.add('waterproof_gland');
  }
  if (req.features.includes('handle') || (req.useCase && /两轮|三轮|房车/.test(req.useCase))) {
    wanted.add('handle');
  }
  wanted.add('label');

  const frontTypes: EnclosureComponentType[] = [
    'soc_display',
    'voltmeter',
    'power_switch',
    'estop_switch',
    'anderson',
    'hv_connector',
    'charge_port',
    'waterproof_gland',
  ].filter((t) => wanted.has(t as EnclosureComponentType)) as EnclosureComponentType[];
  const comps: EnclosureComponentInstance[] = [];
  const usable = Math.max(120, outerW - 24);
  const totalFrontW = frontTypes.reduce((s, t) => s + COMPONENT_SPECS[t].widthMm + 16, -16);
  const twoRows = totalFrontW > usable && frontTypes.length > 2;
  const rows: EnclosureComponentType[][] = twoRows
    ? [frontTypes.filter((_, j) => j % 2 === 0), frontTypes.filter((_, j) => j % 2 === 1)]
    : [frontTypes];
  rows.forEach((rowItems, row) => {
    const rowW = rowItems.reduce((s, t) => s + COMPONENT_SPECS[t].widthMm + 16, -16);
    let cursor = -rowW / 2;
    for (const type of rowItems) {
      const w = COMPONENT_SPECS[type].widthMm;
      const u = Math.round(
        Math.max(-outerW / 2 + w / 2 + 8, Math.min(outerW / 2 - w / 2 - 8, cursor + w / 2)),
      );
      cursor += w + 16;
      comps.push({
        id: `comp_inq_${type}`,
        type,
        face: 'front',
        u,
        v: twoRows ? (row === 0 ? 42 : -42) : 10,
        rotDeg: 0,
        autoCutout: true,
      });
    }
  });
  if (wanted.has('handle')) {
    // 提手占面 160mm 宽：箱宽足够才双提手，否则单提手居中，避免重叠/越界
    const handleUs = outerW >= 400 ? [-Math.round(outerW / 4), Math.round(outerW / 4)] : [0];
    handleUs.forEach((u, i) => {
      comps.push({
        id: `comp_inq_handle_${i}`,
        type: 'handle',
        face: 'top',
        u,
        v: Math.round(outerD / 5),
        rotDeg: 0,
        variantId: '3505-160-silver',
        autoCutout: true,
      });
    });
  }
  if (wanted.has('breather')) {
    comps.push({
      id: 'comp_inq_breather',
      type: 'breather',
      face: 'top',
      u: Math.round(outerW / 2 - 60),
      v: Math.round(outerD / 2 - 50),
      rotDeg: 0,
      autoCutout: true,
    });
  }
  comps.push({
    id: 'comp_inq_label',
    type: 'label',
    face: 'top',
    u: 0,
    v: -Math.round(outerD / 4),
    rotDeg: 0,
    autoCutout: false,
  });
  return comps;
}

export function generatePlan(
  req: ParsedRequirement,
  opts?: { customerName?: string; inquiryId?: string; version?: number; base?: PackSnapshot },
): PlanResult {
  const warnings: string[] = [];
  if (!req.voltageV && !req.series) warnings.push('需求未给电压/串数，已按 48V 平台估算，请修正后重新生成');
  if (!req.capacityAh && !req.energyWh) warnings.push('需求未给容量/电量，已按 50Ah 估算，请修正后重新生成');
  if (req.irregularNote) {
    warnings.push(`客户提到异形需求「${req.irregularNote}」：本方案先按矩形仓生成，进设计页后用箱体拖拽/轮廓编辑器改形`);
  }

  const ranked = rankCandidates(req);
  if (ranked.length === 0) {
    throw new Error('电芯库无匹配型号，请放宽形态/品牌/型号线索后重试');
  }
  const cand = ranked[0];
  const cells = generatePlanCells(cand);
  const gap = cand.spec.defaultGapMm;
  const { pitchX, pitchZ } = getPitch(cand.spec, gap, 'rect');
  const fp = getCellFootprintMm(cand.spec);
  const innerW = Math.ceil((cand.cols - 1) * pitchX + fp.w + MARGIN_XY * 2);
  const innerD = Math.ceil((cand.rows - 1) * pitchZ + fp.d + MARGIN_XY * 2);
  const innerH = Math.ceil(
    cand.spec.heightMm + (cand.layers - 1) * getLayerStepMm(cand.spec) + MARGIN_TOP,
  );
  const enclosure = { innerW, innerD, innerH, wallT: WALL_T };
  const outer = { w: innerW + WALL_T * 2, d: innerD + WALL_T * 2, h: innerH + LID_ALLOWANCE };

  const constraintReport: string[] = [];
  const max = req.maxDimsMm;
  if (max && (max.w || max.d || max.h)) {
    const item = (label: string, got: number, limit?: number) => {
      if (!limit) return;
      constraintReport.push(
        got <= limit
          ? `${label} ${got}mm ≤ 约束 ${limit}mm，余量 ${limit - got}mm`
          : `${label} ${got}mm 超出约束 ${limit}mm，差 ${got - limit}mm（需放大仓体或换小电芯/加层）`,
      );
    };
    item('外宽', outer.w, max.w);
    item('外深', outer.d, max.d);
    item('外高', outer.h, max.h);
    if (!cand.fitsConstraint) {
      warnings.push(
        `当前最优方案仍超出客户尺寸约束：宽差 ${cand.overflowMm.w}mm / 深差 ${cand.overflowMm.d}mm / 高差 ${cand.overflowMm.h}mm，已按最小溢出方案生成，请与客户确认或改约束后重生成`,
      );
    }
  } else {
    constraintReport.push(`无尺寸约束，箱体外形估算 ${outer.w}×${outer.d}×${outer.h}mm（含余量）`);
  }

  const snapshot: PackSnapshot = {
    ...(opts?.base ?? ({} as PackSnapshot)),
    cellModelId: cand.spec.id,
    gridPattern: 'rect',
    gapMm: gap,
    layers: cand.layers,
    cells,
    enclosure,
    enclosureShape: 'standard',
    enclosureAutoFit: false,
    logoText: opts?.customerName ? `${opts.customerName} 定制包` : 'OpenPack 定制包',
    components: presetComponents(req, outer.w, outer.d),
    cutouts: [],
    manualLinks: [],
    outline: undefined,
    lid: undefined,
    keepOuts: [],
    bms: (() => {
      // BMS 型号推荐：蓝牙/主动均衡/通讯要求 -> 带对应功能型号（规则见 bmsLibrary）
      const needA = req.dischargeA ? Math.ceil(req.dischargeA * 1.25) : 100;
      const rec = recommendBms({ series: cand.series, currentA: needA, features: req.features });
      if (rec) {
        constraintReport.push(`BMS 选型：${bmsModelTitle(rec.model)}（${rec.reason}）`);
        return bmsConfigForModel(rec.model, cand.series);
      }
      constraintReport.push(`BMS 选型：库内无 ${cand.series}S 型号，已按手动参数生成，请人工选板`);
      return {
        series: cand.series,
        currentA: needA,
        balanceMa: req.features.includes('balance') ? 1000 : 100,
        tempProbes: 2,
      };
    })(),
    useCase: req.useCase,
    wrap: { epoxyMm: 0.5, foamMm: 2, filmMm: 0.2 },
    // 唯一编码先生成占位码，合规检查会提示出厂前替换为正式编码
    labelInfo: { code: generateLabelCode(new Date(), opts?.version ?? 1) },
    inquiryRef: opts?.inquiryId
      ? { inquiryId: opts.inquiryId, version: opts.version ?? 1, customerName: opts.customerName }
      : undefined,
  };
  const stats = computePackStats(cells, cand.spec, enclosure, 1.5);
  const bmsRec = recommendBms({ series: cand.series, currentA: req.dischargeA ? Math.ceil(req.dischargeA * 1.25) : 100, features: req.features });
  const summary = `${cand.series}S${cand.parallel}P · ${cand.spec.shortName} · ${cand.nominalVoltage}V ${cand.capacityAh}Ah · ${cand.energyKwh}kWh · 外形 ${outer.w}×${outer.d}×${outer.h}mm${bmsRec ? ` · BMS ${bmsModelTitle(bmsRec.model)}` : ''}`;
  return {
    snapshot,
    candidate: cand,
    alternatives: ranked.slice(1, 4),
    stats,
    warnings,
    constraintReport,
    summary,
  };
}
