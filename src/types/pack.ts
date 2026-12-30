/** Built-in ids ('32140'…) plus library/custom ids — open string since cell library expansion. */
export type CellModelId = string;

export type CellForm = 'cylindrical' | 'prismatic' | 'pouch' | 'blade';

export interface CellSpec {
  id: CellModelId;
  name: string;
  shortName: string;
  chemistry: string;
  form: CellForm;
  /** Diameter for cylindrical cells, or primary width proxy (mm) */
  diameterMm: number;
  /** Footprint X width for prismatic/pouch/blade cells (mm) */
  widthMm?: number;
  /** Footprint Z thickness/depth for prismatic/pouch/blade cells (mm) */
  depthMm?: number;
  heightMm: number;
  nominalVoltage: number;
  capacityAh: number;
  weightG: number;
  internalResistanceMohm: number;
  defaultGapMm: number;
  oemSleeveColor: string;
  oemSleeveLabel: string;
  /** Default unit price (CNY) for BOM costing */
  unitPriceCny?: number;
}

export type Polarity = 'pos_up' | 'neg_up';

export interface CellInstance {
  id: string;
  /** X coordinate in mm relative to pack center (0, 0) */
  x: number;
  /** Z coordinate in mm relative to pack center (0, 0) */
  z: number;
  /** 0-based vertical stacking layer index */
  layerIndex?: number;
  /** Series group index (1-based) */
  seriesGroup: number;
  /** Which terminal faces upward (+Y) */
  polarity: Polarity;
}

export interface ManualBusbarLink {
  id: string;
  fromCellId: string;
  toCellId: string;
  layer: 'top' | 'bottom';
  widthMm?: number;
  thicknessMm?: number;
  material?: BusbarMaterialType;
  waypoints?: Array<{ x: number; z: number }>;
}

export interface BmsConfig {
  /** 选型库型号 id（src/data/bmsLibrary）；缺省 = 手动参数（旧工程兼容） */
  modelId?: string;
  /** Rated series count of the BMS board */
  series: number;
  /** Continuous current rating (A) */
  currentA: number;
  /** Passive balance current (mA) */
  balanceMa: number;
  /** Temperature probe count */
  tempProbes: number;
}

export interface HolderConfig {
  wallMm: number;
  heightMm: number;
  material: 'pc-abs' | 'pa66-gf' | 'fr4';
  /** Per-piece price override (CNY); undefined = formula */
  unitPriceCny?: number;
}

export interface WrapConfig {
  /** Epoxy board thickness (mm) */
  epoxyMm: number;
  /** Foam layer thickness (mm) */
  foamMm: number;
  /** Outer film thickness (mm) */
  filmMm: number;
}

export type GridPattern = 'rect' | 'hex';

export type EnclosureMode = 'xray' | 'solid' | 'cutaway' | 'hidden';

export type SectionAxis = 'x' | 'z';

export type EnclosureFinish = 'silver' | 'charcoal' | 'steel_blue';

export type EnclosureShape = 'standard' | 'chamfered' | 'rack';

/**
 * 盖型（参数化近似，不做任意多面体）：
 * - flat 平盖·平齐合箱（旧工程缺省）
 * - stepped 阶梯盖：沿 axis 在 splitMm 处分高低两区，axis 坐标 >= splitMm
 *   的区域盖面抬高/降低 stepHeightMm（可正可负：局部抬高避让 / 降低贴合）
 * - dome 随形凸盖：矩形凸包（中心 U/V + 尺寸 + 凸起高度），其余盖面平齐
 */
export type LidType = 'flat' | 'stepped' | 'dome';

export interface LidConfig {
  type: LidType;
  /** 阶梯分割轴 */
  stepAxis?: 'x' | 'z';
  /** 阶梯分割位置（mm，相对箱体中心，沿 stepAxis） */
  stepSplitMm?: number;
  /** 阶梯区高度差（mm，可正可负，建议 ±10~±120） */
  stepHeightMm?: number;
  /** 凸盖中心（mm，相对箱体中心） */
  domeCenterXMm?: number;
  domeCenterZMm?: number;
  /** 凸盖尺寸（mm） */
  domeWidthMm?: number;
  domeDepthMm?: number;
  /** 凸盖凸起高度（mm，建议 10~120） */
  domeHeightMm?: number;
}

export interface EnclosureColors {
  bodyHex: string;
  lidHex: string;
  accentHex: string;
}

export type EnclosureFace = 'front' | 'back' | 'left' | 'right' | 'top';

export type CutoutFace = EnclosureFace | 'bottom';

export type CutoutShape = 'rect' | 'round-rect' | 'circle' | 'polygon';

export interface EnclosureCutout {
  id: string;
  label: string;
  face: CutoutFace;
  shape: CutoutShape;
  widthMm: number;
  heightMm: number;
  u: number;
  v: number;
  /** 面片 id（S1..Sn/TOP/BOTTOM）；有值时展开按段落孔，face 仅作兼容 */
  surfaceId?: string;
  cornerRadiusMm?: number;
  points?: Array<{ x: number; y: number }>;
  /** True when overlapping another cutout or out of face margin */
  conflict?: boolean;
  /** 冲突原因（校验生成，UI/DFM 展示） */
  conflictReason?: string;
  /** 组件自动开孔的归属组件 id；手动开孔无此字段 */
  componentId?: string;
  /** true = 由组件派生的自动开孔（不落存储，实时派生） */
  auto?: boolean;
}

/**
 * 组件安装开孔规格（相对组件中心，旋转前口径）。
 * 一个组件可生成多个孔（提手双座孔、连接器主孔+法兰孔）。
 * 尺寸为行业通用值，待供应商校准（与变体数据同一口径）。
 */
export interface ComponentCutoutSpec {
  shape: Exclude<CutoutShape, 'polygon'>;
  widthMm: number;
  heightMm: number;
  /** 相对组件中心的偏移 mm（缺省 0） */
  du?: number;
  dv?: number;
  cornerRadiusMm?: number;
  /** 孔用途标注，如「安装孔」「法兰孔」 */
  label?: string;
}

export type EnclosureComponentType =
  | 'soc_display'
  | 'power_switch'
  | 'estop_switch'
  | 'anderson'
  | 'charge_port'
  | 'handle'
  | 'breather'
  | 'voltmeter'
  | 'waterproof_gland'
  | 'hv_connector'
  | 'label';

/**
 * 规格变体：同一类组件的选型规格（尺寸/开孔/价格随规格变）。
 * 模型函数按变体参数生成，一个参数化模型 + 变体数据。
 * params 为模型参数（座色/灯环色/图标/材质等），键由各类型模型约定。
 */
export interface ComponentVariant {
  id: string;
  /** 选型卡片主标题，如「3507 · 200mm · 黑座」 */
  label: string;
  /** 规格副标题，如「304 不锈钢 · 加厚」 */
  sub?: string;
  widthMm: number;
  heightMm: number;
  protrusionMm: number;
  internalDepthMm: number;
  priceCny?: number;
  weightKg?: number;
  params?: Record<string, string | number>;
  /** 该变体的开孔规格（覆盖类型级 cutouts）；空数组 = 无开孔 */
  cutouts?: ComponentCutoutSpec[];
}

export interface EnclosureComponentSpec {
  type: EnclosureComponentType;
  name: string;
  shortName: string;
  widthMm: number;
  heightMm: number;
  protrusionMm: number;
  internalDepthMm: number;
  defaultFace: EnclosureFace;
  description: string;
  /** 规格选型表；缺省 = 单规格 */
  variants?: ComponentVariant[];
  /** 类型级开孔规格；变体 cutouts 优先。缺省/空 = 无开孔（如贴标） */
  cutouts?: ComponentCutoutSpec[];
}

export interface EnclosureComponentInstance {
  id: string;
  type: EnclosureComponentType;
  /**
   * 旧五面枚举，保留为派生兼容字段（由 surfaceId 同步，旧工程/旧导出兜底）。
   * 新代码以 surfaceId 为准；缺失时按 face 迁移到极值段。
   */
  face: EnclosureFace;
  /** 面片 id：侧壁 S1..Sn / TOP（见 utils/surfaces.ts） */
  surfaceId?: string;
  /** 规格变体 id（见 COMPONENT_SPECS[type].variants）；缺省 = 该类默认规格 */
  variantId?: string;
  /** Local horizontal coordinate (mm) relative to face center */
  u: number;
  /** Local vertical coordinate (mm) relative to face center */
  v: number;
  /** Rotation around face normal in degrees (0, 90, 180, 270) */
  rotDeg: number;
  /**
   * 自动生成安装开孔。缺省 = 开（新放置组件）；旧工程导入时由 schema
   * 显式置 false，避免老方案展开图突然多孔，用户可在属性里手动开启。
   */
  autoCutout?: boolean;
}

export interface EnclosureComponentValidation {
  id: string;
  outOfBounds: boolean;
  overlapsIds: string[];
  internalConflict: boolean;
  availableDepthMm: number;
  status: 'ok' | 'edge' | 'conflict';
}

export type BusbarMaterialType = 'nickel' | 'copper' | 'tinned';

export type CellColorMode = 'series' | 'oem';

export type InteractionMode =
  | 'orbit'
  | 'move'
  | 'copy'
  | 'batchCopy'
  | 'polarity'
  | 'wiring'
  | 'component'
  | 'enclosure';

/** 3D 箱体拖拽选中项：顶点 / 边（侧壁段）/ 高度 / 禁布区 / 盖型手柄 */
export type OutlineSelection =
  | { kind: 'vertex'; index: number }
  | { kind: 'edge'; index: number }
  | { kind: 'height' }
  | { kind: 'keepout'; id: string; handle: 'move' | 'corner'; corner?: number }
  | { kind: 'stepSplit' }
  | { kind: 'stepHeight' }
  | { kind: 'dome'; handle: 'move' | 'edge'; edge?: 'x+' | 'x-' | 'z+' | 'z-' }
  | { kind: 'domeHeight' }
  | null;

export interface EnclosureDims {
  /** Inner width along X (mm) */
  innerW: number;
  /** Inner depth along Z (mm) */
  innerD: number;
  /** Inner height along Y (mm) */
  innerH: number;
  /** Sheet metal wall thickness (mm) */
  wallT: number;
}

export interface BusbarConfig {
  material: BusbarMaterialType;
  thicknessMm: number;
  showWelds: boolean;
}

export interface VisibilityConfig {
  cells?: boolean;
  busbars: boolean;
  holders: boolean;
  bms: boolean;
  wrap: boolean;
  dimensions: boolean;
  currentFlow: boolean;
  labels: boolean;
  numbers: boolean;
}

/** Irregular enclosure footprint vertex, mm relative to enclosure center (x right, z toward viewer) */
export interface OutlinePoint {
  x: number;
  z: number;
}

/** Keep-out zone inside the enclosure (wheel arch, harness channel, rib...) */
export interface KeepOutZone {
  id: string;
  shape: 'rect' | 'circle';
  /** Center, mm relative to enclosure center */
  x: number;
  z: number;
  /** Width (x) / diameter for circle */
  w: number;
  /** Depth (z) */
  d: number;
  label?: string;
}

/* ---------- 询盘闭环（P1：接单页） ---------- */

export type InquiryStatus = 'pending' | 'planned' | 'quoted' | 'confirmed' | 'lost';
export type InquirySource = 'wechat' | 'phone' | 'referral' | 'visit' | 'other';

export type Confidence = 'high' | 'medium' | 'low';

/**
 * 结构化需求：由规则解析器从客户原话拆出（或 LLM 接口返回同构 JSON），
 * 每项可手动修正。confidence/matched 记录来源与命中原文片段。
 */
export interface ParsedRequirement {
  voltageV?: number;
  series?: number;
  capacityAh?: number;
  energyWh?: number;
  /** 持续放电电流 A */
  dischargeA?: number;
  /** 安装空间/仓体外形上限 mm（客户给的尺寸约束） */
  maxDimsMm?: { w?: number; d?: number; h?: number };
  /** 异形描述原文片段（L 形/阶梯/轮拱等） */
  irregularNote?: string;
  cellForm?: CellForm;
  chemistry?: 'lfp' | 'nmc';
  cellBrand?: string;
  /** 型号线索，如 32140 / 33140 / 21700 */
  cellModelHint?: string;
  quantity?: number;
  useCase?: string;
  /** 特殊要求关键词 key，见 inquiryParse.FEATURE_LABELS */
  features: string[];
  confidence: Record<string, Confidence>;
  /** 字段 -> 命中的原文片段 */
  matched: Record<string, string>;
  warnings: string[];
}

export interface InquiryVersion {
  version: number;
  projectId: string;
  projectName: string;
  createdAt: number;
  summary: string;
}

export interface InquiryEvent {
  at: number;
  kind: 'created' | 'parsed' | 'planned' | 'quoted' | 'shared' | 'status' | 'note';
  text: string;
}

export interface Inquiry {
  id: string;
  customerName: string;
  contact: string;
  source: InquirySource;
  status: InquiryStatus;
  createdAt: number;
  updatedAt: number;
  remark: string;
  /** 客户原话（微信/电话记录粘贴） */
  rawText: string;
  requirement: ParsedRequirement;
  versions: InquiryVersion[];
  timeline: InquiryEvent[];
}

/**
 * 参数贴标标识字段（一车一池一码的编码预留）。
 * 型号/规格/电量由方案自动填充；唯一编码可手填或按规则生成占位，
 * 生产日期缺省取生成当天，厂家可手填。旧工程无此字段。
 */
export interface LabelInfo {
  /** 唯一编码（一车一池一码预留；占位码须在出厂前替换为正式编码） */
  code?: string;
  /** 生产日期 YYYY-MM-DD；缺省 = 当天 */
  productionDate?: string;
  /** 生产厂家 */
  manufacturer?: string;
}

/** 方案回挂询盘的引用（随工程导出/分享链接走，旧工程无此字段） */
export interface InquiryRef {
  inquiryId: string;
  version: number;
  customerName?: string;
}

export interface PackSnapshot {
  cellModelId: CellModelId;
  gridPattern: GridPattern;
  gapMm: number;
  layers?: number;
  cells: CellInstance[];
  enclosure: EnclosureDims;
  enclosureShape?: EnclosureShape;
  enclosureColors?: EnclosureColors;
  enclosureAutoFit?: boolean;
  logoText?: string;
  components?: EnclosureComponentInstance[];
  cutouts?: EnclosureCutout[];
  manualLinks?: ManualBusbarLink[];
  /** User-defined cell spec; when present it overrides the library lookup */
  customCell?: CellSpec;
  bms?: BmsConfig;
  holder?: HolderConfig;
  wrap?: WrapConfig;
  /** Free-polygon footprint; absent = rectangle from enclosure dims */
  outline?: OutlinePoint[];
  /** 盖型；缺省 = 平盖（旧工程兼容） */
  lid?: LidConfig;
  keepOuts?: KeepOutZone[];
  /** 由询盘生成的方案回挂引用；缺省 = 无询盘（旧工程兼容） */
  inquiryRef?: InquiryRef;
  /** 参数贴标标识字段；缺省 = 未录入（合规检查会提示） */
  labelInfo?: LabelInfo;
  /** 用途场景（如 两轮车/储能/叉车）；缺省可由关联询盘推导，合规场景匹配用 */
  useCase?: string;
}

export interface BusbarSegment {
  id: string;
  layer: 'top' | 'bottom';
  kind: 'parallel' | 'series_bridge' | 'manual_link' | 'terminal_pos' | 'terminal_neg';
  seriesGroup: number;
  toSeriesGroup?: number;
  layerIndex?: number;
  /** Ordered centers of cells or anchor points along X/Z in mm */
  points: Array<{ x: number; z: number }>;
  /** True cell terminal centers for spot-weld dimples */
  weldPoints: Array<{ x: number; z: number }>;
}

export interface ClearanceReport {
  left: number;
  right: number;
  front: number;
  back: number;
  top: number;
  minHorizontal: number;
  collidingCellIds: Set<string>;
  outOfBoundsCellIds: Set<string>;
  status: 'ok' | 'tight' | 'collision';
}

export interface PackStats {
  cellCount: number;
  layerCount: number;
  seriesCount: number;
  avgParallel: number;
  minParallel: number;
  maxParallel: number;
  nominalVoltage: number;
  capacityAh: number;
  energyKwh: number;
  cellWeightKg: number;
  totalWeightKg: number;
  busbarAreaMm2: number;
  cellBounds: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    width: number;
    depth: number;
  };
  outerDims: {
    w: number;
    d: number;
    h: number;
  };
}

export interface CameraViewPreset {
  id: 'iso' | 'top' | 'bottom' | 'front' | 'right' | 'left' | 'fit';
  label: string;
}

export interface ProjectedLabel {
  id: string;
  text: string;
  subtext?: string;
  x: number;
  y: number;
  visible: boolean;
  tone?: 'neutral' | 'accent' | 'danger' | 'positive' | 'negative';
}

/** 本地工程库条目（localStorage 持久化，snapshot 为完整工程快照）。 */
export interface SavedPackProject {
  id: string;
  name: string;
  updatedAt: number;
  snapshot: PackSnapshot;
  summary: string;
}
