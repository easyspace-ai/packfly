import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  BatteryCharging,
  Box,
  Cpu,
  Database,
  Inbox,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../contexts/I18nContext';
import { LanguageToggle } from '../components/LanguageToggle';
import type { CellForm, CellSpec } from '../types/pack';
import type { BmsModel, BmsPortType } from '../data/bmsLibrary';
import {
  deleteCatalogBms,
  deleteCatalogCell,
  deleteCatalogComponent,
  deleteLead,
  hydrateRuntimeCatalogFromCloud,
  listCatalogBms,
  listCatalogCells,
  listCatalogComponents,
  listLeads,
  normalizeCatalogId,
  saveCatalogBms,
  saveCatalogCell,
  saveCatalogComponent,
  seedBuiltInBms,
  seedBuiltInCells,
  seedBuiltInComponents,
  type CatalogBmsRecord,
  type CatalogCellRecord,
  type CatalogComponentRecord,
  type LeadRecord,
} from '../services/catalogService';

type AdminTab = 'cells' | 'bms' | 'components' | 'leads';

interface AdminConsoleProps {
  onBackToEditor: () => void;
  onBackToHome: () => void;
}

const PLAN_NAMES: Record<string, string> = {
  demo: '预约演示',
  pro: '专业版',
  enterprise: '企业私有版',
  free: '体验版',
};

export function AdminConsole({ onBackToEditor, onBackToHome }: AdminConsoleProps) {
  const { user, isAdmin } = useAuth();
  const { tr } = useI18n();
  const [tab, setTab] = useState<AdminTab>('cells');
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const [cells, setCells] = useState<CatalogCellRecord[]>([]);
  const [bmsList, setBmsList] = useState<CatalogBmsRecord[]>([]);
  const [components, setComponents] = useState<CatalogComponentRecord[]>([]);
  const [leads, setLeads] = useState<LeadRecord[]>([]);

  const [editingCell, setEditingCell] = useState<CatalogCellRecord | null>(null);
  const [editingBms, setEditingBms] = useState<CatalogBmsRecord | null>(null);
  const [editingComp, setEditingComp] = useState<CatalogComponentRecord | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  const loadTabData = useCallback(
    async (active: AdminTab) => {
      if (!isAdmin) return;
      setLoading(true);
      try {
        if (active === 'cells') {
          setCells(await listCatalogCells(true));
        } else if (active === 'bms') {
          setBmsList(await listCatalogBms(true));
        } else if (active === 'components') {
          setComponents(await listCatalogComponents(true));
        } else {
          setLeads(await listLeads());
        }
      } catch (err) {
        console.error(err);
        notify('加载云端数据失败，请检查管理员权限与网络');
      } finally {
        setLoading(false);
      }
    },
    [isAdmin, notify],
  );

  useEffect(() => {
    void loadTabData(tab);
  }, [tab, loadTabData]);

  if (!user || !isAdmin) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#f6f8fb] p-6 text-[#0f172a]">
        <div className="w-full max-w-md rounded-xl border border-[#d8e0e8] bg-white p-7">
          <h1 className="text-[20px] font-bold tracking-tight">
            {tr('无权访问管理后台', 'Admin access required')}
          </h1>
          <p className="mt-2 text-[14px] leading-relaxed text-[#475569]">
            {tr(
              '管理后台仅限已验证邮箱的平台管理员账号访问，用于维护电芯/BMS/组件标准库及查看官网预约线索。',
              'The admin console is restricted to verified administrator accounts for managing standard catalogs and website leads.',
            )}
          </p>
          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={onBackToEditor}
              className="rounded-lg bg-[#1d4ed8] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#1e40af]"
            >
              {tr('返回编辑器', 'Back to studio')}
            </button>
            <button
              type="button"
              onClick={onBackToHome}
              className="rounded-lg border border-[#cbd5e1] px-4 py-2 text-[13px] font-medium text-[#334155] hover:bg-[#f8fafc]"
            >
              {tr('返回官网', 'Back to website')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleSeed = async () => {
    setLoading(true);
    try {
      if (tab === 'cells') {
        const count = await seedBuiltInCells();
        notify(`已初始化 ${count} 款内置电芯到云端标准库`);
      } else if (tab === 'bms') {
        const count = await seedBuiltInBms();
        notify(`已初始化 ${count} 款内置 BMS 到云端标准库`);
      } else if (tab === 'components') {
        const count = await seedBuiltInComponents();
        notify(`已初始化 ${count} 款组件规格到云端标准库`);
      }
      await loadTabData(tab);
      await hydrateRuntimeCatalogFromCloud();
    } catch (err) {
      console.error(err);
      notify('初始化失败，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  const q = search.trim().toLowerCase();
  const filteredCells = cells.filter(
    (c) =>
      !q ||
      c.name.toLowerCase().includes(q) ||
      c.id.toLowerCase().includes(q) ||
      c.spec.chemistry?.toLowerCase().includes(q),
  );
  const filteredBms = bmsList.filter(
    (b) =>
      !q ||
      b.label.toLowerCase().includes(q) ||
      b.id.toLowerCase().includes(q) ||
      b.model.brand.toLowerCase().includes(q),
  );
  const filteredComponents = components.filter(
    (c) => !q || c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q),
  );
  const filteredLeads = leads.filter(
    (l) =>
      !q ||
      l.name.toLowerCase().includes(q) ||
      l.company.toLowerCase().includes(q) ||
      l.contact.toLowerCase().includes(q),
  );

  return (
    <div className="flex h-full w-full flex-col bg-[#f6f8fb] text-[#0f172a] select-text">
      {/* Top Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[#e2e8f0] bg-white px-5">
        <div className="flex min-w-0 items-center gap-3 text-[13.5px]">
          <button
            type="button"
            onClick={onBackToEditor}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[#475569] transition-colors hover:bg-[#f1f5f9] hover:text-[#0f172a] whitespace-nowrap"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{tr('返回编辑器', 'Back to studio')}</span>
          </button>
          <span className="text-[#cbd5e1]">/</span>
          <span className="truncate font-semibold text-[#0f172a]">
            {tr('排芯 OpenPack 管理后台', 'OpenPack Admin Console')}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <LanguageToggle variant="website" />
          {tab !== 'leads' && (
            <button
              type="button"
              disabled={loading}
              onClick={handleSeed}
              className="flex items-center gap-1.5 rounded-lg border border-[#cbd5e1] bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#334155] transition-colors hover:bg-[#f8fafc] disabled:opacity-50 whitespace-nowrap"
            >
              <Database className="h-3.5 w-3.5" />
              <span>{tr('导入内置标准库', 'Seed built-in library')}</span>
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadTabData(tab)}
            className="flex items-center gap-1.5 rounded-lg border border-[#cbd5e1] bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#334155] transition-colors hover:bg-[#f8fafc] disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{tr('刷新', 'Refresh')}</span>
          </button>
          {tab === 'cells' && (
            <button
              type="button"
              onClick={() =>
                setEditingCell({
                  id: `cell_${Date.now()}`,
                  name: '新电芯型号',
                  enabled: true,
                  spec: {
                    id: `cell_${Date.now()}` as CellSpec['id'],
                    name: '新电芯型号',
                    shortName: '新型号',
                    chemistry: 'LiFePO₄',
                    form: 'cylindrical',
                    diameterMm: 32,
                    heightMm: 140,
                    nominalVoltage: 3.2,
                    capacityAh: 15,
                    weightG: 300,
                    internalResistanceMohm: 2.0,
                    defaultGapMm: 2.0,
                    oemSleeveColor: '#2563eb',
                    oemSleeveLabel: 'CUSTOM',
                    unitPriceCny: 28,
                  },
                })
              }
              className="flex items-center gap-1.5 rounded-lg bg-[#1d4ed8] px-3 py-1.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#1e40af] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{tr('新增电芯', 'Add cell')}</span>
            </button>
          )}
          {tab === 'bms' && (
            <button
              type="button"
              onClick={() =>
                setEditingBms({
                  id: `bms_${Date.now()}`,
                  label: '通用 新保护板',
                  enabled: true,
                  model: {
                    id: `bms_${Date.now()}`,
                    brand: '通用',
                    model: '16S-100A',
                    seriesMin: 12,
                    seriesMax: 16,
                    currentA: 100,
                    balanceMa: 100,
                    activeBalance: false,
                    bluetooth: true,
                    comm: 'rs485',
                    portType: 'common',
                    tempProbes: 2,
                    dimsMm: { l: 160, w: 90, t: 16 },
                    weightG: 300,
                    priceCny: 240,
                  },
                })
              }
              className="flex items-center gap-1.5 rounded-lg bg-[#1d4ed8] px-3 py-1.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#1e40af] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{tr('新增 BMS', 'Add BMS')}</span>
            </button>
          )}
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Sidebar */}
        <aside className="w-[220px] shrink-0 border-r border-[#e2e8f0] bg-white p-3">
          <nav className="space-y-1 text-[13px] font-medium">
            {[
              { id: 'cells' as const, label: tr('电芯参数库', 'Cell Library'), icon: BatteryCharging, count: cells.length },
              { id: 'bms' as const, label: tr('BMS 型号库', 'BMS Library'), icon: Cpu, count: bmsList.length },
              { id: 'components' as const, label: tr('组件与 3D 模型', 'Components & 3D'), icon: Box, count: components.length },
              { id: 'leads' as const, label: tr('官网预约线索', 'Website Leads'), icon: Inbox, count: leads.length },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setSearch('');
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left transition-colors ${
                    active
                      ? 'bg-[#eef4ff] font-semibold text-[#1d4ed8]'
                      : 'text-[#475569] hover:bg-[#f1f5f9] hover:text-[#0f172a]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </span>
                  <span className="font-mono-num text-[11.5px] opacity-75">{item.count || ''}</span>
                </button>
              );
            })}
          </nav>
          <div className="mt-6 border-t border-[#e8edf3] px-3 pt-4 text-[11.5px] leading-relaxed text-[#64748b]">
            {tr(
              '修改并保存后，云端标准库会立即覆盖编辑器默认参数与参考价，无需重新发版。',
              'Saved updates override studio defaults and reference prices immediately without redeploying.',
            )}
          </div>
        </aside>

        {/* Main Content */}
        <main className="cad-scroll min-w-0 flex-1 overflow-y-auto p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-[18px] font-bold tracking-tight">
                {tab === 'cells'
                  ? tr('电芯标准库与参考价', 'Standard Cell Library & Pricing')
                  : tab === 'bms'
                    ? tr('BMS 型号库与参考价', 'BMS Models & Pricing')
                    : tab === 'components'
                      ? tr('组件规格与外部模型地址', 'Components & External 3D Model URLs')
                      : tr('官网预约演示与商业咨询线索', 'Website Demo & Commercial Leads')}
              </h1>
              <p className="mt-0.5 text-[12.5px] text-[#64748b]">
                {tab === 'components'
                  ? tr(
                      '数据库仅保存规格元数据与 .glb/.gltf 模型 CDN 链接；模型二进制请存放于对象存储 / CDN。',
                      'Stores metadata and HTTPS .glb/.gltf CDN links only; host model binaries in object storage / CDN.',
                    )
                  : tab === 'leads'
                    ? tr(
                        '来自官网联系表单的实时提交记录，仅管理员可见。',
                        'Live submissions from the website contact form—visible only to admins.',
                      )
                    : tr(
                        '所有已启用的记录会自动同步给所有编辑器用户作为默认标准库。',
                        'Enabled entries automatically sync to all studio users as the default catalog.',
                      )}
              </p>
            </div>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tr('搜索名称、型号或联系人...', 'Search name, model, or contact...')}
              className="w-60 rounded-lg border border-[#cbd5e1] bg-white px-3 py-1.5 text-[13px] outline-none focus:border-[#1d4ed8]"
            />
          </div>

          {/* Data Table */}
          <div className="overflow-x-auto rounded-xl border border-[#e2e8f0] bg-white">
            {tab === 'cells' && (
              <table className="w-full border-collapse text-left text-[12.5px]">
                <thead>
                  <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-[12px] font-semibold text-[#475569]">
                    <th className="px-4 py-3">型号 / ID</th>
                    <th className="px-4 py-3">化学体系 / 封装</th>
                    <th className="px-4 py-3 text-right">电压 / 容量</th>
                    <th className="px-4 py-3 text-right">尺寸 (mm)</th>
                    <th className="px-4 py-3 text-right">参考单价</th>
                    <th className="px-4 py-3">状态</th>
                    <th className="px-4 py-3 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef2f6]">
                  {filteredCells.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-12 text-center text-[#64748b]">
                        {loading ? '正在加载...' : '云端暂无电芯记录，点击右上角「导入内置标准库」即可一键上云。'}
                      </td>
                    </tr>
                  ) : (
                    filteredCells.map((row) => (
                      <tr key={row.id} className="hover:bg-[#f8fafc]">
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-[#0f172a]">{row.name}</div>
                          <div className="font-mono-num text-[11px] text-[#64748b]">{row.id}</div>
                        </td>
                        <td className="px-4 py-2.5 text-[#334155]">
                          {row.spec.chemistry} · {row.spec.form}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num">
                          {row.spec.nominalVoltage}V / {row.spec.capacityAh}Ah
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num text-[#475569]">
                          {row.spec.form === 'cylindrical'
                            ? `Ø${row.spec.diameterMm}×${row.spec.heightMm}`
                            : `${row.spec.widthMm ?? row.spec.diameterMm}×${row.spec.depthMm ?? row.spec.diameterMm}×${row.spec.heightMm}`}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num font-semibold text-[#0f172a]">
                          ¥{Number(row.spec.unitPriceCny ?? 0).toFixed(2)}
                        </td>
                        <td className="px-4 py-2.5 text-[12px]">
                          <span className={row.enabled ? 'text-[#059669] font-medium' : 'text-[#94a3b8]'}>
                            {row.enabled ? '已上架' : '已停用'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setEditingCell(row)}
                            className="mr-2 rounded p-1 text-[#475569] hover:bg-[#e2e8f0]"
                            aria-label="编辑"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteCatalogCell(row.id);
                              await loadTabData('cells');
                              notify(`已删除电芯 ${row.name}`);
                            }}
                            className="rounded p-1 text-[#dc2626] hover:bg-[#fef2f2]"
                            aria-label="删除"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {tab === 'bms' && (
              <table className="w-full border-collapse text-left text-[12.5px]">
                <thead>
                  <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-[12px] font-semibold text-[#475569]">
                    <th className="px-4 py-3">品牌型号</th>
                    <th className="px-4 py-3 text-right">串数范围</th>
                    <th className="px-4 py-3 text-right">持续电流</th>
                    <th className="px-4 py-3 text-right">外形尺寸 (mm)</th>
                    <th className="px-4 py-3 text-right">参考价</th>
                    <th className="px-4 py-3">状态</th>
                    <th className="px-4 py-3 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef2f6]">
                  {filteredBms.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-12 text-center text-[#64748b]">
                        {loading ? '正在加载...' : '云端暂无 BMS 型号，点击右上角「导入内置标准库」即可一键上云。'}
                      </td>
                    </tr>
                  ) : (
                    filteredBms.map((row) => (
                      <tr key={row.id} className="hover:bg-[#f8fafc]">
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-[#0f172a]">{row.label}</div>
                          <div className="font-mono-num text-[11px] text-[#64748b]">{row.id}</div>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num">
                          {row.model.seriesMin}–{row.model.seriesMax}S
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num">{row.model.currentA}A</td>
                        <td className="px-4 py-2.5 text-right font-mono-num text-[#475569]">
                          {row.model.dimsMm.l}×{row.model.dimsMm.w}×{row.model.dimsMm.t}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num font-semibold text-[#0f172a]">
                          ¥{Number(row.model.priceCny).toFixed(0)}
                        </td>
                        <td className="px-4 py-2.5 text-[12px]">
                          <span className={row.enabled ? 'text-[#059669] font-medium' : 'text-[#94a3b8]'}>
                            {row.enabled ? '已上架' : '已停用'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setEditingBms(row)}
                            className="mr-2 rounded p-1 text-[#475569] hover:bg-[#e2e8f0]"
                            aria-label="编辑"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteCatalogBms(row.id);
                              await loadTabData('bms');
                              notify(`已删除 BMS ${row.label}`);
                            }}
                            className="rounded p-1 text-[#dc2626] hover:bg-[#fef2f2]"
                            aria-label="删除"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {tab === 'components' && (
              <table className="w-full border-collapse text-left text-[12.5px]">
                <thead>
                  <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-[12px] font-semibold text-[#475569]">
                    <th className="px-4 py-3">组件名称 / 类型</th>
                    <th className="px-4 py-3 text-right">外观尺寸 (mm)</th>
                    <th className="px-4 py-3">外部 3D 模型 (.glb URL)</th>
                    <th className="px-4 py-3 text-right">默认价</th>
                    <th className="px-4 py-3">状态</th>
                    <th className="px-4 py-3 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef2f6]">
                  {filteredComponents.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-12 text-center text-[#64748b]">
                        {loading ? '正在加载...' : '云端暂无组件规格，点击右上角「导入内置标准库」即可一键上云。'}
                      </td>
                    </tr>
                  ) : (
                    filteredComponents.map((row) => (
                      <tr key={row.id} className="hover:bg-[#f8fafc]">
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-[#0f172a]">{row.name}</div>
                          <div className="font-mono-num text-[11px] text-[#64748b]">{row.id}</div>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num text-[#475569]">
                          {row.spec.widthMm}×{row.spec.heightMm}
                        </td>
                        <td className="max-w-[260px] truncate px-4 py-2.5 text-[#64748b]">
                          {row.modelUrl || '使用内置 Three.js 参数化模型'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num">
                          {row.defaultPriceCny !== undefined ? `¥${row.defaultPriceCny.toFixed(0)}` : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-[12px]">
                          <span className={row.enabled ? 'text-[#059669] font-medium' : 'text-[#94a3b8]'}>
                            {row.enabled ? '已上架' : '已停用'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setEditingComp(row)}
                            className="mr-2 rounded p-1 text-[#475569] hover:bg-[#e2e8f0]"
                            aria-label="编辑"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteCatalogComponent(row.id);
                              await loadTabData('components');
                              notify(`已删除组件 ${row.name}`);
                            }}
                            className="rounded p-1 text-[#dc2626] hover:bg-[#fef2f2]"
                            aria-label="删除"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {tab === 'leads' && (
              <table className="w-full border-collapse text-left text-[12.5px]">
                <thead>
                  <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-[12px] font-semibold text-[#475569]">
                    <th className="px-4 py-3">联系人 / 公司</th>
                    <th className="px-4 py-3">联系方式</th>
                    <th className="px-4 py-3">意向方案</th>
                    <th className="px-4 py-3">需求备注</th>
                    <th className="px-4 py-3 text-right">提交时间</th>
                    <th className="px-4 py-3 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef2f6]">
                  {filteredLeads.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-12 text-center text-[#64748b]">
                        {loading ? '正在加载...' : '暂无官网预约线索。'}
                      </td>
                    </tr>
                  ) : (
                    filteredLeads.map((lead) => (
                      <tr key={lead.id} className="hover:bg-[#f8fafc]">
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-[#0f172a]">{lead.name}</div>
                          <div className="text-[11.5px] text-[#64748b]">{lead.company}</div>
                        </td>
                        <td className="px-4 py-2.5 font-mono-num text-[#334155]">{lead.contact}</td>
                        <td className="px-4 py-2.5 text-[#334155]">
                          {PLAN_NAMES[lead.planInterest] ?? lead.planInterest}
                        </td>
                        <td className="max-w-[300px] px-4 py-2.5 text-[#475569]">{lead.message}</td>
                        <td className="px-4 py-2.5 text-right font-mono-num text-[#64748b] whitespace-nowrap">
                          {new Date(lead.createdAt).toLocaleString('zh-CN')}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteLead(lead.id);
                              await loadTabData('leads');
                              notify('已删除线索');
                            }}
                            className="rounded p-1 text-[#dc2626] hover:bg-[#fef2f2]"
                            aria-label="删除"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        </main>
      </div>

      {/* Edit Cell Modal */}
      {editingCell && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/50 p-4">
          <div className="relative w-full max-w-lg rounded-xl border border-[#d8e0e8] bg-white p-6">
            <button
              type="button"
              onClick={() => setEditingCell(null)}
              className="absolute right-4 top-4 rounded p-1 text-[#64748b] hover:bg-[#f1f5f9]"
            >
              <X className="h-4 w-4" />
            </button>
            <h2 className="text-[17px] font-bold">编辑电芯参数与参考价</h2>
            <div className="mt-4 grid grid-cols-2 gap-3 text-[12.5px]">
              <label className="space-y-1">
                <span>ID（字母数字下划线）</span>
                <input
                  value={editingCell.id}
                  onChange={(e) => setEditingCell({ ...editingCell, id: e.target.value })}
                  className="w-full rounded-lg border border-[#cbd5e1] px-2.5 py-2 font-mono-num"
                />
              </label>
              <label className="space-y-1">
                <span>名称</span>
                <input
                  value={editingCell.name}
                  onChange={(e) =>
                    setEditingCell({
                      ...editingCell,
                      name: e.target.value,
                      spec: { ...editingCell.spec, name: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-[#cbd5e1] px-2.5 py-2"
                />
              </label>
              <label className="space-y-1">
                <span>封装类型</span>
                <select
                  value={editingCell.spec.form}
                  onChange={(e) =>
                    setEditingCell({
                      ...editingCell,
                      spec: { ...editingCell.spec, form: e.target.value as CellForm },
                    })
                  }
                  className="w-full rounded-lg border border-[#cbd5e1] px-2.5 py-2"
                >
                  <option value="cylindrical">圆柱 cylindrical</option>
                  <option value="prismatic">方壳 prismatic</option>
                  <option value="blade">刀片 blade</option>
                  <option value="pouch">软包 pouch</option>
                </select>
              </label>
              <label className="space-y-1">
                <span>参考单价 (CNY)</span>
                <input
                  type="number"
                  step="0.1"
                  value={editingCell.spec.unitPriceCny ?? 0}
                  onChange={(e) =>
                    setEditingCell({
                      ...editingCell,
                      spec: { ...editingCell.spec, unitPriceCny: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-lg border border-[#cbd5e1] px-2.5 py-2 font-mono-num"
                />
              </label>
              <label className="space-y-1">
                <span>标称电压 (V)</span>
                <input
                  type="number"
                  step="0.05"
                  value={editingCell.spec.nominalVoltage}
                  onChange={(e) =>
                    setEditingCell({
                      ...editingCell,
                      spec: { ...editingCell.spec, nominalVoltage: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-lg border border-[#cbd5e1] px-2.5 py-2 font-mono-num"
                />
              </label>
              <label className="space-y-1">
                <span>容量 (Ah)</span>
                <input
                  type="number"
                  step="0.1"
                  value={editingCell.spec.capacityAh}
                  onChange={(e) =>
                    setEditingCell({
                      ...editingCell,
                      spec: { ...editingCell.spec, capacityAh: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-lg border border-[#cbd5e1] px-2.5 py-2 font-mono-num"
                />
              </label>
              <label className="space-y-1">
                <span>直径/宽度代理 (mm)</span>
                <input
                  type="number"
                  value={editingCell.spec.diameterMm}
                  onChange={(e) =>
                    setEditingCell({
                      ...editingCell,
                      spec: { ...editingCell.spec, diameterMm: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-lg border border-[#cbd5e1] px-2.5 py-2 font-mono-num"
                />
              </label>
              <label className="space-y-1">
                <span>高度 (mm)</span>
                <input
                  type="number"
                  value={editingCell.spec.heightMm}
                  onChange={(e) =>
                    setEditingCell({
                      ...editingCell,
                      spec: { ...editingCell.spec, heightMm: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-lg border border-[#cbd5e1] px-2.5 py-2 font-mono-num"
                />
              </label>
              <label className="col-span-2 flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  checked={editingCell.enabled}
                  onChange={(e) => setEditingCell({ ...editingCell, enabled: e.target.checked })}
                />
                <span>上架启用（编辑器用户可见并参与计算）</span>
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingCell(null)}
                className="rounded-lg border border-[#cbd5e1] px-4 py-2 text-[13px]"
              >
                取消
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = normalizeCatalogId(editingCell.id, 'cell');
                  await saveCatalogCell({
                    ...editingCell,
                    id,
                    spec: { ...editingCell.spec, id: id as CellSpec['id'] },
                  });
                  setEditingCell(null);
                  await loadTabData('cells');
                  await hydrateRuntimeCatalogFromCloud();
                  notify('电芯参数已保存到云端并立即生效');
                }}
                className="rounded-lg bg-[#1d4ed8] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#1e40af]"
              >
                保存
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit BMS Modal */}
      {editingBms && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/50 p-4">
          <div className="relative w-full max-w-lg rounded-xl border border-[#d8e0e8] bg-white p-6">
            <button
              type="button"
              onClick={() => setEditingBms(null)}
              className="absolute right-4 top-4 rounded p-1 text-[#64748b] hover:bg-[#f1f5f9]"
            >
              <X className="h-4 w-4" />
            </button>
            <h2 className="text-[17px] font-bold">编辑 BMS 型号与参考价</h2>
            <div className="mt-4 grid grid-cols-2 gap-3 text-[12.5px]">
              <label className="space-y-1">
                <span>品牌</span>
                <input
                  value={editingBms.model.brand}
                  onChange={(e) => {
                    const brand = e.target.value;
                    setEditingBms({
                      ...editingBms,
                      label: `${brand} ${editingBms.model.model}`.trim(),
                      model: { ...editingBms.model, brand },
                    });
                  }}
                  className="w-full rounded-lg border border-[#cbd5e1] px-2.5 py-2"
                />
              </label>
              <label className="space-y-1">
                <span>型号</span>
                <input
                  value={editingBms.model.model}
                  onChange={(e) => {
                    const model = e.target.value;
                    setEditingBms({
                      ...editingBms,
                      label: `${editingBms.model.brand} ${model}`.trim(),
                      model: { ...editingBms.model, model },
                    });
                  }}
                  className="w-full rounded-lg border border-[#cbd5e1] px-2.5 py-2"
                />
              </label>
              <label className="space-y-1">
                <span>持续电流 (A)</span>
                <input
                  type="number"
                  value={editingBms.model.currentA}
                  onChange={(e) =>
                    setEditingBms({
                      ...editingBms,
                      model: { ...editingBms.model, currentA: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-lg border border-[#cbd5e1] px-2.5 py-2 font-mono-num"
                />
              </label>
              <label className="space-y-1">
                <span>参考单价 (CNY)</span>
                <input
                  type="number"
                  value={editingBms.model.priceCny}
                  onChange={(e) =>
                    setEditingBms({
                      ...editingBms,
                      model: { ...editingBms.model, priceCny: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-lg border border-[#cbd5e1] px-2.5 py-2 font-mono-num"
                />
              </label>
              <label className="space-y-1">
                <span>最小串数 (S)</span>
                <input
                  type="number"
                  value={editingBms.model.seriesMin}
                  onChange={(e) =>
                    setEditingBms({
                      ...editingBms,
                      model: { ...editingBms.model, seriesMin: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-lg border border-[#cbd5e1] px-2.5 py-2 font-mono-num"
                />
              </label>
              <label className="space-y-1">
                <span>最大串数 (S)</span>
                <input
                  type="number"
                  value={editingBms.model.seriesMax}
                  onChange={(e) =>
                    setEditingBms({
                      ...editingBms,
                      model: { ...editingBms.model, seriesMax: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-lg border border-[#cbd5e1] px-2.5 py-2 font-mono-num"
                />
              </label>
              <label className="space-y-1">
                <span>端口类型</span>
                <select
                  value={editingBms.model.portType}
                  onChange={(e) =>
                    setEditingBms({
                      ...editingBms,
                      model: { ...editingBms.model, portType: e.target.value as BmsPortType },
                    })
                  }
                  className="w-full rounded-lg border border-[#cbd5e1] px-2.5 py-2"
                >
                  <option value="common">同口 common</option>
                  <option value="separate">分口 separate</option>
                </select>
              </label>
              <label className="flex items-center gap-2 pt-5">
                <input
                  type="checkbox"
                  checked={editingBms.enabled}
                  onChange={(e) => setEditingBms({ ...editingBms, enabled: e.target.checked })}
                />
                <span>上架启用</span>
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingBms(null)}
                className="rounded-lg border border-[#cbd5e1] px-4 py-2 text-[13px]"
              >
                取消
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = normalizeCatalogId(editingBms.id, 'bms');
                  await saveCatalogBms({
                    ...editingBms,
                    id,
                    model: { ...editingBms.model, id },
                  });
                  setEditingBms(null);
                  await loadTabData('bms');
                  await hydrateRuntimeCatalogFromCloud();
                  notify('BMS 参数已保存到云端并立即生效');
                }}
                className="rounded-lg bg-[#1d4ed8] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#1e40af]"
              >
                保存
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Component Modal */}
      {editingComp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/50 p-4">
          <div className="relative w-full max-w-lg rounded-xl border border-[#d8e0e8] bg-white p-6">
            <button
              type="button"
              onClick={() => setEditingComp(null)}
              className="absolute right-4 top-4 rounded p-1 text-[#64748b] hover:bg-[#f1f5f9]"
            >
              <X className="h-4 w-4" />
            </button>
            <h2 className="text-[17px] font-bold">编辑组件规格与模型 URL</h2>
            <div className="mt-4 grid grid-cols-2 gap-3 text-[12.5px]">
              <label className="col-span-2 space-y-1">
                <span>组件名称</span>
                <input
                  value={editingComp.name}
                  onChange={(e) =>
                    setEditingComp({
                      ...editingComp,
                      name: e.target.value,
                      spec: { ...editingComp.spec, name: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-[#cbd5e1] px-2.5 py-2"
                />
              </label>
              <label className="space-y-1">
                <span>宽度 (mm)</span>
                <input
                  type="number"
                  value={editingComp.spec.widthMm}
                  onChange={(e) =>
                    setEditingComp({
                      ...editingComp,
                      spec: { ...editingComp.spec, widthMm: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-lg border border-[#cbd5e1] px-2.5 py-2 font-mono-num"
                />
              </label>
              <label className="space-y-1">
                <span>高度 (mm)</span>
                <input
                  type="number"
                  value={editingComp.spec.heightMm}
                  onChange={(e) =>
                    setEditingComp({
                      ...editingComp,
                      spec: { ...editingComp.spec, heightMm: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-lg border border-[#cbd5e1] px-2.5 py-2 font-mono-num"
                />
              </label>
              <label className="space-y-1">
                <span>默认参考价 (CNY)</span>
                <input
                  type="number"
                  value={editingComp.defaultPriceCny ?? ''}
                  onChange={(e) =>
                    setEditingComp({
                      ...editingComp,
                      defaultPriceCny: e.target.value === '' ? undefined : Number(e.target.value),
                    })
                  }
                  className="w-full rounded-lg border border-[#cbd5e1] px-2.5 py-2 font-mono-num"
                />
              </label>
              <label className="flex items-center gap-2 pt-5">
                <input
                  type="checkbox"
                  checked={editingComp.enabled}
                  onChange={(e) => setEditingComp({ ...editingComp, enabled: e.target.checked })}
                />
                <span>上架启用</span>
              </label>
              <label className="col-span-2 space-y-1">
                <span>外部 3D 模型地址（可选 .glb / .gltf HTTPS 链接）</span>
                <input
                  type="url"
                  value={editingComp.modelUrl ?? ''}
                  onChange={(e) => setEditingComp({ ...editingComp, modelUrl: e.target.value })}
                  placeholder="https://cdn.example.com/models/anderson-sb50.glb"
                  className="w-full rounded-lg border border-[#cbd5e1] px-2.5 py-2"
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingComp(null)}
                className="rounded-lg border border-[#cbd5e1] px-4 py-2 text-[13px]"
              >
                取消
              </button>
              <button
                type="button"
                onClick={async () => {
                  await saveCatalogComponent(editingComp);
                  setEditingComp(null);
                  await loadTabData('components');
                  await hydrateRuntimeCatalogFromCloud();
                  notify('组件规格已保存到云端并立即生效');
                }}
                className="rounded-lg bg-[#1d4ed8] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#1e40af]"
              >
                保存
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-lg bg-[#0f172a] px-4 py-2.5 text-[13px] font-medium text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
