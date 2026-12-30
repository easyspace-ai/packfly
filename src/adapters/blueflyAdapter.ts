import {
  CellForm,
  CellInstance,
  CellSpec,
  CutoutFace,
  CutoutShape,
  EnclosureComponentInstance,
  EnclosureComponentType,
  EnclosureCutout,
  EnclosureDims,
  ManualBusbarLink,
  PackSnapshot,
} from '../types/pack';

/**
 * Compatibility contract mirroring github.com/easyspace-ai/bluefly (OpenPack Studio)
 * `src/types.ts` and `src/scene/types.ts`, so the upgraded 3D engine can be dropped
 * straight into `ViewportPanel.tsx` behind a feature flag without losing any data.
 */
export interface BlueflyCellSpec {
  id: string;
  name: string;
  chemistry: string;
  form: CellForm;
  diameterMm?: number;
  widthMm?: number;
  depthMm?: number;
  heightMm: number;
  capacityAh: number;
  nominalVoltageV: number;
  weightG: number;
  priceCny: number;
  internalResistanceMohm: number;
}

export interface BlueflyCellPos {
  index: number;
  seriesIndex: number;
  parallelIndex: number;
  xMm: number;
  zMm: number;
  yMm: number;
  polarity: 1 | -1;
  layerIndex?: number;
  packIndex?: number;
  label?: number;
}

export interface BlueflyManualLink {
  fromCell: number;
  toCell: number;
  waypoints?: Array<{ xMm: number; zMm: number; yMm?: number }>;
  widthMm?: number;
  thicknessMm?: number;
}

export interface BlueflyCutout {
  id: string;
  face: CutoutFace;
  shape: CutoutShape;
  widthMm: number;
  heightMm: number;
  uMm: number;
  vMm: number;
  cornerRadiusMm: number;
  points?: Array<{ xMm: number; zMm: number }>;
  sourceId?: string;
}

export interface BlueflyComponent {
  id: string;
  kind: string;
  label: string;
  widthMm: number;
  heightMm: number;
  depthMm: number;
  face: CutoutFace;
  uMm: number;
  vMm: number;
  priceCny: number;
  rotationDeg?: number;
  cutoutId?: string;
}

export interface BlueflyDesignInput {
  scenario: string;
  cell: BlueflyCellSpec;
  series: number;
  parallel: number;
  layers?: number;
  packs?: number;
  arrangement: 'straight' | 'staggered';
  gapMm: number;
  enclosure: {
    innerWidthMm: number;
    innerDepthMm: number;
    innerHeightMm: number;
    plateThicknessMm?: number;
  };
  busbar: {
    material: 'copper' | 'nickel' | 'nickel-plated-steel' | 'copper-nickel' | 'aluminum';
    widthMm: number;
    thicknessMm: number;
  };
  wiring: {
    removedSegmentIds: string[];
    manualLinks: BlueflyManualLink[];
    mainPositiveCell?: number | null;
    mainNegativeCell?: number | null;
  };
  wrap?: {
    enabled: boolean;
    epoxyMm: number;
    foamMm: number;
    shellMm: number;
  };
  components?: BlueflyComponent[];
  cutouts?: BlueflyCutout[];
}

export interface BlueflyDesignOutput {
  cells: BlueflyCellPos[];
}

/** Map bluefly component kinds cleanly to our composite 3D hardware palette */
const COMP_KIND_MAP: Record<string, EnclosureComponentType> = {
  screen: 'soc_display',
  display: 'soc_display',
  lcd: 'soc_display',
  soc: 'soc_display',
  switch: 'power_switch',
  power: 'power_switch',
  estop: 'estop_switch',
  socket: 'charge_port',
  charge: 'charge_port',
  anderson: 'anderson',
  handle: 'handle',
  vent: 'breather',
  breather: 'breather',
};

export function adaptBlueflyCellSpec(cell: BlueflyCellSpec): CellSpec {
  const diam =
    cell.form === 'cylindrical'
      ? cell.diameterMm ?? 32
      : Math.max(cell.widthMm ?? 100, cell.depthMm ?? 40);
  return {
    id:
      cell.form === 'blade'
        ? 'blade600'
        : cell.form === 'pouch'
          ? 'pouch50'
          : cell.form === 'prismatic'
            ? 'eve280'
            : (cell.diameterMm ?? 32) >= 28
              ? '32140'
              : (cell.diameterMm ?? 21) >= 20
                ? '21700'
                : '18650',
    name: cell.name,
    shortName: cell.name.slice(0, 12),
    chemistry: cell.chemistry,
    form: cell.form,
    diameterMm: diam,
    widthMm: cell.widthMm,
    depthMm: cell.depthMm,
    heightMm: cell.heightMm,
    nominalVoltage: cell.nominalVoltageV,
    capacityAh: cell.capacityAh,
    weightG: cell.weightG,
    internalResistanceMohm: cell.internalResistanceMohm,
    defaultGapMm: 2,
    oemSleeveColor: cell.form === 'prismatic' ? '#2c6fb3' : cell.form === 'pouch' ? '#9fa9b5' : '#3f769c',
    oemSleeveLabel: cell.name,
    unitPriceCny: cell.priceCny,
  };
}

export function adaptBlueflyToSnapshot(
  input: BlueflyDesignInput,
  output: BlueflyDesignOutput,
  logoText?: string,
): { snapshot: PackSnapshot; spec: CellSpec } {
  const spec = adaptBlueflyCellSpec(input.cell);
  const cells: CellInstance[] = output.cells.map((c) => ({
    id: `bf_${c.index}`,
    x: c.xMm,
    z: c.zMm,
    layerIndex: c.layerIndex ?? 0,
    seriesGroup: c.seriesIndex + 1,
    polarity: c.polarity >= 0 ? 'pos_up' : 'neg_up',
  }));

  const manualLinks: ManualBusbarLink[] = (input.wiring?.manualLinks ?? []).map((ml, idx) => ({
    id: `bf_ml_${idx}`,
    fromCellId: `bf_${ml.fromCell}`,
    toCellId: `bf_${ml.toCell}`,
    layer: 'top',
    widthMm: ml.widthMm,
    thicknessMm: ml.thicknessMm,
    waypoints: ml.waypoints?.map((wp) => ({ x: wp.xMm, z: wp.zMm })),
  }));

  const cutouts: EnclosureCutout[] = (input.cutouts ?? []).map((cut) => ({
    id: cut.id,
    label: cut.sourceId ? `开孔-${cut.sourceId}` : cut.id,
    face: cut.face,
    shape: cut.shape,
    widthMm: cut.widthMm,
    heightMm: cut.heightMm,
    u: cut.uMm,
    v: cut.vMm,
    cornerRadiusMm: cut.cornerRadiusMm,
    points: cut.points?.map((p) => ({ x: p.xMm, y: p.zMm })),
  }));

  const components: EnclosureComponentInstance[] = (input.components ?? [])
    .filter((c) => c.face !== 'bottom')
    .map((c) => ({
      id: c.id,
      type: COMP_KIND_MAP[c.kind.toLowerCase()] ?? 'soc_display',
      face: c.face as EnclosureComponentInstance['face'],
      u: c.uMm,
      v: c.vMm,
      rotDeg: c.rotationDeg ?? 0,
      autoCutout: false, // 旧版导入不自动补孔，属性里可手动开启
    }));

  const enclosure: EnclosureDims = {
    innerW: input.enclosure.innerWidthMm,
    innerD: input.enclosure.innerDepthMm,
    innerH: input.enclosure.innerHeightMm,
    wallT: input.enclosure.plateThicknessMm ?? 3,
  };

  return {
    spec,
    snapshot: {
      cellModelId: spec.id,
      gridPattern: input.arrangement === 'staggered' ? 'hex' : 'rect',
      gapMm: input.gapMm,
      layers: input.layers ?? 1,
      cells,
      enclosure,
      enclosureShape: 'standard',
      enclosureColors: { bodyHex: '#c6ced8', lidHex: '#aeb9c7', accentHex: '#d9753b' },
      logoText,
      components,
      cutouts,
      manualLinks,
    },
  };
}

export function exportSnapshotCutoutsToBluefly(cutouts: EnclosureCutout[]): BlueflyCutout[] {
  return cutouts.map((c) => ({
    id: c.id,
    face: c.face,
    shape: c.shape,
    widthMm: c.widthMm,
    heightMm: c.heightMm,
    uMm: c.u,
    vMm: c.v,
    cornerRadiusMm: c.cornerRadiusMm ?? 4,
    points: c.points?.map((p) => ({ xMm: p.x, zMm: p.y })),
  }));
}
