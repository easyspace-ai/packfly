import React, { useState } from 'react';
import { ArrowRight, Check, Layers } from 'lucide-react';
import { InteractivePackSandbox } from '../components/InteractivePackSandbox';
import { LanguageToggle } from '../components/LanguageToggle';
import { useI18n } from '../contexts/I18nContext';
import { submitLead } from '../services/cloudStore';
import { useAuth } from '../contexts/AuthContext';

interface LandingPageProps {
  onOpenAuth: () => void;
  onEnterEditor: () => void;
}

const HERO_IMG = '/src/assets/images/hero_pack_studio_1798691756036.jpg';
const WORKSHOP_IMG = '/src/assets/images/workshop_pack_assembly_1798691756334.jpg';
const EXPLODED_IMG = '/src/assets/images/demo_pack_exploded_1798691756250.jpg';

function SafeImage({
  src,
  alt,
  className,
  fallbackTitle,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle: string;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#e2e8f0] via-[#edf2f7] to-[#dbeafe] p-6 text-center text-[#334155] ${className ?? ''}`}
      >
        <Layers className="h-8 w-8 text-[#1d4ed8]" />
        <span className="mt-3 text-[13px] font-medium">{fallbackTitle}</span>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function LandingPage({ onOpenAuth, onEnterEditor }: LandingPageProps) {
  const { user } = useAuth();
  const { locale, tr } = useI18n();
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [contact, setContact] = useState('');
  const [planInterest, setPlanInterest] = useState<'free' | 'pro' | 'enterprise' | 'demo'>('pro');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const workflowSteps = [
    {
      index: '01',
      name: tr('接单台', 'Inquiry Desk'),
      desc: tr(
        '粘贴客户询盘原文，拆出电压、串并、容量、放电电流、异形尺寸与数量，一键生成可选方案。',
        'Paste raw customer messages to extract voltage, S/P config, capacity, discharge current, enclosure envelope, and quantity—generating viable pack options in one click.',
      ),
    },
    {
      index: '02',
      name: tr('设计台', 'Design Studio'),
      desc: tr(
        '3D 实时拖拽电芯阵列、自由多边形异形箱体、阶梯与凸盖、跨面组件，放置即自动联动开孔。',
        'Drag cell arrays in 3D, shape custom polygonal enclosures, configure stepped or domed lids, and mount multi-face components with live auto-cutouts.',
      ),
    },
    {
      index: '03',
      name: tr('报价台', 'Quote Desk'),
      desc: tr(
        '统一销售毛利率、增值税与阶梯折扣口径，报价台数字与导出的客户 PDF/HTML 报价单严丝合缝。',
        'Apply one unified margin, VAT, and volume-tier pricing engine so on-screen figures match exported customer quotes to the penny.',
      ),
    },
    {
      index: '04',
      name: tr('演示台', 'Demo Reel'),
      desc: tr(
        '分步装配动画、爆炸视图与参数字幕条，直接输出 9:16 竖版短视频或 16:9 客户汇报演示。',
        'Create step-by-step assembly animations, exploded views, and spec captions—exportable as 9:16 vertical clips or 16:9 sales presentations.',
      ),
    },
    {
      index: '05',
      name: tr('车间台', 'Workshop Pack'),
      desc: tr(
        '打包输出钣金展开 DXF、汇流片展开 DXF、支架孔位 DXF、采样落点 SVG、BOM 与合规清单。',
        'Export flat sheet-metal DXFs, busbar blank DXFs, holder hole patterns, B0–Bn sense-tap SVGs, BOM sheets, and compliance checklists in one ZIP.',
      ),
    },
  ];

  const pricingTiers = [
    {
      id: 'free' as const,
      name: tr('体验版', 'Starter'),
      price: locale === 'en' ? '$0' : '¥0',
      unit: tr('个人免费试用', 'Free trial'),
      desc: tr(
        '适合评估软件流程、验证排布与报价口径的中小团队。',
        'Ideal for evaluating layout workflows and quoting accuracy.',
      ),
      features: [
        tr('完整 5 大工作台在线使用', 'Full access to all 5 studio desks'),
        tr('21 款电芯库与自定义电芯录入', '21+ cell library & custom cell specs'),
        tr('云端保存个人工程与询盘', 'Cloud sync for personal projects & inquiries'),
        tr('基础报价单与制造文件导出', 'Standard quote & fabrication exports'),
      ],
      cta: tr('免费注册体验', 'Start for free'),
      featured: false,
    },
    {
      id: 'pro' as const,
      name: tr('专业版', 'Pro Factory'),
      price: locale === 'en' ? '$680' : '¥4,800',
      unit: tr('每厂 / 年', 'per factory / yr'),
      desc: tr(
        '面向日常高频接单的非标动力与储能 PACK 制造厂。',
        'Built for custom mobility & energy-storage pack manufacturers quoting daily.',
      ),
      features: [
        tr('云端无限工程、询盘与历史版本', 'Unlimited cloud projects, inquiries & revisions'),
        tr('企业私有价格库与阶梯折扣模板', 'Private cost overrides & volume discount tiers'),
        tr('品牌定制报价单与在线只读分享', 'Branded quotes & read-only client share links'),
        tr('优先获取新电芯、BMS 与合规规则库', 'Priority access to new cells, BMS & DFM rules'),
      ],
      cta: tr('预约开通专业版', 'Request Pro plan'),
      featured: true,
    },
    {
      id: 'enterprise' as const,
      name: tr('企业私有版', 'Enterprise'),
      price: tr('按需定制', 'Custom'),
      unit: tr('独立部署 / 买断或年费', 'Dedicated cloud or on-prem'),
      desc: tr(
        '适合多角色审批、对接自有 ERP/MES 与钣金厂折弯表的团队。',
        'For multi-team approvals, private ERP/MES integration, and custom bend tables.',
      ),
      features: [
        tr('多角色权限隔离（销售/工程/采购/车间）', 'Role-based access (Sales / Eng / Shop)'),
        tr('独立私有云部署与数据全权归属', 'Isolated deployment & full data ownership'),
        tr('专属钣金折弯扣除表与物料 Excel 同步', 'Custom K-factor bend tables & Excel catalog sync'),
        tr('定制 API 对接 ERP/MES 与选配器嵌入', 'API hooks for ERP/MES & embedded configurators'),
      ],
      cta: tr('联系方案顾问', 'Contact sales'),
      featured: false,
    },
  ];

  const handlePrimaryAction = () => {
    if (user) onEnterEditor();
    else onOpenAuth();
  };

  const scrollToSection = (id: string, presetPlan?: 'free' | 'pro' | 'enterprise' | 'demo') => {
    if (presetPlan) setPlanInterest(presetPlan);
    const el = document.getElementById(id);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleLeadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanName = name.trim();
    const cleanCompany = company.trim();
    const cleanContact = contact.trim();

    if (!cleanName) {
      setFormError(tr('请填写联系人姓名', 'Please enter your name'));
      return;
    }
    if (!cleanCompany) {
      setFormError(tr('请填写工厂或公司名称', 'Please enter your company or factory name'));
      return;
    }
    const isPhone = /^1[3-9]\d{9}$/.test(cleanContact) || /^\+?[0-9\-\s]{7,20}$/.test(cleanContact);
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanContact);
    if (!isPhone && !isEmail) {
      setFormError(tr('请填写有效的手机号或工作邮箱', 'Please enter a valid phone number or work email'));
      return;
    }

    setSubmitting(true);
    try {
      await submitLead({
        name: cleanName,
        company: cleanCompany,
        contact: cleanContact,
        planInterest,
        message:
          message.trim() || tr('预约产品演示与商业版咨询', 'Product demo & commercial plan inquiry'),
      });
      setSubmitted(true);
      setName('');
      setCompany('');
      setContact('');
      setMessage('');
    } catch {
      setFormError(tr('提交失败，请检查网络连接后重试', 'Submission failed. Please check your connection and retry.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="cad-scroll h-full w-full overflow-y-auto overflow-x-hidden bg-[#f6f8fb] text-[#0f172a] select-text">
      {/* Top Bar Contract: strictly 3 zones, gap-8, single-line controls */}
      <header className="sticky top-0 z-30 border-b border-[#e2e8f0] bg-[#f6f8fb]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-8 px-6">
          <a
            href="#top"
            className="text-[17px] font-bold tracking-tight text-[#0f172a] whitespace-nowrap shrink-0"
          >
            {tr('排芯 OpenPack', 'OpenPack')}
          </a>

          <nav
            aria-label={tr('官网导航', 'Main navigation')}
            className="hidden items-center gap-7 text-[14px] font-medium text-[#475569] md:flex"
          >
            <button
              type="button"
              onClick={() => scrollToSection('sandbox')}
              className="transition-colors hover:text-[#0f172a] hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0"
            >
              {tr('在线体验', 'Live Demo')}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('capabilities')}
              className="transition-colors hover:text-[#0f172a] hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0"
            >
              {tr('核心能力', 'Capabilities')}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('workflow')}
              className="transition-colors hover:text-[#0f172a] hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0"
            >
              {tr('交付流程', 'Workflow')}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('pricing')}
              className="transition-colors hover:text-[#0f172a] hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0"
            >
              {tr('定价方案', 'Pricing')}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('contact', 'demo')}
              className="transition-colors hover:text-[#0f172a] hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0"
            >
              {tr('联系咨询', 'Contact')}
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <LanguageToggle variant="website" />
            <button
              type="button"
              onClick={handlePrimaryAction}
              className="rounded-lg bg-[#1d4ed8] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#1e40af] whitespace-nowrap shrink-0"
            >
              {user ? tr('进入编辑器', 'Open Studio') : tr('登录 / 注册', 'Sign in')}
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="mx-auto max-w-[1200px] px-6 pb-16 pt-12 lg:pb-20 lg:pt-16">
          <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
            <div className="flex flex-col justify-center lg:col-span-5">
              <div className="text-[13px] font-medium text-[#475569]">
                {tr('非标锂电池 PACK 接单出图工作台', 'Custom Lithium Battery Pack Studio')}
              </div>
              <h1
                className="mt-4 font-bold leading-[1.14] tracking-tight text-[#0f172a]"
                style={{ fontSize: 'clamp(2.25rem, 3.8vw, 3.35rem)', textWrap: 'balance' }}
              >
                {tr(
                  '从客户一句话询盘，到可报价下料的 3D 交付包',
                  'From raw RFQ to quote-ready 3D battery pack delivery',
                )}
              </h1>
              <p className="mt-5 max-w-[46ch] text-[15.5px] leading-[1.7] text-[#475569]">
                {tr(
                  '为中小非标动力与储能 PACK 厂打造：询盘拆单、异形箱体与组件排布、自动开孔与汇流排、统一含税毛利报价、装配演示视频与钣金展开 DXF 一站完成。',
                  'Built for custom mobility and energy-storage pack makers: parse inquiries, lay out cells in custom enclosures, generate busbars and cutouts, price with unified margin & tax logic, and export flat DXFs.',
                )}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={handlePrimaryAction}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#1d4ed8] px-6 py-3 text-[14px] font-semibold text-white transition-colors hover:bg-[#1e40af] whitespace-nowrap shrink-0"
                >
                  <span>{user ? tr('打开我的 3D 工作台', 'Open my 3D studio') : tr('注册登录，进入编辑器', 'Sign up & open studio')}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('sandbox')}
                  className="px-2 py-2.5 text-[14px] font-medium text-[#334155] transition-colors hover:text-[#1d4ed8] hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0"
                >
                  {tr('在线试配 3D 电池包', 'Try live 3D configurator')}
                </button>
              </div>
              <div className="mt-6 text-[12.5px] text-[#64748b]">
                {tr(
                  '浏览器即开即用 · 支持云端保存工程与询盘 · 本地数据一键上云',
                  'Runs in your browser · Cloud-synced projects & inquiries · One-click local migration',
                )}
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="h-full overflow-hidden rounded-xl border border-[#d8e0e8] bg-white">
                <SafeImage
                  src={HERO_IMG}
                  alt={tr(
                    '定制工业级锂电池包内部电芯阵列、紫铜汇流排与 BMS 结构展示',
                    'Industrial custom lithium battery pack with cell array, copper busbars, and BMS',
                  )}
                  fallbackTitle={tr('3D 电池包排布与结构工程视图', '3D Battery Pack Engineering View')}
                  className="h-full min-h-[280px] w-full object-cover lg:min-h-[420px]"
                />
              </div>
            </div>
          </div>

          {/* 4-column quantified metric strip placed full-width below hero split */}
          <div className="mt-14 grid grid-cols-2 gap-6 border-t border-b border-[#dbe3ec] py-7 lg:grid-cols-4">
            <div>
              <div className="text-[28px] font-bold font-mono-num tracking-tight text-[#0f172a]">
                {tr('10 分钟', '10 min')}
              </div>
              <div className="mt-1 text-[13px] text-[#475569]">
                {tr('询盘到客户报价方案包目标耗时', 'Target time from RFQ to quote pack')}
              </div>
            </div>
            <div>
              <div className="text-[28px] font-bold font-mono-num tracking-tight text-[#0f172a]">
                {tr('21+ 款', '21+')}
              </div>
              <div className="mt-1 text-[13px] text-[#475569]">
                {tr('内置圆柱/方壳/刀片/软包电芯库', 'Cylindrical, prismatic, blade & pouch cells')}
              </div>
            </div>
            <div>
              <div className="text-[28px] font-bold font-mono-num tracking-tight text-[#0f172a]">
                {tr('1,000 支', '1,000')}
              </div>
              <div className="mt-1 text-[13px] text-[#475569]">
                {tr('大阵列实例化实时排布编辑上限', 'Instanced cell array live editing limit')}
              </div>
            </div>
            <div>
              <div className="text-[28px] font-bold font-mono-num tracking-tight text-[#0f172a]">
                {tr('9+ 份', '9+ files')}
              </div>
              <div className="mt-1 text-[13px] text-[#475569]">
                {tr('车间交付包自动生成制造文件数', 'Auto-generated workshop delivery files')}
              </div>
            </div>
          </div>
        </section>

        {/* Live Interactive 3D Configurator Sandbox */}
        <InteractivePackSandbox
          hasSignedInUser={Boolean(user)}
          onOpenWithSnapshot={handlePrimaryAction}
        />

        {/* Core Capabilities - Asymmetric Bento Grid */}
        <section id="capabilities" className="border-t border-[#e2e8f0] bg-[#f6f8fb] py-20">
          <div className="mx-auto max-w-[1200px] px-6">
            <div className="max-w-2xl">
              <div className="text-[13px] font-medium text-[#475569]">
                {tr('核心能力', 'Capabilities')}
              </div>
              <h2
                className="mt-2 text-[30px] font-bold leading-[1.2] tracking-tight text-[#0f172a]"
                style={{ textWrap: 'balance' }}
              >
                {tr(
                  '告别 Excel 算价与手工拼 CAD，一套工具打通销售与工程',
                  'Replace spreadsheet quoting and manual CAD stitching in one workspace',
                )}
              </h2>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-3">
              {/* Wide marquee capability */}
              <div className="overflow-hidden rounded-xl border border-[#e2e8f0] bg-white lg:col-span-2">
                <div className="grid h-full grid-cols-1 items-stretch md:grid-cols-2">
                  <div className="flex flex-col justify-between p-7">
                    <div>
                      <h3 className="text-[20px] font-semibold tracking-tight text-[#0f172a]">
                        {tr('01. 异形 3D 排布与自动联动开孔', '01. Custom 3D layout & auto-cutouts')}
                      </h3>
                      <p className="mt-3 text-[14.5px] leading-[1.7] text-[#475569]">
                        {tr(
                          '支持自由多边形箱体轮廓 2D/3D 直接拖拽、阶梯盖与凸盖净高校验、禁布区避让。提手、防水接头、开关跨面放置后自动同步 CUT 图层开孔与开孔清单。',
                          'Drag polygonal enclosure outlines in 2D/3D, check stepped and domed lid clearances, and route around keep-out zones. Placing handles, glands, and switches automatically generates CUT-layer openings.',
                        )}
                      </p>
                    </div>
                    <div className="mt-6 text-[12.5px] text-[#64748b]">
                      {tr(
                        '多边形 5mm 吸附 · 自交回滚 · 凹角两件式展开',
                        '5mm grid snapping · Self-intersection guard · Two-piece concave unfolds',
                      )}
                    </div>
                  </div>
                  <div className="min-h-[240px]">
                    <SafeImage
                      src={EXPLODED_IMG}
                      alt={tr(
                        '电池包阶梯盖板、汇流排、电芯阵列、支架与底壳爆炸结构图',
                        'Exploded view of battery pack lid, busbars, cell array, holders, and base shell',
                      )}
                      fallbackTitle={tr('阶梯盖与组件爆炸结构视图', 'Exploded Pack Architecture')}
                      className="h-full w-full object-cover"
                    />
                  </div>
                </div>
              </div>

              {/* Single column capability */}
              <div className="flex flex-col justify-between rounded-xl border border-[#e2e8f0] bg-white p-7">
                <div>
                  <h3 className="text-[20px] font-semibold tracking-tight text-[#0f172a]">
                    {tr('02. 询盘智能拆单与选芯推荐', '02. Inquiry parsing & cell matching')}
                  </h3>
                  <p className="mt-3 text-[14.5px] leading-[1.7] text-[#475569]">
                    {tr(
                      '直接粘贴微信/邮件询盘原文，自动提取电压、串并、容量、持续电流、箱体尺寸与特殊要求，标注置信度与原文对照，一键生成可编辑排布方案。',
                      'Paste raw emails or messages to extract voltage, S/P count, capacity, current, dimensions, and special notes—then spin up editable layout candidates in one click.',
                    )}
                  </p>
                </div>
                <div className="mt-6 text-[12.5px] text-[#64748b]">
                  {tr(
                    '规则解析兜底 · 选芯评分 · 客户尺寸差值报告',
                    'Rule-based fallback · Cell scoring · Envelope delta report',
                  )}
                </div>
              </div>

              {/* Single column capability */}
              <div className="flex flex-col justify-between rounded-xl border border-[#e2e8f0] bg-white p-7">
                <div>
                  <h3 className="text-[20px] font-semibold tracking-tight text-[#0f172a]">
                    {tr('03. 统一报价与云端多端同步', '03. Unified quoting & cloud sync')}
                  </h3>
                  <p className="mt-3 text-[14.5px] leading-[1.7] text-[#475569]">
                    {tr(
                      '报价台与导出报价单共用同一套含税毛利与阶梯折扣算法，杜绝前后报价偏差。登录后工程方案、询盘档案与私有单价自动同步至云端。',
                      'Your live quote desk and exported quote documents share the exact same margin, tax, and tier formula—synced securely across devices with private price overrides.',
                    )}
                  </p>
                </div>
                <div className="mt-6 text-[12.5px] text-[#64748b]">
                  {tr(
                    '销售毛利公式 · 阶梯折扣 · 私有价格覆盖',
                    'Gross margin math · Volume tiers · Private cost library',
                  )}
                </div>
              </div>

              {/* Wide marquee capability */}
              <div className="overflow-hidden rounded-xl border border-[#e2e8f0] bg-white lg:col-span-2">
                <div className="grid h-full grid-cols-1 items-stretch md:grid-cols-2">
                  <div className="flex flex-col justify-between p-7">
                    <div>
                      <h3 className="text-[20px] font-semibold tracking-tight text-[#0f172a]">
                        {tr('04. DFM 体检、合规筛查与车间交付', '04. DFM checks & workshop delivery')}
                      </h3>
                      <p className="mt-3 text-[14.5px] leading-[1.7] text-[#475569]">
                        {tr(
                          '实时核算碰撞干涉、膨胀余量、汇流排温升、采样线序与贴标唯一编码完整性；一键导出包含展开 DXF、采样图、BOM、STL 与 STEP 的完整车间 ZIP 包。',
                          'Catch collisions, swelling margins, busbar heating, sense-wire ordering, and label ID issues in real time. Export flat DXFs, sense SVGs, BOMs, STLs, and STEPs in one ZIP.',
                        )}
                      </p>
                    </div>
                    <div className="mt-6 text-[12.5px] text-[#64748b]">
                      {tr(
                        'B0–Bn 采样落点图 · 温升估算 · 阻断项导出留痕',
                        'B0–Bn tap maps · Temp-rise estimate · Blocking audit log',
                      )}
                    </div>
                  </div>
                  <div className="min-h-[240px]">
                    <SafeImage
                      src={WORKSHOP_IMG}
                      alt={tr(
                        '现代化的锂电池 PACK 工程组装与检验车间',
                        'Modern lithium battery pack assembly and quality inspection workshop',
                      )}
                      fallbackTitle={tr('车间装配与交付验证', 'Workshop Assembly & Validation')}
                      className="h-full w-full object-cover"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Workflow Section */}
        <section id="workflow" className="border-t border-[#e2e8f0] bg-white py-20">
          <div className="mx-auto max-w-[1200px] px-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-2xl">
                <div className="text-[13px] font-medium text-[#475569]">
                  {tr('交付流程', 'Workflow')}
                </div>
                <h2 className="mt-2 text-[30px] font-bold leading-[1.2] tracking-tight text-[#0f172a]">
                  {tr(
                    '五个工作台，覆盖非标电池包接单全链路',
                    'Five desks covering the complete custom pack order cycle',
                  )}
                </h2>
              </div>
              <button
                type="button"
                onClick={handlePrimaryAction}
                className="text-[14px] font-semibold text-[#1d4ed8] transition-colors hover:text-[#1e40af] hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0"
              >
                {user ? tr('回到编辑器 →', 'Back to studio →') : tr('立即登录后体验 →', 'Sign in to start →')}
              </button>
            </div>

            <div className="mt-10 divide-y divide-[#dbe3ec] border-t border-b border-[#dbe3ec]">
              {workflowSteps.map((step) => (
                <div
                  key={step.index}
                  className="grid grid-cols-1 gap-3 py-6 md:grid-cols-12 md:items-baseline"
                >
                  <div className="font-mono-num text-[14px] font-semibold text-[#1d4ed8] md:col-span-1">
                    {step.index}
                  </div>
                  <div className="text-[18px] font-semibold text-[#0f172a] md:col-span-3">
                    {step.name}
                  </div>
                  <p className="text-[14.5px] leading-[1.65] text-[#475569] md:col-span-8">
                    {step.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Pricing Section */}
        <section id="pricing" className="border-t border-[#e2e8f0] bg-[#f6f8fb] py-20">
          <div className="mx-auto max-w-[1200px] px-6">
            <div className="max-w-2xl">
              <div className="text-[13px] font-medium text-[#475569]">
                {tr('定价方案', 'Pricing')}
              </div>
              <h2 className="mt-2 text-[30px] font-bold leading-[1.2] tracking-tight text-[#0f172a]">
                {tr(
                  '按工厂阶段灵活选择，先免费上手再升级',
                  'Flexible plans for every stage—start free, scale with your factory',
                )}
              </h2>
            </div>

            <div className="mt-12 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-3">
              {pricingTiers.map((tier) => (
                <div
                  key={tier.id}
                  className={`flex flex-col rounded-xl border p-7 ${
                    tier.featured
                      ? 'border-[#1d4ed8] bg-[#f8fbff]'
                      : 'border-[#e2e8f0] bg-white'
                  }`}
                >
                  <div className="text-[15px] font-semibold text-[#0f172a]">{tier.name}</div>
                  <div className="mt-4 flex items-baseline gap-2">
                    <span className="font-mono-num text-[32px] font-bold tracking-tight text-[#0f172a]">
                      {tier.price}
                    </span>
                    <span className="text-[13px] text-[#64748b]">{tier.unit}</span>
                  </div>
                  <p className="mt-3 text-[14px] leading-[1.6] text-[#475569]">{tier.desc}</p>

                  <ul className="mt-6 flex-1 space-y-3 border-t border-[#e2e8f0] pt-6 text-[13.5px] text-[#334155]">
                    {tier.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#1d4ed8]" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>

                  <button
                    type="button"
                    onClick={() => {
                      if (tier.id === 'free') handlePrimaryAction();
                      else scrollToSection('contact', tier.id);
                    }}
                    className={`mt-8 w-full rounded-lg px-4 py-2.5 text-[13.5px] font-semibold transition-colors whitespace-nowrap ${
                      tier.featured
                        ? 'bg-[#1d4ed8] text-white hover:bg-[#1e40af]'
                        : 'border border-[#cbd5e1] bg-white text-[#0f172a] hover:bg-[#f8fafc]'
                    }`}
                  >
                    {tier.id === 'free' && user ? tr('进入编辑器', 'Open Studio') : tier.cta}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Contact / Lead Capture */}
        <section id="contact" className="border-t border-[#e2e8f0] bg-white py-20">
          <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-12 px-6 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <div className="text-[13px] font-medium text-[#475569]">
                {tr('联系与演示', 'Contact & Demo')}
              </div>
              <h2 className="mt-2 text-[30px] font-bold leading-[1.2] tracking-tight text-[#0f172a]">
                {tr('预约一对一工厂流程演示', 'Book a tailored walkthrough')}
              </h2>
              <p className="mt-4 text-[14.5px] leading-[1.7] text-[#475569]">
                {tr(
                  '留下工厂信息与常见电池包规格，我们会准备对应电芯与箱体方案进行实操演示，并协助评估私有物料库与报价单模板迁移方案。',
                  'Share your typical pack specs and we will run a live walkthrough using matching cells and enclosures, plus help plan your private catalog and quote template migration.',
                )}
              </p>
              <div className="mt-8 space-y-2 border-t border-[#dbe3ec] pt-6 text-[13.5px] text-[#475569]">
                <div>
                  {tr(
                    '适用场景：两轮/三轮动力 · 便携储能 · AGV 机器人 · 叉车与特种车辆',
                    'Industries: E-mobility · Portable storage · AGV robotics · Industrial vehicles',
                  )}
                </div>
                <div>
                  {tr(
                    '部署方式：云端 SaaS · 客户私有服务器单机或内网部署',
                    'Deployment: Cloud SaaS · Dedicated private cloud or on-prem',
                  )}
                </div>
              </div>
            </div>

            <div className="lg:col-span-7">
              {submitted ? (
                <div className="rounded-xl border border-[#a7f3d0] bg-[#ecfdf5] p-8 text-[#065f46]">
                  <h3 className="text-[20px] font-semibold">
                    {tr('需求已收到', 'Request received')}
                  </h3>
                  <p className="mt-2 text-[14px] leading-relaxed">
                    {tr(
                      '感谢咨询排芯 OpenPack，我们已将你的预约信息安全保存至云端，会尽快通过你留下的方式联系安排演示。',
                      'Thanks for reaching out to OpenPack. Your details have been saved securely and our team will contact you shortly to schedule a demo.',
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => setSubmitted(false)}
                    className="mt-5 rounded-lg bg-[#059669] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#047857]"
                  >
                    {tr('继续提交其他需求', 'Submit another inquiry')}
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={handleLeadSubmit}
                  noValidate
                  className="rounded-xl border border-[#d8e0e8] bg-white p-7"
                >
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="space-y-1.5 text-[13px]">
                      <span className="font-medium text-[#334155]">
                        {tr('联系人姓名', 'Contact name')}
                      </span>
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        maxLength={80}
                        placeholder={tr('如：张经理', 'e.g. Alex Chen')}
                        className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2.5 text-[14px] text-[#0f172a] outline-none transition-colors focus:border-[#1d4ed8]"
                      />
                    </label>
                    <label className="space-y-1.5 text-[13px]">
                      <span className="font-medium text-[#334155]">
                        {tr('工厂 / 公司名称', 'Company / Factory')}
                      </span>
                      <input
                        type="text"
                        value={company}
                        onChange={(e) => setCompany(e.target.value)}
                        maxLength={120}
                        placeholder={tr('如：深圳XX新能源科技有限公司', 'e.g. Apex Energy Packs Ltd.')}
                        className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2.5 text-[14px] text-[#0f172a] outline-none transition-colors focus:border-[#1d4ed8]"
                      />
                    </label>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="space-y-1.5 text-[13px]">
                      <span className="font-medium text-[#334155]">
                        {tr('手机号或工作邮箱', 'Phone or work email')}
                      </span>
                      <input
                        type="text"
                        value={contact}
                        onChange={(e) => setContact(e.target.value)}
                        maxLength={120}
                        placeholder={tr('13800138000 或 name@company.com', '+1 555 0100 or name@company.com')}
                        className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2.5 text-[14px] text-[#0f172a] outline-none transition-colors focus:border-[#1d4ed8]"
                      />
                    </label>
                    <label className="space-y-1.5 text-[13px]">
                      <span className="font-medium text-[#334155]">
                        {tr('意向方案', 'Interested plan')}
                      </span>
                      <select
                        value={planInterest}
                        onChange={(e) =>
                          setPlanInterest(e.target.value as 'free' | 'pro' | 'enterprise' | 'demo')
                        }
                        className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2.5 text-[14px] text-[#0f172a] outline-none transition-colors focus:border-[#1d4ed8]"
                      >
                        <option value="demo">{tr('预约产品演示', 'Product demo')}</option>
                        <option value="pro">{tr('专业版（每厂按年订阅）', 'Pro Factory (Annual)')}</option>
                        <option value="enterprise">{tr('企业私有版 / ERP 对接', 'Enterprise / ERP integration')}</option>
                        <option value="free">{tr('免费体验与咨询', 'Free trial & consultation')}</option>
                      </select>
                    </label>
                  </div>

                  <label className="mt-4 block space-y-1.5 text-[13px]">
                    <span className="font-medium text-[#334155]">
                      {tr('业务场景或需求说明', 'Pack specs or notes')}
                    </span>
                    <textarea
                      rows={3}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      maxLength={1000}
                      placeholder={tr(
                        '例如：主做 48V/60V 两轮与 AGV 异形包，想了解私有电芯价格库和报价单定制...',
                        'e.g. Custom 48V/60V e-mobility and AGV packs, looking for private cost library and branded quotes...',
                      )}
                      className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2.5 text-[14px] text-[#0f172a] outline-none transition-colors focus:border-[#1d4ed8]"
                    />
                  </label>

                  {formError && (
                    <div
                      role="alert"
                      className="mt-4 rounded-lg border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-[12.5px] text-[#b42318]"
                    >
                      {formError}
                    </div>
                  )}

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
                    <span className="text-[12px] text-[#64748b]">
                      {tr(
                        '提交后我们仅用于安排产品演示与方案沟通',
                        'Used solely to coordinate your demo and quote consultation.',
                      )}
                    </span>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="rounded-lg bg-[#1d4ed8] px-5 py-2.5 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#1e40af] disabled:opacity-60 whitespace-nowrap shrink-0"
                    >
                      {submitting ? tr('正在提交...', 'Submitting...') : tr('提交预约', 'Request demo')}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#e2e8f0] bg-[#f6f8fb] py-10">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-6 text-[13px] text-[#64748b]">
          <div className="font-semibold text-[#0f172a]">{tr('排芯 OpenPack', 'OpenPack')}</div>
          <div className="flex flex-wrap items-center gap-6">
            <button
              type="button"
              onClick={() => scrollToSection('sandbox')}
              className="transition-colors hover:text-[#0f172a]"
            >
              {tr('在线体验', 'Live Demo')}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('capabilities')}
              className="transition-colors hover:text-[#0f172a]"
            >
              {tr('核心能力', 'Capabilities')}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('workflow')}
              className="transition-colors hover:text-[#0f172a]"
            >
              {tr('交付流程', 'Workflow')}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('pricing')}
              className="transition-colors hover:text-[#0f172a]"
            >
              {tr('定价方案', 'Pricing')}
            </button>
            <button
              type="button"
              onClick={handlePrimaryAction}
              className="transition-colors hover:text-[#0f172a]"
            >
              {user ? tr('进入编辑器', 'Open Studio') : tr('登录 / 注册', 'Sign in')}
            </button>
          </div>
          <div className="flex items-center gap-4">
            <LanguageToggle variant="website" />
            <span>© {new Date().getFullYear()} OpenPack Studio</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
