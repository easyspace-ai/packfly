import { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileText,
  Link2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import type {
  Confidence,
  Inquiry,
  InquirySource,
  InquiryStatus,
  ParsedRequirement,
} from '../types/pack';
import {
  FEATURE_LABELS,
  loadLlmConfig,
  parseInquiryText,
  parseWithLlm,
  saveLlmConfig,
  type LlmConfig,
} from '../utils/inquiryParse';
import { generatePlan, type PlanResult } from '../utils/inquiryPlan';
import {
  SOURCE_LABELS,
  STATUS_LABELS,
  exportInquiriesJson,
  importInquiriesJson,
} from '../utils/inquiryStore';
import { downloadBlob } from '../export/delivery';
import { useI18n } from '../contexts/I18nContext';
import { fmtCellShortName } from '../utils/i18nData';

export interface InquiryDeskProps {
  inquiries: Inquiry[];
  activeInquiryId: string | null;
  onSelect: (id: string | null) => void;
  onCreate: () => void;
  onUpdate: (inq: Inquiry) => void;
  onDelete: (id: string) => void;
  onImport: (list: Inquiry[]) => void;
  onGenerate: (inq: Inquiry) => { summary: string; dfmText: string };
  onOpenVersion: (inq: Inquiry, projectId: string) => void;
  onQuote: (inq: Inquiry) => void;
  onShare: (inq: Inquiry) => void;
  onNotify: (msg: string) => void;
}

const STATUS_STYLE: Record<InquiryStatus, string> = {
  pending: 'bg-(--orange-soft) text-(--orange)',
  planned: 'bg-(--accent-soft) text-(--accent)',
  quoted: 'bg-(--purple-soft) text-(--purple)',
  confirmed: 'bg-(--pass-soft) text-(--pass)',
  lost: 'bg-(--muted-bg) text-(--muted)',
};

const STATUS_LABELS_EN: Record<InquiryStatus, string> = {
  pending: 'Pending',
  planned: 'Planned',
  quoted: 'Quoted',
  confirmed: 'Won',
  lost: 'Lost',
};

const SOURCE_LABELS_EN: Record<InquirySource, string> = {
  wechat: 'WeChat',
  phone: 'Phone',
  referral: 'Referral',
  visit: 'Visit',
  other: 'Other',
};

const FEATURE_LABELS_EN: Record<string, string> = {
  display: 'SOC Display',
  handle: 'Handle',
  waterproof: 'Waterproof',
  bluetooth: 'Bluetooth BMS',
  heating: 'Heating',
  estop: 'E-Stop',
  switch: 'Power Switch',
  fastCharge: 'Fast Charge',
  can: 'CAN Bus',
  rack: 'Rackmount',
};

const CONF_DOT: Record<Confidence, string> = {
  high: 'bg-(--pass)',
  medium: 'bg-(--warn)',
  low: 'bg-(--fail)',
};

const SAMPLE_TEXT_ZH =
  '老板你好，我电动车想换锂电，72V50Ah的，仓体大概430x300x260mm，要带显示屏和提手，防水好一点，先做10套看看，多少钱？';
const SAMPLE_TEXT_EN =
  'Hi, I need a custom lithium pack for an e-scooter: 72V 50Ah, bay size around 430x300x260mm, SOC display, handle, waterproof. Quote for 10 sets please.';

function fmtTime(ts: number): string {
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function InquiryDesk(props: InquiryDeskProps) {
  const { isEn, tr } = useI18n();
  const { inquiries, activeInquiryId, onSelect, onCreate, onUpdate, onDelete, onImport, onNotify } = props;
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | InquiryStatus>('all');
  const [llmCfg, setLlmCfg] = useState<LlmConfig>(() => loadLlmConfig());
  const [llmBusy, setLlmBusy] = useState(false);
  const [lastResult, setLastResult] = useState<string>('');
  const fileRef = useRef<HTMLInputElement>(null);

  const statusLabel = (s: InquiryStatus) => (isEn ? STATUS_LABELS_EN[s] : STATUS_LABELS[s]);
  const sourceLabel = (s: InquirySource) => (isEn ? (SOURCE_LABELS_EN[s] ?? SOURCE_LABELS[s]) : SOURCE_LABELS[s]);
  const confLabel = (c: Confidence) =>
    c === 'high' ? tr('明确', 'Exact') : c === 'medium' ? tr('推导', 'Inferred') : tr('存疑', 'Uncertain');

  const active = inquiries.find((i) => i.id === activeInquiryId) ?? inquiries[0] ?? null;
  const filtered = inquiries.filter((i) => {
    if (statusFilter !== 'all' && i.status !== statusFilter) return false;
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return (
      i.customerName.toLowerCase().includes(q) ||
      i.contact.toLowerCase().includes(q) ||
      i.rawText.toLowerCase().includes(q)
    );
  });

  const patch = (p: Partial<Inquiry>) => {
    if (!active) return;
    onUpdate({ ...active, ...p, updatedAt: Date.now() });
  };
  const patchReq = (p: Partial<ParsedRequirement>, field?: string) => {
    if (!active) return;
    const req = { ...active.requirement, ...p };
    if (field) {
      req.confidence = { ...req.confidence, [field]: 'high' as Confidence };
      req.matched = { ...req.matched, [field]: tr('手动修正', 'Manual') };
    }
    patch({ requirement: req });
  };

  const doParse = () => {
    if (!active) return;
    const req = parseInquiryText(active.rawText);
    onUpdate({
      ...active,
      requirement: req,
      updatedAt: Date.now(),
      timeline: [
        ...active.timeline,
        {
          at: Date.now(),
          kind: 'parsed',
          text: tr(
            `规则拆单：${req.voltageV ?? '?'}V ${req.capacityAh ?? '?'}Ah${req.warnings.length ? `（${req.warnings.length} 项提醒）` : ''}`,
            `Parsed: ${req.voltageV ?? '?'}V ${req.capacityAh ?? '?'}Ah${req.warnings.length ? ` (${req.warnings.length} warnings)` : ''}`,
          ),
        },
      ],
    });
    onNotify(tr('拆单完成，逐项核对后可一键生成方案', 'Parsed! Review fields and click Generate Plan.'));
  };

  const doLlmParse = async () => {
    if (!active) return;
    setLlmBusy(true);
    try {
      const req = await parseWithLlm(active.rawText, llmCfg);
      onUpdate({
        ...active,
        requirement: req,
        updatedAt: Date.now(),
        timeline: [...active.timeline, { at: Date.now(), kind: 'parsed', text: tr('LLM 拆单完成', 'LLM parse completed') }],
      });
      onNotify(tr('LLM 拆单完成', 'LLM parsing complete'));
    } catch (e) {
      onNotify(
        tr(
          `LLM 拆单失败，已保留规则解析：${e instanceof Error ? e.message : '未知错误'}`,
          `LLM parse failed: ${e instanceof Error ? e.message : 'unknown error'}`,
        ),
      );
    } finally {
      setLlmBusy(false);
    }
  };

  const preview: { plan: PlanResult | null; error: string } = useMemo(() => {
    if (!active) return { plan: null, error: '' };
    const r = active.requirement;
    if (!r.voltageV && !r.series && !r.capacityAh && !r.energyWh) return { plan: null, error: '' };
    try {
      return { plan: generatePlan(r, { customerName: active.customerName }), error: '' };
    } catch (e) {
      return { plan: null, error: e instanceof Error ? e.message : tr('生成失败', 'Generation failed') };
    }
  }, [active, tr]);

  const numField = (
    label: string,
    field: 'voltageV' | 'series' | 'capacityAh' | 'energyWh' | 'dischargeA' | 'quantity',
    unit: string,
  ) => {
    if (!active) return null;
    const req = active.requirement;
    const conf = req.confidence[field];
    return (
      <label className="space-y-1">
        <span className="flex items-center gap-1.5 text-[11.5px] font-medium text-(--ink-2)">
          {conf && <span className={`h-1.5 w-1.5 rounded-full ${CONF_DOT[conf]}`} title={confLabel(conf)} />}
          {label}
          {req.matched[field] && <span className="truncate text-(--faint)">「{req.matched[field]}」</span>}
        </span>
        <span className="flex items-center gap-1">
          <input
            type="number"
            value={req[field] ?? ''}
            placeholder={tr('未识别', 'Auto')}
            onChange={(e) =>
              patchReq({ [field]: e.target.value === '' ? undefined : Number(e.target.value) }, field)
            }
            className="w-full rounded-lg border border-(--border) bg-(--surface-2) px-2.5 py-1.5 text-[13px] font-semibold font-mono-num focus:border-(--accent) focus:bg-(--surface) focus:outline-none"
          />
          <span className="text-[11px] text-(--faint)">{unit}</span>
        </span>
      </label>
    );
  };

  return (
    <div className="flex h-full bg-(--bg)">
      {/* Left: Inquiry List */}
      <aside className="flex w-[300px] shrink-0 flex-col border-r border-(--border) bg-(--surface)">
        <div className="space-y-2.5 border-b border-(--divider) p-4">
          <div className="flex items-center justify-between">
            <h1 className="text-[16px] font-bold text-(--ink)">{tr('询盘接单', 'Inquiries')}</h1>
            <button
              type="button"
              onClick={onCreate}
              className="flex items-center gap-1 rounded-lg bg-(--accent-bg) px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-(--accent-bg-hover)"
            >
              <Plus className="h-3.5 w-3.5" /> {tr('新建询盘', 'New')}
            </button>
          </div>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-(--faint)" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr('搜客户 / 联系方式 / 原话', 'Search customer, contact, message')}
              className="w-full rounded-lg border border-(--border) bg-(--surface-2) py-2 pl-8 pr-3 text-[12.5px] focus:border-(--accent) focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'pending', 'planned', 'quoted', 'confirmed', 'lost'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`rounded-full px-2.5 py-1 text-[11.5px] font-medium ${
                  statusFilter === s ? 'bg-(--accent-bg) text-white' : 'bg-(--muted-bg) text-(--ink-2) hover:bg-(--chip)'
                }`}
              >
                {s === 'all' ? tr(`全部 ${inquiries.length}`, `All ${inquiries.length}`) : statusLabel(s)}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-(--border) py-1.5 text-[12px] font-medium text-(--ink-soft) hover:bg-(--surface-2)"
              onClick={() => {
                downloadBlob(exportInquiriesJson(inquiries), 'OpenPack_询盘导出.json', 'application/json');
                onNotify(tr(`已导出 ${inquiries.length} 条询盘`, `Exported ${inquiries.length} inquiries`));
              }}
            >
              <Download className="h-3.5 w-3.5" /> {tr('导出询盘', 'Export')}
            </button>
            <button
              type="button"
              className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-(--border) py-1.5 text-[12px] font-medium text-(--ink-soft) hover:bg-(--surface-2)"
              onClick={() => fileRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" /> {tr('导入询盘', 'Import')}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                try {
                  const list = importInquiriesJson(await f.text());
                  onImport(list);
                  onNotify(tr(`已导入 ${list.length} 条询盘`, `Imported ${list.length} inquiries`));
                } catch (err) {
                  onNotify(err instanceof Error ? err.message : tr('导入失败', 'Import failed'));
                }
              }}
            />
          </div>
        </div>
        <div className="cad-scroll min-h-0 flex-1 overflow-y-auto p-2.5">
          {filtered.length === 0 && (
            <p className="px-3 py-10 text-center text-[12.5px] leading-relaxed text-(--muted)">
              {tr(
                '还没有询盘。点「新建询盘」，把客户微信原话粘进来，一键拆单生成方案。',
                'No inquiries yet. Click New to paste a customer request and auto-size a pack.',
              )}
            </p>
          )}
          {filtered.map((inq) => (
            <button
              key={inq.id}
              type="button"
              onClick={() => onSelect(inq.id)}
              className={`mb-1.5 w-full rounded-xl border p-3 text-left transition-colors ${
                active?.id === inq.id
                  ? 'border-(--accent-border) bg-(--accent-soft)'
                  : 'border-transparent hover:bg-(--surface-2)'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[13.5px] font-bold text-(--ink)">
                  {inq.customerName || tr('未命名客户', 'Unnamed customer')}
                </span>
                <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold ${STATUS_STYLE[inq.status]}`}>
                  {statusLabel(inq.status)}
                </span>
              </div>
              <div className="mt-1 truncate text-[12px] text-(--muted)">
                {inq.requirement.voltageV ? `${inq.requirement.voltageV}V ` : ''}
                {inq.requirement.capacityAh ? `${inq.requirement.capacityAh}Ah · ` : ''}
                {inq.requirement.useCase ?? ''}
                {inq.versions.length ? tr(` · ${inq.versions.length} 个方案版本`, ` · ${inq.versions.length} rev(s)`) : ''}
              </div>
              <div className="mt-0.5 text-[11px] text-(--faint)">
                {sourceLabel(inq.source)} · {fmtTime(inq.updatedAt)}
                {inq.contact ? ` · ${inq.contact}` : ''}
              </div>
            </button>
          ))}
        </div>
      </aside>

      {/* Right: Inquiry Details */}
      <main className="cad-scroll min-w-0 flex-1 overflow-y-auto p-6">
        {!active ? (
          <div className="mx-auto max-w-xl rounded-2xl bg-(--surface) p-10 text-center shadow-sm">
            <ClipboardPaste className="mx-auto h-8 w-8 text-(--accent)" />
            <h2 className="mt-3 text-[16px] font-bold text-(--ink)">
              {tr('询盘到报价包，目标 10 分钟', 'Inquiry to Quote in 10 Minutes')}
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-(--ink-2)">
              {tr(
                '新建询盘 → 粘贴客户原话 → 自动拆单 → 一键生成方案 → 体检 → 客户版报价/分享链接。',
                'Create inquiry → paste message → parse specs → generate 3D pack → audit DFM → share quote.',
              )}
            </p>
            <button
              type="button"
              onClick={onCreate}
              className="mt-5 rounded-lg bg-(--accent-bg) px-5 py-2.5 text-[13px] font-semibold text-white hover:bg-(--accent-bg-hover)"
            >
              {tr('新建第一条询盘', 'Create first inquiry')}
            </button>
          </div>
        ) : (
          <div className="mx-auto max-w-4xl space-y-4">
            {/* Customer Info */}
            <section className="studio-panel rounded-xl p-5">
              <div className="flex flex-wrap items-center gap-3">
                <input
                  value={active.customerName}
                  onChange={(e) => patch({ customerName: e.target.value })}
                  placeholder={tr('客户名（如：张师傅 / 宏达车行）', 'Customer name')}
                  className="min-w-[180px] flex-1 rounded-lg border border-(--border) bg-(--surface-2) px-3 py-2 text-[14px] font-bold focus:border-(--accent) focus:bg-(--surface) focus:outline-none"
                />
                <input
                  value={active.contact}
                  onChange={(e) => patch({ contact: e.target.value })}
                  placeholder={tr('联系方式（微信/电话）', 'Contact (email / phone)')}
                  className="min-w-[160px] rounded-lg border border-(--border) bg-(--surface-2) px-3 py-2 text-[13px] focus:border-(--accent) focus:bg-(--surface) focus:outline-none"
                />
                <select
                  value={active.source}
                  onChange={(e) => patch({ source: e.target.value as InquirySource })}
                  className="rounded-lg border border-(--border) bg-(--surface) px-2.5 py-2 text-[13px]"
                >
                  {(Object.keys(SOURCE_LABELS) as InquirySource[]).map((s) => (
                    <option key={s} value={s}>{sourceLabel(s)}</option>
                  ))}
                </select>
                <select
                  value={active.status}
                  onChange={(e) => {
                    const next = e.target.value as InquiryStatus;
                    onUpdate({
                      ...active,
                      status: next,
                      updatedAt: Date.now(),
                      timeline: [
                        ...active.timeline,
                        { at: Date.now(), kind: 'status', text: tr(`手动标记：${statusLabel(next)}`, `Status set: ${statusLabel(next)}`) },
                      ],
                    });
                  }}
                  className={`rounded-lg px-2.5 py-2 text-[13px] font-semibold ${STATUS_STYLE[active.status]}`}
                >
                  {(Object.keys(STATUS_LABELS) as InquiryStatus[]).map((s) => (
                    <option key={s} value={s}>{statusLabel(s)}</option>
                  ))}
                </select>
                <button
                  type="button"
                  title={tr('删除询盘', 'Delete inquiry')}
                  onClick={() => onDelete(active.id)}
                  className="rounded-lg border border-(--fail-border) p-2 text-(--fail) hover:bg-(--fail-soft)"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <input
                value={active.remark}
                onChange={(e) => patch({ remark: e.target.value })}
                placeholder={tr('备注（如：老客户、价格敏感、周五要样机）', 'Notes (priority, delivery target, etc.)')}
                className="mt-3 w-full rounded-lg border border-(--divider) bg-(--surface-2) px-3 py-2 text-[12.5px] focus:border-(--accent) focus:bg-(--surface) focus:outline-none"
              />
            </section>

            {/* Raw Text + Parse */}
            <section className="studio-panel rounded-xl p-5">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-[14px] font-bold text-(--ink)">{tr('客户原话 → 智能拆单', 'Customer message → Spec parser')}</h2>
                <button
                  type="button"
                  className="text-[12px] font-medium text-(--accent) hover:underline"
                  onClick={() => patch({ rawText: isEn ? SAMPLE_TEXT_EN : SAMPLE_TEXT_ZH })}
                >
                  {tr('填入示例', 'Insert sample')}
                </button>
              </div>
              <textarea
                value={active.rawText}
                onChange={(e) => patch({ rawText: e.target.value })}
                rows={4}
                placeholder={tr(
                  '把客户微信/电话原话粘贴到这里，如：72V50Ah电动车用，仓体430x300x260，要显示屏提手，防水，先做10套…',
                  'Paste customer message here, e.g. 72V 50Ah e-scooter pack, bay 430x300x260mm, SOC display, handle, 10 sets...',
                )}
                className="w-full rounded-lg border border-(--border) bg-(--surface-2) px-3 py-2.5 text-[13px] leading-relaxed focus:border-(--accent) focus:bg-(--surface) focus:outline-none"
              />
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={doParse}
                  className="flex items-center gap-1.5 rounded-lg bg-(--accent-bg) px-4 py-2 text-[13px] font-semibold text-white hover:bg-(--accent-bg-hover)"
                >
                  <Wand2 className="h-4 w-4" /> {tr('规则拆单', 'Parse specs')}
                </button>
                <button
                  type="button"
                  disabled={llmBusy || !llmCfg.enabled}
                  onClick={doLlmParse}
                  title={llmCfg.enabled ? tr('用已配置的 LLM 接口拆单', 'Parse using configured endpoint') : tr('先在下方配置 LLM 接口并启用', 'Configure and enable LLM below first')}
                  className="flex items-center gap-1.5 rounded-lg border border-(--accent-border) bg-(--accent-soft) px-4 py-2 text-[13px] font-semibold text-(--purple) disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Sparkles className="h-4 w-4" /> {llmBusy ? tr('解析中…', 'Parsing…') : tr('LLM 拆单（可选）', 'LLM Parse (optional)')}
                </button>
                <span className="self-center text-[11.5px] text-(--faint)">
                  {tr('圆点=置信度（绿明确/黄推导），每项可手动修正', 'Dot = confidence (green exact / amber inferred)')}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {numField(tr('电压', 'Voltage'), 'voltageV', 'V')}
                {numField(tr('串数', 'Series'), 'series', 'S')}
                {numField(tr('容量', 'Capacity'), 'capacityAh', 'Ah')}
                {numField(tr('电量', 'Energy'), 'energyWh', 'Wh')}
                {numField(tr('放电电流', 'Discharge'), 'dischargeA', 'A')}
                {numField(tr('数量', 'Quantity'), 'quantity', tr('套', 'pcs'))}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(['w', 'd', 'h'] as const).map((k) => (
                  <label key={k} className="space-y-1">
                    <span className="text-[11.5px] font-medium text-(--ink-2)">
                      {tr(`尺寸上限 ${k === 'w' ? '长' : k === 'd' ? '宽' : '高'}`, `Max ${k === 'w' ? 'W' : k === 'd' ? 'D' : 'H'}`)}
                      {active.requirement.matched.maxDimsMm && k === 'w' && (
                        <span className="text-(--faint)">「{active.requirement.matched.maxDimsMm}」</span>
                      )}
                    </span>
                    <span className="flex items-center gap-1">
                      <input
                        type="number"
                        value={active.requirement.maxDimsMm?.[k] ?? ''}
                        placeholder={tr('不限', 'Any')}
                        onChange={(e) =>
                          patchReq(
                            {
                              maxDimsMm: {
                                ...active.requirement.maxDimsMm,
                                [k]: e.target.value === '' ? undefined : Number(e.target.value),
                              },
                            },
                            'maxDimsMm',
                          )
                        }
                        className="w-full rounded-lg border border-(--border) bg-(--surface-2) px-2.5 py-1.5 text-[13px] font-semibold font-mono-num focus:border-(--accent) focus:bg-(--surface) focus:outline-none"
                      />
                      <span className="text-[11px] text-(--faint)">mm</span>
                    </span>
                  </label>
                ))}
                <label className="space-y-1">
                  <span className="text-[11.5px] font-medium text-(--ink-2)">{tr('用途场景', 'Application')}</span>
                  <input
                    value={active.requirement.useCase ?? ''}
                    placeholder={tr('如 两轮车/储能', 'e.g. Scooter / ESS')}
                    onChange={(e) => patchReq({ useCase: e.target.value || undefined }, 'useCase')}
                    className="w-full rounded-lg border border-(--border) bg-(--surface-2) px-2.5 py-1.5 text-[13px] focus:border-(--accent) focus:bg-(--surface) focus:outline-none"
                  />
                </label>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="text-[11.5px] font-medium text-(--ink-2)">{tr('特殊要求：', 'Features:')}</span>
                {Object.entries(FEATURE_LABELS).map(([key, label]) => {
                  const on = active.requirement.features.includes(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() =>
                        patchReq({
                          features: on
                            ? active.requirement.features.filter((f) => f !== key)
                            : [...active.requirement.features, key],
                        })
                      }
                      className={`rounded-full px-2.5 py-1 text-[11.5px] font-medium ${
                        on ? 'bg-(--accent-bg) text-white' : 'bg-(--muted-bg) text-(--ink-2) hover:bg-(--chip)'
                      }`}
                    >
                      {isEn ? (FEATURE_LABELS_EN[key] ?? label) : label}
                    </button>
                  );
                })}
              </div>
              {(active.requirement.cellBrand || active.requirement.cellModelHint || active.requirement.irregularNote) && (
                <p className="mt-3 rounded-lg bg-(--warn-soft) px-3 py-2 text-[12px] leading-relaxed text-(--warn-strong)">
                  {active.requirement.cellBrand && <>{tr('品牌偏好：', 'Brand: ')}{active.requirement.cellBrand}　</>}
                  {active.requirement.cellModelHint && <>{tr('型号线索：', 'Model hint: ')}{active.requirement.cellModelHint}　</>}
                  {active.requirement.irregularNote && <>{tr('异形需求：', 'Custom shape: ')}{active.requirement.irregularNote}</>}
                </p>
              )}
              {active.requirement.warnings.length > 0 && (
                <ul className="mt-2 space-y-0.5 text-[12px] text-(--warn-strong)">
                  {active.requirement.warnings.map((w) => (
                    <li key={w}>⚠ {w}</li>
                  ))}
                </ul>
              )}

              <details className="mt-4 rounded-lg border border-(--divider) px-3 py-2">
                <summary className="cursor-pointer text-[12.5px] font-medium text-(--ink-2)">
                  {tr(
                    'LLM 接口配置（可选，本地保存；不配置则只用规则拆单）',
                    'Custom parser endpoint (optional, stored locally)',
                  )}
                </summary>
                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <label className="flex items-center gap-2 text-[12.5px] text-(--ink-soft)">
                    <input
                      type="checkbox"
                      checked={llmCfg.enabled}
                      onChange={(e) => {
                        const cfg = { ...llmCfg, enabled: e.target.checked };
                        setLlmCfg(cfg);
                        saveLlmConfig(cfg);
                      }}
                    />
                    {tr('启用 LLM 拆单（失败自动回退规则解析）', 'Enable custom endpoint (auto-fallback to rules)')}
                  </label>
                  <input
                    value={llmCfg.model}
                    onChange={(e) => {
                      const cfg = { ...llmCfg, model: e.target.value };
                      setLlmCfg(cfg);
                      saveLlmConfig(cfg);
                    }}
                    placeholder={tr('模型名', 'Model name')}
                    className="rounded-lg border border-(--border) px-3 py-2 text-[12.5px] focus:border-(--accent) focus:outline-none"
                  />
                  <input
                    value={llmCfg.endpoint}
                    onChange={(e) => {
                      const cfg = { ...llmCfg, endpoint: e.target.value };
                      setLlmCfg(cfg);
                      saveLlmConfig(cfg);
                    }}
                    placeholder={tr('Endpoint（OpenAI 兼容地址）', 'Endpoint URL')}
                    className="rounded-lg border border-(--border) px-3 py-2 text-[12.5px] focus:border-(--accent) focus:outline-none"
                  />
                  <input
                    type="password"
                    value={llmCfg.apiKey}
                    onChange={(e) => {
                      const cfg = { ...llmCfg, apiKey: e.target.value };
                      setLlmCfg(cfg);
                      saveLlmConfig(cfg);
                    }}
                    placeholder={tr('API Key（仅存本机浏览器）', 'Key (browser local only)')}
                    className="rounded-lg border border-(--border) px-3 py-2 text-[12.5px] focus:border-(--accent) focus:outline-none"
                  />
                </div>
              </details>
            </section>

            {/* Plan preview + Generate */}
            <section className="studio-panel rounded-xl p-5">
              <h2 className="text-[14px] font-bold text-(--ink)">{tr('一键生成方案', 'Auto-size & generate pack')}</h2>
              {preview.error && <p className="mt-2 text-[12.5px] text-(--fail)">{preview.error}</p>}
              {!preview.plan && !preview.error && (
                <p className="mt-2 text-[12.5px] text-(--muted)">
                  {tr('先拆单或手动填电压/容量，这里会实时预览选型结果。', 'Parse the message or enter voltage/capacity to preview sizing.')}
                </p>
              )}
              {preview.plan && (
                <div className="mt-3 space-y-3">
                  <div className="rounded-xl border border-(--accent-border) bg-(--accent-soft) p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[14px] font-bold text-(--ink)">{preview.plan.summary}</div>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          preview.plan.candidate.fitsConstraint
                            ? 'bg-(--pass-soft) text-(--pass)'
                            : 'bg-(--fail-soft) text-(--fail)'
                        }`}
                      >
                        {preview.plan.candidate.fitsConstraint ? tr('尺寸可装', 'Fits bay') : tr('超出尺寸约束', 'Over max size')}
                      </span>
                    </div>
                    <div className="mt-1.5 text-[12.5px] text-(--ink-2)">
                      {tr('选型理由：', 'Basis: ')}{preview.plan.candidate.reason} · {preview.plan.candidate.cellCount} {tr('支', 'cells')} ·{' '}
                      {preview.plan.candidate.layers} {tr('层排布', 'layer(s)')}
                    </div>
                    <ul className="mt-2 space-y-0.5 text-[12px] text-(--ink-soft)">
                      {preview.plan.constraintReport.map((line) => (
                        <li key={line}>· {line}</li>
                      ))}
                    </ul>
                    {preview.plan.warnings.map((w) => (
                      <p key={w} className="mt-1.5 text-[12px] font-medium text-(--warn-strong)">⚠ {w}</p>
                    ))}
                  </div>
                  {preview.plan.alternatives.length > 0 && (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {preview.plan.alternatives.map((alt) => (
                        <div key={alt.spec.id} className="rounded-lg border border-(--divider) bg-(--surface) p-3 text-[12px]">
                          <div className="font-bold text-(--ink)">{fmtCellShortName(alt.spec, isEn)}</div>
                          <div className="mt-0.5 text-(--muted)">
                            {alt.series}S{alt.parallel}P · {alt.nominalVoltage}V {alt.capacityAh}Ah
                          </div>
                          <div className="text-(--muted)">
                            {tr('外形 ', 'Outer ')}{alt.outerDims.w}×{alt.outerDims.d}×{alt.outerDims.h}mm
                            {alt.fitsConstraint ? tr(' · 可装', ' · Fits') : tr(' · 超尺寸', ' · Too big')}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        const r = props.onGenerate(active);
                        setLastResult(`${r.summary}｜${tr('体检：', 'DFM: ')}${r.dfmText}`);
                      } catch (e) {
                        onNotify(e instanceof Error ? e.message : tr('生成失败', 'Generation failed'));
                      }
                    }}
                    className="flex items-center gap-1.5 rounded-lg bg-(--pass) px-5 py-2.5 text-[13.5px] font-semibold text-white hover:bg-(--pass)"
                  >
                    {tr('生成方案并进入设计', 'Generate & open in 3D')} <ArrowRight className="h-4 w-4" />
                  </button>
                  {lastResult && (
                    <p className="flex items-start gap-1.5 text-[12.5px] text-(--pass-strong)">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {lastResult}
                    </p>
                  )}
                </div>
              )}
            </section>

            {/* Versions + Quote */}
            <section className="studio-panel rounded-xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[14px] font-bold text-(--ink)">{tr('方案版本与报价', 'Revisions & quoting')}</h2>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={active.versions.length === 0}
                    onClick={() => props.onQuote(active)}
                    className="flex items-center gap-1.5 rounded-lg bg-(--accent-bg) px-3.5 py-2 text-[12.5px] font-semibold text-white hover:bg-(--accent-bg-hover) disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <FileText className="h-3.5 w-3.5" /> {tr('客户版报价', 'Client quote')}
                  </button>
                  <button
                    type="button"
                    disabled={active.versions.length === 0}
                    onClick={() => props.onShare(active)}
                    className="flex items-center gap-1.5 rounded-lg border border-(--accent-border) bg-(--accent-soft) px-3.5 py-2 text-[12.5px] font-semibold text-(--accent) disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Link2 className="h-3.5 w-3.5" /> {tr('分享链接', 'Share link')}
                  </button>
                </div>
              </div>
              {active.versions.length === 0 ? (
                <p className="mt-2 text-[12.5px] text-(--muted)">
                  {tr('还没有方案版本，先在上方一键生成。', 'No revisions yet. Generate a plan above first.')}
                </p>
              ) : (
                <div className="mt-3 space-y-2">
                  {[...active.versions].reverse().map((v) => (
                    <div
                      key={`${v.version}-${v.projectId}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-(--divider) bg-(--surface) px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <span className="text-[13px] font-bold text-(--ink)">v{v.version}</span>
                        <span className="ml-2 text-[12.5px] text-(--ink-2)">{v.summary}</span>
                        <div className="text-[11px] text-(--faint)">{fmtTime(v.createdAt)} · {v.projectName}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => props.onOpenVersion(active, v.projectId)}
                        className="rounded-lg border border-(--border) px-3 py-1.5 text-[12px] font-medium text-(--ink-soft) hover:bg-(--surface-2)"
                      >
                        {tr('打开编辑', 'Open in 3D')}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Timeline */}
            <section className="studio-panel rounded-xl p-5">
              <h2 className="text-[14px] font-bold text-(--ink)">{tr('跟进时间线', 'Activity timeline')}</h2>
              <ol className="mt-3 space-y-2.5">
                {[...active.timeline].reverse().map((e, i) => (
                  <li key={`${e.at}-${i}`} className="flex gap-3 text-[12.5px]">
                    <span className="w-[74px] shrink-0 font-mono-num text-(--faint)">{fmtTime(e.at)}</span>
                    <span className="text-(--ink-soft)">{e.text}</span>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
