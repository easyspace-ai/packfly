import type {
  BmsConfig,
  EnclosureComponentInstance,
  LabelInfo,
  PackStats,
  WrapConfig,
} from '../types/pack';
import { COMPONENT_SPECS } from './enclosureComponents';

/**
 * 合规红线检查框架。
 *
 * 口径声明（重要）：本模块做的是「可核对的工程红线 + 标识完整性」筛查，
 * 不是标准符合性判定。涉及 GB 43854（电动自行车用锂离子蓄电池安全技术规范）、
 * GB 44240 等标准的条文细节不在此编造；每项 basis 标注依据口径，
 * 正式出厂/送检前须以现行标准原文与检测机构要求逐项校准。
 * 场景电压档位等为行业惯例口径，同样待核对。
 */

export interface ComplianceCheckItem {
  id: string;
  title: string;
  detail: string;
  status: 'pass' | 'warn' | 'fail';
  /** 依据口径说明（框架/惯例/已有工程检查聚合） */
  basis: string;
  /** 整改建议 */
  advice: string;
  cellIds?: string[];
  componentIds?: string[];
}

/** 已有 DFM 检查的最小形状（聚合呈现，不重复计算） */
export interface DfmItemLike {
  id: string;
  title: string;
  status: 'pass' | 'warn' | 'fail';
  cellIds?: string[];
  componentIds?: string[];
}

export interface ComplianceInput {
  components: EnclosureComponentInstance[];
  stats: Pick<PackStats, 'seriesCount' | 'nominalVoltage' | 'capacityAh' | 'energyKwh'>;
  bms?: BmsConfig;
  wrap?: WrapConfig;
  labelInfo?: LabelInfo;
  /** 用途场景（两轮车/储能/叉车…）；缺省跳过场景匹配 */
  useCase?: string;
  /** 已有 DFM 检查结果，用于合规视图聚合（采样/膨胀/温升/开孔） */
  dfmItems?: DfmItemLike[];
}

const STD_NOTE = '以现行标准原文为准，送检前逐项校准';

/** 占位唯一编码：OP-日期-序号占位，出厂前须替换为正式一车一池一码编码 */
export function generateLabelCode(date = new Date(), seq = 1): string {
  const d = date.toISOString().slice(0, 10).replace(/-/g, '');
  return `OP-${d}-${String(seq).padStart(4, '0')}`;
}

export function isPlaceholderCode(code: string): boolean {
  return /^OP-\d{8}-\d{4}$/.test(code.trim());
}

/** 场景常见电压档位（行业惯例口径，待按现行标准/车型核对） */
const SCENARIO_VOLTAGE_TIERS: Record<string, number[]> = {
  两轮车: [48, 60, 72],
  三轮车: [48, 60, 72],
  低速四轮: [48, 60, 72],
  叉车: [24, 36, 48, 80],
  储能: [12, 24, 48, 51.2],
  房车: [12, 24, 48],
  观光车: [48, 60, 72],
  船舶: [12, 24, 48],
  基站: [48],
  路灯: [12, 24],
};

function worstStatus(items: DfmItemLike[]): 'pass' | 'warn' | 'fail' {
  if (items.some((i) => i.status === 'fail')) return 'fail';
  if (items.some((i) => i.status === 'warn')) return 'warn';
  return 'pass';
}

export function runComplianceChecks(input: ComplianceInput): ComplianceCheckItem[] {
  const { components, stats, bms, wrap, labelInfo, useCase } = input;
  const items: ComplianceCheckItem[] = [];
  const labels = components.filter((c) => c.type === 'label');
  const code = labelInfo?.code?.trim() ?? '';
  const manufacturer = labelInfo?.manufacturer?.trim() ?? '';
  const date = labelInfo?.productionDate?.trim() ?? '';

  // 1. 标识完整性：贴标存在 + 型号/规格/日期/厂家/唯一编码
  if (labels.length === 0) {
    items.push({
      id: 'compliance_label',
      title: '标识贴标完整性',
      detail: '未放置参数贴标：整包无型号/规格/生产日期/唯一编码标识，出厂追溯与一车一池一码无载体。',
      status: 'fail',
      basis: `标识追溯框架口径（一车一池一码编码预留）；标识内容与位置要求${STD_NOTE}。`,
      advice: '在组件库添加「参数贴标」到顶盖或侧面，并在属性里录入唯一编码与厂家。',
    });
  } else {
    const missing: string[] = [];
    if (!code) missing.push('唯一编码未录入');
    if (!manufacturer) missing.push('生产厂家未录入');
    const placeholder = code !== '' && isPlaceholderCode(code);
    items.push({
      id: 'compliance_label',
      title: '标识贴标完整性',
      detail:
        missing.length > 0
          ? `已放置 ${labels.length} 张参数贴标（型号 ${stats.seriesCount}S / ${stats.nominalVoltage.toFixed(0)}V · ${stats.capacityAh.toFixed(0)}Ah 自动填充，生产日期${date ? ` ${date}` : '取当天'}），但${missing.join('、')}。`
          : placeholder
            ? `贴标字段齐全，但唯一编码 ${code} 为系统占位码，出厂前须替换为正式一车一池一码编码并与整包绑定。`
            : `贴标字段齐全：唯一编码 ${code} · 厂家 ${manufacturer} · 生产日期 ${date || '当天'}，型号/规格自动填充。`,
      status: missing.length > 0 || placeholder ? 'warn' : 'pass',
      basis: `标识追溯框架口径（一车一池一码编码预留）；标识内容与位置要求${STD_NOTE}。`,
      advice:
        missing.length > 0
          ? '选中贴标，在属性里补齐唯一编码与厂家（可先生成占位码，录入正式编码后替换）。'
          : placeholder
            ? '出厂前把占位码替换为正式编码，扫码核对与整包一致。'
            : '出厂前扫码核对编码与整包、随附文件一致。',
      componentIds: labels.map((c) => c.id),
    });
  }

  // 2. 唯一编码格式（可判定项）
  if (code) {
    const badFormat = code.length < 6 || /[^A-Za-z0-9\-_]/.test(code);
    items.push({
      id: 'compliance_label_code',
      title: '唯一编码格式',
      detail: badFormat
        ? `唯一编码「${code}」长度或字符集异常（建议 ≥6 位字母/数字/连字符），扫码与系统录入易出错。`
        : `唯一编码「${code}」格式可判定为正常${isPlaceholderCode(code) ? '（占位码口径）' : ''}。`,
      status: badFormat ? 'warn' : 'pass',
      basis: '编码可读性工程口径；正式编码规则以一车一池一码现行要求为准。',
      advice: badFormat ? '改用 ≥6 位字母/数字/连字符编码，避免空格与特殊符号。' : '保持编码唯一，一包一码不重用。',
      componentIds: labels.map((c) => c.id),
    });
  }

  // 3. 场景电压/容量匹配红线（行业惯例口径）
  if (useCase) {
    const tiers = SCENARIO_VOLTAGE_TIERS[useCase];
    const v = stats.nominalVoltage;
    const nearest = tiers?.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
    const voltageOff = nearest !== undefined && Math.abs(v - nearest) / nearest > 0.12;
    const capacityAnomaly =
      (useCase === '两轮车' && (stats.capacityAh > 65 || stats.energyKwh > 4.5)) ||
      (useCase === '路灯' && stats.energyKwh > 2);
    items.push({
      id: 'compliance_scenario',
      title: `场景匹配红线（${useCase}）`,
      detail: voltageOff
        ? `方案标称 ${v.toFixed(1)}V 与${useCase}常见电压档位（${tiers!.join('/')}V）偏差较大，最接近 ${nearest}V 档，控制器/充电器匹配与法规档位需复核。`
        : capacityAnomaly
          ? `电压档位匹配（${v.toFixed(1)}V），但容量 ${stats.capacityAh.toFixed(0)}Ah / ${stats.energyKwh.toFixed(2)}kWh 对${useCase}明显偏大，整车重量与安装空间需复核。`
          : tiers
            ? `标称 ${v.toFixed(1)}V 落在${useCase}常见档位（${tiers.join('/')}V）附近，容量 ${stats.capacityAh.toFixed(0)}Ah 未见明显异常。`
            : `场景「${useCase}」无内置电压档位口径，标称 ${v.toFixed(1)}V / ${stats.capacityAh.toFixed(0)}Ah 需人工核对整车匹配。`,
      status: voltageOff || capacityAnomaly ? 'warn' : 'pass',
      basis: `行业惯例口径（常见电压档位），待按车型与现行标准核对；电动自行车相关要求见 GB 43854 等，${STD_NOTE}。`,
      advice: voltageOff
        ? '与客户确认整车电压档位与充电器规格，必要时调整串数到常用档位。'
        : '报价前与客户确认整车电压档位、充电器与安装空间。',
    });
  } else {
    items.push({
      id: 'compliance_scenario',
      title: '场景匹配红线',
      detail: '未设置用途场景（也未关联带场景的询盘），场景电压档位匹配未检查。',
      status: 'warn',
      basis: `行业惯例口径，待核对；${STD_NOTE}。`,
      advice: '在电池箱属性里选择用途场景，或从询盘生成方案以自动带入场景。',
    });
  }

  // 4. BMS 存在性 + 采样/保护聚合
  const samplingItems = (input.dfmItems ?? []).filter((i) =>
    ['sampling_order', 'bms_model_match'].includes(i.id),
  );
  if (!bms) {
    items.push({
      id: 'compliance_bms',
      title: '采样与保护（BMS）',
      detail: '方案未配置 BMS：无过充/过放/过流/温度保护与采样均衡，不得出厂。',
      status: 'fail',
      basis: `保护功能框架口径；保护阈值与试验要求${STD_NOTE}。`,
      advice: '在汇流排页签从 BMS 型号库选型，或录入手动 BMS 参数并核对采样线序。',
    });
  } else {
    const agg = worstStatus(samplingItems);
    const noProbe = (bms.tempProbes ?? 0) <= 0;
    items.push({
      id: 'compliance_bms',
      title: '采样与保护（BMS）',
      detail:
        agg === 'fail'
          ? `BMS 已配置（${bms.series}S / ${bms.currentA}A），但采样线序或型号匹配存在阻断项（见电气安全分组），保护功能不可靠。`
          : noProbe
            ? `BMS 已配置（${bms.series}S / ${bms.currentA}A），采样/型号校验${samplingItems.length ? '通过' : '未聚合'}，但温度探头数为 0，无温度保护采样。`
            : `BMS 已配置（${bms.series}S / ${bms.currentA}A，温度探头 ${bms.tempProbes} 路），采样线序与型号匹配校验${samplingItems.length ? '已聚合通过' : '见电气安全分组'}。`,
      status: agg === 'fail' ? 'fail' : agg === 'warn' || noProbe ? 'warn' : 'pass',
      basis: `聚合已有采样线序/BMS 型号匹配检查，不重复计算；保护阈值${STD_NOTE}。`,
      advice:
        agg === 'fail'
          ? '先整改电气安全分组的采样/型号阻断项，再导出交付。'
          : noProbe
            ? '配置至少 1–2 路 NTC 温度探头并贴近电芯布置。'
            : '插 BMS 前逐 pin 复测采样电压递增，核对温度探头读数。',
    });
  }

  // 5. 绝缘/包覆层设置
  const epoxy = wrap?.epoxyMm ?? 0;
  const foam = wrap?.foamMm ?? 0;
  const film = wrap?.filmMm ?? 0;
  items.push({
    id: 'compliance_insulation',
    title: '绝缘与包覆层',
    detail:
      !wrap || epoxy <= 0
        ? '未设置环氧绝缘板（epoxyMm=0 或未配置）：电芯与箱体/盖板间绝缘隔离缺失。'
        : foam <= 0 || film <= 0
          ? `环氧板 ${epoxy}mm 已设置，但${foam <= 0 ? '泡棉层为 0' : ''}${foam <= 0 && film <= 0 ? '、' : ''}${film <= 0 ? '外膜为 0' : ''}，缓冲/防潮包覆不完整。`
          : `包覆三层已设置：环氧板 ${epoxy}mm · 泡棉 ${foam}mm · 外膜 ${film}mm。`,
    status: !wrap || epoxy <= 0 ? 'fail' : foam <= 0 || film <= 0 ? 'warn' : 'pass',
    basis: `绝缘隔离工程口径；绝缘耐压/爬电距离等试验要求${STD_NOTE}。`,
    advice:
      !wrap || epoxy <= 0
        ? '在包覆参数里设置环氧绝缘板厚度，并核对盖板侧绝缘。'
        : '核对包覆层与内腔余量、膨胀余量一并复核。',
  });

  // 6. 结构安全余量聚合（膨胀/温升/开孔距边）
  const structItems = (input.dfmItems ?? []).filter((i) =>
    ['swelling_clearance', 'busbar_thermal', 'enclosure_cutouts'].includes(i.id),
  );
  if (structItems.length > 0) {
    const agg = worstStatus(structItems);
    const bad = structItems.filter((i) => i.status !== 'pass');
    items.push({
      id: 'compliance_structure_margin',
      title: '结构安全余量汇总',
      detail:
        bad.length > 0
          ? `聚合膨胀余量/汇流排温升/开孔校验：${bad.map((i) => `「${i.title}」${i.status === 'fail' ? '阻断' : '警告'}`).join('、')}，详见对应分组。`
          : '聚合膨胀余量/汇流排温升/开孔校验均通过（口径见各检查项说明）。',
      status: agg,
      basis: '聚合已有工程检查，不重复计算；各口径为筛查估算，不替代型式试验。',
      advice: bad.length > 0 ? '先整改对应分组的阻断/警告项，再导出交付。' : '保持余量口径，样品阶段实测温升与膨胀复核。',
      cellIds: [...new Set(bad.flatMap((i) => i.cellIds ?? []))],
      componentIds: [...new Set(bad.flatMap((i) => i.componentIds ?? []))],
    });
  }

  // 7. 充电口/放电口防呆（可判定项）
  const portTypes = ['charge_port', 'anderson', 'hv_connector'] as const;
  const ports = components.filter((c) =>
    (portTypes as readonly string[]).includes(c.type),
  );
  const dupGroups = new Map<string, EnclosureComponentInstance[]>();
  for (const p of ports) {
    const key = `${p.surfaceId ?? p.face}:${p.type}`;
    dupGroups.set(key, [...(dupGroups.get(key) ?? []), p]);
  }
  const dups = [...dupGroups.values()].filter((g) => g.length > 1);
  const unmarked = ports.filter(
    (p) =>
      p.type !== 'hv_connector' &&
      !labels.some((l) => (l.surfaceId ?? l.face) === (p.surfaceId ?? p.face)),
  );
  items.push({
    id: 'compliance_port_foolproof',
    title: '充电/放电接口防呆',
    detail:
      ports.length === 0
        ? '未放置充电口/放电连接器：整包无对外充放电接口定义。'
        : dups.length > 0
          ? `同面同型接口重复：${dups.map((g) => `${COMPONENT_SPECS[g[0].type].name} ×${g.length}`).join('、')}，充放电误插风险高。`
          : unmarked.length > 0
            ? `${unmarked.map((p) => COMPONENT_SPECS[p.type].name).join('、')} 所在面无标识贴标，极性/用途标识缺失，误接风险需整改。`
            : `对外接口 ${ports.length} 个，无同面同型重复，接口面有标识贴标（120A 连接器自带 +/- 标识）。`,
    status: ports.length === 0 || dups.length > 0 ? 'fail' : unmarked.length > 0 ? 'warn' : 'pass',
    basis: '接口防误插工程口径（同面同型重复、标识缺失为可判定项）；接口型式要求以现行标准与整车接口定义为准。',
    advice:
      ports.length === 0
        ? '添加充电口与放电连接器，并区分型式/位置。'
        : dups.length > 0
          ? '充放电口改用不同型式或分面布置，并加极性标识。'
          : unmarked.length > 0
            ? '在接口所在面补参数/极性标识贴标。'
            : '出厂前核对接口极性与充电器插头匹配。',
    componentIds: [...dups.flat(), ...unmarked].map((c) => c.id),
  });

  return items;
}

/** 合规阻断项（导出强提示/留痕用） */
export function complianceBlockers(items: ComplianceCheckItem[]): ComplianceCheckItem[] {
  return items.filter((i) => i.status === 'fail');
}

const STATUS_LABEL = { pass: '通过', warn: '警告', fail: '阻断' } as const;

/** 车间交付包合规清单文本 */
export function complianceListText(
  items: ComplianceCheckItem[],
  header: { label: string; labelInfo?: LabelInfo },
): string {
  const lines: string[] = [
    `OpenPack 合规红线清单 · ${header.label}`,
    `生成 ${new Date().toISOString().slice(0, 10)} · 唯一编码 ${header.labelInfo?.code?.trim() || '（未录入）'} · 厂家 ${header.labelInfo?.manufacturer?.trim() || '（未录入）'} · 生产日期 ${header.labelInfo?.productionDate?.trim() || '（当天）'}`,
    '口径：本清单为工程红线筛查框架，不构成标准符合性判定；涉及 GB 43854 / GB 44240 等标准条文，以现行标准原文与检测机构要求逐项校准。',
    '',
  ];
  for (const it of items) {
    lines.push(`[${STATUS_LABEL[it.status]}] ${it.title}`);
    lines.push(`  ${it.detail}`);
    lines.push(`  依据：${it.basis}`);
    lines.push(`  整改：${it.advice}`);
  }
  const blockers = complianceBlockers(items);
  lines.push('');
  lines.push(
    blockers.length > 0
      ? `⚠ 导出时存在 ${blockers.length} 项合规阻断未整改（${blockers.map((b) => b.title).join('、')}），经确认继续导出，留痕于此。`
      : '导出时无合规阻断项。',
  );
  return lines.join('\n') + '\n';
}
