import type {
  Inquiry,
  InquiryEvent,
  InquirySource,
  InquiryStatus,
  ParsedRequirement,
} from '../types/pack';
import { emptyRequirement } from './inquiryParse';

/**
 * 询盘本地存储（localStorage，无后端）。纯函数为主，存储读写收口在此。
 * 导入兼容：旧数据/坏数据逐项校验，缺字段补默认，不整表丢失。
 */

export const INQUIRIES_KEY = 'openpack_inquiries_v1';

export const STATUS_LABELS: Record<InquiryStatus, string> = {
  pending: '待处理',
  planned: '已出方案',
  quoted: '已报价',
  confirmed: '已确认',
  lost: '已流失',
};

export const SOURCE_LABELS: Record<InquirySource, string> = {
  wechat: '微信',
  phone: '电话',
  referral: '转介绍',
  visit: '到店',
  other: '其他',
};

let seq = 0;
export function newInquiryId(now = Date.now()): string {
  seq += 1;
  return `inq_${now.toString(36)}_${seq}`;
}

export function createInquiry(partial?: Partial<Inquiry>, now = Date.now()): Inquiry {
  const inq: Inquiry = {
    id: partial?.id ?? newInquiryId(now),
    customerName: partial?.customerName ?? '',
    contact: partial?.contact ?? '',
    source: partial?.source ?? 'wechat',
    status: partial?.status ?? 'pending',
    createdAt: partial?.createdAt ?? now,
    updatedAt: now,
    remark: partial?.remark ?? '',
    rawText: partial?.rawText ?? '',
    requirement: partial?.requirement ?? emptyRequirement(),
    versions: partial?.versions ?? [],
    timeline: partial?.timeline ?? [],
  };
  if (inq.timeline.length === 0) {
    inq.timeline = [{ at: now, kind: 'created', text: '新建询盘' }];
  }
  return inq;
}

export function appendEvent(inq: Inquiry, kind: InquiryEvent['kind'], text: string, now = Date.now()): Inquiry {
  return {
    ...inq,
    updatedAt: now,
    timeline: [...inq.timeline, { at: now, kind, text }],
  };
}

/** 状态只向前推进（流失/确认是终态，手动可改回待处理重新跟进） */
const STATUS_ORDER: InquiryStatus[] = ['pending', 'planned', 'quoted', 'confirmed'];
export function advanceStatus(inq: Inquiry, next: InquiryStatus, now = Date.now()): Inquiry {
  if (inq.status === 'lost' || inq.status === 'confirmed') return inq;
  if (next === 'lost') return appendEvent({ ...inq, status: 'lost' }, 'status', '标记已流失', now);
  if (STATUS_ORDER.indexOf(next) <= STATUS_ORDER.indexOf(inq.status)) return inq;
  return appendEvent(
    { ...inq, status: next },
    'status',
    `状态推进：${STATUS_LABELS[inq.status]} → ${STATUS_LABELS[next]}`,
    now,
  );
}

function sanitizeRequirement(raw: unknown): ParsedRequirement {
  const base = emptyRequirement();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;
  const num = (k: string) =>
    typeof r[k] === 'number' && Number.isFinite(r[k] as number) ? (r[k] as number) : undefined;
  const str = (k: string) => (typeof r[k] === 'string' && r[k] ? (r[k] as string).slice(0, 200) : undefined);
  const out: ParsedRequirement = {
    ...base,
    voltageV: num('voltageV'),
    series: num('series'),
    capacityAh: num('capacityAh'),
    energyWh: num('energyWh'),
    dischargeA: num('dischargeA'),
    quantity: num('quantity'),
    irregularNote: str('irregularNote'),
    cellBrand: str('cellBrand'),
    cellModelHint: str('cellModelHint'),
    useCase: str('useCase'),
    features: Array.isArray(r.features)
      ? r.features.filter((f): f is string => typeof f === 'string').slice(0, 32)
      : [],
    confidence:
      r.confidence && typeof r.confidence === 'object'
        ? (r.confidence as ParsedRequirement['confidence'])
        : {},
    matched:
      r.matched && typeof r.matched === 'object' ? (r.matched as ParsedRequirement['matched']) : {},
    warnings: Array.isArray(r.warnings)
      ? r.warnings.filter((w): w is string => typeof w === 'string').slice(0, 16)
      : [],
  };
  if (r.maxDimsMm && typeof r.maxDimsMm === 'object') {
    const d = r.maxDimsMm as Record<string, unknown>;
    const dims: { w?: number; d?: number; h?: number } = {};
    for (const k of ['w', 'd', 'h'] as const) {
      if (typeof d[k] === 'number' && Number.isFinite(d[k] as number)) dims[k] = d[k] as number;
    }
    if (Object.keys(dims).length) out.maxDimsMm = dims;
  }
  if (r.cellForm === 'cylindrical' || r.cellForm === 'prismatic' || r.cellForm === 'pouch' || r.cellForm === 'blade') {
    out.cellForm = r.cellForm;
  }
  if (r.chemistry === 'lfp' || r.chemistry === 'nmc') out.chemistry = r.chemistry;
  for (const k of Object.keys(out) as Array<keyof ParsedRequirement>) {
    if (out[k] === undefined) delete out[k];
  }
  return out;
}

export function sanitizeInquiry(raw: unknown): Inquiry | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id) return null;
  const statuses: InquiryStatus[] = ['pending', 'planned', 'quoted', 'confirmed', 'lost'];
  const sources: InquirySource[] = ['wechat', 'phone', 'referral', 'visit', 'other'];
  return createInquiry(
    {
      id: r.id,
      customerName: typeof r.customerName === 'string' ? r.customerName.slice(0, 80) : '',
      contact: typeof r.contact === 'string' ? r.contact.slice(0, 80) : '',
      source: sources.includes(r.source as InquirySource) ? (r.source as InquirySource) : 'other',
      status: statuses.includes(r.status as InquiryStatus) ? (r.status as InquiryStatus) : 'pending',
      createdAt: typeof r.createdAt === 'number' ? r.createdAt : Date.now(),
      remark: typeof r.remark === 'string' ? r.remark.slice(0, 500) : '',
      rawText: typeof r.rawText === 'string' ? r.rawText.slice(0, 8000) : '',
      requirement: sanitizeRequirement(r.requirement),
      versions: Array.isArray(r.versions)
        ? r.versions
            .filter((v): v is Record<string, unknown> => Boolean(v) && typeof v === 'object')
            .map((v) => ({
              version: typeof v.version === 'number' ? v.version : 1,
              projectId: typeof v.projectId === 'string' ? v.projectId : '',
              projectName: typeof v.projectName === 'string' ? v.projectName : '',
              createdAt: typeof v.createdAt === 'number' ? v.createdAt : Date.now(),
              summary: typeof v.summary === 'string' ? v.summary : '',
            }))
            .slice(0, 50)
        : [],
      timeline: Array.isArray(r.timeline)
        ? r.timeline
            .filter((e): e is Record<string, unknown> => Boolean(e) && typeof e === 'object')
            .map((e) => ({
              at: typeof e.at === 'number' ? e.at : Date.now(),
              kind: (typeof e.kind === 'string' ? e.kind : 'note') as InquiryEvent['kind'],
              text: typeof e.text === 'string' ? e.text.slice(0, 300) : '',
            }))
            .slice(-100)
        : [],
    },
    typeof r.updatedAt === 'number' ? r.updatedAt : Date.now(),
  );
}

export function loadInquiries(): Inquiry[] {
  try {
    const raw = localStorage.getItem(INQUIRIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(sanitizeInquiry)
      .filter((x): x is Inquiry => x !== null)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function saveInquiries(list: Inquiry[]): void {
  try {
    localStorage.setItem(INQUIRIES_KEY, JSON.stringify(list.slice(0, 500)));
  } catch {
    // ignore quota
  }
}

/** 询盘导出包（随工程备份/迁移用） */
export function exportInquiriesJson(list: Inquiry[]): string {
  return JSON.stringify(
    { schema: 'openpack-inquiries-v1', exportedAt: new Date().toISOString(), inquiries: list },
    null,
    2,
  );
}

export function importInquiriesJson(text: string): Inquiry[] {
  const parsed = JSON.parse(text) as unknown;
  const arr = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { inquiries?: unknown }).inquiries)
      ? ((parsed as { inquiries: unknown[] }).inquiries)
      : null;
  if (!arr) throw new Error('不是询盘导出文件（缺 inquiries 数组）');
  const list = arr.map(sanitizeInquiry).filter((x): x is Inquiry => x !== null);
  if (list.length === 0) throw new Error('文件里没有可导入的询盘');
  return list;
}

/** 合并导入：同 id 以导入为准，其余保留，按更新时间排序 */
export function mergeInquiries(current: Inquiry[], incoming: Inquiry[]): Inquiry[] {
  const map = new Map(current.map((i) => [i.id, i]));
  for (const inc of incoming) map.set(inc.id, inc);
  return [...map.values()].sort((a, b) => b.updatedAt - a.updatedAt);
}
