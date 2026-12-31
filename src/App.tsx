import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  Cable,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Copy,
  CopyPlus,
  Eye,
  FolderOpen,
  LayoutGrid,
  Layers,
  Captions,
  Maximize2,
  Minus,
  Monitor,
  Moon,
  Move,
  MousePointer2,
  Pause,
  Pentagon,
  Play,
  Plus,
  Redo2,
  RefreshCw,
  Repeat,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Square,
  Sun,
  Undo2,
  Video,
} from 'lucide-react';
import { BomAuditModal } from './components/BomAuditModal';
import {
  DOCK_STORAGE_KEY,
  DockLayoutV2,
  DockPanelId,
  DockWorkspace,
  createBottomDockLayout,
  createDefaultDockLayout,
  createFocusDockLayout,
  loadDockLayout,
} from './components/DockWorkspace';
import { InspectorDrawer, InspectorTabId } from './components/InspectorDrawer';
import { OutlineEditor } from './components/OutlineEditor';
import { fillOutlineCells, polygonBBox, rectOutline } from './utils/outline';
import {
  clampKeepOut,
  createKeepOut,
  deleteVertex as deleteOutlineVertex,
  insertVertexAtEdge,
  isValidDragOutline,
  moveVertex as moveOutlineVertex,
  remapComponentsForOutline,
  resizeEdgeLength,
} from './utils/outlineDrag';
import { NewProjectModal, NewProjectPayload } from './components/NewProjectModal';
import { ProjectSwitcher } from './components/ProjectSwitcher';
import { QuoteDesk, WorkshopDesk } from './components/StudioDesks';
import { InquiryDesk } from './components/InquiryDesk';
import {
  advanceStatus,
  appendEvent,
  createInquiry,
  loadInquiries,
  mergeInquiries,
  saveInquiries,
} from './utils/inquiryStore';
import { generatePlan } from './utils/inquiryPlan';
import { buildQuoteHtml } from './export/quoteReport';
import {
  HealthDockPanel,
  LayersDockPanel,
  PresetTemplate,
  ProjectsDockPanel,
  SavedPackProject,
} from './components/StudioPanels';
import { WorkflowStrip } from './components/WorkflowStrip';
import { PackViewport3D } from './three/PackViewport3D';
import {
  ResolvedTheme,
  ThemeMode,
  applyThemeMode,
  loadThemeMode,
  nextThemeMode,
  themeModeLabel,
} from './utils/theme';
import { validateCutouts } from './three/extraMeshes';
import { effectiveCutouts } from './utils/componentCutouts';
import { adaptBlueflyToSnapshot, BlueflyDesignInput, BlueflyDesignOutput } from './adapters/blueflyAdapter';
import {
  BusbarConfig,
  CameraViewPreset,
  CellColorMode,
  CellInstance,
  CellModelId,
  CutoutFace,
  CutoutShape,
  EnclosureColors,
  EnclosureComponentInstance,
  EnclosureComponentType,
  EnclosureCutout,
  EnclosureDims,
  EnclosureFace,
  EnclosureFinish,
  EnclosureMode,
  EnclosureShape,
  GridPattern,
  Inquiry,
  InteractionMode,
  ManualBusbarLink,
  OutlinePoint,
  OutlineSelection,
  PackSnapshot,
  SectionAxis,
  VisibilityConfig,
} from './types/pack';
import {
  COMPONENT_SPECS,
  DEFAULT_ENCLOSURE_COLORS,
  createDefaultComponents,
  validateEnclosureComponents,
} from './utils/enclosureComponents';
import {
  deriveSurfaces,
  legacyFaceToSurfaceId,
  normalizeComponents,
  surfaceToLegacyFace,
} from './utils/surfaces';
import {
  CELL_SPECS,
  checkCandidatePlacement,
  computeAutoFitEnclosure,
  computePackStats,
  createDefaultSnapshot,
  evaluateClearances,
  generateMatrixCells,
  getPitch,
  loadSnapshotFromStorage,
  resolveSpec,
  round2,
  saveSnapshotToStorage,
} from './utils/packMath';
import {
  computeBom,
  estimateBusbarThermal,
  exportProjectJson,
  runDfmAudit,
} from './utils/packEngineering';
import { parsePackSnapshot } from './io/schema';
import { decodeShare, encodeShare } from './export/shareCodec';
import { encodeGif } from './export/gif';
import { downloadBlob, openQuoteReport } from './export/delivery';
import { loadPriceOverrides, savePriceOverrides, type PriceOverrides } from './data/prices';
import {
  ASSEMBLY_STEPS,
  DEMO_DURATIONS,
  EXPORT_ASPECTS,
  assemblyStepStartProgress,
  clampDemoZoom,
  demoFrameAt,
  demoZoomFromPinch,
  demoZoomFromWheel,
  fillDemoDetail,
  type DemoScriptId,
  type ExportAspectId,
} from './utils/demoTimeline';
import {
  DEFAULT_SUBTITLE_STYLE,
  SUBTITLE_COLOR_PRESETS,
  hexToRgba,
  loadSubtitleStyle,
  saveSubtitleStyle,
  subtitleFitScale,
  subtitleLayout,
  type SubtitlePosition,
  type SubtitleStyle,
} from './utils/subtitleStyle';
import { ACTIVE_PROJECT_KEY, PROJECTS_KEY, formatTimeNow, loadSavedProjects } from './utils/projectStore';
import { DEMO_FRAME_BOTTOM_RESERVE, aspectFrameRect } from './utils/demoFraming';
import { AccountMenu } from './components/AccountMenu';
import { LanguageToggle } from './components/LanguageToggle';
import { useAuth } from './contexts/AuthContext';
import { useI18n } from './contexts/I18nContext';
import {
  fmtCellName,
  fmtComponentShortName,
  fmtExportAspectLabel,
  fmtSubtitleColorLabel,
} from './utils/i18nData';
import {
  deleteCloudProject,
  listCloudInquiries,
  listCloudProjects,
  loadCloudPriceOverrides,
  saveCloudInquiry,
  saveCloudPriceOverrides,
  saveCloudProject,
} from './services/cloudStore';

type DeskId = 'design' | 'intake' | 'quote' | 'demo' | 'workshop';

const DESK_TABS: Array<{ id: DeskId; label: string; labelEn: string }> = [
  { id: 'design', label: '设计', labelEn: 'Design' },
  { id: 'intake', label: '接单', labelEn: 'Inquiry' },
  { id: 'quote', label: '报价', labelEn: 'Quote' },
  { id: 'demo', label: '演示', labelEn: 'Demo' },
  { id: 'workshop', label: '车间', labelEn: 'Workshop' },
];

const RAIL_TOOLS: Array<{ id: InteractionMode; label: string; labelEn: string; key: string; icon: typeof MousePointer2 }> = [
  { id: 'orbit', label: '视角旋转', labelEn: 'Orbit view', key: '1', icon: MousePointer2 },
  { id: 'move', label: '拖动电芯', labelEn: 'Move cell', key: '2', icon: Move },
  { id: 'copy', label: '单个复制', labelEn: 'Copy cell', key: '3', icon: Copy },
  { id: 'batchCopy', label: '整体复制(横/纵)', labelEn: 'Batch copy (row/col)', key: '6', icon: CopyPlus },
  { id: 'polarity', label: '翻转极性', labelEn: 'Flip polarity', key: '4', icon: RefreshCw },
  { id: 'component', label: '面板组件', labelEn: 'Components', key: '5', icon: Box },
  { id: 'wiring', label: '手工走线', labelEn: 'Manual wiring', key: 'W', icon: Cable },
  { id: 'enclosure', label: '箱体异形拖拽', labelEn: 'Edit enclosure outline', key: '7', icon: Pentagon },
];

export default function App({
  onBackToHome,
  onOpenAdmin,
}: {
  onBackToHome?: () => void;
  onOpenAdmin?: () => void;
} = {}) {
  const { user, authReady } = useAuth();
  const { locale, isEn, tr } = useI18n();
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const cloudHydratedUidRef = useRef<string | null>(null);
  const priceSyncTimerRef = useRef<number | null>(null);
  const initialBootstrap = useMemo(() => {
    const storedList = loadSavedProjects();
    let storedActiveId = '';
    try {
      storedActiveId = localStorage.getItem(ACTIVE_PROJECT_KEY) ?? '';
    } catch {
      // ignore
    }
    const matched = storedList.find((p) => p.id === storedActiveId) ?? storedList[0] ?? null;
    if (matched) {
      return {
        snapshot: matched.snapshot,
        name: matched.name,
        activeId: matched.id,
        projects: storedList,
      };
    }
    const fallbackSnap = loadSnapshotFromStorage() ?? createDefaultSnapshot();
    const defaultId = 'proj_default';
    const defaultSpec = CELL_SPECS[fallbackSnap.cellModelId];
    const defaultStats = computePackStats(fallbackSnap.cells, defaultSpec, fallbackSnap.enclosure, 1.5);
    const seedEntry: SavedPackProject = {
      id: defaultId,
      name: '演示动力包',
      updatedAt: Date.now(),
      snapshot: fallbackSnap,
      summary: `${defaultStats.seriesCount}S${Math.round(defaultStats.avgParallel)}P · ${defaultStats.cellCount}支 · ${defaultStats.energyKwh}kWh`,
    };
    return {
      snapshot: fallbackSnap,
      name: seedEntry.name,
      activeId: defaultId,
      projects: [seedEntry],
    };
  }, []);

  const [snapshot, setSnapshot] = useState<PackSnapshot>(initialBootstrap.snapshot);
  const [past, setPast] = useState<PackSnapshot[]>([]);
  const [future, setFuture] = useState<PackSnapshot[]>([]);

  const [activeDesk, setActiveDesk] = useState<DeskId>('design');
  const [activeProjectId, setActiveProjectId] = useState<string>(initialBootstrap.activeId);
  const [projectName, setProjectName] = useState<string>(initialBootstrap.name);
  const [savedProjects, setSavedProjects] = useState<SavedPackProject[]>(initialBootstrap.projects);
  const [inquiries, setInquiries] = useState<Inquiry[]>(() => loadInquiries());
  const [activeInquiryId, setActiveInquiryId] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState(() => formatTimeNow());
  const [dockLayout, setDockLayout] = useState<DockLayoutV2>(() => loadDockLayout());
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => loadThemeMode());
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() =>
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
  );
  useEffect(() => {
    setResolvedTheme(applyThemeMode(themeMode));
    if (themeMode !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setResolvedTheme(applyThemeMode('system'));
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [themeMode]);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [cellsLocked, setCellsLocked] = useState(false);
  const [readOnlyShare, setReadOnlyShare] = useState(false);
  const [highlightCellIds, setHighlightCellIds] = useState<string[]>([]);
  const [outlineEditorOpen, setOutlineEditorOpen] = useState(false);
  const [outlineSelection, setOutlineSelection] = useState<OutlineSelection>(null);
  const [outlineSnap, setOutlineSnap] = useState(true);
  const [outlineLocks, setOutlineLocks] = useState<{ rightAngle: boolean; symmetry: boolean }>(() => {
    try {
      const raw = localStorage.getItem('openpack_outline_locks');
      if (raw) {
        const v = JSON.parse(raw) as { rightAngle?: boolean; symmetry?: boolean };
        return { rightAngle: !!v.rightAngle, symmetry: !!v.symmetry };
      }
    } catch { /* 本地偏好损坏则默认关 */ }
    return { rightAngle: false, symmetry: false };
  });
  const [showRefillPrompt, setShowRefillPrompt] = useState(false);
  const [prices, setPrices] = useState<PriceOverrides>(() => loadPriceOverrides());

  const [interactionMode, setInteractionMode] = useState<InteractionMode>('copy');
  const [enclosureMode, setEnclosureMode] = useState<EnclosureMode>('xray');
  const [enclosureFinish] = useState<EnclosureFinish>('silver');
  const [cellColorMode, setCellColorMode] = useState<CellColorMode>('series');
  const [busbarConfig, setBusbarConfig] = useState<BusbarConfig>({
    material: 'copper',
    thicknessMm: 1.5,
    showWelds: true,
  });
  const [visibility, setVisibility] = useState<VisibilityConfig>({
    cells: true,
    busbars: true,
    holders: true,
    bms: true,
    wrap: false,
    dimensions: true,
    currentFlow: false,
    labels: true,
    numbers: true,
  });
  const [sectionAxis, setSectionAxis] = useState<SectionAxis>('z');
  const [sectionPct, setSectionPct] = useState(48);
  const [wiringSourceId, setWiringSourceId] = useState<string | null>(null);
  const [loadCurrentA, setLoadCurrentA] = useState(80);
  const [activeStep, setActiveStep] = useState(2);
  const [drawerTab, setDrawerTab] = useState<InspectorTabId>('layout');
  const [bomModalOpen, setBomModalOpen] = useState(false);
  const [bomInitialTab, setBomInitialTab] = useState<'dfm' | 'bom'>('dfm');
  const [explodeAmount, setExplodeAmount] = useState(0);
  const [selectedCellId, setSelectedCellId] = useState<string | null>(null);
  const [selectedComponentId, setSelectedComponentId] = useState<string | null>(null);
  const [cameraRequest, setCameraRequest] = useState<{ preset: CameraViewPreset['id']; nonce: number } | null>(
    null,
  );
  const [dragFeedback, setDragFeedback] = useState<{ text: string; status: 'ok' | 'warn' } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Demo presentation animation & video recording state
  const [demoScript, setDemoScript] = useState<DemoScriptId>('assembly');
  const [demoPlaying, setDemoPlaying] = useState(false);
  const [demoProgress, setDemoProgress] = useState(0); // 0..1
  const [demoSpeed, setDemoSpeed] = useState(1);
  const [demoLoop, setDemoLoop] = useState(true);
  const [demoAspect, setDemoAspect] = useState<ExportAspectId>('vertical');
  const [demoSubtitles, setDemoSubtitles] = useState(true);
  const [demoCameraActive, setDemoCameraActive] = useState(true);
  // 演示缩放倍率：叠加在脚本相机距离上，播放时滚轮/捏合/按钮都不被冲掉
  const [demoZoom, setDemoZoom] = useState(1);
  const [demoZoomCommand, setDemoZoomCommand] = useState<{ factor: number; nonce: number } | null>(
    null,
  );
  const [subtitleStyle, setSubtitleStyle] = useState<SubtitleStyle>(() => loadSubtitleStyle());
  const [subtitlePanelOpen, setSubtitlePanelOpen] = useState(false);
  const demoZoomRef = useRef(1);
  demoZoomRef.current = demoZoom;
  const demoCameraActiveRef = useRef(true);
  demoCameraActiveRef.current = demoCameraActive;
  const viewportBoxRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const demoSubtitleRef = useRef<{ title: string; detail: string }>({ title: '', detail: '' });
  const [isRecording, setIsRecording] = useState(false);
  const [recordElapsedSec, setRecordElapsedSec] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const resizeStartSnapshotRef = useRef<PackSnapshot | null>(null);
  const outlineDragStartRef = useRef<PackSnapshot | null>(null);

  const spec = resolveSpec(snapshot);
  const layers = snapshot.layers ?? 1;
  const logoText = snapshot.logoText ?? 'OpenPack Studio';
  const manualLinks = useMemo<ManualBusbarLink[]>(() => snapshot.manualLinks ?? [], [snapshot.manualLinks]);
  const enclosureShape: EnclosureShape = snapshot.enclosureShape ?? 'standard';
  const enclosureColors: EnclosureColors = snapshot.enclosureColors ?? DEFAULT_ENCLOSURE_COLORS;
  const enclosureAutoFit = snapshot.enclosureAutoFit ?? false;
  const components = useMemo<EnclosureComponentInstance[]>(
    () =>
      normalizeComponents(
        snapshot.components ?? createDefaultComponents(),
        snapshot.enclosure,
        snapshot.outline,
        snapshot.lid,
      ),
    [snapshot.components, snapshot.enclosure, snapshot.outline, snapshot.lid],
  );
  // 生效开孔 = 手动开孔 + 组件自动开孔（派生，拖动/换规格实时跟随）
  const validatedCutouts = useMemo<EnclosureCutout[]>(
    () =>
      validateCutouts(
        effectiveCutouts(snapshot, components),
        snapshot.enclosure,
        snapshot.outline,
        components,
        snapshot.lid,
      ),
    [snapshot, components],
  );

  const clearance = useMemo(
    () => evaluateClearances(snapshot.cells, spec, snapshot.enclosure, snapshot.outline, snapshot.keepOuts, snapshot.lid),
    [snapshot.cells, spec, snapshot.enclosure, snapshot.outline, snapshot.keepOuts, snapshot.lid],
  );

  const stats = useMemo(
    () => computePackStats(snapshot.cells, spec, snapshot.enclosure, busbarConfig.thicknessMm),
    [snapshot.cells, spec, snapshot.enclosure, busbarConfig.thicknessMm],
  );

  const componentValidations = useMemo(
    () =>
      validateEnclosureComponents(
        components,
        snapshot.enclosure,
        snapshot.cells,
        spec,
        snapshot.outline,
        snapshot.lid,
      ),
    [components, snapshot.enclosure, snapshot.cells, spec, snapshot.outline, snapshot.lid],
  );

  const thermal = useMemo(
    () => estimateBusbarThermal(loadCurrentA, spec, busbarConfig, stats.seriesCount),
    [loadCurrentA, spec, busbarConfig, stats.seriesCount],
  );

  const dfmChecks = useMemo(
    () =>
      runDfmAudit({
        cells: snapshot.cells,
        spec,
        gapMm: snapshot.gapMm,
        enclosure: snapshot.enclosure,
        clearance,
        busbarConfig,
        loadCurrentA,
        components,
        componentValidations,
        stats,
        bmsSeries: snapshot.bms?.series,
        bmsModelId: snapshot.bms?.modelId,
        outline: snapshot.outline,
        keepOuts: snapshot.keepOuts,
        cutouts: validatedCutouts,
        lid: snapshot.lid,
        wrap: snapshot.wrap,
        labelInfo: snapshot.labelInfo,
        useCase:
          snapshot.useCase ??
          inquiries.find((i) => i.id === snapshot.inquiryRef?.inquiryId)?.requirement.useCase,
        hasBms: snapshot.bms !== undefined,
        bmsTempProbes: snapshot.bms?.tempProbes,
        bmsCurrentA: snapshot.bms?.currentA,
        lang: locale,
      }),
    [
      snapshot.cells,
      spec,
      snapshot.gapMm,
      snapshot.enclosure,
      clearance,
      busbarConfig,
      loadCurrentA,
      components,
      componentValidations,
      stats,
      validatedCutouts,
      snapshot.bms,
      snapshot.lid,
      snapshot.outline,
      snapshot.keepOuts,
      snapshot.wrap,
      snapshot.labelInfo,
      snapshot.useCase,
      snapshot.inquiryRef,
      inquiries,
      locale,
    ],
  );

  const bom = useMemo(
    () =>
      computeBom({
        cells: snapshot.cells,
        spec,
        enclosure: snapshot.enclosure,
        busbarConfig,
        components,
        stats,
        loadCurrentA,
        prices,
        holderUnitPriceCny: snapshot.holder?.unitPriceCny,
        lid: snapshot.lid,
        outline: snapshot.outline,
        bmsModelId: snapshot.bms?.modelId,
        lang: locale,
      }),
    [snapshot.cells, spec, snapshot.enclosure, busbarConfig, components, stats, loadCurrentA, prices, snapshot.holder, snapshot.bms, snapshot.lid, snapshot.outline, locale],
  );

  const dfmFailCount = dfmChecks.filter((c) => c.status === 'fail').length;
  const dfmWarnCount = dfmChecks.filter((c) => c.status === 'warn').length;
  const dfmIssueCount = dfmFailCount + dfmWarnCount;

  const selectedCell = useMemo(
    () => snapshot.cells.find((c) => c.id === selectedCellId) ?? null,
    [snapshot.cells, selectedCellId],
  );

  const maxSeriesGroup = useMemo(
    () => snapshot.cells.reduce((acc, c) => Math.max(acc, c.seriesGroup), 1),
    [snapshot.cells],
  );

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2200);
  }, []);

  // Persist snapshot & layout（只读分享不覆盖本地数据）
  useEffect(() => {
    if (readOnlyShare) return;
    saveSnapshotToStorage(snapshot);
    setSavedAt(formatTimeNow());
  }, [snapshot, readOnlyShare]);

  // 分享链接：#share=v1.… 打开即只读查看，不污染本地工程
  useEffect(() => {
    const m = window.location.hash.match(/#share=([A-Za-z0-9._-]+)/);
    if (!m) return;
    try {
      const checked = parsePackSnapshot(decodeShare(m[1]));
      if (checked.ok) {
        setSnapshot(checked.snapshot);
        readOnlyRef.current = true;
        setReadOnlyShare(true);
        const inqM = window.location.hash.match(/&inq=([A-Za-z0-9_-]+)&ver=(\d+)/);
        const ref = checked.snapshot.inquiryRef;
        showToast(
          inqM || ref
            ? `只读分享视图：${ref?.customerName ?? '客户'} 方案 v${inqM?.[2] ?? ref?.version ?? ''}，可旋转查看，编辑已锁定`
            : '只读分享视图：可旋转查看，编辑已锁定',
        );
      } else {
        showToast('分享链接数据不合法，已忽略');
      }
    } catch {
      showToast('分享链接解析失败，已忽略');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCopyShareLink = useCallback(async () => {
    const ref = snapshot.inquiryRef;
    const link =
      `${window.location.origin}${window.location.pathname}#share=${encodeShare(snapshot)}` +
      (ref ? `&inq=${ref.inquiryId}&ver=${ref.version}` : '');
    try {
      await navigator.clipboard.writeText(link);
      showToast('分享链接已复制（只读，不含价格信息）');
    } catch {
      window.prompt('复制分享链接：', link);
    }
  }, [snapshot, showToast]);

  useEffect(() => {
    try {
      localStorage.setItem(DOCK_STORAGE_KEY, JSON.stringify(dockLayout));
    } catch {
      // ignore storage quota
    }
  }, [dockLayout]);

  const setPanelVisible = useCallback((id: DockPanelId, visible: boolean) => {
    setDockLayout((prev) => ({
      ...prev,
      panels: {
        ...prev.panels,
        [id]: { ...prev.panels[id], visible },
      },
    }));
  }, []);

  const togglePanelVisible = useCallback((id: DockPanelId) => {
    setDockLayout((prev) => ({
      ...prev,
      panels: {
        ...prev.panels,
        [id]: { ...prev.panels[id], visible: !prev.panels[id].visible },
      },
    }));
  }, []);

  const readOnlyRef = useRef(false);
  const commitSnapshot = useCallback((next: PackSnapshot, recordUndo = true) => {
    if (readOnlyRef.current) return;
    setSnapshot((prev) => {
      if (recordUndo) {
        setPast((p) => [...p.slice(-39), prev]);
        setFuture([]);
      }
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setPast((p) => {
      if (p.length === 0) return p;
      const previous = p[p.length - 1];
      setFuture((f) => [snapshot, ...f.slice(0, 39)]);
      setSnapshot(previous);
      showToast('已撤销上一步操作');
      return p.slice(0, -1);
    });
  }, [snapshot, showToast]);

  const handleRedo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f;
      const next = f[0];
      setPast((p) => [...p.slice(-39), snapshot]);
      setSnapshot(next);
      showToast('已重做操作');
      return f.slice(1);
    });
  }, [snapshot, showToast]);

  const requestCamera = useCallback((preset: CameraViewPreset['id']) => {
    setCameraRequest({ preset, nonce: Date.now() + Math.random() });
  }, []);

  const lockGuard = useCallback(() => {
    if (!cellsLocked) return false;
    showToast('电芯阵列已锁定，请在左侧「层级」面板解锁后再编辑');
    return true;
  }, [cellsLocked, showToast]);

  const handleMoveCell = useCallback(
    (id: string, x: number, z: number) => {
      if (lockGuard()) return;
      const nextCells = snapshot.cells.map((c) => (c.id === id ? { ...c, x, z } : c));
      const nextEnc = enclosureAutoFit
        ? computeAutoFitEnclosure(nextCells, spec, 30, 32, snapshot.enclosure.wallT)
        : snapshot.enclosure;
      commitSnapshot({ ...snapshot, cells: nextCells, enclosure: nextEnc });
      showToast(`已移动电芯至 (${x.toFixed(1)}, ${z.toFixed(1)}) mm`);
    },
    [lockGuard, snapshot, enclosureAutoFit, spec, commitSnapshot, showToast],
  );

  const handleCopyCell = useCallback(
    (sourceId: string, x: number, z: number) => {
      if (lockGuard()) return;
      const source = snapshot.cells.find((c) => c.id === sourceId);
      if (!source) return;
      const newCell: CellInstance = {
        id: `cell_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        x,
        z,
        layerIndex: source.layerIndex ?? 0,
        seriesGroup: source.seriesGroup,
        polarity: source.polarity,
      };
      const nextCells = [...snapshot.cells, newCell];
      const nextEnc = enclosureAutoFit
        ? computeAutoFitEnclosure(nextCells, spec, 30, 32, snapshot.enclosure.wallT)
        : snapshot.enclosure;
      commitSnapshot({ ...snapshot, cells: nextCells, enclosure: nextEnc });
      setSelectedCellId(newCell.id);
      showToast(`已复制电芯到第 ${source.seriesGroup} 串`);
    },
    [lockGuard, snapshot, enclosureAutoFit, spec, commitSnapshot, showToast],
  );

  const handleFlipCell = useCallback(
    (id: string) => {
      if (lockGuard()) return;
      const target = snapshot.cells.find((c) => c.id === id);
      if (!target) return;
      const nextPol: 'pos_up' | 'neg_up' = target.polarity === 'pos_up' ? 'neg_up' : 'pos_up';
      const nextCells = snapshot.cells.map((c) => (c.id === id ? { ...c, polarity: nextPol } : c));
      commitSnapshot({ ...snapshot, cells: nextCells });
      showToast(nextPol === 'pos_up' ? '已翻转为正极朝上 (+)' : '已翻转为负极朝上 (−)');
    },
    [lockGuard, snapshot, commitSnapshot, showToast],
  );

  const handleResizeEnclosure = useCallback(
    (dims: EnclosureDims, commit: boolean) => {
      if (!resizeStartSnapshotRef.current) resizeStartSnapshotRef.current = snapshot;
      if (commit) {
        const start = resizeStartSnapshotRef.current;
        resizeStartSnapshotRef.current = null;
        if (start) {
          setPast((p) => [...p.slice(-39), start]);
          setFuture([]);
        }
      }
      setSnapshot((prev) => ({ ...prev, enclosure: dims }));
    },
    [snapshot],
  );

  // ---- 3D 箱体拖拽：outline 唯一真相，拖动中实时派生，松手打撤销快照 ----
  const applyOutlineEdit = useCallback(
    (
      base: PackSnapshot,
      nextOutline: OutlinePoint[],
      nextEnclosure: EnclosureDims,
    ): { next: PackSnapshot; migratedNames: string[] } => {
      const bbox = polygonBBox(nextOutline);
      const enclosure: EnclosureDims = {
        ...nextEnclosure,
        innerW: Math.max(60, Math.round(bbox.width)),
        innerD: Math.max(60, Math.round(bbox.depth)),
      };
      const oldSurfaces = deriveSurfaces(base.enclosure, base.outline, base.lid);
      const newSurfaces = deriveSurfaces(enclosure, nextOutline, base.lid);
      const baseComps = normalizeComponents(
        base.components ?? createDefaultComponents(),
        base.enclosure,
        base.outline,
        base.lid,
      );
      const { components: nextComps, migratedNames } = remapComponentsForOutline(
        baseComps,
        oldSurfaces,
        newSurfaces,
      );
      return {
        next: { ...base, outline: nextOutline, enclosure, components: nextComps },
        migratedNames,
      };
    },
    [],
  );

  const handleOutlineDrag = useCallback(
    (
      nextOutline: OutlinePoint[],
      nextEnclosure: EnclosureDims,
      phase: 'start' | 'move' | 'commit' | 'revert',
      valid: boolean,
    ) => {
      if (readOnlyRef.current) return;
      if (phase === 'start') {
        outlineDragStartRef.current = snapshot;
        setShowRefillPrompt(false);
        return;
      }
      const start = outlineDragStartRef.current ?? snapshot;
      if (phase === 'revert' || !valid) {
        outlineDragStartRef.current = null;
        setSnapshot(start);
        return;
      }
      const { next, migratedNames } = applyOutlineEdit(start, nextOutline, nextEnclosure);
      if (phase === 'move') {
        setSnapshot(next);
        return;
      }
      // commit：拖前快照进撤销栈（Ctrl+Z 回退整次拖拽）
      outlineDragStartRef.current = null;
      setPast((p) => [...p.slice(-39), start]);
      setFuture([]);
      setSnapshot(next);
      if (migratedNames.length > 0) {
        showToast(`面片消失，${migratedNames.join('、')} 已迁移到最近面片`);
      }
      const clr = evaluateClearances(
        next.cells,
        spec,
        next.enclosure,
        next.outline,
        next.keepOuts,
        next.lid,
      );
      if (clr.outOfBoundsCellIds.size > 0 || clr.collidingCellIds.size > 0) {
        setShowRefillPrompt(true);
      }
    },
    [snapshot, spec, applyOutlineEdit, showToast],
  );

  const commitOutlineEdit = useCallback(
    (nextOutline: OutlinePoint[], toast?: string) => {
      if (!isValidDragOutline(nextOutline)) {
        showToast('轮廓不合法（自交或边长 < 40mm），未应用');
        return false;
      }
      const { next, migratedNames } = applyOutlineEdit(snapshot, nextOutline, snapshot.enclosure);
      commitSnapshot(next);
      if (migratedNames.length > 0) {
        showToast(`面片消失，${migratedNames.join('、')} 已迁移到最近面片`);
      } else if (toast) {
        showToast(toast);
      }
      const clr = evaluateClearances(
        next.cells,
        spec,
        next.enclosure,
        next.outline,
        next.keepOuts,
        next.lid,
      );
      if (clr.outOfBoundsCellIds.size > 0 || clr.collidingCellIds.size > 0) {
        setShowRefillPrompt(true);
      }
      return true;
    },
    [snapshot, spec, applyOutlineEdit, commitSnapshot, showToast],
  );

  const currentOutline = useCallback(
    () => snapshot.outline ?? rectOutline(snapshot.enclosure),
    [snapshot.outline, snapshot.enclosure],
  );

  const handleInsertOutlineVertex = useCallback(
    (edgeIndex: number) => {
      const next = insertVertexAtEdge(currentOutline(), edgeIndex);
      if (!next) {
        showToast('这条边太短，加顶点后边长不足 40mm');
        return;
      }
      if (commitOutlineEdit(next, `已在侧壁 S${edgeIndex + 1} 加顶点，可拖动改形`)) {
        setOutlineSelection({ kind: 'vertex', index: edgeIndex + 1 });
      }
    },
    [currentOutline, commitOutlineEdit, showToast],
  );

  const handleDeleteOutlineVertex = useCallback(
    (index: number) => {
      const outline = currentOutline();
      if (outline.length <= 3) {
        showToast('至少保留 3 个顶点');
        return;
      }
      const next = deleteOutlineVertex(outline, index);
      if (!next) {
        showToast('删掉后新边太短或轮廓自交，未删除');
        return;
      }
      if (commitOutlineEdit(next, `已删除顶点 ${index + 1}`)) {
        setOutlineSelection(null);
      }
    },
    [currentOutline, commitOutlineEdit, showToast],
  );

  const handleOutlineNumericVertex = useCallback(
    (index: number, x: number, z: number) => {
      commitOutlineEdit(moveOutlineVertex(currentOutline(), index, { x, z }, false, outlineLocks));
    },
    [currentOutline, commitOutlineEdit, outlineLocks],
  );

  const handleOutlineNumericEdge = useCallback(
    (index: number, lenMm: number) => {
      commitOutlineEdit(resizeEdgeLength(currentOutline(), index, lenMm));
    },
    [currentOutline, commitOutlineEdit],
  );


  const toggleOutlineLock = useCallback((key: 'rightAngle' | 'symmetry') => {
    setOutlineLocks((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try { localStorage.setItem('openpack_outline_locks', JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);

  // 禁布区/盖型拖拽：与轮廓拖拽同一撤销口径（拖前快照入栈）
  const partDragStartRef = useRef<PackSnapshot | null>(null);
  const handleEnclosurePartDrag = useCallback(
    (
      partial: { keepOuts?: PackSnapshot['keepOuts']; lid?: PackSnapshot['lid'] },
      phase: 'start' | 'move' | 'commit' | 'revert',
    ) => {
      if (readOnlyRef.current) return;
      if (phase === 'start') {
        partDragStartRef.current = snapshot;
        return;
      }
      const start = partDragStartRef.current ?? snapshot;
      if (phase === 'revert') {
        partDragStartRef.current = null;
        setSnapshot(start);
        return;
      }
      const next: PackSnapshot = { ...start, ...partial };
      if (phase === 'move') {
        setSnapshot(next);
        return;
      }
      partDragStartRef.current = null;
      setPast((p) => [...p.slice(-39), start]);
      setFuture([]);
      setSnapshot(next);
      const clr = evaluateClearances(next.cells, spec, next.enclosure, next.outline, next.keepOuts, next.lid);
      if (clr.outOfBoundsCellIds.size > 0 || clr.collidingCellIds.size > 0) {
        setShowRefillPrompt(true);
      }
    },
    [snapshot, spec],
  );

  const handleAddKeepOut = useCallback(
    (shape: 'rect' | 'circle') => {
      const outline = currentOutline();
      const zone = createKeepOut(shape, outline, snapshot.keepOuts ?? []);
      commitSnapshot({ ...snapshot, outline, keepOuts: [...(snapshot.keepOuts ?? []), zone] });
      setOutlineSelection({ kind: 'keepout', id: zone.id, handle: 'move' });
      showToast(`已添加${shape === 'circle' ? '圆形' : '矩形'}禁布区，拖红块定位、拖角改尺寸`);
    },
    [currentOutline, snapshot, commitSnapshot, showToast],
  );

  const handleDeleteKeepOut = useCallback(
    (id: string) => {
      commitSnapshot({ ...snapshot, keepOuts: (snapshot.keepOuts ?? []).filter((k) => k.id !== id) });
      setOutlineSelection(null);
      showToast('禁布区已删除（Ctrl+Z 可撤销）');
    },
    [snapshot, commitSnapshot, showToast],
  );

  const handleUpdateKeepOut = useCallback(
    (id: string, patch: Partial<NonNullable<PackSnapshot['keepOuts']>[number]>) => {
      const outline = currentOutline();
      const keepOuts = (snapshot.keepOuts ?? []).map((k) =>
        k.id === id ? clampKeepOut({ ...k, ...patch }, outline) : k,
      );
      commitSnapshot({ ...snapshot, outline, keepOuts });
    },
    [currentOutline, snapshot, commitSnapshot],
  );

  const handleRefillOutline = useCallback(() => {
    const outline = currentOutline();
    const cells = fillOutlineCells({
      outline,
      keepOuts: snapshot.keepOuts ?? [],
      spec,
      gapMm: snapshot.gapMm,
      series: stats.seriesCount || 12,
      parallel: Math.max(1, stats.maxParallel || 1),
      layers: snapshot.layers ?? 1,
    });
    const p = Math.max(1, stats.maxParallel || 1);
    const balanced = cells.slice(0, Math.floor(cells.length / p) * p);
    if (balanced.length === 0) {
      showToast('当前轮廓放不下电芯，请先放大箱体');
      return;
    }
    commitSnapshot({ ...snapshot, outline, cells: balanced });
    setShowRefillPrompt(false);
    showToast(`已按轮廓重新填充 ${balanced.length} 支电芯（${balanced.length / p}S${p}P）`);
  }, [currentOutline, snapshot, spec, stats, commitSnapshot, showToast]);

  const enterEnclosureMode = useCallback(() => {
    setInteractionMode('enclosure');
    setDrawerTab('box');
    setPanelVisible('properties', true);
    if (enclosureMode === 'hidden') setEnclosureMode('solid');
    setExplodeAmount(0);
    showToast('箱体拖拽：蓝球顶点 · 橙条侧壁 · 绿锥箱高 · 红块禁布区 · 紫条盖型');
  }, [enclosureMode, setPanelVisible, showToast]);

  const handleAutoFitEnclosure = useCallback(() => {
    const fitted = computeAutoFitEnclosure(snapshot.cells, spec, 30, 32, snapshot.enclosure.wallT);
    commitSnapshot({ ...snapshot, enclosure: fitted });
    showToast(`已自动贴合箱体：${fitted.innerW}×${fitted.innerD}×${fitted.innerH} mm`);
  }, [snapshot, spec, commitSnapshot, showToast]);

  const handleChangeEnclosureShape = useCallback(
    (shape: EnclosureShape) => {
      commitSnapshot({ ...snapshot, enclosureShape: shape });
      if (enclosureMode === 'hidden' || enclosureMode === 'xray') setEnclosureMode('solid');
      showToast(
        shape === 'chamfered' ? '已切换：八角重型防撞箱' : shape === 'rack' ? '已切换：机架抽拉式电池箱' : '已切换：标准钣金箱',
      );
    },
    [snapshot, enclosureMode, commitSnapshot, showToast],
  );

  const handleChangeEnclosureColors = useCallback(
    (colors: EnclosureColors) => {
      commitSnapshot({ ...snapshot, enclosureColors: colors });
      if (enclosureMode === 'hidden' || enclosureMode === 'xray') setEnclosureMode('solid');
    },
    [snapshot, enclosureMode, commitSnapshot],
  );

  const handleToggleEnclosureAutoFit = useCallback(() => {
    const nextVal = !enclosureAutoFit;
    const nextEnc = nextVal
      ? computeAutoFitEnclosure(snapshot.cells, spec, 30, 32, snapshot.enclosure.wallT)
      : snapshot.enclosure;
    commitSnapshot({ ...snapshot, enclosureAutoFit: nextVal, enclosure: nextEnc });
    showToast(nextVal ? '已开启自适应：拖动电芯时箱体自动缩放' : '已关闭自适应：可自由拖动箱体手柄');
  }, [enclosureAutoFit, snapshot, spec, commitSnapshot, showToast]);

  const handleAddComponent = useCallback(
    (type: EnclosureComponentType, surfaceId: string, variantId?: string) => {
      const compSpec = COMPONENT_SPECS[type];
      const surfaces = deriveSurfaces(snapshot.enclosure, snapshot.outline, snapshot.lid);
      const surf =
        surfaces.find((x) => x.id === surfaceId) ??
        surfaces.find((x) => x.id === legacyFaceToSurfaceId(surfaces, compSpec.defaultFace)) ??
        surfaces[0];
      const existingSame = components.filter((c) => c.surfaceId === surf.id);
      const offsetU = existingSame.length === 0 ? 0 : ((existingSame.length % 3) - 1) * 68;
      const offsetV = surf.kind === 'top' ? 0 : existingSame.length >= 3 ? -32 : 12;
      const newComp: EnclosureComponentInstance = {
        id: `comp_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        type,
        face: surfaceToLegacyFace(surf),
        surfaceId: surf.id,
        variantId: variantId ?? compSpec.variants?.[0]?.id,
        u: Math.max(surf.uMin + 40, Math.min(surf.uMax - 40, offsetU)),
        v: Math.max(surf.vMin + 30, Math.min(surf.vMax - 30, offsetV)),
        rotDeg: 0,
        autoCutout: true,
      };
      commitSnapshot({ ...snapshot, components: [...components, newComp] });
      setSelectedComponentId(newComp.id);
      setSelectedCellId(null);
      setInteractionMode('component');
      if (enclosureMode === 'hidden') setEnclosureMode('solid');
      showToast(
        tr(
          `已添加「${compSpec.shortName}」，可拖到任意面`,
          `Added ${fmtComponentShortName(type, true)} — drag onto any face`,
        ),
      );
    },
    [components, snapshot, enclosureMode, commitSnapshot, showToast, tr],
  );

  const handleMoveComponent = useCallback(
    (id: string, surfaceId: string, u: number, v: number, commit: boolean) => {
      const surfaces = deriveSurfaces(snapshot.enclosure, snapshot.outline, snapshot.lid);
      const surf = surfaces.find((x) => x.id === surfaceId);
      const nextComps = components.map((c) =>
        c.id === id
          ? { ...c, surfaceId, face: surf ? surfaceToLegacyFace(surf) : c.face, u, v }
          : c,
      );
      if (commit) commitSnapshot({ ...snapshot, components: nextComps });
      else setSnapshot((prev) => ({ ...prev, components: nextComps }));
    },
    [components, snapshot, commitSnapshot],
  );

  const handleUpdateComponent = useCallback(
    (id: string, patch: Partial<EnclosureComponentInstance>) => {
      const nextComps = components.map((c) => (c.id === id ? { ...c, ...patch } : c));
      commitSnapshot({ ...snapshot, components: nextComps });
    },
    [components, snapshot, commitSnapshot],
  );

  const handleDeleteComponent = useCallback(
    (id: string) => {
      const nextComps = components.filter((c) => c.id !== id);
      commitSnapshot({ ...snapshot, components: nextComps });
      if (selectedComponentId === id) setSelectedComponentId(null);
      showToast('已移除箱体组件');
    },
    [components, snapshot, selectedComponentId, commitSnapshot, showToast],
  );

  const handleRegenerateMatrix = useCallback(
    (s: number, p: number) => {
      if (lockGuard()) return;
      const cells = generateMatrixCells(s, p, spec, snapshot.gapMm, snapshot.gridPattern, layers);
      const enclosure = computeAutoFitEnclosure(cells, spec, 22, 30, snapshot.enclosure.wallT);
      commitSnapshot({ ...snapshot, cells, enclosure, manualLinks: [] });
      setSelectedCellId(null);
      setWiringSourceId(null);
      requestCamera('iso');
      showToast(`已生成 ${s}S${p}P${layers > 1 ? ` · ${layers}层` : ''} (${cells.length} 支)`);
    },
    [lockGuard, snapshot, spec, layers, commitSnapshot, requestCamera, showToast],
  );

  const handleChangeLayers = useCallback(
    (nextLayers: number) => {
      if (lockGuard()) return;
      const clamped = Math.max(1, Math.min(3, Math.round(nextLayers)));
      const sCount = Math.max(2, stats.seriesCount || 12);
      const pCount = Math.max(1, Math.round(stats.avgParallel) || 4);
      const cells = generateMatrixCells(sCount, pCount, spec, snapshot.gapMm, snapshot.gridPattern, clamped);
      const enclosure = computeAutoFitEnclosure(cells, spec, 22, 30, snapshot.enclosure.wallT);
      commitSnapshot({ ...snapshot, layers: clamped, cells, enclosure, manualLinks: [] });
      setSelectedCellId(null);
      setWiringSourceId(null);
      showToast(`已切换为 ${clamped} 层垂直堆叠（共 ${cells.length} 支）`);
    },
    [lockGuard, stats.seriesCount, stats.avgParallel, spec, snapshot, commitSnapshot, showToast],
  );

  const handleWireCellClick = useCallback(
    (cellId: string) => {
      if (!wiringSourceId) {
        setWiringSourceId(cellId);
        showToast('已选起点电芯，请点击终点电芯生成跨接排');
        return;
      }
      if (wiringSourceId === cellId) {
        setWiringSourceId(null);
        showToast('已取消走线起点');
        return;
      }
      const exists = manualLinks.some(
        (m) =>
          (m.fromCellId === wiringSourceId && m.toCellId === cellId) ||
          (m.fromCellId === cellId && m.toCellId === wiringSourceId),
      );
      if (exists) {
        setWiringSourceId(null);
        showToast('两支电芯之间已存在跨接排');
        return;
      }
      const newLink: ManualBusbarLink = {
        id: `ml_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        fromCellId: wiringSourceId,
        toCellId: cellId,
        layer: 'top',
        thicknessMm: Math.max(1.2, busbarConfig.thicknessMm),
      };
      commitSnapshot({ ...snapshot, manualLinks: [...manualLinks, newLink] });
      setWiringSourceId(null);
      setVisibility((v) => ({ ...v, busbars: true }));
      showToast('已添加手工镀金跨接汇流排');
    },
    [wiringSourceId, manualLinks, busbarConfig.thicknessMm, snapshot, commitSnapshot, showToast],
  );

  const handleDeleteManualLink = useCallback(
    (id: string) => {
      commitSnapshot({ ...snapshot, manualLinks: manualLinks.filter((m) => m.id !== id) });
      showToast('已删除该条跨接连线');
    },
    [snapshot, manualLinks, commitSnapshot, showToast],
  );

  const handleClearManualLinks = useCallback(() => {
    commitSnapshot({ ...snapshot, manualLinks: [] });
    setWiringSourceId(null);
    showToast('已清空所有手工跨接连线');
  }, [snapshot, commitSnapshot, showToast]);

  const handleAddCutout = useCallback(
    (face: CutoutFace, shape: CutoutShape, widthMm: number, heightMm: number, label: string) => {
      const existing = snapshot.cutouts ?? [];
      const sameFace = existing.filter((c) => c.face === face);
      const offsetU = sameFace.length === 0 ? 0 : ((sameFace.length % 3) - 1) * 68;
      const newCutout: EnclosureCutout = {
        id: `cut_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        face,
        shape,
        u: offsetU,
        v: 0,
        widthMm,
        heightMm,
        label,
      };
      commitSnapshot({ ...snapshot, cutouts: [...existing, newCutout] });
      if (enclosureMode === 'hidden') setEnclosureMode('solid');
      showToast(`已在箱体添加「${label}」`);
    },
    [snapshot, enclosureMode, commitSnapshot, showToast],
  );

  const handleDeleteCutout = useCallback(
    (id: string) => {
      const next = (snapshot.cutouts ?? []).filter((c) => c.id !== id);
      commitSnapshot({ ...snapshot, cutouts: next });
      showToast('已移除箱体开孔');
    },
    [snapshot, commitSnapshot, showToast],
  );

  const handleChangeLogoText = useCallback((text: string) => {
    setSnapshot((prev) => ({ ...prev, logoText: text }));
  }, []);

  const handleSelectCellModel = useCallback(
    (modelId: CellModelId) => {
      if (lockGuard()) return;
      const nextSpec = CELL_SPECS[modelId];
      const form = nextSpec.form ?? 'cylindrical';
      const defaultS =
        modelId === 'eve280' ? 4 : modelId === 'blade600' ? 6 : modelId === 'pouch50' ? 8 : Math.max(2, stats.seriesCount || 12);
      const defaultP =
        modelId === 'eve280' ? 1 : modelId === 'blade600' ? 1 : modelId === 'pouch50' ? 2 : Math.max(1, Math.round(stats.avgParallel) || 4);
      const nextPattern: GridPattern = form === 'cylindrical' ? snapshot.gridPattern : 'rect';
      const cells = generateMatrixCells(defaultS, defaultP, nextSpec, nextSpec.defaultGapMm, nextPattern, layers);
      const enclosure = computeAutoFitEnclosure(cells, nextSpec, 22, 30, snapshot.enclosure.wallT);
      commitSnapshot({
        ...snapshot,
        cellModelId: modelId,
        gridPattern: nextPattern,
        gapMm: nextSpec.defaultGapMm,
        cells,
        enclosure,
        manualLinks: [],
      });
      setSelectedCellId(null);
      setWiringSourceId(null);
      requestCamera('iso');
      showToast(
        tr(
          `已切换为 ${nextSpec.name}（${defaultS}S${defaultP}P）`,
          `Switched to ${fmtCellName(nextSpec, true)} (${defaultS}S${defaultP}P)`,
        ),
      );
    },
    [lockGuard, stats.seriesCount, stats.avgParallel, snapshot, layers, commitSnapshot, requestCamera, showToast, tr],
  );

  const handleChangeGridPattern = useCallback(
    (pattern: GridPattern) => {
      if (lockGuard()) return;
      const sCount = Math.max(2, stats.seriesCount || 12);
      const pCount = Math.max(1, Math.round(stats.avgParallel) || 4);
      const cells = generateMatrixCells(sCount, pCount, spec, snapshot.gapMm, pattern, layers);
      const enclosure = computeAutoFitEnclosure(cells, spec, 20, 28, snapshot.enclosure.wallT);
      commitSnapshot({ ...snapshot, gridPattern: pattern, cells, enclosure });
      showToast(pattern === 'hex' ? '已切换为蜂窝错位排布' : '已切换为矩形阵列排布');
    },
    [lockGuard, stats.seriesCount, stats.avgParallel, spec, snapshot, layers, commitSnapshot, showToast],
  );

  const handleChangeGap = useCallback(
    (gap: number) => {
      if (lockGuard()) return;
      const sCount = Math.max(2, stats.seriesCount || 12);
      const pCount = Math.max(1, Math.round(stats.avgParallel) || 4);
      const cells = generateMatrixCells(sCount, pCount, spec, gap, snapshot.gridPattern, layers);
      const enclosure = computeAutoFitEnclosure(cells, spec, 20, 28, snapshot.enclosure.wallT);
      commitSnapshot({ ...snapshot, gapMm: gap, cells, enclosure }, false);
    },
    [lockGuard, stats.seriesCount, stats.avgParallel, spec, snapshot, layers, commitSnapshot],
  );

  const handleChangeSelectedSeries = useCallback(
    (nextGroup: number) => {
      if (lockGuard() || !selectedCellId) return;
      const nextCells = snapshot.cells.map((c) => (c.id === selectedCellId ? { ...c, seriesGroup: nextGroup } : c));
      commitSnapshot({ ...snapshot, cells: nextCells });
    },
    [lockGuard, selectedCellId, snapshot, commitSnapshot],
  );

  const handleDeleteSelected = useCallback(() => {
    if (lockGuard() || !selectedCellId) return;
    if (snapshot.cells.length <= 2) {
      showToast('至少保留 2 支电芯');
      return;
    }
    const nextCells = snapshot.cells.filter((c) => c.id !== selectedCellId);
    const nextEnc = enclosureAutoFit
      ? computeAutoFitEnclosure(nextCells, spec, 30, 32, snapshot.enclosure.wallT)
      : snapshot.enclosure;
    commitSnapshot({ ...snapshot, cells: nextCells, enclosure: nextEnc });
    setSelectedCellId(null);
    showToast('已删除选中电芯');
  }, [lockGuard, selectedCellId, snapshot, enclosureAutoFit, spec, commitSnapshot, showToast]);

  const handleQuickCloneSelected = useCallback(
    (dir: 'right' | 'front') => {
      if (lockGuard() || !selectedCell) return;
      const { pitchX, pitchZ } = getPitch(spec, snapshot.gapMm, snapshot.gridPattern);
      const stepX = dir === 'right' ? pitchX : 0;
      const stepZ = dir === 'front' ? pitchZ : 0;
      let tx = selectedCell.x;
      let tz = selectedCell.z;
      for (let i = 1; i <= 12; i++) {
        const cx = round2(selectedCell.x + stepX * i);
        const cz = round2(selectedCell.z + stepZ * i);
        const check = checkCandidatePlacement(cx, cz, snapshot.cells, spec, snapshot.enclosure);
        if (!check.collidesCell) {
          tx = cx;
          tz = cz;
          break;
        }
      }
      handleCopyCell(selectedCell.id, tx, tz);
    },
    [lockGuard, selectedCell, spec, snapshot, handleCopyCell],
  );

  const handleBatchCopyCells = useCallback(
    (newCells: CellInstance[], feedbackLabel: string) => {
      if (lockGuard() || newCells.length === 0) return;
      const nextCells = [...snapshot.cells, ...newCells];
      const nextEnc = enclosureAutoFit
        ? computeAutoFitEnclosure(nextCells, spec, 30, 32, snapshot.enclosure.wallT)
        : snapshot.enclosure;
      commitSnapshot({ ...snapshot, cells: nextCells, enclosure: nextEnc });
      showToast(feedbackLabel);
    },
    [lockGuard, snapshot, enclosureAutoFit, spec, commitSnapshot, showToast],
  );

  const handleBatchCloneSelected = useCallback(
    (axis: 'column' | 'row') => {
      if (lockGuard() || !selectedCell) return;
      const horiz = axis === 'column';
      const { pitchX, pitchZ } = getPitch(spec, snapshot.gapMm, snapshot.gridPattern);
      const layerIdx = selectedCell.layerIndex ?? 0;
      const tol = (horiz ? pitchX : pitchZ) * 0.35;
      const templateCells = snapshot.cells.filter((c) => {
        if ((c.layerIndex ?? 0) !== layerIdx) return false;
        return horiz
          ? Math.abs(c.x - selectedCell.x) <= tol
          : Math.abs(c.z - selectedCell.z) <= tol;
      });
      if (templateCells.length === 0) return;

      let chosenStep = 1;
      for (let step = 1; step <= 16; step++) {
        const collides = templateCells.some((src) => {
          const nx = round2(horiz ? src.x + step * pitchX : src.x);
          const nz = round2(horiz ? src.z : src.z + step * pitchZ);
          return checkCandidatePlacement(nx, nz, snapshot.cells, spec, snapshot.enclosure).collidesCell;
        });
        if (!collides) {
          chosenStep = step;
          break;
        }
      }

      const maxS = snapshot.cells.reduce((m, c) => Math.max(m, c.seriesGroup), 1);
      const stamp = Date.now();
      const added: CellInstance[] = templateCells.map((src, i) => ({
        id: `bcell_${stamp}_${i}`,
        x: round2(horiz ? src.x + chosenStep * pitchX : src.x),
        z: round2(horiz ? src.z : src.z + chosenStep * pitchZ),
        layerIndex: layerIdx,
        seriesGroup: horiz ? maxS + 1 : src.seriesGroup,
        polarity: horiz ? (src.polarity === 'pos_up' ? 'neg_up' : 'pos_up') : src.polarity,
      }));
      handleBatchCopyCells(
        added,
        horiz ? `已整体复制 1 列（+${added.length} 支 · +1S）` : `已整体复制 1 行（+${added.length} 支 · +1P）`,
      );
    },
    [lockGuard, selectedCell, spec, snapshot, handleBatchCopyCells],
  );

  const handleToggleVisibility = useCallback((key: keyof VisibilityConfig) => {
    setVisibility((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleResetDemo = useCallback(() => {
    const fresh = createDefaultSnapshot();
    commitSnapshot(fresh);
    setProjectName('演示动力包');
    setExplodeAmount(0);
    setEnclosureMode('xray');
    setSectionAxis('z');
    setSectionPct(48);
    setWiringSourceId(null);
    setSelectedCellId(null);
    setSelectedComponentId(null);
    requestCamera('iso');
    showToast('已恢复默认 12S4P 演示方案');
  }, [commitSnapshot, requestCamera, showToast]);

  const handleApplyPreset = useCallback(
    (preset: PresetTemplate) => {
      const nextSpec = CELL_SPECS[preset.modelId];
      const nextGap = preset.gapMm ?? nextSpec.defaultGapMm;
      const nextLayers = preset.layers ?? 1;
      const cells = generateMatrixCells(preset.series, preset.parallel, nextSpec, nextGap, 'rect', nextLayers);
      const enclosure = computeAutoFitEnclosure(cells, nextSpec, 22, 30, snapshot.enclosure.wallT);
      commitSnapshot({
        ...snapshot,
        cellModelId: preset.modelId,
        gridPattern: 'rect',
        gapMm: nextGap,
        layers: nextLayers,
        cells,
        enclosure,
        logoText: preset.name,
        manualLinks: [],
      });
      setProjectName(preset.name);
      setActiveDesk('design');
      setSelectedCellId(null);
      setWiringSourceId(null);
      requestCamera('iso');
      showToast(tr(`已载入模板：${preset.name}`, `Loaded template: ${preset.name}`));
    },
    [snapshot, commitSnapshot, requestCamera, showToast, tr],
  );

  /* ---------- 询盘闭环 ---------- */
  useEffect(() => {
    if (readOnlyShare) return;
    saveInquiries(inquiries);
  }, [inquiries, readOnlyShare]);

  const updateInquiry = useCallback((next: Inquiry) => {
    setInquiries((prev) => prev.map((i) => (i.id === next.id ? next : i)));
  }, []);

  const handleCreateInquiry = useCallback(() => {
    const inq = createInquiry();
    setInquiries((prev) => [inq, ...prev]);
    setActiveInquiryId(inq.id);
  }, []);

  const handleDeleteInquiry = useCallback(
    (id: string) => {
      setInquiries((prev) => prev.filter((i) => i.id !== id));
      if (activeInquiryId === id) setActiveInquiryId(null);
      showToast('已删除询盘（已生成的方案保留在工程库）');
    },
    [activeInquiryId, showToast],
  );

  const handleGenerateFromInquiry = useCallback(
    (inq: Inquiry): { summary: string; dfmText: string } => {
      const version = inq.versions.length + 1;
      const plan = generatePlan(inq.requirement, {
        customerName: inq.customerName || undefined,
        inquiryId: inq.id,
        version,
        base: snapshot,
      });
      const projectId = `proj_${Date.now()}`;
      const name = `${inq.customerName || '客户'} ${plan.candidate.series}S${plan.candidate.parallel}P v${version}`;
      const entry: SavedPackProject = {
        id: projectId,
        name,
        updatedAt: Date.now(),
        snapshot: plan.snapshot,
        summary: plan.summary,
      };
      setSavedProjects((prev) => [entry, ...prev].slice(0, 24));
      setActiveProjectId(projectId);
      setProjectName(name);
      setSnapshot(plan.snapshot);
      setPast([]);
      setFuture([]);
      setSelectedCellId(null);
      setSelectedComponentId(null);
      setWiringSourceId(null);
      setActiveDesk('design');
      requestCamera('iso');

      // 生成后立即跑体检，给出摘要（不静默）
      const planSpec = plan.candidate.spec;
      const planComponents = normalizeComponents(
        plan.snapshot.components ?? [],
        plan.snapshot.enclosure,
        plan.snapshot.outline,
        plan.snapshot.lid,
      );
      const planClearance = evaluateClearances(
        plan.snapshot.cells,
        planSpec,
        plan.snapshot.enclosure,
        plan.snapshot.outline,
        plan.snapshot.keepOuts,
        plan.snapshot.lid,
      );
      const planValidations = validateEnclosureComponents(
        planComponents,
        plan.snapshot.enclosure,
        plan.snapshot.cells,
        planSpec,
        plan.snapshot.outline,
        plan.snapshot.lid,
      );
      const planChecks = runDfmAudit({
        cells: plan.snapshot.cells,
        spec: planSpec,
        gapMm: plan.snapshot.gapMm,
        enclosure: plan.snapshot.enclosure,
        clearance: planClearance,
        busbarConfig,
        loadCurrentA: inq.requirement.dischargeA ?? loadCurrentA,
        components: planComponents,
        componentValidations: planValidations,
        stats: plan.stats,
        bmsSeries: plan.snapshot.bms?.series,
        bmsModelId: plan.snapshot.bms?.modelId,
        outline: plan.snapshot.outline,
        keepOuts: plan.snapshot.keepOuts,
        cutouts: validateCutouts(
          effectiveCutouts(plan.snapshot, planComponents),
          plan.snapshot.enclosure,
          plan.snapshot.outline,
          planComponents,
          plan.snapshot.lid,
        ),
        lid: plan.snapshot.lid,
        wrap: plan.snapshot.wrap,
        labelInfo: plan.snapshot.labelInfo,
        useCase: plan.snapshot.useCase ?? inq.requirement.useCase,
        hasBms: plan.snapshot.bms !== undefined,
        bmsTempProbes: plan.snapshot.bms?.tempProbes,
        bmsCurrentA: plan.snapshot.bms?.currentA,
      });
      const fail = planChecks.filter((c) => c.status === 'fail').length;
      const warn = planChecks.filter((c) => c.status === 'warn').length;
      const dfmText = fail > 0 ? `阻断 ${fail} 项、警告 ${warn} 项，进设计页看体检` : warn > 0 ? `通过，${warn} 项警告` : '全部通过';

      const withVersion: Inquiry = {
        ...inq,
        versions: [
          ...inq.versions,
          { version, projectId, projectName: name, createdAt: Date.now(), summary: plan.summary },
        ],
      };
      const advanced = advanceStatus(
        appendEvent(
          withVersion,
          'planned',
          `生成方案 v${version}：${plan.summary}；体检${dfmText}${plan.warnings.length ? `；提醒：${plan.warnings.join('；')}` : ''}`,
        ),
        'planned',
      );
      updateInquiry(advanced);
      showToast(`已生成方案 v${version}：${plan.summary}`);
      return { summary: plan.summary, dfmText };
    },
    [snapshot, busbarConfig, loadCurrentA, requestCamera, showToast, updateInquiry],
  );

  const latestVersionSnapshot = useCallback(
    (inq: Inquiry): { snap: PackSnapshot; version: number; name: string } | null => {
      const latest = inq.versions[inq.versions.length - 1];
      if (!latest) return null;
      if (latest.projectId === activeProjectId) {
        return { snap: snapshot, version: latest.version, name: projectName };
      }
      const proj = savedProjects.find((p) => p.id === latest.projectId);
      if (!proj) return null;
      return { snap: proj.snapshot, version: latest.version, name: proj.name };
    },
    [activeProjectId, snapshot, projectName, savedProjects],
  );

  const handleQuoteFromInquiry = useCallback(
    (inq: Inquiry) => {
      const found = latestVersionSnapshot(inq);
      if (!found) {
        showToast('该询盘的方案不在工程库（可能已删除），请重新生成');
        return;
      }
      const quoteSpec = resolveSpec(found.snap);
      const quoteStats = computePackStats(found.snap.cells, quoteSpec, found.snap.enclosure, busbarConfig.thicknessMm);
      const quoteComponents = normalizeComponents(
        found.snap.components ?? [],
        found.snap.enclosure,
        found.snap.outline,
        found.snap.lid,
      );
      const quoteBom = computeBom({
        cells: found.snap.cells,
        spec: quoteSpec,
        enclosure: found.snap.enclosure,
        busbarConfig,
        components: quoteComponents,
        stats: quoteStats,
        loadCurrentA,
        prices,
        holderUnitPriceCny: found.snap.holder?.unitPriceCny,
        lid: found.snap.lid,
        outline: found.snap.outline,
        bmsModelId: found.snap.bms?.modelId,
      });
      const ok = openQuoteReport(
        buildQuoteHtml({
          projectName: `${inq.customerName || '客户'} ${found.name}（询盘 v${found.version}）`,
          snapshot: found.snap,
          stats: quoteStats,
          bom: quoteBom,
          terms: { marginPct: 15, qty: inq.requirement.quantity ?? 1, taxPct: 13, extraCny: 0 },
          includeCosts: false,
        }),
        `${inq.customerName || '客户'} 客户报价单 v${found.version}`,
      );
      if (ok) {
        updateInquiry(
          advanceStatus(appendEvent(inq, 'quoted', `导出客户版报价（方案 v${found.version}，${inq.requirement.quantity ?? 1} 套）`), 'quoted'),
        );
        showToast('客户版报价单已打开（不含成本明细），询盘状态已推进到已报价');
      } else {
        showToast('浏览器拦截了新窗口，请允许弹窗后重试');
      }
    },
    [latestVersionSnapshot, busbarConfig, loadCurrentA, prices, showToast, updateInquiry],
  );

  const handleShareFromInquiry = useCallback(
    async (inq: Inquiry) => {
      const found = latestVersionSnapshot(inq);
      if (!found) {
        showToast('该询盘的方案不在工程库（可能已删除），请重新生成');
        return;
      }
      const link = `${window.location.origin}${window.location.pathname}#share=${encodeShare(found.snap)}&inq=${inq.id}&ver=${found.version}`;
      try {
        await navigator.clipboard.writeText(link);
        showToast(`分享链接已复制（询盘 ${inq.customerName || ''} 方案 v${found.version}，只读）`);
      } catch {
        window.prompt('复制分享链接：', link);
      }
      updateInquiry(
        advanceStatus(appendEvent(inq, 'shared', `复制分享链接（方案 v${found.version}）`), 'quoted'),
      );
    },
    [latestVersionSnapshot, showToast, updateInquiry],
  );

  const handleSaveProject = useCallback(() => {
    const cleanName = projectName.trim() || `方案_${formatTimeNow()}`;
    const summary = `${stats.seriesCount}S${Math.round(stats.avgParallel)}P · ${stats.cellCount}支 · ${stats.energyKwh}kWh`;
    const newEntry: SavedPackProject = {
      id: `proj_${Date.now()}`,
      name: cleanName,
      updatedAt: Date.now(),
      snapshot,
      summary,
    };
    const nextList = [newEntry, ...savedProjects.filter((p) => p.name !== cleanName)].slice(0, 20);
    setSavedProjects(nextList);
    try {
      localStorage.setItem(PROJECTS_KEY, JSON.stringify(nextList));
    } catch {
      // ignore
    }
    setSavedAt(formatTimeNow());
    if (user && user.emailVerified && !readOnlyShare) {
      setCloudSyncing(true);
      void saveCloudProject(user.uid, newEntry)
        .then(() => showToast(`已保存到本地与云端：${cleanName}`))
        .catch(() => showToast(`已保存至本地工程库（云端同步稍后重试）：${cleanName}`))
        .finally(() => setCloudSyncing(false));
    } else {
      showToast(`已保存至本地工程库：${cleanName}`);
    }
  }, [projectName, stats, snapshot, savedProjects, showToast, user, readOnlyShare]);

  // Auto-sync current edits into the active project entry inside savedProjects & localStorage
  useEffect(() => {
    const cleanName = projectName.trim() || '未命名方案';
    const summary = `${stats.seriesCount}S${Math.round(stats.avgParallel)}P · ${stats.cellCount}支 · ${stats.energyKwh}kWh`;
    setSavedProjects((prev) => {
      const idx = prev.findIndex((p) => p.id === activeProjectId);
      const updatedEntry: SavedPackProject = {
        id: activeProjectId,
        name: cleanName,
        updatedAt: Date.now(),
        snapshot,
        summary,
      };
      const nextList =
        idx >= 0
          ? prev.map((p, i) => (i === idx ? updatedEntry : p))
          : [updatedEntry, ...prev].slice(0, 24);
      try {
        localStorage.setItem(PROJECTS_KEY, JSON.stringify(nextList));
        localStorage.setItem(ACTIVE_PROJECT_KEY, activeProjectId);
      } catch {
        // ignore storage quota
      }
      return nextList;
    });
  }, [activeProjectId, projectName, snapshot, stats.seriesCount, stats.avgParallel, stats.cellCount, stats.energyKwh]);

  const handleCreateNewProject = useCallback(
    (payload: NewProjectPayload) => {
      const curName = projectName.trim() || '未命名方案';
      const curSummary = `${stats.seriesCount}S${Math.round(stats.avgParallel)}P · ${stats.cellCount}支 · ${stats.energyKwh}kWh`;
      const baseList = payload.saveCurrentFirst
        ? (() => {
            const exists = savedProjects.some((p) => p.id === activeProjectId);
            const curEntry: SavedPackProject = {
              id: activeProjectId,
              name: curName,
              updatedAt: Date.now(),
              snapshot,
              summary: curSummary,
            };
            return exists
              ? savedProjects.map((p) => (p.id === activeProjectId ? curEntry : p))
              : [curEntry, ...savedProjects];
          })()
        : savedProjects;

      const nextSpec = CELL_SPECS[payload.modelId];
      const nextGap = payload.gapMm ?? nextSpec.defaultGapMm;
      const cells = generateMatrixCells(
        payload.series,
        payload.parallel,
        nextSpec,
        nextGap,
        'rect',
        payload.layers,
      );
      const enclosure = computeAutoFitEnclosure(cells, nextSpec, 22, 30, snapshot.enclosure.wallT);
      const nextSnapshot: PackSnapshot = {
        ...createDefaultSnapshot(),
        cellModelId: payload.modelId,
        gridPattern: 'rect',
        gapMm: nextGap,
        layers: payload.layers,
        cells,
        enclosure,
        logoText: payload.name,
        manualLinks: [],
      };
      const nextStats = computePackStats(nextSnapshot.cells, nextSpec, nextSnapshot.enclosure, busbarConfig.thicknessMm);
      const newId = `proj_${Date.now()}`;
      const newEntry: SavedPackProject = {
        id: newId,
        name: payload.name,
        updatedAt: Date.now() + 1,
        snapshot: nextSnapshot,
        summary: `${nextStats.seriesCount}S${Math.round(nextStats.avgParallel)}P · ${nextStats.cellCount}支 · ${nextStats.energyKwh}kWh`,
      };
      const nextList = [newEntry, ...baseList].slice(0, 24);
      setSavedProjects(nextList);
      try {
        localStorage.setItem(PROJECTS_KEY, JSON.stringify(nextList));
        localStorage.setItem(ACTIVE_PROJECT_KEY, newId);
      } catch {
        // ignore quota
      }

      setActiveProjectId(newId);
      setProjectName(payload.name);
      setSnapshot(nextSnapshot);
      setPast([]);
      setFuture([]);
      setActiveDesk('design');
      setExplodeAmount(0);
      setEnclosureMode('xray');
      setSectionAxis('z');
      setSectionPct(48);
      setWiringSourceId(null);
      setSelectedCellId(null);
      setSelectedComponentId(null);
      setNewProjectOpen(false);
      setSavedAt(formatTimeNow());
      requestCamera('iso');
      showToast(`已新建方案：${payload.name}`);
    },
    [savedProjects, activeProjectId, projectName, stats, snapshot, busbarConfig.thicknessMm, requestCamera, showToast],
  );

  const handleLoadProject = useCallback(
    (proj: SavedPackProject) => {
      setActiveProjectId(proj.id);
      setProjectName(proj.name);
      setSnapshot(proj.snapshot);
      setPast([]);
      setFuture([]);
      setActiveDesk('design');
      setSelectedCellId(null);
      setSelectedComponentId(null);
      setWiringSourceId(null);
      try {
        localStorage.setItem(ACTIVE_PROJECT_KEY, proj.id);
      } catch {
        // ignore
      }
      requestCamera('iso');
      showToast(`已切换至方案：${proj.name}`);
    },
    [requestCamera, showToast],
  );

  const handleSwitchProjectById = useCallback(
    (id: string) => {
      const target = savedProjects.find((p) => p.id === id);
      if (target) handleLoadProject(target);
    },
    [savedProjects, handleLoadProject],
  );

  const handleDuplicateProjectById = useCallback(
    (id: string) => {
      const target = savedProjects.find((p) => p.id === id);
      if (!target) return;
      const newId = `proj_${Date.now()}`;
      const copyEntry: SavedPackProject = {
        ...target,
        id: newId,
        name: `${target.name} 副本`,
        updatedAt: Date.now(),
        snapshot: JSON.parse(JSON.stringify(target.snapshot)) as PackSnapshot,
      };
      const nextList = [copyEntry, ...savedProjects].slice(0, 24);
      setSavedProjects(nextList);
      try {
        localStorage.setItem(PROJECTS_KEY, JSON.stringify(nextList));
        localStorage.setItem(ACTIVE_PROJECT_KEY, newId);
      } catch {
        // ignore
      }
      setActiveProjectId(newId);
      setProjectName(copyEntry.name);
      setSnapshot(copyEntry.snapshot);
      setPast([]);
      setFuture([]);
      requestCamera('iso');
      showToast(`已创建副本：${copyEntry.name}`);
    },
    [savedProjects, requestCamera, showToast],
  );

  const handleDeleteProject = useCallback(
    (id: string) => {
      if (savedProjects.length <= 1) {
        showToast('至少保留 1 个设计方案');
        return;
      }
      const nextList = savedProjects.filter((p) => p.id !== id);
      setSavedProjects(nextList);
      try {
        localStorage.setItem(PROJECTS_KEY, JSON.stringify(nextList));
      } catch {
        // ignore
      }
      if (id === activeProjectId && nextList.length > 0) {
        const nextActive = nextList[0];
        setActiveProjectId(nextActive.id);
        setProjectName(nextActive.name);
        setSnapshot(nextActive.snapshot);
        setPast([]);
        setFuture([]);
        try {
          localStorage.setItem(ACTIVE_PROJECT_KEY, nextActive.id);
        } catch {
          // ignore
        }
      }
      if (user && user.emailVerified && !readOnlyShare) {
        void deleteCloudProject(user.uid, id).catch(() => {
          // ignore network errors on delete
        });
      }
      showToast('已删除方案');
    },
    [savedProjects, activeProjectId, showToast, user, readOnlyShare],
  );

  // Hydrate cloud data once per authenticated verified user session
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || readOnlyShare) return;
    if (cloudHydratedUidRef.current === user.uid) return;
    cloudHydratedUidRef.current = user.uid;

    let cancelled = false;
    setCloudSyncing(true);
    void Promise.all([
      listCloudProjects(user.uid).catch(() => [] as SavedPackProject[]),
      listCloudInquiries(user.uid).catch(() => [] as Inquiry[]),
      loadCloudPriceOverrides(user.uid).catch(() => null),
    ])
      .then(([cloudProjects, cloudInquiries, cloudPrices]) => {
        if (cancelled) return;
        if (cloudProjects.length > 0) {
          setSavedProjects((localList) => {
            const byId = new Map<string, SavedPackProject>();
            for (const p of localList) byId.set(p.id, p);
            for (const cp of cloudProjects) {
              const existingLocal = byId.get(cp.id);
              if (!existingLocal || cp.updatedAt >= existingLocal.updatedAt) {
                byId.set(cp.id, cp);
              }
            }
            const merged = Array.from(byId.values())
              .sort((a, b) => b.updatedAt - a.updatedAt)
              .slice(0, 30);
            try {
              localStorage.setItem(PROJECTS_KEY, JSON.stringify(merged));
            } catch {
              // ignore
            }
            return merged;
          });
        }
        if (cloudInquiries.length > 0) {
          setInquiries((localInq) => mergeInquiries(localInq, cloudInquiries));
        }
        if (cloudPrices && Object.keys(cloudPrices).length > 0) {
          setPrices(cloudPrices);
          savePriceOverrides(cloudPrices);
        }
      })
      .finally(() => {
        if (!cancelled) setCloudSyncing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user, readOnlyShare]);

  const handleSyncAllLocalToCloud = useCallback(async () => {
    if (!user || readOnlyShare) return;
    if (!user.emailVerified) {
      showToast('请先完成邮箱验证后再同步到云端');
      return;
    }
    setCloudSyncing(true);
    try {
      for (const proj of savedProjects.slice(0, 20)) {
        await saveCloudProject(user.uid, proj);
      }
      for (const inq of inquiries.slice(0, 25)) {
        await saveCloudInquiry(user.uid, inq);
      }
      await saveCloudPriceOverrides(user.uid, prices);
      showToast(`已将 ${Math.min(savedProjects.length, 20)} 个工程与询盘同步至云端`);
    } catch {
      showToast('部分数据云端同步失败，请稍后重试');
    } finally {
      setCloudSyncing(false);
    }
  }, [user, readOnlyShare, savedProjects, inquiries, prices, showToast]);

  const handleImportJson = useCallback(
    (text: string) => {
      try {
        const parsed = JSON.parse(text) as Record<string, unknown>;
        if (parsed.snapshot && typeof parsed.snapshot === 'object') {
          const checked = parsePackSnapshot(parsed.snapshot);
          if (checked.ok) {
            commitSnapshot(checked.snapshot);
            setActiveDesk('design');
            requestCamera('iso');
            showToast('已导入 OpenPack Studio 工程 JSON');
            return;
          }
          showToast(`工程 JSON 校验失败：${checked.errors[0] ?? '格式不合法'}`);
          return;
        }
        if (parsed.input && parsed.output && typeof parsed.input === 'object' && typeof parsed.output === 'object') {
          const adapted = adaptBlueflyToSnapshot(
            parsed.input as BlueflyDesignInput,
            parsed.output as BlueflyDesignOutput,
            (parsed.logoText as string | undefined) ?? projectName,
          );
          commitSnapshot(adapted.snapshot);
          setActiveDesk('design');
          requestCamera('iso');
          showToast('已通过兼容层导入旧版 bluefly 工程');
          return;
        }
        if (Array.isArray(parsed.cells) && parsed.enclosure) {
          const checked = parsePackSnapshot(parsed);
          if (!checked.ok) {
            showToast(`方案 JSON 校验失败：${checked.errors[0] ?? '格式不合法'}`);
            return;
          }
          commitSnapshot(checked.snapshot);
          setActiveDesk('design');
          requestCamera('iso');
          showToast('已导入电池包方案 JSON');
          return;
        }
        showToast('未识别的 JSON 格式，请检查文件内容');
      } catch {
        showToast('JSON 解析失败，请确认文件完整');
      }
    },
    [commitSnapshot, projectName, requestCamera, showToast],
  );

  const handleLocateCells = useCallback(
    (cellIds: string[] | undefined, title: string, componentIds?: string[]) => {
      if (componentIds && componentIds.length > 0) {
        setSelectedComponentId(componentIds[0]);
        setSelectedCellId(null);
        setInteractionMode('component');
        setActiveDesk('design');
        setBomModalOpen(false);
        showToast(`已定位「${title}」涉及的组件，可拖动调整开孔位置`);
        return;
      }
      if (!cellIds || cellIds.length === 0) return;
      setHighlightCellIds(cellIds);
      setSelectedCellId(cellIds[0]);
      setActiveDesk('design');
      setBomModalOpen(false);
      showToast(`已定位「${title}」涉及的 ${cellIds.length} 支电芯（高亮显示）`);
    },
    [showToast],
  );

  const handleOpenBomModal = useCallback((tab: 'dfm' | 'bom' = 'dfm') => {
    setBomInitialTab(tab);
    setBomModalOpen(true);
  }, []);

  const handleSelectWorkflowStep = useCallback(
    (step: number) => {
      setActiveStep(step);
      setPanelVisible('properties', true);
      if (step === 1) {
        setDrawerTab('layout');
        setExplodeAmount(0);
        setEnclosureMode('xray');
        showToast('步骤 1 需求：选择电芯型号与串并叠层');
      } else if (step === 2) {
        setDrawerTab('layout');
        setInteractionMode('copy');
        setExplodeAmount(0);
        setEnclosureMode('xray');
        showToast('步骤 2 电芯：可直接在 3D 中拖动、复制或翻转极性');
      } else if (step === 3) {
        setVisibility((v) => ({ ...v, holders: true }));
        setExplodeAmount(0.42);
        setEnclosureMode('xray');
        setDrawerTab('layout');
        showToast('步骤 3 支架：已展开上下定位支架');
      } else if (step === 4) {
        setVisibility((v) => ({ ...v, busbars: true, currentFlow: true }));
        setExplodeAmount(0.24);
        setEnclosureMode('xray');
        setDrawerTab('hardware');
        showToast('步骤 4 汇流排：已开启电流路径与过流温升计算');
      } else if (step === 5) {
        setVisibility((v) => ({ ...v, bms: true, busbars: true }));
        setExplodeAmount(0.2);
        setEnclosureMode('xray');
        setDrawerTab('hardware');
        showToast('步骤 5 BMS：已高亮保护板、采样线与 NTC');
      } else if (step === 6) {
        setExplodeAmount(0);
        setEnclosureMode('solid');
        setInteractionMode('component');
        setDrawerTab('box');
        showToast('步骤 6 箱体：切换形态配色、开孔或拖面板组件');
      } else if (step === 7) {
        setBomInitialTab('dfm');
        setBomModalOpen(true);
      }
    },
    [showToast, setPanelVisible],
  );

  const handleDragFeedback = useCallback((text: string | null, status: 'ok' | 'warn' = 'ok') => {
    setDragFeedback(text ? { text, status } : null);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveProject();
        return;
      }
      switch (e.key.toLowerCase()) {
        case '1':
          setInteractionMode('orbit');
          break;
        case '2':
          setInteractionMode('move');
          break;
        case '3':
          setInteractionMode('copy');
          break;
        case '4':
          setInteractionMode('polarity');
          break;
        case '5':
          setInteractionMode('component');
          break;
        case '6':
          setInteractionMode('batchCopy');
          break;
        case '7':
          enterEnclosureMode();
          break;
        case 'escape':
          setOutlineSelection(null);
          break;
        case 'w':
          setInteractionMode('wiring');
          setWiringSourceId(null);
          break;
        case 'f':
          requestCamera('fit');
          break;
        case 'r':
          if (selectedCellId) handleFlipCell(selectedCellId);
          else if (selectedComponentId) {
            const comp = components.find((c) => c.id === selectedComponentId);
            if (comp) handleUpdateComponent(comp.id, { rotDeg: (comp.rotDeg + 90) % 360 });
          }
          break;
        case 'delete':
        case 'backspace':
          if (
            interactionMode === 'enclosure' &&
            outlineSelection?.kind === 'vertex'
          ) {
            e.preventDefault();
            handleDeleteOutlineVertex(outlineSelection.index);
          } else if (
            interactionMode === 'enclosure' &&
            outlineSelection?.kind === 'keepout'
          ) {
            e.preventDefault();
            handleDeleteKeepOut(outlineSelection.id);
          } else if (selectedCellId) {
            e.preventDefault();
            handleDeleteSelected();
          } else if (selectedComponentId) {
            e.preventDefault();
            handleDeleteComponent(selectedComponentId);
          }
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleUndo,
    handleRedo,
    handleSaveProject,
    requestCamera,
    selectedCellId,
    selectedComponentId,
    components,
    handleFlipCell,
    handleDeleteSelected,
    handleUpdateComponent,
    handleDeleteComponent,
    enterEnclosureMode,
    handleDeleteOutlineVertex,
    interactionMode,
    outlineSelection,
  ]);

  const parallelLabel =
    stats.minParallel === stats.maxParallel
      ? `${stats.seriesCount}S${stats.minParallel}P`
      : `${stats.seriesCount}S·${stats.minParallel}–${stats.maxParallel}P`;


  const demoDurationSec = DEMO_DURATIONS[demoScript];
  const isDemoDesk = activeDesk === 'demo';
  const demoFrame = useMemo(
    () => (isDemoDesk ? demoFrameAt(demoProgress, demoScript, locale) : null),
    [isDemoDesk, demoProgress, demoScript, locale],
  );
  const demoDetail = demoFrame
    ? fillDemoDetail(demoFrame.detail, {
        sp: parallelLabel,
        voltage: String(stats.nominalVoltage),
        capacity: String(stats.capacityAh),
        energy: String(stats.energyKwh),
        dims: `${stats.outerDims.w}×${stats.outerDims.d}×${stats.outerDims.h}`,
      })
    : '';
  demoSubtitleRef.current = { title: demoFrame?.title ?? '', detail: demoDetail };

  const stopRecording = useCallback(() => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    }
    mediaRecorderRef.current = null;
    setIsRecording(false);
    setDemoPlaying(false);
  }, []);

  const applyDemoFrame = useCallback(
    (progress: number, script: DemoScriptId) => {
      const frame = demoFrameAt(progress, script);
      setEnclosureMode(frame.enclosureMode);
      setExplodeAmount(frame.explode);
    },
    [],
  );

  useEffect(() => {
    if (!demoPlaying) return;
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      setDemoProgress((prev) => {
        const next = prev + (dt * demoSpeed) / demoDurationSec;
        if (next >= 1) {
          if (isRecording) {
            window.setTimeout(() => stopRecording(), 80);
            applyDemoFrame(1, demoScript);
            return 1;
          }
          if (demoLoop) {
            applyDemoFrame(0, demoScript);
            return 0;
          }
          applyDemoFrame(1, demoScript);
          setDemoPlaying(false);
          return 1;
        }
        applyDemoFrame(next, demoScript);
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [demoPlaying, demoSpeed, demoDurationSec, demoScript, demoLoop, isRecording, applyDemoFrame, stopRecording]);

  useEffect(() => {
    if (activeDesk !== 'demo') {
      if (isRecording) stopRecording();
      if (demoPlaying) setDemoPlaying(false);
      // 退出演示恢复设计态，不污染工程数据
      setExplodeAmount(0);
    } else {
      applyDemoFrame(demoProgress, demoScript);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDesk]);

  const handleToggleDemoPlay = useCallback(() => {
    setDemoCameraActive(true);
    setDemoPlaying((v) => {
      if (!v && demoProgress >= 0.99) {
        setDemoProgress(0);
        applyDemoFrame(0, demoScript);
      }
      return !v;
    });
  }, [demoProgress, demoScript, applyDemoFrame]);

  const handleDemoStep = useCallback(
    (dir: 1 | -1) => {
      if (demoScript !== 'assembly') return;
      const cur = demoFrameAt(demoProgress, 'assembly').stepIndex;
      const next = Math.max(0, Math.min(ASSEMBLY_STEPS.length - 1, cur + dir));
      const p = assemblyStepStartProgress(next);
      setDemoCameraActive(true);
      setDemoProgress(p);
      applyDemoFrame(p, 'assembly');
    },
    [demoScript, demoProgress, applyDemoFrame],
  );

  const handleResetDemoAnim = useCallback(() => {
    if (isRecording) stopRecording();
    setDemoPlaying(false);
    setDemoProgress(0);
    setDemoCameraActive(true);
    applyDemoFrame(0, demoScript);
  }, [isRecording, stopRecording, applyDemoFrame, demoScript]);

  // 字幕样式持久化
  useEffect(() => {
    saveSubtitleStyle(subtitleStyle);
  }, [subtitleStyle]);

  // 视口容器尺寸：取景框矩形/字幕框内定位与导出裁切共用同一计算
  useEffect(() => {
    const box = viewportBoxRef.current;
    if (!box) return;
    const update = () =>
      setViewportSize((prev) => {
        const w = box.clientWidth;
        const h = box.clientHeight;
        return prev.w === w && prev.h === h ? prev : { w, h };
      });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(box);
    return () => ro.disconnect();
    // 容器随工作台挂载/卸载：切台时重新测量（挂载时可能尚不存在）
  }, [activeDesk]);

  /** 缩放按钮：脚本相机接管时改倍率（播放不冲掉）；手动视角时推拉相机 */
  const handleDemoZoomStep = useCallback((factor: number) => {
    if (demoCameraActiveRef.current) {
      setDemoZoom((z) => clampDemoZoom(z * factor));
    } else {
      setDemoZoomCommand({ factor, nonce: Date.now() + Math.random() });
    }
  }, []);

  const handleDemoZoomReset = useCallback(() => {
    setDemoZoom(1);
    setDemoCameraActive(true);
    showToast('演示缩放已复位（100%），脚本相机接管');
  }, [showToast]);

  /**
   * 演示滚轮/捏合缩放（捕获阶段拦截）：
   * 根因修复——滚轮不触发 pointerdown，旧口径下脚本相机每帧把 OrbitControls
   * 的缩放冲掉，看起来「不能缩放」。现在接管时滚轮改缩放倍率叠加到脚本相机；
   * 手动视角时不拦截，OrbitControls 滚轮照常。
   */
  useEffect(() => {
    const box = viewportBoxRef.current;
    if (!box || !isDemoDesk) return;
    const onWheel = (e: WheelEvent) => {
      // 只拦截画布上的滚轮（面板/滑杆上的滚轮照常）
      if (!demoCameraActiveRef.current || !(e.target instanceof HTMLCanvasElement)) return;
      e.preventDefault();
      e.stopPropagation();
      setDemoZoom((z) => demoZoomFromWheel(z, e.deltaY, e.deltaMode, e.ctrlKey));
    };
    const pointers = new Map<number, { x: number; y: number; downX: number; downY: number }>();
    let pinchDist = 0;
    const distOf = () => {
      const pts = Array.from(pointers.values());
      return pts.length >= 2 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
    };
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || !(e.target instanceof HTMLCanvasElement)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, downX: e.clientX, downY: e.clientY });
      if (pointers.size === 2) pinchDist = distOf();
    };
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || !pointers.has(e.pointerId)) return;
      const prev = pointers.get(e.pointerId)!;
      pointers.set(e.pointerId, { ...prev, x: e.clientX, y: e.clientY });
      // 单指拖动超阈值 = 旋转，让出脚本相机；双指 = 捏合缩放，不让出
      if (
        pointers.size === 1 &&
        demoCameraActiveRef.current &&
        Math.hypot(e.clientX - prev.downX, e.clientY - prev.downY) > 8
      ) {
        setDemoCameraActive(false);
      }
      if (pointers.size >= 2 && demoCameraActiveRef.current) {
        const next = distOf();
        if (pinchDist > 0 && next > 0) {
          e.preventDefault();
          e.stopPropagation();
          setDemoZoom((z) => demoZoomFromPinch(z, pinchDist, next));
        }
        pinchDist = next;
      }
    };
    const onPointerEnd = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinchDist = 0;
    };
    box.addEventListener('wheel', onWheel, { capture: true, passive: false });
    box.addEventListener('pointerdown', onPointerDown, { capture: true });
    box.addEventListener('pointermove', onPointerMove, { capture: true, passive: false });
    box.addEventListener('pointerup', onPointerEnd, { capture: true });
    box.addEventListener('pointercancel', onPointerEnd, { capture: true });
    return () => {
      box.removeEventListener('wheel', onWheel, { capture: true });
      box.removeEventListener('pointerdown', onPointerDown, { capture: true });
      box.removeEventListener('pointermove', onPointerMove, { capture: true });
      box.removeEventListener('pointerup', onPointerEnd, { capture: true });
      box.removeEventListener('pointercancel', onPointerEnd, { capture: true });
    };
  }, [isDemoDesk]);

  /**
   * 合成画布：裁切预览取景框同一矩形铺满成片 + 参数卡 + 字幕条。
   * 取景框即导出范围（所见即所得）；背景为静态浅色渐变兜底，
   * 不再有 contain 前景 + cover 转动背景的双层合成。
   */
  const drawCompositeFrame = useCallback(
    (ctx: CanvasRenderingContext2D, W: number, H: number) => {
      const src = canvasRef.current;
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#f4f8fc');
      grad.addColorStop(1, '#dde7f1');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      if (src && src.width > 0 && src.height > 0) {
        const cssW = src.clientWidth || src.width;
        const cssH = src.clientHeight || src.height;
        const rect = aspectFrameRect(cssW, cssH, W, H, 0.94, DEMO_FRAME_BOTTOM_RESERVE);
        const k = src.width / cssW;
        ctx.drawImage(src, rect.x * k, rect.y * k, rect.w * k, rect.h * k, 0, 0, W, H);
      }
      const pad = Math.round(W * 0.045);
      const st = subtitleStyle;
      // 顶部参数卡：底条透明度与粗体跟随字幕设置，文字色独立（白/浅蓝保可读）
      ctx.fillStyle = `rgba(15,23,42,${Math.max(0.35, st.bgOpacity)})`;
      const cardW = Math.min(W - pad * 2, Math.round(W * 0.78));
      const cardH = Math.round(H * 0.085);
      ctx.beginPath();
      ctx.roundRect(pad, pad, cardW, cardH, 16);
      ctx.fill();
      ctx.textAlign = 'left';
      const fitFont = (weight: number, px: number, text: string, maxW: number) => {
        let size = px;
        ctx.font = `${weight} ${size}px "PingFang SC","Microsoft YaHei",sans-serif`;
        while (size > 10 && ctx.measureText(text).width > maxW) {
          size -= 1;
          ctx.font = `${weight} ${size}px "PingFang SC","Microsoft YaHei",sans-serif`;
        }
      };
      ctx.fillStyle = '#ffffff';
      fitFont(st.bold ? 800 : 600, Math.round(cardH * 0.36), projectName, cardW - 36);
      ctx.fillText(projectName, pad + 18, pad + cardH * 0.44);
      ctx.fillStyle = '#bfdbfe';
      const cardDetail = `${parallelLabel} · ${stats.nominalVoltage}V · ${stats.capacityAh}Ah · ${stats.energyKwh}kWh`;
      fitFont(st.bold ? 700 : 500, Math.round(cardH * 0.3), cardDetail, cardW - 36);
      ctx.fillText(cardDetail, pad + 18, pad + cardH * 0.82);
      if (demoSubtitles) {
        const sub = demoSubtitleRef.current;
        const lay = subtitleLayout(st, W, H);
        if (st.bgOpacity > 0.01) {
          ctx.fillStyle = `rgba(15,23,42,${st.bgOpacity})`;
          ctx.beginPath();
          ctx.roundRect(pad, lay.barY, W - pad * 2, lay.barH, 18);
          ctx.fill();
        }
        ctx.textAlign = 'center';
        ctx.lineJoin = 'round';
        const drawLine = (text: string, y: number, px: number, alpha: number) => {
          // 长文案超框宽时自动缩字号，字幕始终约束在取景框内
          fitFont(st.bold ? 800 : 500, px, text, W - pad * 2 - 36);
          if (lay.strokePx > 0) {
            ctx.strokeStyle = hexToRgba(st.strokeColor, 0.92);
            ctx.lineWidth = lay.strokePx;
            ctx.strokeText(text, W / 2, y);
          }
          ctx.fillStyle = hexToRgba(st.color, alpha);
          ctx.fillText(text, W / 2, y);
        };
        drawLine(sub.title, lay.titleY, lay.titlePx, 1);
        drawLine(sub.detail, lay.detailY, lay.detailPx, 0.92);
        ctx.textAlign = 'left';
      }
    },
    [
      projectName,
      parallelLabel,
      stats.nominalVoltage,
      stats.capacityAh,
      stats.energyKwh,
      demoSubtitles,
      subtitleStyle,
    ],
  );

  const handleExportSnapshotPng = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      showToast(tr('画布尚未就绪，请稍后重试', 'Canvas not ready — please try again'));
      return;
    }
    try {
      const { width: W, height: H } = EXPORT_ASPECTS[demoAspect];
      const off = document.createElement('canvas');
      off.width = W;
      off.height = H;
      const ctx = off.getContext('2d');
      if (!ctx) throw new Error('no ctx');
      drawCompositeFrame(ctx, W, H);
      const a = document.createElement('a');
      a.href = off.toDataURL('image/png');
      a.download = `OpenPack_${projectName}_${parallelLabel}_${demoAspect}.png`;
      a.click();
      const aspectLbl = fmtExportAspectLabel(demoAspect, EXPORT_ASPECTS[demoAspect].label, isEn);
      showToast(tr(`已导出${aspectLbl}截图 (.png)`, `Exported ${aspectLbl} snapshot (.png)`));
    } catch {
      showToast(tr('截图导出失败，请重试', 'Snapshot export failed — please retry'));
    }
  }, [projectName, parallelLabel, demoAspect, drawCompositeFrame, showToast, tr, isEn]);

  const handleExportGif = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) {
      showToast(tr('画布尚未就绪，请稍后重试', 'Canvas not ready — please try again'));
      return;
    }
    try {
      showToast(tr('正在录制 GIF…', 'Recording GIF…'));
      setDemoCameraActive(true);
      setDemoProgress(0);
      applyDemoFrame(0, demoScript);
      setDemoPlaying(true);
      const W = demoAspect === 'vertical' ? 360 : 480;
      const H = demoAspect === 'vertical' ? 640 : 270;
      const off = document.createElement('canvas');
      off.width = W;
      off.height = H;
      const ctx = off.getContext('2d');
      if (!ctx) throw new Error('no ctx');
      const frames: Array<{ width: number; height: number; rgba: Uint8ClampedArray; delayCs: number }> = [];
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 100));
        drawCompositeFrame(ctx, W, H);
        frames.push({ width: W, height: H, rgba: ctx.getImageData(0, 0, W, H).data, delayCs: 10 });
      }
      setDemoPlaying(false);
      downloadBlob(encodeGif(frames) as BlobPart, `OpenPack_演示_${parallelLabel}.gif`, 'image/gif');
      showToast(tr(`已导出 GIF：OpenPack_演示_${parallelLabel}.gif`, `Exported GIF (${parallelLabel})`));
    } catch {
      setDemoPlaying(false);
      showToast(tr('GIF 导出失败，可改用 WebM 视频导出', 'GIF export failed — try WebM video export'));
    }
  }, [applyDemoFrame, demoScript, demoAspect, drawCompositeFrame, parallelLabel, showToast, tr]);

  const handleStartRecordVideo = useCallback(() => {
    if (isRecording) {
      stopRecording();
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') {
      showToast(
        tr(
          '当前浏览器不支持 WebM 视频录制，请改用导出 GIF 或截图',
          'WebM recording is not supported in this browser — export GIF or PNG instead',
        ),
      );
      return;
    }
    try {
      const { width: W, height: H } = EXPORT_ASPECTS[demoAspect];
      const off = document.createElement('canvas');
      off.width = W;
      off.height = H;
      const ctx = off.getContext('2d');
      if (!ctx || typeof off.captureStream !== 'function') {
        showToast(
          tr(
            '当前浏览器不支持合成视频导出，请改用导出 GIF',
            'Composite video export unavailable — export GIF instead',
          ),
        );
        return;
      }
      const stream = off.captureStream(30);
      const mimeTypes = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
      const mimeType = mimeTypes.find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
      if (!mimeType) {
        showToast(
          tr(
            '当前浏览器不支持 WebM 编码，请改用导出 GIF',
            'WebM codec unavailable — export GIF instead',
          ),
        );
        return;
      }
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
      recordedChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      let compositeRaf = 0;
      const paint = () => {
        drawCompositeFrame(ctx, W, H);
        compositeRaf = requestAnimationFrame(paint);
      };
      const aspectLbl = fmtExportAspectLabel(demoAspect, EXPORT_ASPECTS[demoAspect].label, isEn);
      recorder.onstop = () => {
        cancelAnimationFrame(compositeRaf);
        stream.getTracks().forEach((tr) => tr.stop());
        if (recordedChunksRef.current.length === 0) {
          showToast(tr('录制未捕获到画面数据，请重试或改用 GIF', 'No video frames captured — retry or use GIF'));
          return;
        }
        const blob = new Blob(recordedChunksRef.current, { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `OpenPack_演示_${parallelLabel}_${demoAspect}.webm`;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
        showToast(tr(`已导出${aspectLbl}演示视频 (.webm)`, `Exported ${aspectLbl} video (.webm)`));
      };
      mediaRecorderRef.current = recorder;
      setDemoCameraActive(true);
      setDemoProgress(0);
      applyDemoFrame(0, demoScript);
      setRecordElapsedSec(0);
      setIsRecording(true);
      setDemoPlaying(true);
      paint();
      recorder.start(200);
      recordTimerRef.current = window.setInterval(() => {
        setRecordElapsedSec((s) => s + 1);
      }, 1000);
      showToast(
        tr(
          `开始录制${aspectLbl}演示视频，播放完成后自动下载`,
          `Recording ${aspectLbl} video — downloads automatically when finished`,
        ),
      );
    } catch {
      setIsRecording(false);
      showToast(tr('视频录制启动失败，请改用导出 GIF', 'Recording failed to start — try GIF export'));
    }
  }, [isRecording, stopRecording, applyDemoFrame, demoScript, demoAspect, drawCompositeFrame, parallelLabel, showToast, tr, isEn]);

  const demoPhaseLabel = demoFrame?.title ?? '';


  const isDesign = activeDesk === 'design';
  const isDemo = activeDesk === 'demo';
  const defaultNewProjectName = `未命名方案 ${savedProjects.length + 1}`;

  const renderViewportCard = () => (
    <section className="studio-panel flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl">
      {/* Panel Header Tab */}
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-(--divider) bg-(--header) px-3.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-[13px] font-semibold text-(--ink) whitespace-nowrap">
            {tr('3D 视口', '3D Viewport')}
          </span>
          <span className="hidden truncate text-[12px] font-mono-num text-(--muted) sm:inline">
            {parallelLabel} · {stats.cellCount} {tr('支', 'cells')}
            {stats.layerCount > 1 ? ` · ${stats.layerCount}${tr('层', 'L')}` : ''} · {stats.nominalVoltage}V · {stats.capacityAh}Ah
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-[12px] shrink-0">
          <button
            type="button"
            onClick={() => requestCamera('fit')}
            className="rounded-md px-2 py-1 font-medium text-(--ink-2) transition-colors hover:bg-(--chip) hover:text-(--ink) whitespace-nowrap"
          >
            {tr('适配视角', 'Fit view')}
          </button>
        </div>
      </div>

      {/* Inline Compact Toolbar + 7-Step Workflow */}
      {!isDemo && (
        <div className="flex flex-col gap-1.5 border-b border-(--divider) bg-(--surface) px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            {/* Render mode segment */}
            <div className="flex items-center rounded-lg border border-(--border) bg-(--muted-bg) p-0.5">
              {(
                [
                  { id: 'xray', label: tr('透视', 'X-Ray') },
                  { id: 'solid', label: tr('实体', 'Solid') },
                  { id: 'cutaway', label: tr('剖切', 'Section') },
                  { id: 'hidden', label: tr('无箱', 'Hidden') },
                ] as Array<{ id: EnclosureMode; label: string }>
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setEnclosureMode(m.id)}
                  className={`rounded-md px-2.5 py-1 text-[12px] font-medium transition-all whitespace-nowrap ${
                    enclosureMode === m.id
                      ? 'bg-(--accent-bg) text-white shadow-[0_1px_2px_rgba(29,78,216,0.28)]'
                      : 'text-(--ink-2) hover:text-(--ink)'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <span className="h-4 w-px bg-(--chip)" aria-hidden="true" />

            {/* Quick view toggles */}
            {(
              [
                { key: 'dimensions', label: tr('标注', 'Dims') },
                { key: 'numbers', label: tr('编号', 'IDs') },
                { key: 'wrap', label: tr('包覆', 'Wrap') },
                { key: 'currentFlow', label: tr('电流', 'Current') },
              ] as Array<{ key: keyof VisibilityConfig; label: string }>
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => handleToggleVisibility(t.key)}
                className={`rounded-md border px-2.5 py-1 text-[12px] font-medium transition-colors whitespace-nowrap ${
                  visibility[t.key]
                    ? 'border-(--accent-border) bg-(--accent-soft) text-(--accent)'
                    : 'border-(--border) bg-(--surface) text-(--ink-2) hover:bg-(--header) hover:text-(--ink)'
                }`}
              >
                {t.label}
              </button>
            ))}

            <button
              type="button"
              onClick={handleAutoFitEnclosure}
              title={tr('箱体自动贴合当前电芯', 'Auto-fit enclosure around cells')}
              className="rounded-md border border-(--border) bg-(--surface) px-2.5 py-1 text-[12px] font-medium text-(--ink-2) transition-colors hover:bg-(--header) hover:text-(--ink) whitespace-nowrap"
            >
              {tr('自动贴合', 'Auto-fit')}
            </button>

            <span className="h-4 w-px bg-(--chip)" aria-hidden="true" />

            {/* Compact Explode Slider */}
            <label className="flex items-center gap-2 text-[12px] font-medium text-(--ink-2) whitespace-nowrap">
              <span>{tr('展开', 'Explode')}</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={explodeAmount}
                onChange={(e) => setExplodeAmount(Number(e.target.value))}
                className="cad-slider w-20"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <WorkflowStrip
              activeStep={activeStep}
              onSelectStep={handleSelectWorkflowStep}
              issueCount={dfmIssueCount}
              hasFail={dfmFailCount > 0}
            />

            {/* Continuous X/Z cutaway slider when active */}
            {enclosureMode === 'cutaway' && (
              <div className="flex items-center gap-1.5 rounded-lg border border-(--border) bg-(--header) px-2.5 py-1 text-[12px]">
                <button
                  type="button"
                  onClick={() => setSectionAxis('z')}
                  className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                    sectionAxis === 'z' ? 'bg-(--accent-bg) text-white' : 'text-(--ink-2) hover:text-(--ink)'
                  }`}
                >
                  {tr('沿 Z', 'Axis Z')}
                </button>
                <button
                  type="button"
                  onClick={() => setSectionAxis('x')}
                  className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                    sectionAxis === 'x' ? 'bg-(--accent-bg) text-white' : 'text-(--ink-2) hover:text-(--ink)'
                  }`}
                >
                  {tr('沿 X', 'Axis X')}
                </button>
                <input
                  type="range"
                  min={10}
                  max={90}
                  value={sectionPct}
                  onChange={(e) => setSectionPct(Number(e.target.value))}
                  className="cad-slider w-24"
                />
                <span className="w-8 text-right font-mono-num font-semibold text-(--ink)">{sectionPct}%</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3D Canvas Container */}
      <div
        ref={viewportBoxRef}
        className="relative min-h-0 flex-1 overflow-hidden bg-(--muted-bg)"
        onPointerDownCapture={(e) => {
          // 仅画布上的鼠标/笔拖动旋转让出脚本相机（点播放坞/面板按钮不让出）；
          // 触摸等双指捏合判定（捏合缩放不让出）
          if (
            isDemo &&
            demoCameraActive &&
            !isRecording &&
            e.pointerType !== 'touch' &&
            e.target instanceof HTMLCanvasElement
          ) {
            setDemoCameraActive(false);
          }
        }}
      >
        {interactionMode === 'wiring' && (
          <div className="absolute left-1/2 top-3 z-20 -translate-x-1/2 whitespace-nowrap rounded-full bg-(--ink-bg) px-4 py-1.5 text-[12.5px] font-medium text-(--on-ink-bg) shadow-lg">
            {wiringSourceId
              ? tr(
                  '手工走线：起点已选（高亮电芯），再点终点电芯生成跨接排 · 点同一支取消',
                  'Manual wire: start selected (highlighted) — click target cell to bridge, or click same cell to cancel',
                )
              : tr(
                  '手工走线：点击第一支电芯的顶面作为起点',
                  'Manual wire: click the top of the first cell to start',
                )}
          </div>
        )}
        <PackViewport3D
          cells={snapshot.cells}
          spec={spec}
          gapMm={snapshot.gapMm}
          gridPattern={snapshot.gridPattern}
          enclosure={snapshot.enclosure}
          enclosureMode={enclosureMode}
          enclosureFinish={enclosureFinish}
          enclosureShape={enclosureShape}
          outline={snapshot.outline}
          lid={snapshot.lid}
          keepOuts={snapshot.keepOuts}
          enclosureColors={enclosureColors}
          logoText={logoText}
          labelInfo={snapshot.labelInfo}
          cutouts={validatedCutouts}
          manualLinks={manualLinks}
          sectionAxis={sectionAxis}
          sectionPct={sectionPct}
          wiringSourceId={wiringSourceId}
          components={components}
          bmsModelId={snapshot.bms?.modelId}
          componentValidations={componentValidations}
          selectedComponentId={selectedComponentId}
          stats={stats}
          busbarConfig={busbarConfig}
          cellColorMode={cellColorMode}
          visibility={isDemo ? { ...visibility, labels: false, dimensions: false } : visibility}
          interactionMode={interactionMode}
          explodeAmount={explodeAmount}
          demoFrame={isDemo ? demoFrame : null}
          demoCameraActive={isDemo && demoCameraActive}
          demoZoomScale={demoZoom}
          demoAspect={demoAspect}
          demoZoomCommand={demoZoomCommand}
          autoRotate={false}
          autoRotateSpeed={2.0 * demoSpeed}
          selectedCellId={selectedCellId}
          clearance={clearance}
          cameraRequest={cameraRequest}
          onCanvasReady={(c) => {
            canvasRef.current = c;
          }}
          onSelectCell={setSelectedCellId}
          onMoveCell={handleMoveCell}
          onCopyCell={handleCopyCell}
          onBatchCopyCells={handleBatchCopyCells}
          onFlipCell={handleFlipCell}
          onWireCellClick={handleWireCellClick}
          onSelectComponent={setSelectedComponentId}
          onMoveComponent={handleMoveComponent}
          onResizeEnclosure={handleResizeEnclosure}
          onDragFeedback={handleDragFeedback}
          outlineEditActive={interactionMode === 'enclosure' && !isDemo}
          outlineSelection={outlineSelection}
          outlineSnap={outlineSnap}
          onOutlineSelect={setOutlineSelection}
          onOutlineDrag={handleOutlineDrag}
          onInsertOutlineVertex={handleInsertOutlineVertex}
          outlineLocks={outlineLocks}
          onEnclosurePartDrag={handleEnclosurePartDrag}
          theme={isDemo ? 'light' : resolvedTheme}
        />

        {/* Floating ViewCube Pad (top-right inside viewport) */}
        <div
          aria-label={tr('视角方向预设', 'Camera view presets')}
          className="absolute right-3.5 top-3.5 z-10 grid w-[96px] grid-cols-3 gap-0.5 rounded-xl border border-(--border) bg-(--surface) p-1.5 text-[11.5px] font-medium text-(--ink-2) shadow-[0_2px_10px_rgba(15,23,42,0.08)]"
        >
          <span />
          <button type="button" onClick={() => requestCamera('top')} className="rounded-md py-1 transition-colors hover:bg-(--accent-soft) hover:text-(--accent)">
            {tr('顶', 'T')}
          </button>
          <span />
          <button type="button" onClick={() => requestCamera('left')} className="rounded-md py-1 transition-colors hover:bg-(--accent-soft) hover:text-(--accent)">
            {tr('左', 'L')}
          </button>
          <button type="button" onClick={() => requestCamera('front')} className="rounded-md py-1 transition-colors hover:bg-(--accent-soft) hover:text-(--accent)">
            {tr('前', 'F')}
          </button>
          <button type="button" onClick={() => requestCamera('right')} className="rounded-md py-1 transition-colors hover:bg-(--accent-soft) hover:text-(--accent)">
            {tr('右', 'R')}
          </button>
          <span />
          <button type="button" onClick={() => requestCamera('bottom')} className="rounded-md py-1 transition-colors hover:bg-(--accent-soft) hover:text-(--accent)">
            {tr('底', 'B')}
          </button>
          <span />
          <button
            type="button"
            onClick={() => requestCamera('iso')}
            className="col-span-3 mt-1 rounded-md border-t border-(--divider) pt-1 font-semibold text-(--ink) transition-colors hover:bg-(--accent-soft) hover:text-(--accent)"
          >
            {tr('等轴', 'ISO')}
          </button>
        </div>

        {/* Transient Drag Feedback / Toast inside viewport */}
        {(dragFeedback || toast) && (
          <div
            className={`pointer-events-none absolute left-1/2 top-3.5 z-20 flex -translate-x-1/2 items-center gap-2 rounded-lg border px-3.5 py-2 text-[12.5px] font-medium shadow-[0_4px_14px_rgba(15,23,42,0.1)] whitespace-nowrap ${
              dragFeedback?.status === 'warn'
                ? 'border-(--fail-border) bg-(--fail-soft) text-(--fail)'
                : 'border-(--border-strong) bg-(--surface) text-(--ink)'
            }`}
          >
            {dragFeedback?.status === 'warn' && <AlertTriangle className="h-4 w-4 shrink-0" />}
            <span>{dragFeedback?.text ?? toast}</span>
          </div>
        )}

        {showRefillPrompt && !isDemo && (
          <div className="absolute bottom-16 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2.5 whitespace-nowrap rounded-xl border border-(--fail-border) bg-(--fail-soft) px-3.5 py-2 text-[12.5px] font-medium text-(--fail-strong) shadow-[0_4px_14px_rgba(15,23,42,0.1)]">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{tr('轮廓已变，有电芯越界/干涉', 'Outline changed — some cells are out of bounds')}</span>
            <button
              type="button"
              onClick={handleRefillOutline}
              className="rounded-md bg-(--accent-bg) px-2.5 py-1 font-semibold text-white transition-colors hover:bg-(--accent-bg-hover)"
            >
              {tr('按轮廓重新填充', 'Refill to outline')}
            </button>
            <button
              type="button"
              onClick={() => setShowRefillPrompt(false)}
              className="rounded-md border border-(--fail-border) bg-(--surface) px-2.5 py-1 text-(--fail-strong) transition-colors hover:bg-(--fail-soft)"
            >
              {tr('保留排布', 'Keep layout')}
            </button>
          </div>
        )}

        {/* Compact Bottom Spec HUD inside viewport (Design desk only) */}
        {!isDemo && (
          <div className="absolute bottom-3.5 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2.5 rounded-xl border border-(--border) bg-(--surface) px-3.5 py-2 text-[12px] text-(--ink-soft) shadow-[0_2px_10px_rgba(15,23,42,0.08)] whitespace-nowrap">
            <span className="font-mono-num font-semibold text-(--ink)">
              {Math.round(snapshot.enclosure.innerW)}×{Math.round(snapshot.enclosure.innerD)}×{Math.round(snapshot.enclosure.innerH)} mm
            </span>
            <span className="text-(--faint)">|</span>
            <span className="font-mono-num font-semibold text-(--accent)">{parallelLabel}</span>
            <span className="text-(--faint)">|</span>
            <span className="font-medium text-(--ink-2)">
              {cellsLocked
                ? tr('电芯已锁定', 'Cells locked')
                : interactionMode === 'copy'
                  ? tr('单个复制(Shift批量)', 'Copy cell (Shift: batch)')
                  : interactionMode === 'batchCopy'
                    ? tr('整体复制(横/纵)', 'Batch copy (row/col)')
                    : interactionMode === 'move'
                      ? tr('拖拽移动', 'Drag to move')
                      : interactionMode === 'polarity'
                        ? tr('点击翻极性', 'Click to flip polarity')
                        : interactionMode === 'component'
                          ? tr('拖面板组件', 'Drag panel parts')
                          : interactionMode === 'wiring'
                            ? tr('点两芯跨接', 'Click 2 cells to wire')
                            : interactionMode === 'enclosure'
                              ? tr('拖箱体异形', 'Drag outline vertices')
                              : tr('自由旋转', 'Free orbit')}
            </span>
            <button
              type="button"
              onClick={() => requestCamera('fit')}
              title={tr('适配视图 (F)', 'Fit view (F)')}
              className="rounded-md p-1 text-(--ink-2) transition-colors hover:bg-(--accent-soft) hover:text-(--accent)"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Presentation Spec Overlay + Animation Player & Video Exporter (Demo desk) */}
        {isDemo && (
          <>
            <div className="studio-panel absolute left-3.5 top-3.5 z-10 flex w-[224px] flex-col gap-2.5 rounded-xl p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="truncate text-[14px] font-bold text-(--ink)">{projectName}</div>
                {isRecording && (
                  <span className="flex shrink-0 items-center gap-1 rounded-md bg-(--fail-soft) px-1.5 py-0.5 text-[11px] font-semibold text-(--fail)">
                    <span className="h-2 w-2 rounded-full bg-(--fail)" />
                    {tr('录制中', 'REC')}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12px] font-mono-num">
                <span className="text-(--muted)">{tr('串联组合', 'Config')}</span>
                <span className="text-right font-semibold text-(--ink)">{parallelLabel}</span>
                <span className="text-(--muted)">{tr('标称电压', 'Voltage')}</span>
                <span className="text-right font-semibold text-(--ink)">{stats.nominalVoltage} V</span>
                <span className="text-(--muted)">{tr('总能量', 'Energy')}</span>
                <span className="text-right font-semibold text-(--ink)">{stats.energyKwh} kWh</span>
                <span className="text-(--muted)">{tr('预估重量', 'Weight')}</span>
                <span className="text-right font-semibold text-(--ink)">{stats.totalWeightKg} kg</span>
              </div>
              <div className="mt-0.5 flex items-center gap-1 border-t border-(--divider) pt-2.5">
                {(['xray', 'solid', 'cutaway'] as EnclosureMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setEnclosureMode(m)}
                    className={`flex-1 rounded-md py-1.5 text-[12px] font-medium transition-colors ${
                      enclosureMode === m ? 'bg-(--accent-bg) text-white' : 'bg-(--muted-bg) text-(--ink-2) hover:text-(--ink)'
                    }`}
                  >
                    {m === 'xray' ? tr('透视', 'X-Ray') : m === 'solid' ? tr('实色', 'Solid') : tr('剖切', 'Section')}
                  </button>
                ))}
              </div>
              <label className="flex items-center justify-between gap-2 text-[12px] font-medium text-(--ink-2)">
                <span>{tr('结构展开', 'Explode')}</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={explodeAmount}
                  onChange={(e) => {
                    // 手动爆炸滑杆：切到爆炸脚本并映射进度（sin 波形反解）
                    const v = Math.max(0, Math.min(1, Number(e.target.value)));
                    setDemoPlaying(false);
                    setDemoScript('explode');
                    const p = Math.asin(v) / Math.PI;
                    setDemoProgress(p);
                    applyDemoFrame(p, 'explode');
                  }}
                  className="cad-slider w-24"
                />
              </label>
            </div>

            {/* 导出画幅取景框：框外遮罩压暗 + 实线框 + 尺寸标注。
                框矩形与导出裁切同一计算（aspectFrameRect），框内即成片；
                脚本相机按包围盒 fit-to-frame，整包完整入框。 */}
            <div
              aria-hidden="true"
              data-testid="demo-aspect-frame"
              className="pointer-events-none absolute z-[5] rounded-lg border-2 border-(--accent) [container-type:inline-size]"
              style={(() => {
                const a = EXPORT_ASPECTS[demoAspect];
                const r =
                  viewportSize.w > 0
                    ? aspectFrameRect(viewportSize.w, viewportSize.h, a.width, a.height, 0.94, DEMO_FRAME_BOTTOM_RESERVE)
                    : null;
                return {
                  ...(r
                    ? { left: r.x, top: r.y, width: r.w, height: r.h }
                    : {
                        left: '50%',
                        top: '50%',
                        transform: 'translate(-50%,-50%)',
                        ...(demoAspect === 'vertical'
                          ? { height: '94%', aspectRatio: '9 / 16', maxWidth: '94%' }
                          : { width: '94%', aspectRatio: '16 / 9', maxHeight: '94%' }),
                      }),
                  boxShadow: '0 0 0 9999px rgba(15,23,42,0.42)',
                };
              })()}
            >
              <span className="absolute left-2 top-2 rounded-md bg-(--accent-bg) px-2 py-0.5 text-[11px] font-bold text-white">
                {isEn
                  ? demoAspect === 'vertical'
                    ? '9:16 Portrait'
                    : '16:9 Landscape'
                  : EXPORT_ASPECTS[demoAspect].label}{' '}
                · {EXPORT_ASPECTS[demoAspect].width}×{EXPORT_ASPECTS[demoAspect].height}{' '}
                {tr('导出范围', 'Export frame')}
              </span>
            {/* 字幕条预览：挂在取景框内（left/right 内边距），cqw 按框宽缩放，
                长文案自动缩字号，与导出合成同口径，永不溢出框外 */}
            {demoSubtitles && demoFrame && (
              <div
                data-testid="demo-subtitle"
                className="pointer-events-none absolute z-10 overflow-hidden rounded-xl px-5 py-3 text-center whitespace-nowrap"
                style={{
                  left: '4.5%',
                  right: '4.5%',
                  ...(subtitleStyle.position === 'top'
                    ? { top: '14.5%' }
                    : subtitleStyle.position === 'middle'
                      ? { top: '50%', transform: 'translateY(-50%)' }
                      : { bottom: '4.5%' }),
                  backgroundColor:
                    subtitleStyle.bgOpacity > 0.01
                      ? `rgba(15,23,42,${subtitleStyle.bgOpacity})`
                      : 'transparent',
                }}
              >
                <div
                  style={{
                    fontSize: `calc(${(subtitleStyle.fontSize * subtitleFitScale(demoFrame.title, subtitleStyle.fontSize) * Math.min(1, (EXPORT_ASPECTS[demoAspect].height / EXPORT_ASPECTS[demoAspect].width) * 0.72)).toFixed(2)} / 720 * 100cqw)`,
                    lineHeight: 1.25,
                    fontWeight: subtitleStyle.bold ? 800 : 500,
                    color: subtitleStyle.color,
                    WebkitTextStroke:
                      subtitleStyle.strokeWidth > 0
                        ? `calc(${subtitleStyle.strokeWidth} / 720 * 100cqw) ${subtitleStyle.strokeColor}`
                        : undefined,
                    paintOrder: 'stroke fill',
                    textShadow: '0 2px 10px rgba(15,23,42,0.55)',
                  }}
                >
                  {demoFrame.title}
                </div>
                <div
                  style={{
                    fontSize: `calc(${(subtitleStyle.fontSize * 0.72 * subtitleFitScale(demoDetail, subtitleStyle.fontSize * 0.72) * Math.min(1, (EXPORT_ASPECTS[demoAspect].height / EXPORT_ASPECTS[demoAspect].width) * 0.72)).toFixed(2)} / 720 * 100cqw)`,
                    lineHeight: 1.3,
                    fontWeight: subtitleStyle.bold ? 700 : 400,
                    color: hexToRgba(subtitleStyle.color, 0.92),
                    WebkitTextStroke:
                      subtitleStyle.strokeWidth > 0
                        ? `calc(${subtitleStyle.strokeWidth} / 720 * 100cqw) ${subtitleStyle.strokeColor}`
                        : undefined,
                    paintOrder: 'stroke fill',
                    textShadow: '0 2px 10px rgba(15,23,42,0.55)',
                  }}
                >
                  {demoDetail}
                </div>
              </div>
            )}
          </div>

            {/* 字幕样式设置面板（预览与导出同口径，持久化） */}
            {subtitlePanelOpen && (
              <div className="studio-panel absolute bottom-[92px] right-3.5 z-30 flex max-h-[calc(100%-120px)] w-[264px] flex-col gap-3 overflow-y-auto rounded-xl p-4 shadow-[0_10px_36px_rgba(15,23,42,0.18)]">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-bold text-(--ink)">{tr('字幕样式', 'Caption style')}</span>
                  <button
                    type="button"
                    onClick={() => setSubtitleStyle({ ...DEFAULT_SUBTITLE_STYLE })}
                    className="text-[11.5px] font-medium text-(--accent) hover:underline"
                  >
                    {tr('恢复默认', 'Reset')}
                  </button>
                </div>
                <label className="flex items-center justify-between gap-2 text-[12px] font-medium text-(--ink-2)">
                  <span>{tr('字体大小', 'Font size')}</span>
                  <span className="flex items-center gap-2">
                    <input
                      aria-label={tr('字幕字体大小', 'Caption font size')}
                      type="range"
                      min={24}
                      max={64}
                      step={1}
                      value={subtitleStyle.fontSize}
                      onChange={(e) =>
                        setSubtitleStyle((s) => ({ ...s, fontSize: Number(e.target.value) }))
                      }
                      className="cad-slider w-24"
                    />
                    <span className="w-7 text-right font-mono-num">{subtitleStyle.fontSize}</span>
                  </span>
                </label>
                <div className="flex items-center justify-between gap-2 text-[12px] font-medium text-(--ink-2)">
                  <span>{tr('颜色', 'Color')}</span>
                  <span className="flex items-center gap-1.5">
                    {SUBTITLE_COLOR_PRESETS.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        title={fmtSubtitleColorLabel(c.value, c.label, isEn)}
                        aria-label={tr(
                          `字幕颜色${c.label}`,
                          `Caption color ${fmtSubtitleColorLabel(c.value, c.label, true)}`,
                        )}
                        onClick={() => setSubtitleStyle((s) => ({ ...s, color: c.value }))}
                        className={`h-5 w-5 rounded-full border-2 ${
                          subtitleStyle.color === c.value
                            ? 'border-(--accent)'
                            : 'border-(--border-strong)'
                        }`}
                        style={{ backgroundColor: c.value }}
                      />
                    ))}
                    <input
                      aria-label={tr('字幕自定义颜色', 'Custom caption color')}
                      type="color"
                      value={subtitleStyle.color}
                      onChange={(e) => setSubtitleStyle((s) => ({ ...s, color: e.target.value }))}
                      className="h-6 w-8 cursor-pointer rounded border border-(--border) bg-transparent p-0"
                    />
                  </span>
                </div>
                <label className="flex items-center justify-between gap-2 text-[12px] font-medium text-(--ink-2)">
                  <span>{tr('描边粗细', 'Outline width')}</span>
                  <span className="flex items-center gap-2">
                    <input
                      aria-label={tr('字幕描边粗细', 'Caption outline width')}
                      type="range"
                      min={0}
                      max={12}
                      step={0.5}
                      value={subtitleStyle.strokeWidth}
                      onChange={(e) =>
                        setSubtitleStyle((s) => ({ ...s, strokeWidth: Number(e.target.value) }))
                      }
                      className="cad-slider w-24"
                    />
                    <span className="w-7 text-right font-mono-num">{subtitleStyle.strokeWidth}</span>
                  </span>
                </label>
                <div className="flex items-center justify-between gap-2 text-[12px] font-medium text-(--ink-2)">
                  <span>{tr('描边颜色', 'Outline color')}</span>
                  <input
                    aria-label={tr('字幕描边颜色', 'Caption outline color')}
                    type="color"
                    value={subtitleStyle.strokeColor}
                    onChange={(e) =>
                      setSubtitleStyle((s) => ({ ...s, strokeColor: e.target.value }))
                    }
                    className="h-6 w-8 cursor-pointer rounded border border-(--border) bg-transparent p-0"
                  />
                </div>
                <label className="flex items-center justify-between gap-2 text-[12px] font-medium text-(--ink-2)">
                  <span>{tr('背景条透明度', 'Background opacity')}</span>
                  <span className="flex items-center gap-2">
                    <input
                      aria-label={tr('字幕背景条透明度', 'Caption background opacity')}
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={subtitleStyle.bgOpacity}
                      onChange={(e) =>
                        setSubtitleStyle((s) => ({ ...s, bgOpacity: Number(e.target.value) }))
                      }
                      className="cad-slider w-24"
                    />
                    <span className="w-7 text-right font-mono-num">
                      {Math.round(subtitleStyle.bgOpacity * 100)}%
                    </span>
                  </span>
                </label>
                <div className="flex items-center justify-between gap-2 text-[12px] font-medium text-(--ink-2)">
                  <span>{tr('位置', 'Position')}</span>
                  <span className="flex items-center rounded-lg border border-(--border) bg-(--muted-bg) p-0.5">
                    {(
                      [
                        { id: 'top', label: tr('上', 'Top') },
                        { id: 'middle', label: tr('中', 'Mid') },
                        { id: 'bottom', label: tr('下', 'Bot') },
                      ] as Array<{ id: SubtitlePosition; label: string }>
                    ).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSubtitleStyle((s) => ({ ...s, position: p.id }))}
                        className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                          subtitleStyle.position === p.id
                            ? 'bg-(--surface) text-(--accent) shadow-xs'
                            : 'text-(--ink-2) hover:text-(--ink)'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </span>
                </div>
                <label className="flex items-center justify-between gap-2 text-[12px] font-medium text-(--ink-2)">
                  <span>{tr('粗体', 'Bold')}</span>
                  <input
                    aria-label={tr('字幕粗体', 'Bold captions')}
                    type="checkbox"
                    checked={subtitleStyle.bold}
                    onChange={(e) => setSubtitleStyle((s) => ({ ...s, bold: e.target.checked }))}
                    className="h-4 w-4 accent-(--accent-bg)"
                  />
                </label>
                <p className="text-[11px] leading-relaxed text-(--muted)">
                  {tr(
                    '预览与导出视频/截图/GIF 同口径；顶部参数卡跟随底条透明度与粗体。',
                    'Preview matches exported video/PNG/GIF. Top spec card follows opacity and bold.',
                  )}
                </p>
              </div>
            )}

            {/* Bottom Presentation Timeline & Video Export Dock */}
            <div className="studio-panel absolute bottom-3.5 left-1/2 z-10 flex max-w-[calc(100%-170px)] -translate-x-1/2 flex-wrap items-center gap-2 rounded-xl px-3.5 py-2.5 shadow-[0_6px_24px_rgba(15,23,42,0.12)]">
              {/* Script Picker */}
              <div className="flex items-center rounded-lg border border-(--border) bg-(--muted-bg) p-0.5 text-[12px]">
                {(
                  [
                    { id: 'assembly', label: tr('装配叙事', 'Assembly') },
                    { id: 'orbit', label: tr('成品环绕', 'Orbit') },
                    { id: 'explode', label: tr('爆炸拆解', 'Explode') },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setDemoScript(s.id);
                      setDemoProgress(0);
                      setDemoCameraActive(true);
                      applyDemoFrame(0, s.id);
                    }}
                    className={`rounded-md px-2 py-1 font-medium whitespace-nowrap transition-colors ${
                      demoScript === s.id
                        ? 'bg-(--surface) text-(--accent) shadow-xs'
                        : 'text-(--ink-2) hover:text-(--ink)'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              {/* Play / Pause + Reset */}
              <button
                type="button"
                onClick={handleToggleDemoPlay}
                className="flex items-center gap-1.5 rounded-lg bg-(--accent-bg) px-3 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-(--accent-bg-hover) whitespace-nowrap"
              >
                {demoPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{demoPlaying ? tr('暂停', 'Pause') : tr('播放动画', 'Play')}</span>
              </button>

              <button
                type="button"
                onClick={handleResetDemoAnim}
                title={tr('重置到开头', 'Reset to start')}
                className="rounded-lg border border-(--border) bg-(--surface) p-1.5 text-(--ink-2) transition-colors hover:bg-(--header) hover:text-(--ink)"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>

              {demoScript === 'assembly' && (
                <>
                  <button
                    type="button"
                    onClick={() => handleDemoStep(-1)}
                    title={tr('上一步', 'Previous step')}
                    className="rounded-lg border border-(--border) bg-(--surface) p-1.5 text-(--ink-2) transition-colors hover:bg-(--header) hover:text-(--ink)"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDemoStep(1)}
                    title={tr('下一步', 'Next step')}
                    className="rounded-lg border border-(--border) bg-(--surface) p-1.5 text-(--ink-2) transition-colors hover:bg-(--header) hover:text-(--ink)"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </>
              )}

              {/* Progress scrubber + phase readout */}
              <div className="flex items-center gap-2 px-1">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.005}
                  value={demoProgress}
                  onChange={(e) => {
                    const p = Number(e.target.value);
                    setDemoCameraActive(true);
                    setDemoProgress(p);
                    applyDemoFrame(p, demoScript);
                  }}
                  className="cad-slider w-24 sm:w-32"
                />
                <span className="hidden text-[11.5px] font-medium text-(--ink-2) md:inline whitespace-nowrap">
                  {demoPhaseLabel}
                </span>
                <span className="font-mono-num text-[11.5px] text-(--muted) whitespace-nowrap">
                  {Math.round(demoProgress * demoDurationSec)}s/{demoDurationSec}s
                </span>
              </div>

              {/* Speed toggle */}
              <button
                type="button"
                onClick={() => setDemoSpeed((s) => (s === 0.5 ? 1 : s === 1 ? 1.5 : s === 1.5 ? 2 : 0.5))}
                title={tr('切换播放倍速', 'Cycle playback speed')}
                className="rounded-md border border-(--border) bg-(--surface) px-2 py-1 font-mono-num text-[11.5px] font-semibold text-(--ink-soft) hover:bg-(--header) whitespace-nowrap"
              >
                {demoSpeed}×
              </button>

              <button
                type="button"
                onClick={() => setDemoLoop((v) => !v)}
                title={demoLoop ? tr('循环播放：开', 'Loop: On') : tr('循环播放：关', 'Loop: Off')}
                className={`rounded-md border px-2 py-1 text-[11.5px] font-semibold whitespace-nowrap ${
                  demoLoop
                    ? 'border-(--accent-border) bg-(--accent-soft) text-(--accent)'
                    : 'border-(--border) bg-(--surface) text-(--muted)'
                }`}
              >
                <Repeat className="mr-0.5 inline h-3 w-3" />
                {tr('循环', 'Loop')}
              </button>
              <div className="flex items-center rounded-lg border border-(--border) bg-(--muted-bg) p-0.5 text-[12px]">
                {(Object.values(EXPORT_ASPECTS)).map((a) => {
                  const lbl = fmtExportAspectLabel(a.id, a.label, isEn);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => {
                        setDemoAspect(a.id);
                        showToast(
                          tr(
                            `已切到${a.label}，导出 ${a.width}×${a.height}，取景框内为成片范围`,
                            `Switched to ${lbl} (${a.width}×${a.height})`,
                          ),
                        );
                      }}
                      className={`rounded-md px-2 py-1 font-medium whitespace-nowrap transition-colors ${
                        demoAspect === a.id ? 'bg-(--surface) text-(--accent) shadow-xs' : 'text-(--ink-2) hover:text-(--ink)'
                      }`}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setDemoSubtitles((v) => !v)}
                title={tr('字幕条开关（导出同步）', 'Toggle captions (synced to export)')}
                className={`rounded-md border px-2 py-1 text-[11.5px] font-semibold whitespace-nowrap ${
                  demoSubtitles
                    ? 'border-(--accent-border) bg-(--accent-soft) text-(--accent)'
                    : 'border-(--border) bg-(--surface) text-(--muted)'
                }`}
              >
                {tr('字幕', 'Captions')}
              </button>
              <button
                type="button"
                onClick={() => setSubtitlePanelOpen((v) => !v)}
                title={tr('字幕样式设置（字号/颜色/描边/底条/位置，导出同步）', 'Caption style settings')}
                className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[11.5px] font-semibold whitespace-nowrap ${
                  subtitlePanelOpen
                    ? 'border-(--accent-border) bg-(--accent-soft) text-(--accent)'
                    : 'border-(--border) bg-(--surface) text-(--ink-2) hover:text-(--ink)'
                }`}
              >
                <Captions className="h-3.5 w-3.5" />
                {tr('字幕样式', 'Style')}
              </button>

              <div
                className="flex items-center rounded-lg border border-(--border) bg-(--muted-bg) p-0.5 text-[12px]"
                title={tr('演示缩放（滚轮 / 双指捏合 / 按钮，播放时不被冲掉）', 'Demo zoom (persists during playback)')}
              >
                <button
                  type="button"
                  aria-label={tr('缩小演示画面', 'Zoom out')}
                  onClick={() => handleDemoZoomStep(1 / 1.25)}
                  className="rounded-md px-1.5 py-1 text-(--ink-2) transition-colors hover:bg-(--surface) hover:text-(--ink)"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleDemoZoomReset}
                  title={tr('缩放复位 100% 并恢复脚本相机', 'Reset zoom to 100%')}
                  className="min-w-[46px] rounded-md px-1 py-1 font-mono-num text-[11.5px] font-semibold text-(--ink-2) transition-colors hover:bg-(--surface) hover:text-(--ink)"
                >
                  {Math.round(demoZoom * 100)}%
                </button>
                <button
                  type="button"
                  aria-label={tr('放大演示画面', 'Zoom in')}
                  onClick={() => handleDemoZoomStep(1.25)}
                  className="rounded-md px-1.5 py-1 text-(--ink-2) transition-colors hover:bg-(--surface) hover:text-(--ink)"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              <span className="h-5 w-px bg-(--chip)" aria-hidden="true" />

              {/* Export PNG snapshot */}
              <button
                type="button"
                onClick={handleExportSnapshotPng}
                className="flex items-center gap-1 rounded-lg border border-(--border) bg-(--surface) px-2.5 py-1.5 text-[12px] font-medium text-(--ink) transition-colors hover:bg-(--header) whitespace-nowrap"
              >
                <Camera className="h-3.5 w-3.5 text-(--ink-2)" />
                <span>{tr('截图', 'Snapshot')}</span>
              </button>

              {/* Record & Export WebM Video */}
              <button
                type="button"
                onClick={handleStartRecordVideo}
                className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12px] font-semibold transition-colors whitespace-nowrap ${
                  isRecording
                    ? 'border-(--fail-border) bg-(--fail) text-white hover:bg-(--fail)'
                    : 'border-(--accent-border) bg-(--accent-soft) text-(--accent) hover:bg-(--accent-bg) hover:text-white'
                }`}
              >
                {isRecording ? (
                  <>
                    <Square className="h-3 w-3 fill-current" />
                    <span>{tr(`停止并导出 · ${recordElapsedSec}s`, `Stop & export · ${recordElapsedSec}s`)}</span>
                  </>
                ) : (
                  <>
                    <Video className="h-3.5 w-3.5" />
                    <span>{tr('导出视频 (.webm)', 'Export video (.webm)')}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleExportGif}
                className="flex items-center gap-1 rounded-lg border border-(--border) bg-(--surface) px-2.5 py-1.5 text-[12px] font-medium text-(--ink) transition-colors hover:bg-(--header) whitespace-nowrap"
              >
                <span>{tr('导出 GIF', 'Export GIF')}</span>
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-(--bg) text-(--ink)">
      {/* Top Studio Header Bar */}
      <header className="relative z-30 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-(--border) bg-(--surface) px-4">
        {/* Left: Brand + Project pill + New button + 5 Desk tabs */}
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex items-center gap-2 shrink-0">
            <span className="h-2.5 w-2.5 rounded-xs bg-(--accent-bg)" aria-hidden="true" />
            <span className="text-[15px] font-bold tracking-tight text-(--ink) whitespace-nowrap">
              OpenPack Studio
            </span>
          </div>

          <ProjectSwitcher
            activeProjectId={activeProjectId}
            projectName={projectName}
            activeSummary={`${stats.seriesCount}S${Math.round(stats.avgParallel)}P · ${stats.cellCount}${tr('支', ' cells')} · ${stats.energyKwh}kWh`}
            activeParallelLabel={parallelLabel}
            projects={savedProjects}
            onRenameActive={setProjectName}
            onSwitchProject={handleSwitchProjectById}
            onDuplicateProject={handleDuplicateProjectById}
            onDeleteProject={handleDeleteProject}
            onOpenNewProject={() => setNewProjectOpen(true)}
          />

          <button
            type="button"
            onClick={() => setNewProjectOpen(true)}
            title={tr('新建方案', 'New project')}
            aria-label={tr('新建方案', 'New project')}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-transparent text-(--ink-2) transition-colors hover:border-(--accent-border) hover:bg-(--accent-soft) hover:text-(--accent)"
          >
            <Plus className="h-4 w-4" />
          </button>

          <span className="hidden h-5 w-px bg-(--chip) sm:block" aria-hidden="true" />

          <nav aria-label={tr('工作台切换', 'Workspace desks')} className="flex items-center gap-1">
            {DESK_TABS.map((desk) => (
              <button
                key={desk.id}
                type="button"
                onClick={() => setActiveDesk(desk.id)}
                className={`rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeDesk === desk.id
                    ? 'bg-(--accent-soft) font-semibold text-(--accent)'
                    : 'text-(--ink-2) hover:bg-(--muted-bg) hover:text-(--ink)'
                }`}
              >
                {isEn ? desk.labelEn : desk.label}
              </button>
            ))}
          </nav>
        </div>

        {/* Right: View Menu + Undo/Redo + Language + Save */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="relative">
            <button
              type="button"
              onClick={() => setViewMenuOpen((v) => !v)}
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium text-(--ink-2) transition-colors hover:bg-(--muted-bg) hover:text-(--ink) whitespace-nowrap"
            >
              <LayoutGrid className="h-4 w-4" />
              <span className="hidden sm:inline">{tr('视图', 'View')}</span>
            </button>
            {viewMenuOpen && (
              <div
                className="absolute right-0 top-10 z-40 w-56 rounded-xl border border-(--border) bg-(--surface) p-1.5 shadow-[0_8px_24px_rgba(15,23,42,0.12)] text-[12.5px]"
                onMouseLeave={() => setViewMenuOpen(false)}
              >
                <div className="px-2.5 pb-1 pt-1 text-[11px] font-semibold text-(--faint)">
                  {tr('面板显隐（可拖动标题栏停靠）', 'Panels (drag title bars to dock)')}
                </div>
                {(
                  [
                    { id: 'layers', label: tr('层级面板', 'Layers') },
                    { id: 'projects', label: tr('工程库面板', 'Projects') },
                    { id: 'properties', label: tr('属性面板', 'Properties') },
                    { id: 'health', label: tr('体检面板', 'DFM Health') },
                  ] as Array<{ id: DockPanelId; label: string }>
                ).map((item) => {
                  const cfg = dockLayout.panels[item.id];
                  const zoneLabel =
                    !cfg.visible
                      ? tr('隐藏', 'Hidden')
                      : cfg.zone === 'left'
                        ? tr('左侧', 'Left')
                        : cfg.zone === 'right'
                          ? tr('右侧', 'Right')
                          : cfg.zone === 'bottom'
                            ? tr('底部', 'Bottom')
                            : tr('浮动', 'Float');
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => togglePanelVisible(item.id)}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 transition-colors hover:bg-(--header)"
                    >
                      <span className="font-medium text-(--ink)">{item.label}</span>
                      <span className={cfg.visible ? 'font-semibold text-(--pass)' : 'text-(--faint)'}>
                        {zoneLabel}
                      </span>
                    </button>
                  );
                })}
                <div className="mt-1 border-t border-(--divider) px-2.5 pb-1 pt-2 text-[11px] font-semibold text-(--faint)">
                  {tr('布局预设', 'Layouts')}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDockLayout(createDefaultDockLayout());
                    setViewMenuOpen(false);
                    showToast(tr('已恢复标准双栏布局', 'Restored standard split layout'));
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left font-medium text-(--ink) transition-colors hover:bg-(--accent-soft) hover:text-(--accent)"
                >
                  <span>{tr('标准双栏', 'Standard split')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDockLayout(createBottomDockLayout());
                    setViewMenuOpen(false);
                    showToast(tr('已切换为底部停靠布局', 'Switched to bottom dock layout'));
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left font-medium text-(--ink) transition-colors hover:bg-(--accent-soft) hover:text-(--accent)"
                >
                  <span>{tr('底部停靠', 'Bottom dock')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDockLayout(createFocusDockLayout());
                    setViewMenuOpen(false);
                    showToast(tr('已切换为专注视口布局', 'Switched to focus viewport layout'));
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left font-medium text-(--ink) transition-colors hover:bg-(--accent-soft) hover:text-(--accent)"
                >
                  <span>{tr('专注视口', 'Focus viewport')}</span>
                </button>
              </div>
            )}
          </div>

          <LanguageToggle variant="studio" />

          <button
            type="button"
            onClick={() => {
              const next = nextThemeMode(themeMode);
              setThemeMode(next);
              showToast(`${tr('主题：', 'Theme: ')}${themeModeLabel(next)}`);
            }}
            title={tr(
              `主题：${themeModeLabel(themeMode)}（点击切换 浅色/深色/跟随系统）`,
              `Theme: ${themeModeLabel(themeMode)} (click to cycle Light/Dark/System)`,
            )}
            aria-label={tr('切换主题', 'Switch theme')}
            className="rounded-lg p-1.5 text-(--ink-2) transition-colors hover:bg-(--muted-bg) hover:text-(--ink)"
          >
            {themeMode === 'light' ? (
              <Sun className="h-4 w-4" />
            ) : themeMode === 'dark' ? (
              <Moon className="h-4 w-4" />
            ) : (
              <Monitor className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            disabled={past.length === 0}
            onClick={handleUndo}
            title={tr('撤销 (Ctrl+Z)', 'Undo (Ctrl+Z)')}
            className="rounded-lg p-1.5 text-(--ink-2) transition-colors hover:bg-(--muted-bg) hover:text-(--ink) disabled:opacity-35"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={future.length === 0}
            onClick={handleRedo}
            title={tr('重做 (Ctrl+Y)', 'Redo (Ctrl+Y)')}
            className="rounded-lg p-1.5 text-(--ink-2) transition-colors hover:bg-(--muted-bg) hover:text-(--ink) disabled:opacity-35"
          >
            <Redo2 className="h-4 w-4" />
          </button>
          {readOnlyShare && (
            <span className="rounded-full bg-(--warn-soft) px-2.5 py-1 text-[11px] font-semibold text-(--warn-strong)">
              {tr('只读分享', 'Read-only')}
            </span>
          )}
          <button
            type="button"
            onClick={handleCopyShareLink}
            title={tr('复制只读分享链接（不含价格）', 'Copy read-only share link (prices hidden)')}
            className="flex items-center gap-1.5 rounded-lg border border-(--border) bg-(--surface) px-3 py-1.5 text-[12.5px] font-semibold text-(--ink) transition-colors hover:bg-(--muted-bg) whitespace-nowrap"
          >
            <span className="hidden sm:inline">{tr('分享', 'Share')}</span>
          </button>
          <button
            type="button"
            onClick={handleSaveProject}
            title={tr('保存到本地与云端工程库 (Ctrl+S)', 'Save to local & cloud library (Ctrl+S)')}
            className="flex items-center gap-1.5 rounded-lg bg-(--accent-bg) px-3 py-1.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-(--accent-bg-hover) whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{tr('保存', 'Save')}</span>
          </button>
          <AccountMenu
            syncing={cloudSyncing}
            onSyncAllLocal={() => void handleSyncAllLocalToCloud()}
            onBackToHome={onBackToHome}
            onOpenAdmin={onOpenAdmin}
          />
        </div>
      </header>

      {/* Main Workspace Area */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left 46px Tool Rail with Cobalt Active Indicator Bar */}
        {isDesign && (
          <aside
            aria-label={tr('快捷工具栏', 'Tool rail')}
            className="flex w-[46px] shrink-0 flex-col items-center gap-1.5 border-r border-(--border) bg-(--surface) py-2.5"
          >
            {RAIL_TOOLS.map((tool) => {
              const Icon = tool.icon;
              const active = interactionMode === tool.id;
              const toolLabel = isEn ? tool.labelEn : tool.label;
              return (
                <button
                  key={tool.id}
                  type="button"
                  title={`${toolLabel} (${tool.key})`}
                  onClick={() => {
                    if (tool.id === 'enclosure') enterEnclosureMode();
                    else setInteractionMode(tool.id);
                    if (tool.id !== 'wiring') setWiringSourceId(null);
                  }}
                  className={`relative flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                    active
                      ? 'bg-(--accent-soft) text-(--accent)'
                      : 'text-(--ink-2) hover:bg-(--muted-bg) hover:text-(--ink)'
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute -left-[7px] top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-(--accent-bg)"
                    />
                  )}
                  <Icon className="h-[17px] w-[17px]" />
                </button>
              );
            })}

            <span className="my-1.5 h-px w-6 bg-(--chip)" aria-hidden="true" />

            <button
              type="button"
              title="切换层级面板"
              onClick={() => togglePanelVisible('layers')}
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                dockLayout.panels.layers.visible ? 'bg-(--accent-soft) text-(--accent)' : 'text-(--muted) hover:bg-(--muted-bg) hover:text-(--ink)'
              }`}
            >
              <Layers className="h-[17px] w-[17px]" />
            </button>
            <button
              type="button"
              title="切换属性面板"
              onClick={() => togglePanelVisible('properties')}
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                dockLayout.panels.properties.visible ? 'bg-(--accent-soft) text-(--accent)' : 'text-(--muted) hover:bg-(--muted-bg) hover:text-(--ink)'
              }`}
            >
              <SlidersHorizontal className="h-[17px] w-[17px]" />
            </button>
            <button
              type="button"
              title="切换体检面板"
              onClick={() => togglePanelVisible('health')}
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                dockLayout.panels.health.visible ? 'bg-(--accent-soft) text-(--accent)' : 'text-(--muted) hover:bg-(--muted-bg) hover:text-(--ink)'
              }`}
            >
              <ClipboardCheck className="h-[17px] w-[17px]" />
            </button>
            <button
              type="button"
              title="切换工程库面板"
              onClick={() => togglePanelVisible('projects')}
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                dockLayout.panels.projects.visible ? 'bg-(--accent-soft) text-(--accent)' : 'text-(--muted) hover:bg-(--muted-bg) hover:text-(--ink)'
              }`}
            >
              <FolderOpen className="h-[17px] w-[17px]" />
            </button>
          </aside>
        )}

        {/* Active Desk Content */}
        {activeDesk === 'design' && (
          <DockWorkspace
            layout={dockLayout}
            onChangeLayout={setDockLayout}
            renderViewport={renderViewportCard}
            renderPanelBody={(panelId) => {
              if (panelId === 'layers') {
                return (
                  <LayersDockPanel
                    visibility={isDemo ? { ...visibility, labels: false, dimensions: false } : visibility}
                    enclosureMode={enclosureMode}
                    cellsLocked={cellsLocked}
                    onToggleVisibility={handleToggleVisibility}
                    onToggleEnclosureVisible={() =>
                      setEnclosureMode((m) => (m === 'hidden' ? 'xray' : 'hidden'))
                    }
                    onToggleCellsLocked={() => {
                      setCellsLocked((v) => !v);
                      showToast(!cellsLocked ? '已锁定电芯阵列' : '已解锁电芯阵列');
                    }}
                    onFocusTab={(t) => {
                      setDrawerTab(t);
                      setPanelVisible('properties', true);
                    }}
                  />
                );
              }
              if (panelId === 'projects') {
                return (
                  <ProjectsDockPanel
                    projectName={projectName}
                    onChangeProjectName={setProjectName}
                    projects={savedProjects}
                    onSaveProject={handleSaveProject}
                    onLoadProject={handleLoadProject}
                    onDeleteProject={handleDeleteProject}
                    onApplyPreset={handleApplyPreset}
                    onExportJson={() => {
                      exportProjectJson(snapshot, stats, bom, parallelLabel);
                      showToast(`已导出工程存档：OpenPack_方案_${parallelLabel}.json`);
                    }}
                    onImportJson={handleImportJson}
                    stats={stats}
                  />
                );
              }
              if (panelId === 'properties') {
                return (
                  <InspectorDrawer
                    open
                    embedded
                    onClose={() => setPanelVisible('properties', false)}
                    cellModelId={snapshot.cellModelId}
                    onSelectCellModel={handleSelectCellModel}
                    gridPattern={snapshot.gridPattern}
                    onChangeGridPattern={handleChangeGridPattern}
                    gapMm={snapshot.gapMm}
                    onChangeGap={handleChangeGap}
                    cellColorMode={cellColorMode}
                    onChangeCellColorMode={setCellColorMode}
                    genSeries={stats.seriesCount || 12}
                    genParallel={Math.max(1, Math.round(stats.avgParallel) || 4)}
                    onRegenerateMatrix={handleRegenerateMatrix}
                    selectedCell={selectedCell}
                    maxSeriesGroup={maxSeriesGroup}
                    onChangeSelectedSeries={handleChangeSelectedSeries}
                    onFlipSelected={() => selectedCellId && handleFlipCell(selectedCellId)}
                    onQuickCloneSelected={handleQuickCloneSelected}
                    onBatchCloneSelected={handleBatchCloneSelected}
                    onDeleteSelected={handleDeleteSelected}
                    busbarConfig={busbarConfig}
                    onChangeBusbarConfig={setBusbarConfig}
                    enclosure={snapshot.enclosure}
                    onChangeEnclosure={(dims) => setSnapshot((prev) => ({ ...prev, enclosure: dims }))}
                    enclosureShape={enclosureShape}
                    outline={snapshot.outline}
                    lid={snapshot.lid}
                    onChangeLid={(lid) => setSnapshot((prev) => ({ ...prev, lid }))}
                    keepOutCount={snapshot.keepOuts?.length ?? 0}
                    onOpenOutlineEditor={() => setOutlineEditorOpen(true)}
                    outlineSelection={outlineSelection}
                    outlineSnap={outlineSnap}
                    onToggleOutlineSnap={() => setOutlineSnap((v) => !v)}
                    onEnterEnclosureMode={enterEnclosureMode}
                    enclosureModeActive={interactionMode === 'enclosure'}
                    onOutlineNumericVertex={handleOutlineNumericVertex}
                    onOutlineNumericEdge={handleOutlineNumericEdge}
                    onDeleteOutlineVertex={handleDeleteOutlineVertex}
                    onSelectOutline={setOutlineSelection}
                    outlineLocks={outlineLocks}
                    onToggleOutlineLock={toggleOutlineLock}
                    keepOuts={snapshot.keepOuts}
                    onAddKeepOut={handleAddKeepOut}
                    onDeleteKeepOut={handleDeleteKeepOut}
                    onUpdateKeepOut={handleUpdateKeepOut}
                    onChangeEnclosureShape={handleChangeEnclosureShape}
                    enclosureColors={enclosureColors}
                    onChangeEnclosureColors={handleChangeEnclosureColors}
                    enclosureAutoFit={enclosureAutoFit}
                    onToggleEnclosureAutoFit={handleToggleEnclosureAutoFit}
                    onAutoFitEnclosure={handleAutoFitEnclosure}
                    components={components}
                    componentValidations={componentValidations}
                    selectedComponentId={selectedComponentId}
                    onSelectComponent={setSelectedComponentId}
                    onAddComponent={handleAddComponent}
                    onUpdateComponent={handleUpdateComponent}
                    onDeleteComponent={handleDeleteComponent}
                    visibility={isDemo ? { ...visibility, labels: false, dimensions: false } : visibility}
                    onToggleVisibility={handleToggleVisibility}
                    clearance={clearance}
                    stats={stats}
                    loadCurrentA={loadCurrentA}
                    onChangeLoadCurrent={setLoadCurrentA}
                    thermal={thermal}
                    onOpenBomModal={handleOpenBomModal}
                    layers={layers}
                    onChangeLayers={handleChangeLayers}
                    logoText={logoText}
                    onChangeLogoText={handleChangeLogoText}
                    cutouts={validatedCutouts}
                    onAddCutout={handleAddCutout}
                    onDeleteCutout={handleDeleteCutout}
                    manualLinks={manualLinks}
                    onDeleteManualLink={handleDeleteManualLink}
                    onClearManualLinks={handleClearManualLinks}
                    activeTab={drawerTab}
                    onChangeTab={setDrawerTab}
                    onResetDemo={handleResetDemo}
                    snapshot={snapshot}
                    onPatchSnapshot={(patch) => commitSnapshot({ ...snapshot, ...patch })}
                    prices={prices}
                    onChangePrices={(p) => {
                      setPrices(p);
                      savePriceOverrides(p);
                      if (user && user.emailVerified && !readOnlyShare) {
                        if (priceSyncTimerRef.current) window.clearTimeout(priceSyncTimerRef.current);
                        priceSyncTimerRef.current = window.setTimeout(() => {
                          void saveCloudPriceOverrides(user.uid, p).catch(() => {
                            // ignore transient error
                          });
                        }, 1500);
                      }
                    }}
                    onUpdateCutout={(id, patch) =>
                      commitSnapshot({
                        ...snapshot,
                        cutouts: (snapshot.cutouts ?? []).map((c) => (c.id === id ? { ...c, ...patch } : c)),
                      })
                    }
                    onUpdateManualLink={(id, patch) =>
                      commitSnapshot({
                        ...snapshot,
                        manualLinks: (snapshot.manualLinks ?? []).map((m) => (m.id === id ? { ...m, ...patch } : m)),
                      })
                    }
                  />
                );
              }
              return <HealthDockPanel checks={dfmChecks} onOpenModal={handleOpenBomModal} onLocate={handleLocateCells} />;
            }}
          />
        )}

        {activeDesk === 'demo' && <div className="flex flex-1 p-1.5">{renderViewportCard()}</div>}

        {activeDesk === 'intake' && (
          <div className="min-w-0 flex-1 overflow-hidden">
            <InquiryDesk
              inquiries={inquiries}
              activeInquiryId={activeInquiryId}
              onSelect={setActiveInquiryId}
              onCreate={handleCreateInquiry}
              onUpdate={updateInquiry}
              onDelete={handleDeleteInquiry}
              onImport={(list) => setInquiries((prev) => mergeInquiries(prev, list))}
              onGenerate={handleGenerateFromInquiry}
              onOpenVersion={(_inq, projectId) => {
                const proj = savedProjects.find((p) => p.id === projectId);
                if (proj) handleLoadProject(proj);
                else showToast('该版本方案不在工程库（可能已删除），请重新生成');
              }}
              onQuote={handleQuoteFromInquiry}
              onShare={handleShareFromInquiry}
              onNotify={showToast}
            />
          </div>
        )}

        {activeDesk === 'quote' && (
          <div className="min-w-0 flex-1 overflow-hidden">
            <QuoteDesk
              bom={bom}
              stats={stats}
              packLabel={parallelLabel}
              projectName={projectName}
              onNotify={showToast}
            />
          </div>
        )}

        {activeDesk === 'workshop' && (
          <div className="min-w-0 flex-1 overflow-hidden">
            <WorkshopDesk
              dfmChecks={dfmChecks}
              thermal={thermal}
              bom={bom}
              snapshot={snapshot}
              cells={snapshot.cells}
              spec={spec}
              enclosure={snapshot.enclosure}
              busbarConfig={busbarConfig}
              stats={stats}
              cutouts={validatedCutouts}
              packLabel={parallelLabel}
              onNotify={showToast}
            />
          </div>
        )}
      </div>

      {/* Bottom 28px Status Bar */}
      <footer className="flex h-7 shrink-0 items-center justify-between border-t border-(--border) bg-(--surface) px-4 text-[12px] text-(--ink-2)">
        <div className="flex items-center gap-3.5 min-w-0 truncate">
          <button
            type="button"
            onClick={() => handleOpenBomModal('dfm')}
            className={`flex items-center gap-1.5 font-semibold whitespace-nowrap ${
              dfmFailCount > 0
                ? 'text-(--fail)'
                : dfmWarnCount > 0
                  ? 'text-(--warn)'
                  : 'text-(--pass)'
            }`}
          >
            {dfmIssueCount > 0 ? (
              <AlertTriangle className="h-3.5 w-3.5" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            <span>
              {dfmFailCount > 0
                ? `体检阻断 · ${dfmFailCount} 项`
                : dfmWarnCount > 0
                  ? `体检通过 · ${dfmWarnCount} 项警告`
                  : '体检通过'}
            </span>
          </button>

          <span className="hidden truncate font-mono-num text-(--muted) sm:inline">
            {stats.cellCount} 支 · {Math.round(snapshot.enclosure.innerW)}×{Math.round(snapshot.enclosure.innerD)}×{Math.round(snapshot.enclosure.innerH)} mm · {stats.energyKwh} kWh
          </span>
        </div>

        <div className="flex items-center gap-4 font-mono-num text-(--muted) whitespace-nowrap shrink-0">
          <span className="hidden items-center gap-1.5 sm:flex">
            <Eye className="h-3.5 w-3.5" />
            <span>{enclosureMode === 'xray' ? '透视' : enclosureMode === 'solid' ? '实色' : enclosureMode === 'cutaway' ? '剖切' : '无箱'}</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-(--pass)" aria-hidden="true" />
            <span>已保存 {savedAt}</span>
          </span>
        </div>
      </footer>

      {outlineEditorOpen && (
        <OutlineEditor
          open
          enclosure={snapshot.enclosure}
          outline={snapshot.outline}
          keepOuts={snapshot.keepOuts}
          cells={snapshot.cells}
          spec={spec}
          onClose={() => setOutlineEditorOpen(false)}
          onApply={(outline, keepOuts) => {
            commitSnapshot({ ...snapshot, outline, keepOuts });
            showToast(outline ? `异形仓轮廓已应用（${outline.length} 顶点，禁布区 ${keepOuts.length}）` : '已恢复矩形仓');
          }}
          onFill={(outline, keepOuts) => {
            const cells = fillOutlineCells({
              outline,
              keepOuts,
              spec,
              gapMm: snapshot.gapMm,
              series: stats.seriesCount || 12,
              parallel: Math.max(1, stats.maxParallel || 1),
              layers: snapshot.layers ?? 1,
            });
            const p = Math.max(1, stats.maxParallel || 1);
            const balanced = cells.slice(0, Math.floor(cells.length / p) * p);
            commitSnapshot({ ...snapshot, outline, keepOuts, cells: balanced });
            showToast(
              `已按轮廓自动填充 ${balanced.length} 支电芯（${balanced.length / p}S${p}P${cells.length > balanced.length ? `，轮廓可放 ${cells.length} 支` : ''}）`,
            );
          }}
        />
      )}

      <BomAuditModal
        open={bomModalOpen}
        onClose={() => setBomModalOpen(false)}
        initialTab={bomInitialTab}
        dfmChecks={dfmChecks}
        thermal={thermal}
        loadCurrentA={loadCurrentA}
        onChangeLoadCurrent={setLoadCurrentA}
        bom={bom}
        snapshot={snapshot}
        cells={snapshot.cells}
        spec={spec}
        enclosure={snapshot.enclosure}
        busbarConfig={busbarConfig}
        stats={stats}
        packLabel={parallelLabel}
        onNotify={showToast}
        onLocate={handleLocateCells}
      />

      <NewProjectModal
        open={newProjectOpen}
        defaultName={defaultNewProjectName}
        currentProjectName={projectName}
        onClose={() => setNewProjectOpen(false)}
        onCreate={handleCreateNewProject}
      />
    </div>
  );
}
