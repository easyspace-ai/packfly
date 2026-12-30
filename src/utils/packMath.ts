import {
  BusbarSegment,
  CellInstance,
  CellModelId,
  CellSpec,
  ClearanceReport,
  EnclosureDims,
  GridPattern,
  KeepOutZone,
  LidConfig,
  OutlinePoint,
  PackSnapshot,
  PackStats,
  Polarity,
} from '../types/pack';
import { EXTRA_CELL_SPECS } from '../data/cellLibrary';
import { lidHeightAt } from './lid';
import { cellFitsOutline } from './outline';

export const CELL_SPECS: Record<CellModelId, CellSpec> = {
  '32140': {
    id: '32140',
    name: '32140 磷酸铁锂 15Ah',
    shortName: '32140 LFP',
    chemistry: 'LiFePO₄',
    form: 'cylindrical',
    diameterMm: 32,
    heightMm: 140,
    nominalVoltage: 3.2,
    capacityAh: 15,
    weightG: 298,
    internalResistanceMohm: 2.2,
    defaultGapMm: 2.0,
    oemSleeveColor: '#3f769c',
    oemSleeveLabel: 'LFP 15Ah',
    unitPriceCny: 26,
  },
  '21700': {
    id: '21700',
    name: '21700 三元锂 5.0Ah',
    shortName: '21700 NMC',
    chemistry: 'NMC',
    form: 'cylindrical',
    diameterMm: 21,
    heightMm: 70,
    nominalVoltage: 3.65,
    capacityAh: 5.0,
    weightG: 69,
    internalResistanceMohm: 14,
    defaultGapMm: 1.6,
    oemSleeveColor: '#4c7c68',
    oemSleeveLabel: 'NMC 5Ah',
    unitPriceCny: 14.5,
  },
  '18650': {
    id: '18650',
    name: '18650 三元锂 3.2Ah',
    shortName: '18650 NMC',
    chemistry: 'NMC',
    form: 'cylindrical',
    diameterMm: 18,
    heightMm: 65,
    nominalVoltage: 3.6,
    capacityAh: 3.2,
    weightG: 46,
    internalResistanceMohm: 24,
    defaultGapMm: 1.4,
    oemSleeveColor: '#6b6f93',
    oemSleeveLabel: '18650 3.2',
    unitPriceCny: 11,
  },
  eve280: {
    id: 'eve280',
    name: 'EVE 280Ah 方形铝壳',
    shortName: '280Ah 方形',
    chemistry: 'LiFePO₄',
    form: 'prismatic',
    diameterMm: 72,
    widthMm: 174,
    depthMm: 72,
    heightMm: 207,
    nominalVoltage: 3.2,
    capacityAh: 280,
    weightG: 5420,
    internalResistanceMohm: 0.25,
    defaultGapMm: 3.0,
    oemSleeveColor: '#2a6bb0',
    oemSleeveLabel: 'EVE LF280K',
    unitPriceCny: 265,
  },
  blade600: {
    id: 'blade600',
    name: '刀片 138Ah 长薄电芯',
    shortName: '刀片 138Ah',
    chemistry: 'LiFePO₄',
    form: 'blade',
    diameterMm: 24,
    widthMm: 280,
    depthMm: 18,
    heightMm: 118,
    nominalVoltage: 3.2,
    capacityAh: 138,
    weightG: 2280,
    internalResistanceMohm: 0.55,
    defaultGapMm: 2.0,
    oemSleeveColor: '#5c6b7a',
    oemSleeveLabel: 'BLADE 138',
    unitPriceCny: 158,
  },
  pouch50: {
    id: 'pouch50',
    name: '软包 50Ah 铝塑膜',
    shortName: '软包 50Ah',
    chemistry: 'NMC',
    form: 'pouch',
    diameterMm: 22,
    widthMm: 148,
    depthMm: 16,
    heightMm: 135,
    nominalVoltage: 3.65,
    capacityAh: 50,
    weightG: 890,
    internalResistanceMohm: 1.4,
    defaultGapMm: 2.5,
    oemSleeveColor: '#adb7c2',
    oemSleeveLabel: 'POUCH 50',
    unitPriceCny: 88,
  },
  ...Object.fromEntries(EXTRA_CELL_SPECS.map((s) => [s.id, s])),
};

/** Resolve the effective cell spec: custom cell wins, then library, then 32140 fallback. */
export function resolveSpec(snapshot: PackSnapshot): CellSpec {
  return snapshot.customCell ?? CELL_SPECS[snapshot.cellModelId] ?? CELL_SPECS['32140'];
}

/** Returns horizontal X width and Z depth footprint (mm) for any cell form */
export function getCellFootprintMm(spec: CellSpec): { w: number; d: number } {
  if (spec.form === 'cylindrical') {
    return { w: spec.diameterMm, d: spec.diameterMm };
  }
  return {
    w: spec.widthMm ?? spec.diameterMm,
    d: spec.depthMm ?? spec.diameterMm,
  };
}

/**
 * 空间网格索引找碰撞对：格宽 = 最大占面 + 0.25，只查同层 3×3 邻格，
 * 与 O(n²) 两两判定等价（碰撞阈值 ≤ 格宽，邻格外不可能碰撞）。
 * 返回碰撞电芯 id 集合。1000 支时从 ~50 万对降到每支查个位数邻居。
 */
export function findCollidingCellIds(cells: CellInstance[], spec: CellSpec): Set<string> {
  const fp = getCellFootprintMm(spec);
  const cellSize = Math.max(fp.w, fp.d) + 0.25;
  const grid = new Map<number, CellInstance[]>();
  const colliding = new Set<string>();
  // 数值键（字符串键在 1000 支时反而更慢）；格坐标偏移后打包，范围 ±32768 格足够
  const key = (layer: number, gx: number, gz: number) =>
    (layer * 65536 + (gx + 32768)) * 65536 + (gz + 32768);
  for (const c of cells) {
    const layer = c.layerIndex ?? 0;
    const gx = Math.floor(c.x / cellSize);
    const gz = Math.floor(c.z / cellSize);
    for (let ix = gx - 1; ix <= gx + 1; ix++) {
      for (let iz = gz - 1; iz <= gz + 1; iz++) {
        const bucket = grid.get(key(layer, ix, iz));
        if (!bucket) continue;
        for (const b of bucket) {
          let hit: boolean;
          if (spec.form === 'cylindrical') {
            const minDist = spec.diameterMm + 0.25;
            const dx = c.x - b.x;
            const dz = c.z - b.z;
            hit = dx * dx + dz * dz < minDist * minDist;
          } else {
            hit = Math.abs(c.x - b.x) < fp.w + 0.25 && Math.abs(c.z - b.z) < fp.d + 0.25;
          }
          if (hit) {
            colliding.add(c.id);
            colliding.add(b.id);
          }
        }
      }
    }
    const k = key(layer, gx, gz);
    const own = grid.get(k);
    if (own) own.push(c);
    else grid.set(k, [c]);
  }
  return colliding;
}

/** Vertical spacing between stacked layers including holder + busbar + epoxy separator (mm) */
export function getLayerStepMm(spec: CellSpec): number {
  return spec.heightMm + 18;
}

/**
 * Refined industrial series-group palette (muted, cohesive, non-garish).
 * Adjacent series groups remain easily distinguishable without rainbow toy look.
 */
export const SERIES_COLORS = [
  '#4f7ea8',
  '#5f9688',
  '#b58d56',
  '#7c75a6',
  '#9e6b6b',
  '#528a9d',
  '#7a945f',
  '#a67c52',
  '#6684a3',
  '#8c7399',
  '#63947a',
  '#b3795e',
];

export function getSeriesColor(seriesGroup: number): string {
  const idx = Math.max(0, (seriesGroup - 1) % SERIES_COLORS.length);
  return SERIES_COLORS[idx];
}

export function getPitch(spec: CellSpec, gapMm: number, pattern: GridPattern) {
  const fp = getCellFootprintMm(spec);
  const pitchX = fp.w + gapMm;
  const pitchZ =
    spec.form === 'cylindrical' && pattern === 'hex'
      ? (fp.d + gapMm) * (Math.sqrt(3) / 2)
      : fp.d + gapMm;
  return { pitchX, pitchZ };
}

/**
 * Generate a balanced rectangular or staggered hexagonal cell array across 1..N stacked layers
 * with realistic alternating serpentine polarity per series group.
 */
export function generateMatrixCells(
  seriesCount: number,
  parallelCount: number,
  spec: CellSpec,
  gapMm: number,
  pattern: GridPattern,
  layers = 1,
): CellInstance[] {
  const safeLayers = Math.max(1, Math.min(3, Math.round(layers)));
  const { pitchX, pitchZ } = getPitch(spec, gapMm, pattern);
  const cells: CellInstance[] = [];
  const allowHex = spec.form === 'cylindrical' && pattern === 'hex';

  const totalW = (seriesCount - 1) * pitchX + (allowHex && parallelCount > 1 ? pitchX * 0.5 : 0);
  const totalD = (parallelCount - 1) * pitchZ;
  const startX = -totalW / 2;
  const startZ = -totalD / 2;

  let counter = 1;
  for (let l = 0; l < safeLayers; l++) {
    for (let s = 0; s < seriesCount; s++) {
      const polarity: Polarity = s % 2 === 0 ? 'pos_up' : 'neg_up';
      for (let p = 0; p < parallelCount; p++) {
        const hexOffset = allowHex && p % 2 === 1 ? pitchX * 0.5 : 0;
        const x = round2(startX + s * pitchX + hexOffset);
        const z = round2(startZ + p * pitchZ);
        cells.push({
          id: `cell_${counter++}_${l}_${s + 1}_${p + 1}`,
          x,
          z,
          layerIndex: l,
          seriesGroup: s + 1,
          polarity,
        });
      }
    }
  }
  return cells;
}

export function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function computeAutoFitEnclosure(
  cells: CellInstance[],
  spec: CellSpec,
  marginXY = 18,
  marginTop = 26,
  wallT = 3,
): EnclosureDims {
  if (cells.length === 0) {
    return { innerW: 260, innerD: 220, innerH: spec.heightMm + marginTop, wallT };
  }
  const fp = getCellFootprintMm(spec);
  const hw = fp.w / 2;
  const hd = fp.d / 2;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let maxLayer = 0;
  for (const c of cells) {
    if (c.x - hw < minX) minX = c.x - hw;
    if (c.x + hw > maxX) maxX = c.x + hw;
    if (c.z - hd < minZ) minZ = c.z - hd;
    if (c.z + hd > maxZ) maxZ = c.z + hd;
    if ((c.layerIndex ?? 0) > maxLayer) maxLayer = c.layerIndex ?? 0;
  }
  const rawW = maxX - minX + marginXY * 2;
  const rawD = maxZ - minZ + marginXY * 2;
  const stackH = spec.heightMm + maxLayer * getLayerStepMm(spec);
  const rawH = stackH + marginTop;
  return {
    innerW: Math.max(120, Math.ceil(rawW / 2) * 2),
    innerD: Math.max(100, Math.ceil(rawD / 2) * 2),
    innerH: Math.max(stackH + 16, Math.ceil(rawH)),
    wallT,
  };
}

/**
 * Snap a dragged XZ coordinate to the active cell pitch grid anchored to
 * either the nearest reference cell or the current pack origin.
 */
export function snapToGrid(
  rawX: number,
  rawZ: number,
  spec: CellSpec,
  gapMm: number,
  pattern: GridPattern,
  anchor?: { x: number; z: number },
): { x: number; z: number } {
  const { pitchX, pitchZ } = getPitch(spec, gapMm, pattern);
  const ax = anchor ? anchor.x : 0;
  const az = anchor ? anchor.z : 0;

  if (pattern === 'rect') {
    const col = Math.round((rawX - ax) / pitchX);
    const row = Math.round((rawZ - az) / pitchZ);
    return {
      x: round2(ax + col * pitchX),
      z: round2(az + row * pitchZ),
    };
  } else {
    const row = Math.round((rawZ - az) / pitchZ);
    const rowOffset = ((Math.abs(row) % 2) === 1 ? 0.5 : 0) * pitchX;
    const col = Math.round((rawX - ax - rowOffset) / pitchX);
    return {
      x: round2(ax + col * pitchX + rowOffset),
      z: round2(az + row * pitchZ),
    };
  }
}

export function evaluateClearances(
  cells: CellInstance[],
  spec: CellSpec,
  enclosure: EnclosureDims,
  outline?: OutlinePoint[],
  keepOuts?: KeepOutZone[],
  lid?: LidConfig,
): ClearanceReport {
  const fp = getCellFootprintMm(spec);
  const hw = fp.w / 2;
  const hd = fp.d / 2;
  const collidingCellIds = new Set<string>();
  const outOfBoundsCellIds = new Set<string>();

  const halfW = enclosure.innerW / 2;
  const halfD = enclosure.innerD / 2;

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let maxLayer = 0;

  for (let i = 0; i < cells.length; i++) {
    const a = cells[i];
    const al = a.layerIndex ?? 0;
    if (al > maxLayer) maxLayer = al;
    if (a.x - hw < minX) minX = a.x - hw;
    if (a.x + hw > maxX) maxX = a.x + hw;
    if (a.z - hd < minZ) minZ = a.z - hd;
    if (a.z + hd > maxZ) maxZ = a.z + hd;

    if (outline) {
      if (!cellFitsOutline(a, spec, outline, keepOuts ?? [], 0)) {
        outOfBoundsCellIds.add(a.id);
      }
    } else if (
      a.x - hw < -halfW + 0.2 ||
      a.x + hw > halfW - 0.2 ||
      a.z - hd < -halfD + 0.2 ||
      a.z + hd > halfD - 0.2
    ) {
      outOfBoundsCellIds.add(a.id);
    }

  }
  // 碰撞判定走空间网格索引（与两两判定等价，大阵列不 O(n²)）
  for (const id of findCollidingCellIds(cells, spec)) collidingCellIds.add(id);

  // Account for bottom liner (4mm) + multi-layer stack + top holder & busbar clearance.
  // 盖型净高按区域判定：每支电芯取其占面四角盖面高度的最小值（阶梯低区/凸盖外更紧）。
  const stackH = spec.heightMm + maxLayer * getLayerStepMm(spec);
  let topAllowance = enclosure.innerH - (stackH + 12);
  if (lid && lid.type !== 'flat' && cells.length > 0) {
    topAllowance = Infinity;
    for (const c of cells) {
      const cellTop = spec.heightMm + (c.layerIndex ?? 0) * getLayerStepMm(spec) + 12;
      const cornerDelta = Math.min(
        lidHeightAt(lid, c.x - hw, c.z - hd),
        lidHeightAt(lid, c.x + hw, c.z - hd),
        lidHeightAt(lid, c.x - hw, c.z + hd),
        lidHeightAt(lid, c.x + hw, c.z + hd),
      );
      const allow = enclosure.innerH + cornerDelta - cellTop;
      if (allow < topAllowance) topAllowance = allow;
      if (allow < 0) outOfBoundsCellIds.add(c.id);
    }
  }

  if (cells.length === 0) {
    return {
      left: halfW,
      right: halfW,
      front: halfD,
      back: halfD,
      top: topAllowance,
      minHorizontal: Math.min(halfW, halfD),
      collidingCellIds,
      outOfBoundsCellIds,
      status: 'ok',
    };
  }

  const left = round2(minX - -halfW);
  const right = round2(halfW - maxX);
  const back = round2(minZ - -halfD);
  const front = round2(halfD - maxZ);
  const top = round2(topAllowance);
  const minHorizontal = Math.min(left, right, front, back);

  let status: 'ok' | 'tight' | 'collision' = 'ok';
  if (collidingCellIds.size > 0 || outOfBoundsCellIds.size > 0 || top < 0) {
    status = 'collision';
  } else if (minHorizontal < 8 || top < 8) {
    status = 'tight';
  }

  return {
    left,
    right,
    front,
    back,
    top,
    minHorizontal,
    collidingCellIds,
    outOfBoundsCellIds,
    status,
  };
}

/**
 * Checks if a candidate cell placement at (x, z) collides with any existing cell
 * (optionally ignoring a cell id currently being moved) or violates enclosure walls.
 */
export function checkCandidatePlacement(
  x: number,
  z: number,
  cells: CellInstance[],
  spec: CellSpec,
  enclosure: EnclosureDims,
  ignoreCellId?: string,
  layerIndex = 0,
): { collidesCell: boolean; outOfBounds: boolean; nearestGapMm: number | null; nearestCell: CellInstance | null } {
  const fp = getCellFootprintMm(spec);
  const hw = fp.w / 2;
  const hd = fp.d / 2;
  let collidesCell = false;
  let nearestDist = Infinity;
  let nearestCell: CellInstance | null = null;

  for (const c of cells) {
    if (c.id === ignoreCellId) continue;
    if ((c.layerIndex ?? 0) !== layerIndex) continue;
    const dx = x - c.x;
    const dz = z - c.z;
    const dist = Math.hypot(dx, dz);
    if (dist < nearestDist) {
      nearestDist = dist;
      nearestCell = c;
    }
    if (spec.form === 'cylindrical') {
      if (dist < spec.diameterMm + 0.25) collidesCell = true;
    } else if (Math.abs(dx) < fp.w + 0.25 && Math.abs(dz) < fp.d + 0.25) {
      collidesCell = true;
    }
  }

  const halfW = enclosure.innerW / 2;
  const halfD = enclosure.innerD / 2;
  const outOfBounds =
    x - hw < -halfW + 0.5 ||
    x + hw > halfW - 0.5 ||
    z - hd < -halfD + 0.5 ||
    z + hd > halfD - 0.5;

  const minSpan = Math.min(fp.w, fp.d);
  return {
    collidesCell,
    outOfBounds,
    nearestGapMm: nearestCell ? round2(nearestDist - minSpan) : null,
    nearestCell,
  };
}

/**
 * Computes live 3D busbar plates (parallel collectors + serpentine series bridges + main terminals)
 * strictly from current cell positions and polarities so dragging/copying updates topology immediately.
 */
export function computeBusbarSegments(cells: CellInstance[], spec: CellSpec): BusbarSegment[] {
  if (cells.length === 0) return [];

  const groupsByLayer = new Map<string, CellInstance[]>();
  for (const c of cells) {
    const l = c.layerIndex ?? 0;
    const key = `${l}:${c.seriesGroup}`;
    const arr = groupsByLayer.get(key) ?? [];
    arr.push(c);
    groupsByLayer.set(key, arr);
  }

  const layers = Array.from(new Set(cells.map((c) => c.layerIndex ?? 0))).sort((a, b) => a - b);
  const segments: BusbarSegment[] = [];
  const fp = getCellFootprintMm(spec);
  const orderByZ = (list: CellInstance[]) =>
    [...list].sort((a, b) => (Math.abs(a.z - b.z) > 1 ? a.z - b.z : a.x - b.x));

  for (const layerIdx of layers) {
    const layerCells = cells.filter((c) => (c.layerIndex ?? 0) === layerIdx);
    const sortedGroupIds = Array.from(new Set(layerCells.map((c) => c.seriesGroup))).sort((a, b) => a - b);

    const groupMeta = sortedGroupIds.map((gid) => {
      const ordered = orderByZ(groupsByLayer.get(`${layerIdx}:${gid}`) ?? []);
      const posUpCount = ordered.filter((c) => c.polarity === 'pos_up').length;
      const isPosUp = posUpCount >= ordered.length / 2;
      return { gid, ordered, isPosUp };
    });

    // 1. Parallel collector bars on BOTH top and bottom for each series group in this layer
    for (const g of groupMeta) {
      const pts = g.ordered.map((c) => ({ x: c.x, z: c.z }));
      segments.push({
        id: `p_top_l${layerIdx}_${g.gid}`,
        layer: 'top',
        layerIndex: layerIdx,
        kind: 'parallel',
        seriesGroup: g.gid,
        points: pts,
        weldPoints: pts,
      });
      segments.push({
        id: `p_bot_l${layerIdx}_${g.gid}`,
        layer: 'bottom',
        layerIndex: layerIdx,
        kind: 'parallel',
        seriesGroup: g.gid,
        points: pts,
        weldPoints: pts,
      });
    }

    // 2. Serpentine series bridges connecting adjacent series groups
    for (let i = 0; i < groupMeta.length - 1; i++) {
      const curr = groupMeta[i];
      const next = groupMeta[i + 1];
      const layer: 'top' | 'bottom' = spec.form === 'cylindrical' ? (i % 2 === 0 ? 'top' : 'bottom') : 'top';
      const pickEnd: 'first' | 'last' = Math.floor(i / 2) % 2 === 0 ? 'last' : 'first';

      const aCell = pickEnd === 'last' ? curr.ordered[curr.ordered.length - 1] : curr.ordered[0];
      const bCell = pickEnd === 'last' ? next.ordered[next.ordered.length - 1] : next.ordered[0];

      segments.push({
        id: `s_${layer}_l${layerIdx}_${curr.gid}_${next.gid}`,
        layer,
        layerIndex: layerIdx,
        kind: 'series_bridge',
        seriesGroup: curr.gid,
        toSeriesGroup: next.gid,
        points: [
          { x: aCell.x, z: aCell.z },
          { x: bCell.x, z: bCell.z },
        ],
        weldPoints: [],
      });
    }

    // 3. Main B- and B+ terminal tabs on top layer (or single layer)
    if (layerIdx === layers[layers.length - 1]) {
      const first = groupMeta[0];
      const last = groupMeta[groupMeta.length - 1];
      const tabOffset = Math.min(34, fp.d * 0.72 + 8);

      if (first && first.ordered.length > 0) {
        const anchor = first.ordered[0];
        segments.push({
          id: 'term_neg',
          layer: 'top',
          layerIndex: layerIdx,
          kind: 'terminal_neg',
          seriesGroup: first.gid,
          points: [
            { x: anchor.x, z: anchor.z },
            { x: anchor.x, z: anchor.z - tabOffset },
          ],
          weldPoints: [],
        });
      }
      if (last && last.ordered.length > 0) {
        const anchor = last.ordered[last.ordered.length - 1];
        segments.push({
          id: 'term_pos',
          layer: 'top',
          layerIndex: layerIdx,
          kind: 'terminal_pos',
          seriesGroup: last.gid,
          points: [
            { x: anchor.x, z: anchor.z },
            { x: anchor.x, z: anchor.z + tabOffset },
          ],
          weldPoints: [],
        });
      }
    }
  }

  return segments;
}

export function computePackStats(
  cells: CellInstance[],
  spec: CellSpec,
  enclosure: EnclosureDims,
  busbarThicknessMm: number,
): PackStats {
  const groups = new Map<number, number>();
  const layerSet = new Set<number>();
  for (const c of cells) {
    groups.set(c.seriesGroup, (groups.get(c.seriesGroup) ?? 0) + 1);
    layerSet.add(c.layerIndex ?? 0);
  }
  const counts = Array.from(groups.values());
  const seriesCount = groups.size;
  const layerCount = Math.max(1, layerSet.size);
  const minParallel = counts.length ? Math.min(...counts) : 0;
  const maxParallel = counts.length ? Math.max(...counts) : 0;
  const avgParallel = counts.length ? cells.length / counts.length : 0;

  const nominalVoltage = round2(seriesCount * spec.nominalVoltage);
  const capacityAh = round2(minParallel * spec.capacityAh);
  const energyKwh = round2((nominalVoltage * capacityAh) / 1000);

  const cellWeightKg = (cells.length * spec.weightG) / 1000;
  const outerW = enclosure.innerW + enclosure.wallT * 2;
  const outerD = enclosure.innerD + enclosure.wallT * 2;
  const outerH = enclosure.innerH + enclosure.wallT * 2 + 12;

  const shellSurfaceCm2 = 2 * ((outerW * outerD + outerW * outerH + outerD * outerH) / 100);
  const shellWeightKg = (shellSurfaceCm2 * (enclosure.wallT / 10) * 2.7) / 1000;
  const miscWeightKg = 0.6 + cells.length * 0.012;
  const totalWeightKg = round2(cellWeightKg + shellWeightKg + miscWeightKg);

  const fp = getCellFootprintMm(spec);
  const hw = fp.w / 2;
  const hd = fp.d / 2;
  let minX = 0;
  let maxX = 0;
  let minZ = 0;
  let maxZ = 0;
  if (cells.length > 0) {
    minX = Infinity;
    maxX = -Infinity;
    minZ = Infinity;
    maxZ = -Infinity;
    for (const c of cells) {
      if (c.x - hw < minX) minX = c.x - hw;
      if (c.x + hw > maxX) maxX = c.x + hw;
      if (c.z - hd < minZ) minZ = c.z - hd;
      if (c.z + hd > maxZ) maxZ = c.z + hd;
    }
  }

  return {
    cellCount: cells.length,
    layerCount,
    seriesCount,
    avgParallel: round2(avgParallel),
    minParallel,
    maxParallel,
    nominalVoltage,
    capacityAh,
    energyKwh,
    cellWeightKg: round2(cellWeightKg),
    totalWeightKg,
    busbarAreaMm2: round2(busbarThicknessMm * Math.max(16, Math.min(36, fp.d * 0.58))),
    cellBounds: {
      minX,
      maxX,
      minZ,
      maxZ,
      width: round2(Math.max(0, maxX - minX)),
      depth: round2(Math.max(0, maxZ - minZ)),
    },
    outerDims: {
      w: round2(outerW),
      d: round2(outerD),
      h: round2(outerH),
    },
  };
}

export function createDefaultSnapshot(): PackSnapshot {
  const cellModelId: CellModelId = '32140';
  const spec = CELL_SPECS[cellModelId];
  const gridPattern: GridPattern = 'rect';
  const gapMm = 2.0;
  const cells = generateMatrixCells(12, 4, spec, gapMm, gridPattern, 1);
  const enclosure = computeAutoFitEnclosure(cells, spec, 30, 32, 3);
  return {
    cellModelId,
    gridPattern,
    gapMm,
    layers: 1,
    cells,
    enclosure,
    enclosureShape: 'standard',
    enclosureColors: { bodyHex: '#c6ced8', lidHex: '#aeb9c7', accentHex: '#d9753b' },
    enclosureAutoFit: false,
    logoText: 'OpenPack 3D',
    components: undefined,
    cutouts: [],
    manualLinks: [],
    // 合规基线：演示方案自带 BMS/包覆/占位编码，避免一打开就多项阻断
    bms: { series: 12, currentA: 80, balanceMa: 500, tempProbes: 2 },
    wrap: { epoxyMm: 0.5, foamMm: 2, filmMm: 0.2 },
    labelInfo: { code: `OP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-0001` },
  };
}

const STORAGE_KEY = 'openpack_3d_demo_v2';

export function saveSnapshotToStorage(snapshot: PackSnapshot): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore storage quota failures
  }
}

export function loadSnapshotFromStorage(): PackSnapshot | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PackSnapshot;
    if (!parsed || !Array.isArray(parsed.cells) || !parsed.cellModelId || !parsed.enclosure) {
      return null;
    }
    if (!(parsed.cellModelId in CELL_SPECS)) return null;
    return parsed;
  } catch {
    return null;
  }
}
