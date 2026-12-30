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
  cornerRadiusMm?: number;
  points?: Array<{ x: number; y: number }>;
  /** True when overlapping another cutout or out of face margin */
  conflict?: boolean;
}

export type EnclosureComponentType =
  | 'soc_display'
  | 'power_switch'
  | 'estop_switch'
  | 'anderson'
  | 'charge_port'
  | 'handle'
  | 'breather';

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
}

export interface EnclosureComponentInstance {
  id: string;
  type: EnclosureComponentType;
  face: EnclosureFace;
  /** Local horizontal coordinate (mm) relative to face center */
  u: number;
  /** Local vertical coordinate (mm) relative to face center */
  v: number;
  /** Rotation around face normal in degrees (0, 90, 180, 270) */
  rotDeg: number;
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

export type InteractionMode = 'orbit' | 'move' | 'copy' | 'batchCopy' | 'polarity' | 'wiring' | 'component';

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
  keepOuts?: KeepOutZone[];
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
