import type { CellForm, Confidence, ParsedRequirement } from '../types/pack';

/**
 * 询盘拆单 · 确定性规则解析器（纯函数）。
 *
 * 口径：正则 + 词典，覆盖中文 PACK 询盘常见写法与单位换算
 * （V/伏、Ah/安时、kWh/度电、mm/cm、长×宽×高、串数、套数中文数字）。
 * 每项带置信标记与命中原文，解析不出不猜——留空 + warning，UI 逐项可修正。
 * LLM 接口（可选启用）返回同构 ParsedRequirement JSON，失败回退本解析器。
 */

export const FEATURE_LABELS: Record<string, string> = {
  soc_display: '电量显示屏',
  voltmeter: '电压表',
  handle: '提手',
  waterproof: '防水',
  waterproof_gland: '防水接头',
  power_switch: '电源开关',
  estop_switch: '急停开关',
  anderson: '安德森插头',
  charge_port: '充电口',
  hv_connector: '大电流连接器',
  breather: '透气阀',
  label: '铭牌贴标',
  bluetooth: '蓝牙',
  heating: '加热膜',
  comm: '通讯(CAN/485)',
  balance: '主动均衡',
};

/** 特征 key -> 预置组件类型（无映射的只作需求记录） */
export const FEATURE_COMPONENT: Record<string, string> = {
  soc_display: 'soc_display',
  voltmeter: 'voltmeter',
  handle: 'handle',
  waterproof_gland: 'waterproof_gland',
  power_switch: 'power_switch',
  estop_switch: 'estop_switch',
  anderson: 'anderson',
  charge_port: 'charge_port',
  hv_connector: 'hv_connector',
  breather: 'breather',
  label: 'label',
};

const FEATURE_PATTERNS: Array<[string, RegExp]> = [
  ['soc_display', /显示屏|电量显示|soc|库仑计/i],
  ['voltmeter', /电压表|电压显示/],
  ['handle', /提手|把手|提把|拎手/],
  ['waterproof_gland', /防水接头|格兰头|防水格兰/],
  ['waterproof', /防水|ip6[5-9]|ipx/i],
  ['estop_switch', /急停/],
  ['power_switch', /电源开关|开关|船型开关|按钮/],
  ['anderson', /安德森|anderson/i],
  ['charge_port', /充电口|航空插|充电插座|卡侬/],
  ['hv_connector', /直插|大电流连接器|储能连接器|120a连接器/i],
  ['breather', /透气阀|呼吸阀|防爆阀/],
  ['label', /铭牌|贴标|标签|logo/i],
  ['bluetooth', /蓝牙|小程序|app看/i],
  ['heating', /加热|保温/],
  ['comm', /can通讯|485|通讯协议|rs485/i],
  ['balance', /主动均衡|均衡板/],
];

const USE_CASES: Array<[string, RegExp]> = [
  ['两轮车', /两轮|电动车|电动摩托|摩托车|踏板车|电摩/],
  ['三轮车', /三轮|货三轮|篷车/],
  ['叉车', /叉车|堆高车|托盘车/],
  ['储能', /储能|家庭储能|户储|工商业储能|备电|ups/i],
  ['房车', /房车|床车|露营/],
  ['船舶', /船|游艇|渔船/],
  ['观光车', /观光车|高尔夫球车|巡逻车|摆渡车/],
  ['AGV/机器人', /agv|机器人|小车底盘/i],
  ['基站', /基站|通信电源/],
  ['路灯', /路灯|太阳能灯/],
  ['无人机', /无人机/],
  ['低速四轮', /低速四轮|老年代步|四轮电动车/],
];

const BRANDS = ['宁德时代', '宁德', '比亚迪', '亿纬', '中创新航', '中创', '鹏辉', '力神', '国轩', '欣旺达', '蜂巢', '瑞浦', '楚能'];
const MODEL_HINTS = ['18650', '21700', '26700', '32140', '33140', '4680', '4695', '60130'];

const CN_NUM: Record<string, number> = {
  一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10,
};
function cnNumber(s: string): number | undefined {
  if (/^\d+$/.test(s)) return Number(s);
  if (s === '十') return 10;
  const m = s.match(/^([一二两三四五六七八九])?十([一二两三四五六七八九])?$/);
  if (m) return (m[1] ? CN_NUM[m[1]] : 1) * 10 + (m[2] ? CN_NUM[m[2]] : 0);
  if (s.length === 1 && CN_NUM[s]) return CN_NUM[s];
  return undefined;
}

/** 全角转半角、统一乘号/空格，保留原文片段可读性 */
export function normalizeInquiryText(raw: string): string {
  return raw
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[×✕╳*＊]/g, 'x')
    .replace(/／/g, '/')
    .replace(/\s+/g, ' ')
    .trim();
}

export function emptyRequirement(): ParsedRequirement {
  return { features: [], confidence: {}, matched: {}, warnings: [] };
}

export function parseInquiryText(raw: string): ParsedRequirement {
  const text = normalizeInquiryText(raw ?? '');
  const req = emptyRequirement();
  if (!text) {
    req.warnings.push('未粘贴客户原话');
    return req;
  }
  const set = <K extends keyof ParsedRequirement>(
    key: K,
    value: ParsedRequirement[K],
    conf: Confidence,
    matched: string,
  ) => {
    req[key] = value;
    req.confidence[key as string] = conf;
    req.matched[key as string] = matched;
  };

  // ---- 串数（先于电压，避免 20S 里的数字被误读）----
  const seriesM =
    text.match(/(\d{1,3})\s*串/) || text.match(/(?<![\d.])(\d{1,3})\s*S(?![\w])/i);
  if (seriesM) set('series', Number(seriesM[1]), 'high', seriesM[0]);

  // ---- 电压 ----
  const voltM = text.match(/(\d+(?:\.\d+)?)\s*(?:V|伏)(?![a-z])/i);
  if (voltM) set('voltageV', Number(voltM[1]), 'high', voltM[0]);

  // ---- 容量 Ah（安时 / Ah / 数字+安 但排除安全/安装/安德森）----
  const ahM =
    text.match(/(\d+(?:\.\d+)?)\s*(?:Ah|AH|安时)/) ||
    text.match(/(\d+(?:\.\d+)?)\s*安(?!全|装|德|培)/);
  if (ahM) set('capacityAh', Number(ahM[1]), 'high', ahM[0]);

  // ---- 电量 Wh / kWh / 度电 ----
  const kwhM = text.match(/(\d+(?:\.\d+)?)\s*(?:kWh|千瓦时|度电|度)(?![\w])/i);
  const whM = text.match(/(\d+(?:\.\d+)?)\s*Wh(?![\w])/i);
  if (kwhM) set('energyWh', Math.round(Number(kwhM[1]) * 1000), 'high', kwhM[0]);
  else if (whM) set('energyWh', Number(whM[1]), 'high', whM[0]);

  // 电量+电压 -> 容量推导；容量+电压 -> 电量推导（中置信）
  if (req.capacityAh === undefined && req.energyWh && req.voltageV) {
    set('capacityAh', Math.round((req.energyWh / req.voltageV) * 10) / 10, 'medium', '由电量÷电压推导');
  }
  if (req.energyWh === undefined && req.capacityAh && req.voltageV) {
    set('energyWh', Math.round(req.capacityAh * req.voltageV), 'medium', '由电压×容量推导');
  }

  // ---- 放电电流（排除连接器额定语境的保守匹配：数字+A+放电/持续/最大）----
  const ampM =
    text.match(/(?:持续|最大|放电|输出|电流)[^\d]{0,6}(\d+(?:\.\d+)?)\s*A(?![h\w])/i) ||
    text.match(/(\d+(?:\.\d+)?)\s*A\s*(?:放电|持续|输出)/i);
  if (ampM) set('dischargeA', Number(ampM[1]), 'medium', ampM[0]);

  // ---- 尺寸约束 ----
  const dims = parseDims(text);
  if (dims) set('maxDimsMm', dims.dims, dims.confidence, dims.matched);

  // ---- 异形描述 ----
  const irrM = text.match(/[^，。；;]*(?:异形|L\s*形|T\s*形|U\s*形|阶梯|凸包|凸盖|缺口|轮拱|不规则|切角|斜面)[^，。；;]*/i);
  if (irrM) set('irregularNote', irrM[0].trim().slice(0, 60), 'medium', irrM[0].trim());

  // ---- 电芯形态 / 化学体系 / 品牌 / 型号线索 ----
  const formM: Array<[CellForm, RegExp]> = [
    ['cylindrical', /圆柱/],
    ['prismatic', /方块|方形|方壳|大单体|铝壳/],
    ['blade', /刀片/],
    ['pouch', /软包|铝塑膜/],
  ];
  for (const [form, re] of formM) {
    const m = text.match(re);
    if (m) {
      set('cellForm', form, 'high', m[0]);
      break;
    }
  }
  if (/磷酸铁锂|铁锂|lfp/i.test(text)) set('chemistry', 'lfp', 'high', text.match(/磷酸铁锂|铁锂|lfp/i)![0]);
  else if (/三元|nmc/i.test(text)) set('chemistry', 'nmc', 'high', text.match(/三元|nmc/i)![0]);

  for (const b of BRANDS) {
    if (text.includes(b)) {
      set('cellBrand', b, 'high', b);
      break;
    }
  }
  for (const hint of MODEL_HINTS) {
    const re = new RegExp(`(?<![\\d])${hint}(?![\\d])`);
    const m = text.match(re);
    if (m) {
      set('cellModelHint', hint, 'high', m[0]);
      if (!req.cellForm) set('cellForm', 'cylindrical', 'medium', `${hint} 为圆柱型号`);
      break;
    }
  }

  // ---- 数量（套/台/组；中文数字）----
  const qtyM =
    text.match(/(\d+|[一二两三四五六七八九十]{1,3})\s*(?:套|台|组电池|组)(?![\w])/) ||
    text.match(/(?:先|首批|试产|做|来|订|要)\s*(\d+|[一二两三四五六七八九十]{1,3})\s*(?:套|台|个)/);
  if (qtyM) {
    const q = cnNumber(qtyM[1]);
    if (q !== undefined && q > 0 && q <= 100000) set('quantity', q, 'medium', qtyM[0]);
  }

  // ---- 用途场景 ----
  for (const [label, re] of USE_CASES) {
    const m = text.match(re);
    if (m) {
      set('useCase', label, 'medium', m[0]);
      break;
    }
  }

  // ---- 特殊要求关键词 ----
  for (const [key, re] of FEATURE_PATTERNS) {
    const m = text.match(re);
    if (m && !req.features.includes(key)) {
      req.features.push(key);
      req.matched[`feature:${key}`] = m[0];
      req.confidence[`feature:${key}`] = 'high';
    }
  }
  // 防水但没提接头：方案生成时按防水接头预置，保留 waterproof 记录即可

  // ---- 缺项提醒（不猜）----
  if (req.voltageV === undefined && req.series === undefined) {
    req.warnings.push('未识别到电压/串数，生成方案前请补充');
  }
  if (req.capacityAh === undefined && req.energyWh === undefined) {
    req.warnings.push('未识别到容量/电量，生成方案前请补充');
  }
  if (!req.maxDimsMm) req.warnings.push('未识别到尺寸约束，将按电芯排布估算箱体');
  return req;
}

function parseDims(
  text: string,
): { dims: { w?: number; d?: number; h?: number }; confidence: Confidence; matched: string } | null {
  const toMm = (v: number, unit?: string) => {
    if (unit && /cm|厘米/i.test(unit)) return Math.round(v * 10);
    if (unit && /mm|毫米/i.test(unit)) return Math.round(v);
    // 无单位：三边都 < 90 多半是 cm（如 43x30x26），否则按 mm
    return v;
  };
  // 长x宽x高 三元组
  const tri = text.match(
    /(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)\s*(mm|毫米|cm|厘米)?/i,
  );
  if (tri) {
    const vals = [Number(tri[1]), Number(tri[2]), Number(tri[3])];
    const unit = tri[4];
    const scale = !unit && vals.every((v) => v < 90) ? 10 : 1;
    const [w, d, h] = vals.map((v) => toMm(v * scale, unit));
    if (w >= 80 && d >= 60 && h >= 40) {
      return { dims: { w, d, h }, confidence: unit ? 'high' : 'medium', matched: tri[0] };
    }
  }
  // 长/宽/高 分写
  const lw = text.match(/长\s*(\d+(?:\.\d+)?)\s*(mm|毫米|cm|厘米)?/);
  const ld = text.match(/宽\s*(\d+(?:\.\d+)?)\s*(mm|毫米|cm|厘米)?/);
  const lh = text.match(/(?:高|限高|高度)\s*(?:不超过|不超|≤|<=)?\s*(\d+(?:\.\d+)?)\s*(mm|毫米|cm|厘米)?/);
  if (lw || ld || lh) {
    const dims: { w?: number; d?: number; h?: number } = {};
    const parts: string[] = [];
    if (lw) { dims.w = toMm(Number(lw[1]), lw[2]); parts.push(lw[0]); }
    if (ld) { dims.d = toMm(Number(ld[1]), ld[2]); parts.push(ld[0]); }
    if (lh) { dims.h = toMm(Number(lh[1]), lh[2]); parts.push(lh[0]); }
    // 分写无单位且数值像 cm
    for (const k of ['w', 'd', 'h'] as const) {
      if (dims[k] !== undefined && dims[k]! < 90) dims[k] = dims[k]! * 10;
    }
    if ((dims.w ?? 999) >= 80 && (dims.d ?? 999) >= 60 && (dims.h ?? 999) >= 40) {
      return { dims, confidence: 'medium', matched: parts.join(' ') };
    }
  }
  return null;
}

/** LLM 接口配置（本地保存、可选启用；不预置任何 endpoint/key） */
export interface LlmConfig {
  enabled: boolean;
  endpoint: string;
  apiKey: string;
  model: string;
}

export const LLM_CONFIG_KEY = 'openpack_llm_config_v1';

export function loadLlmConfig(): LlmConfig {
  try {
    const raw = localStorage.getItem(LLM_CONFIG_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<LlmConfig>;
      return {
        enabled: Boolean(p.enabled),
        endpoint: typeof p.endpoint === 'string' ? p.endpoint : '',
        apiKey: typeof p.apiKey === 'string' ? p.apiKey : '',
        model: typeof p.model === 'string' ? p.model : '',
      };
    }
  } catch {
    // ignore
  }
  return { enabled: false, endpoint: '', apiKey: '', model: '' };
}

export function saveLlmConfig(cfg: LlmConfig): void {
  try {
    localStorage.setItem(LLM_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore quota
  }
}

/**
 * 可选 LLM 拆单：OpenAI 兼容 chat/completions，返回同构 JSON。
 * 任何失败（未配置/网络/格式）都抛错，由调用方回退规则解析并提示。
 */
export async function parseWithLlm(raw: string, cfg: LlmConfig): Promise<ParsedRequirement> {
  if (!cfg.enabled || !cfg.endpoint.trim()) throw new Error('LLM 未启用或未配置 endpoint');
  const base = parseInquiryText(raw);
  const resp = await fetch(cfg.endpoint.trim(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(cfg.apiKey.trim() ? { Authorization: `Bearer ${cfg.apiKey.trim()}` } : {}),
    },
    body: JSON.stringify({
      model: cfg.model.trim() || undefined,
      temperature: 0,
      messages: [
        {
          role: 'system',
          content:
            '你是电池包询盘拆单助手。从客户原话提取 JSON，字段：voltageV,series,capacityAh,energyWh,dischargeA,maxDimsMm{w,d,h},irregularNote,cellForm(cylindrical/prismatic/pouch/blade),chemistry(lfp/nmc),cellBrand,cellModelHint,quantity,useCase,features(字符串数组)。只输出 JSON，不要解释；识别不到的字段省略，不要猜。',
        },
        { role: 'user', content: raw },
      ],
    }),
  });
  if (!resp.ok) throw new Error(`LLM 接口返回 ${resp.status}`);
  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content ?? '';
  const jsonText = content.match(/\{[\s\S]*\}/)?.[0];
  if (!jsonText) throw new Error('LLM 返回内容不是 JSON');
  const parsed = JSON.parse(jsonText) as Partial<ParsedRequirement>;
  // 与规则结果合并：LLM 字段优先，置信标 medium，缺失回退规则
  const merged: ParsedRequirement = { ...base, features: base.features };
  const numKeys = ['voltageV', 'series', 'capacityAh', 'energyWh', 'dischargeA', 'quantity'] as const;
  for (const k of numKeys) {
    const v = parsed[k];
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      merged[k] = v;
      merged.confidence[k] = 'medium';
      merged.matched[k] = 'LLM 解析';
    }
  }
  if (parsed.maxDimsMm && typeof parsed.maxDimsMm === 'object') {
    merged.maxDimsMm = parsed.maxDimsMm;
    merged.confidence.maxDimsMm = 'medium';
    merged.matched.maxDimsMm = 'LLM 解析';
  }
  for (const k of ['irregularNote', 'cellBrand', 'cellModelHint', 'useCase'] as const) {
    if (typeof parsed[k] === 'string' && parsed[k]) {
      merged[k] = parsed[k] as never;
      merged.confidence[k] = 'medium';
      merged.matched[k] = 'LLM 解析';
    }
  }
  if (parsed.cellForm) merged.cellForm = parsed.cellForm;
  if (parsed.chemistry) merged.chemistry = parsed.chemistry;
  if (Array.isArray(parsed.features)) {
    merged.features = [...new Set([...base.features, ...parsed.features.filter((f) => typeof f === 'string')])];
  }
  merged.warnings = base.warnings.filter(
    (w) =>
      !(w.includes('电压') && (merged.voltageV || merged.series)) &&
      !(w.includes('容量') && (merged.capacityAh || merged.energyWh)) &&
      !(w.includes('尺寸') && merged.maxDimsMm),
  );
  return merged;
}
