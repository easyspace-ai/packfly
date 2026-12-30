import { normalizeComponents } from '../utils/surfaces';
import { getBmsModel } from '../data/bmsLibrary';
import type {
  CellInstance,
  CutoutFace,
  CutoutShape,
  EnclosureComponentInstance,
  EnclosureComponentType,
  EnclosureCutout,
  EnclosureFace,
  EnclosureShape,
  GridPattern,
  KeepOutZone,
  LidConfig,
  LidType,
  ManualBusbarLink,
  OutlinePoint,
  PackSnapshot,
  Polarity,
} from '../types/pack';

/**
 * PackSnapshot 边界校验（纯函数，无副作用）。
 * 导入 JSON / 分享链接 / localStorage 恢复都应先过这里，坏数据不进状态。
 * 规则：必填字段齐全、数值有限（拒绝 NaN/Infinity）且在合理范围、
 * 数组有上限、枚举合法、未知字段剥离（只保留 PackSnapshot 已知字段）。
 */

export type ParsePackSnapshotResult =
  | { ok: true; snapshot: PackSnapshot }
  | { ok: false; errors: string[] };

export const MAX_CELLS = 5000;
const MAX_COMPONENTS = 200;
const MAX_CUTOUTS = 200;
const MAX_MANUAL_LINKS = 2000;
const MAX_WAYPOINTS = 64;
const MAX_OUTLINE_POINTS = 1024;
const MAX_KEEP_OUTS = 200;
const MAX_OUTLINE_COORD_MM = 5000;
const MAX_COORD_MM = 10000;
const MAX_ENCLOSURE_MM = 5000;

const GRID_PATTERNS: GridPattern[] = ['rect', 'hex'];
const POLARITIES: Polarity[] = ['pos_up', 'neg_up'];
const ENCLOSURE_SHAPES: EnclosureShape[] = ['standard', 'chamfered', 'rack'];
const FACES: EnclosureFace[] = ['front', 'back', 'left', 'right', 'top'];
const CUTOUT_FACES: CutoutFace[] = [...FACES, 'bottom'];
const CUTOUT_SHAPES: CutoutShape[] = ['rect', 'round-rect', 'circle', 'polygon'];
const COMPONENT_TYPES: EnclosureComponentType[] = [
  'soc_display',
  'power_switch',
  'estop_switch',
  'anderson',
  'charge_port',
  'handle',
  'breather',
  'voltmeter',
  'waterproof_gland',
  'hv_connector',
  'label',
];

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

class Checker {
  errors: string[] = [];

  err(path: string, msg: string): void {
    if (this.errors.length < 100) this.errors.push(`${path}: ${msg}`);
  }

  /** 有限数值，范围 [min, max]（含边界可调）。非法记错并返回 undefined。 */
  num(path: string, v: unknown, min: number, max: number, exclusiveMin = false): number | undefined {
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      this.err(path, '必须是有限数值（拒绝 NaN/Infinity/非数值）');
      return undefined;
    }
    if ((exclusiveMin ? v <= min : v < min) || v > max) {
      this.err(path, `数值 ${v} 超出范围 ${exclusiveMin ? '(' : '['}${min}, ${max}]`);
      return undefined;
    }
    return v;
  }

  int(path: string, v: unknown, min: number, max: number): number | undefined {
    const n = this.num(path, v, min, max);
    if (n === undefined) return undefined;
    if (!Number.isInteger(n)) {
      this.err(path, `必须是整数，收到 ${n}`);
      return undefined;
    }
    return n;
  }

  str(path: string, v: unknown, maxLen: number, allowEmpty = false): string | undefined {
    if (typeof v !== 'string' || (!allowEmpty && v.length === 0) || v.length > maxLen) {
      this.err(path, `必须是${allowEmpty ? '' : '非空'}字符串（≤${maxLen} 字符）`);
      return undefined;
    }
    return v;
  }

  bool(path: string, v: unknown): boolean | undefined {
    if (typeof v !== 'boolean') {
      this.err(path, '必须是布尔值');
      return undefined;
    }
    return v;
  }

  enum<T extends string>(path: string, v: unknown, allowed: readonly T[]): T | undefined {
    if (typeof v !== 'string' || !(allowed as readonly string[]).includes(v)) {
      this.err(path, `必须是 ${allowed.join(' / ')} 之一`);
      return undefined;
    }
    return v as T;
  }
}

function parseCell(c: Checker, v: unknown, i: number): CellInstance | undefined {
  const path = `cells[${i}]`;
  if (!isObj(v)) {
    c.err(path, '必须是对象');
    return undefined;
  }
  const id = c.str(`${path}.id`, v.id, 128);
  const x = c.num(`${path}.x`, v.x, -MAX_COORD_MM, MAX_COORD_MM);
  const z = c.num(`${path}.z`, v.z, -MAX_COORD_MM, MAX_COORD_MM);
  const seriesGroup = c.int(`${path}.seriesGroup`, v.seriesGroup, 1, 512);
  const polarity = c.enum(`${path}.polarity`, v.polarity, POLARITIES);
  const layerIndex =
    v.layerIndex === undefined ? undefined : c.int(`${path}.layerIndex`, v.layerIndex, 0, 31);
  if (id === undefined || x === undefined || z === undefined || seriesGroup === undefined || polarity === undefined) {
    return undefined;
  }
  const cell: CellInstance = { id, x, z, seriesGroup, polarity };
  if (layerIndex !== undefined) cell.layerIndex = layerIndex;
  return cell;
}

function parseComponent(c: Checker, v: unknown, i: number): EnclosureComponentInstance | undefined {
  const path = `components[${i}]`;
  if (!isObj(v)) {
    c.err(path, '必须是对象');
    return undefined;
  }
  const id = c.str(`${path}.id`, v.id, 128);
  const type = c.enum(`${path}.type`, v.type, COMPONENT_TYPES);
  const face = c.enum(`${path}.face`, v.face, FACES);
  const u = c.num(`${path}.u`, v.u, -MAX_COORD_MM, MAX_COORD_MM);
  const vv = c.num(`${path}.v`, v.v, -MAX_COORD_MM, MAX_COORD_MM);
  const rotDeg = c.num(`${path}.rotDeg`, v.rotDeg, -360, 360);
  // surfaceId/variantId 可选（旧数据无此字段，靠 face 迁移）
  const surfaceId =
    v.surfaceId === undefined ? undefined : c.str(`${path}.surfaceId`, v.surfaceId, 16);
  const variantId =
    v.variantId === undefined ? undefined : c.str(`${path}.variantId`, v.variantId, 64);
  // autoCutout 缺失 = 旧工程：显式置 false，老方案展开图不突然多孔，
  // 用户在属性里手动开启后字段落盘，后续导入保持开启。
  const autoCutout =
    v.autoCutout === undefined ? false : c.bool(`${path}.autoCutout`, v.autoCutout);
  if (id === undefined || type === undefined || face === undefined || u === undefined || vv === undefined || rotDeg === undefined) {
    return undefined;
  }
  const comp: EnclosureComponentInstance = { id, type, face, u, v: vv, rotDeg, autoCutout };
  if (surfaceId !== undefined) comp.surfaceId = surfaceId;
  if (variantId !== undefined) comp.variantId = variantId;
  return comp;
}

function parseCutout(c: Checker, v: unknown, i: number): EnclosureCutout | undefined {
  const path = `cutouts[${i}]`;
  if (!isObj(v)) {
    c.err(path, '必须是对象');
    return undefined;
  }
  const id = c.str(`${path}.id`, v.id, 128);
  const label = c.str(`${path}.label`, v.label, 128, true);
  const face = c.enum(`${path}.face`, v.face, CUTOUT_FACES);
  const shape = c.enum(`${path}.shape`, v.shape, CUTOUT_SHAPES);
  const widthMm = c.num(`${path}.widthMm`, v.widthMm, 0, MAX_ENCLOSURE_MM, true);
  const heightMm = c.num(`${path}.heightMm`, v.heightMm, 0, MAX_ENCLOSURE_MM, true);
  const u = c.num(`${path}.u`, v.u, -MAX_COORD_MM, MAX_COORD_MM);
  const vv = c.num(`${path}.v`, v.v, -MAX_COORD_MM, MAX_COORD_MM);
  const cornerRadiusMm =
    v.cornerRadiusMm === undefined
      ? undefined
      : c.num(`${path}.cornerRadiusMm`, v.cornerRadiusMm, 0, 1000);
  const conflict = v.conflict === undefined ? undefined : c.bool(`${path}.conflict`, v.conflict);
  let points: EnclosureCutout['points'];
  if (v.points !== undefined) {
    if (!Array.isArray(v.points) || v.points.length > MAX_WAYPOINTS) {
      c.err(`${path}.points`, `必须是数组（≤${MAX_WAYPOINTS} 点）`);
    } else {
      points = [];
      v.points.forEach((p, j) => {
        if (!isObj(p)) {
          c.err(`${path}.points[${j}]`, '必须是对象');
          return;
        }
        const px = c.num(`${path}.points[${j}].x`, p.x, -MAX_COORD_MM, MAX_COORD_MM);
        const py = c.num(`${path}.points[${j}].y`, p.y, -MAX_COORD_MM, MAX_COORD_MM);
        if (px !== undefined && py !== undefined) points!.push({ x: px, y: py });
      });
    }
  }
  if (
    id === undefined || label === undefined || face === undefined || shape === undefined ||
    widthMm === undefined || heightMm === undefined || u === undefined || vv === undefined
  ) {
    return undefined;
  }
  const cutout: EnclosureCutout = { id, label, face, shape, widthMm, heightMm, u, v: vv };
  if (typeof v.surfaceId === 'string' && v.surfaceId.length <= 16) {
    cutout.surfaceId = v.surfaceId;
  }
  if (typeof v.componentId === 'string' && v.componentId.length <= 128) {
    cutout.componentId = v.componentId;
  }
  if (v.auto === true) cutout.auto = true;
  if (cornerRadiusMm !== undefined) cutout.cornerRadiusMm = cornerRadiusMm;
  if (points !== undefined) cutout.points = points;
  if (conflict !== undefined) cutout.conflict = conflict;
  return cutout;
}

function parseManualLink(c: Checker, v: unknown, i: number): ManualBusbarLink | undefined {
  const path = `manualLinks[${i}]`;
  if (!isObj(v)) {
    c.err(path, '必须是对象');
    return undefined;
  }
  const id = c.str(`${path}.id`, v.id, 128);
  const fromCellId = c.str(`${path}.fromCellId`, v.fromCellId, 128);
  const toCellId = c.str(`${path}.toCellId`, v.toCellId, 128);
  const layer = c.enum(`${path}.layer`, v.layer, ['top', 'bottom'] as const);
  const widthMm = v.widthMm === undefined ? undefined : c.num(`${path}.widthMm`, v.widthMm, 0, 500, true);
  const thicknessMm =
    v.thicknessMm === undefined ? undefined : c.num(`${path}.thicknessMm`, v.thicknessMm, 0, 50, true);
  let waypoints: ManualBusbarLink['waypoints'];
  if (v.waypoints !== undefined) {
    if (!Array.isArray(v.waypoints) || v.waypoints.length > MAX_WAYPOINTS) {
      c.err(`${path}.waypoints`, `必须是数组（≤${MAX_WAYPOINTS} 点）`);
    } else {
      waypoints = [];
      v.waypoints.forEach((p, j) => {
        if (!isObj(p)) {
          c.err(`${path}.waypoints[${j}]`, '必须是对象');
          return;
        }
        const px = c.num(`${path}.waypoints[${j}].x`, p.x, -MAX_COORD_MM, MAX_COORD_MM);
        const pz = c.num(`${path}.waypoints[${j}].z`, p.z, -MAX_COORD_MM, MAX_COORD_MM);
        if (px !== undefined && pz !== undefined) waypoints!.push({ x: px, z: pz });
      });
    }
  }
  if (id === undefined || fromCellId === undefined || toCellId === undefined || layer === undefined) {
    return undefined;
  }
  const link: ManualBusbarLink = { id, fromCellId, toCellId, layer };
  if (widthMm !== undefined) link.widthMm = widthMm;
  if (thicknessMm !== undefined) link.thicknessMm = thicknessMm;
  if (waypoints !== undefined) link.waypoints = waypoints;
  return link;
}

function parseOutlinePoint(c: Checker, v: unknown, i: number): OutlinePoint | undefined {
  const path = `outline[${i}]`;
  if (!isObj(v)) {
    c.err(path, '必须是对象');
    return undefined;
  }
  const x = c.num(`${path}.x`, v.x, -MAX_OUTLINE_COORD_MM, MAX_OUTLINE_COORD_MM);
  const z = c.num(`${path}.z`, v.z, -MAX_OUTLINE_COORD_MM, MAX_OUTLINE_COORD_MM);
  if (x === undefined || z === undefined) return undefined;
  return { x, z };
}

function parseKeepOut(c: Checker, v: unknown, i: number): KeepOutZone | undefined {
  const path = `keepOuts[${i}]`;
  if (!isObj(v)) {
    c.err(path, '必须是对象');
    return undefined;
  }
  const id = c.str(`${path}.id`, v.id, 128);
  const shape = c.enum(`${path}.shape`, v.shape, ['rect', 'circle'] as const);
  const x = c.num(`${path}.x`, v.x, -MAX_OUTLINE_COORD_MM, MAX_OUTLINE_COORD_MM);
  const z = c.num(`${path}.z`, v.z, -MAX_OUTLINE_COORD_MM, MAX_OUTLINE_COORD_MM);
  const w = c.num(`${path}.w`, v.w, 0, MAX_OUTLINE_COORD_MM * 2, true);
  const d = c.num(`${path}.d`, v.d, 0, MAX_OUTLINE_COORD_MM * 2, true);
  const label = v.label === undefined ? undefined : c.str(`${path}.label`, v.label, 128, true);
  if (
    id === undefined || shape === undefined || x === undefined || z === undefined ||
    w === undefined || d === undefined || (v.label !== undefined && label === undefined)
  ) {
    return undefined;
  }
  const zone: KeepOutZone = { id, shape, x, z, w, d };
  if (label !== undefined) zone.label = label;
  return zone;
}

function parseArray<T>(
  c: Checker,
  path: string,
  v: unknown,
  max: number,
  parseItem: (c: Checker, item: unknown, i: number) => T | undefined,
): T[] | undefined {
  if (!Array.isArray(v)) {
    c.err(path, '必须是数组');
    return undefined;
  }
  if (v.length > max) {
    c.err(path, `数量 ${v.length} 超过上限 ${max}`);
    return undefined;
  }
  const out: T[] = [];
  v.forEach((item, i) => {
    const parsed = parseItem(c, item, i);
    if (parsed !== undefined) out.push(parsed);
  });
  return out;
}

export function parsePackSnapshot(input: unknown): ParsePackSnapshotResult {
  const c = new Checker();
  if (!isObj(input)) {
    return { ok: false, errors: ['root: 必须是对象'] };
  }

  // cellModelId 只校验为非空字符串：扩容电芯 id 不在 CellModelId 联合内，
  // 是否为已知型号由集成层对照电芯库判断。
  const cellModelId = c.str('cellModelId', input.cellModelId, 64);
  const gridPattern = c.enum('gridPattern', input.gridPattern, GRID_PATTERNS);
  const gapMm = c.num('gapMm', input.gapMm, 0, 50);
  const layers = input.layers === undefined ? undefined : c.int('layers', input.layers, 1, 32);

  let cells: CellInstance[] | undefined;
  if (input.cells === undefined) {
    c.err('cells', '必填');
  } else {
    cells = parseArray(c, 'cells', input.cells, MAX_CELLS, parseCell);
    if (cells !== undefined && cells.length === 0 && Array.isArray(input.cells) && input.cells.length === 0) {
      c.err('cells', '至少需要 1 颗电芯');
    }
  }

  let enclosure: PackSnapshot['enclosure'] | undefined;
  if (!isObj(input.enclosure)) {
    c.err('enclosure', '必须是对象');
  } else {
    const innerW = c.num('enclosure.innerW', input.enclosure.innerW, 0, MAX_ENCLOSURE_MM, true);
    const innerD = c.num('enclosure.innerD', input.enclosure.innerD, 0, MAX_ENCLOSURE_MM, true);
    const innerH = c.num('enclosure.innerH', input.enclosure.innerH, 0, MAX_ENCLOSURE_MM, true);
    const wallT = c.num('enclosure.wallT', input.enclosure.wallT, 0, 50, true);
    if (innerW !== undefined && innerD !== undefined && innerH !== undefined && wallT !== undefined) {
      enclosure = { innerW, innerD, innerH, wallT };
    }
  }

  const enclosureShape =
    input.enclosureShape === undefined
      ? undefined
      : c.enum('enclosureShape', input.enclosureShape, ENCLOSURE_SHAPES);
  let enclosureColors: PackSnapshot['enclosureColors'];
  if (input.enclosureColors !== undefined) {
    if (!isObj(input.enclosureColors)) {
      c.err('enclosureColors', '必须是对象');
    } else {
      const bodyHex = c.str('enclosureColors.bodyHex', input.enclosureColors.bodyHex, 32);
      const lidHex = c.str('enclosureColors.lidHex', input.enclosureColors.lidHex, 32);
      const accentHex = c.str('enclosureColors.accentHex', input.enclosureColors.accentHex, 32);
      if (bodyHex !== undefined && lidHex !== undefined && accentHex !== undefined) {
        enclosureColors = { bodyHex, lidHex, accentHex };
      }
    }
  }
  const enclosureAutoFit =
    input.enclosureAutoFit === undefined
      ? undefined
      : c.bool('enclosureAutoFit', input.enclosureAutoFit);
  const logoText =
    input.logoText === undefined ? undefined : c.str('logoText', input.logoText, 64, true);
  const useCase =
    input.useCase === undefined ? undefined : c.str('useCase', input.useCase, 32, true);
  // 参数贴标标识字段（可选，旧工程无此字段；未知子字段剥离）
  let labelInfo: PackSnapshot['labelInfo'];
  if (input.labelInfo !== undefined) {
    if (!isObj(input.labelInfo)) {
      c.err('labelInfo', '必须是对象');
    } else {
      const code = input.labelInfo.code === undefined ? undefined : c.str('labelInfo.code', input.labelInfo.code, 64, true);
      const productionDate =
        input.labelInfo.productionDate === undefined
          ? undefined
          : c.str('labelInfo.productionDate', input.labelInfo.productionDate, 16, true);
      const manufacturer =
        input.labelInfo.manufacturer === undefined
          ? undefined
          : c.str('labelInfo.manufacturer', input.labelInfo.manufacturer, 64, true);
      labelInfo = {};
      if (code !== undefined) labelInfo.code = code;
      if (productionDate !== undefined) labelInfo.productionDate = productionDate;
      if (manufacturer !== undefined) labelInfo.manufacturer = manufacturer;
    }
  }

  const components =
    input.components === undefined
      ? undefined
      : parseArray(c, 'components', input.components, MAX_COMPONENTS, parseComponent);
  const cutouts =
    input.cutouts === undefined
      ? undefined
      : parseArray(c, 'cutouts', input.cutouts, MAX_CUTOUTS, parseCutout);
  const manualLinks =
    input.manualLinks === undefined
      ? undefined
      : parseArray(c, 'manualLinks', input.manualLinks, MAX_MANUAL_LINKS, parseManualLink);
  let outline: OutlinePoint[] | undefined;
  if (input.outline !== undefined) {
    if (!Array.isArray(input.outline) || input.outline.length < 3) {
      c.err('outline', '必须是至少 3 个顶点的数组');
    } else {
      outline = parseArray(c, 'outline', input.outline, MAX_OUTLINE_POINTS, parseOutlinePoint);
    }
  }
  const keepOuts =
    input.keepOuts === undefined
      ? undefined
      : parseArray(c, 'keepOuts', input.keepOuts, MAX_KEEP_OUTS, parseKeepOut);

  // 盖型（可选，缺省平盖）：枚举 + 有限数值范围校验，未知子字段剥离
  let lid: LidConfig | undefined;
  if (input.lid !== undefined) {
    if (!isObj(input.lid)) {
      c.err('lid', '必须是对象');
    } else {
      const rawLid = input.lid as Obj;
      const type = c.enum<LidType>('lid.type', rawLid.type, ['flat', 'stepped', 'dome']);
      const optNum = (key: string, min: number, max: number) =>
        rawLid[key] === undefined ? undefined : c.num(`lid.${key}`, rawLid[key], min, max);
      if (type !== undefined) {
        lid = { type };
        if (rawLid.stepAxis !== undefined) {
          lid.stepAxis = c.enum('lid.stepAxis', rawLid.stepAxis, ['x', 'z']);
        }
        lid.stepSplitMm = optNum('stepSplitMm', -MAX_COORD_MM, MAX_COORD_MM);
        lid.stepHeightMm = optNum('stepHeightMm', -200, 200);
        lid.domeCenterXMm = optNum('domeCenterXMm', -MAX_COORD_MM, MAX_COORD_MM);
        lid.domeCenterZMm = optNum('domeCenterZMm', -MAX_COORD_MM, MAX_COORD_MM);
        lid.domeWidthMm = optNum('domeWidthMm', 0, MAX_ENCLOSURE_MM);
        lid.domeDepthMm = optNum('domeDepthMm', 0, MAX_ENCLOSURE_MM);
        lid.domeHeightMm = optNum('domeHeightMm', 0, 300);
        for (const k of Object.keys(lid) as Array<keyof LidConfig>) {
          if (lid[k] === undefined) delete lid[k];
        }
      }
    }
  }

  // 参数化配置（可选）：customCell / bms / holder / wrap
  let customCell: PackSnapshot['customCell'];
  if (input.customCell !== undefined) {
    if (!isObj(input.customCell)) {
      c.err('customCell', '必须是对象');
    } else {
      const cc = input.customCell;
      const id = c.str('customCell.id', cc.id, 64);
      const name = c.str('customCell.name', cc.name, 80);
      const form = c.enum('customCell.form', cc.form, ['cylindrical', 'prismatic', 'pouch', 'blade'] as const);
      const diameterMm = c.num('customCell.diameterMm', cc.diameterMm, 0, 2000, true);
      const heightMm = c.num('customCell.heightMm', cc.heightMm, 0, 2000, true);
      const nominalVoltage = c.num('customCell.nominalVoltage', cc.nominalVoltage, 0, 100, true);
      const capacityAh = c.num('customCell.capacityAh', cc.capacityAh, 0, 2000, true);
      const weightG = c.num('customCell.weightG', cc.weightG, 0, 100000, true);
      if (id && name && form && diameterMm && heightMm && nominalVoltage && capacityAh && weightG) {
        customCell = {
          id,
          name,
          shortName: typeof cc.shortName === 'string' ? cc.shortName.slice(0, 40) : name,
          chemistry: typeof cc.chemistry === 'string' ? cc.chemistry.slice(0, 40) : '自定义',
          form,
          diameterMm,
          widthMm: typeof cc.widthMm === 'number' && Number.isFinite(cc.widthMm) ? cc.widthMm : undefined,
          depthMm: typeof cc.depthMm === 'number' && Number.isFinite(cc.depthMm) ? cc.depthMm : undefined,
          heightMm,
          nominalVoltage,
          capacityAh,
          weightG,
          internalResistanceMohm:
            typeof cc.internalResistanceMohm === 'number' && Number.isFinite(cc.internalResistanceMohm)
              ? cc.internalResistanceMohm
              : 1,
          defaultGapMm: typeof cc.defaultGapMm === 'number' && Number.isFinite(cc.defaultGapMm) ? cc.defaultGapMm : 2,
          oemSleeveColor: typeof cc.oemSleeveColor === 'string' ? cc.oemSleeveColor.slice(0, 32) : '#4f7ea8',
          oemSleeveLabel: typeof cc.oemSleeveLabel === 'string' ? cc.oemSleeveLabel.slice(0, 40) : name,
          unitPriceCny:
            typeof cc.unitPriceCny === 'number' && Number.isFinite(cc.unitPriceCny) && cc.unitPriceCny >= 0
              ? cc.unitPriceCny
              : undefined,
        };
      }
    }
  }
  const numCfg = <T extends object>(key: string, fields: Array<[string, number, number]>): T | undefined => {
    const raw = input[key];
    if (raw === undefined) return undefined;
    if (!isObj(raw)) {
      c.err(key, '必须是对象');
      return undefined;
    }
    const out: Record<string, unknown> = {};
    for (const [f, min, max] of fields) {
      const v = c.num(`${key}.${f}`, raw[f], min, max);
      if (v === undefined) return undefined;
      out[f] = v;
    }
    return out as T;
  };
  const bmsBase = numCfg<NonNullable<PackSnapshot['bms']>>('bms', [
    ['series', 1, 512],
    ['currentA', 0, 5000],
    ['balanceMa', 0, 5000],
    ['tempProbes', 0, 64],
  ]);
  // BMS 型号 id：只保留选型库里存在的，非法/未知剥离（回退手动参数，不报错）
  const bms: PackSnapshot['bms'] = bmsBase
    ? {
        ...bmsBase,
        modelId:
          isObj(input.bms) && typeof input.bms.modelId === 'string' && getBmsModel(input.bms.modelId)
            ? input.bms.modelId
            : undefined,
      }
    : undefined;
  let holder: PackSnapshot['holder'];
  {
    const h = numCfg<{ wallMm: number; heightMm: number }>('holder', [
      ['wallMm', 0, 20],
      ['heightMm', 0, 200],
    ]);
    if (h && isObj(input.holder)) {
      const material = c.enum('holder.material', input.holder.material, ['pc-abs', 'pa66-gf', 'fr4'] as const);
      if (material) {
        holder = {
          ...h,
          material,
          unitPriceCny:
            typeof input.holder.unitPriceCny === 'number' &&
            Number.isFinite(input.holder.unitPriceCny) &&
            input.holder.unitPriceCny >= 0
              ? input.holder.unitPriceCny
              : undefined,
        };
      }
    }
  }
  const wrap = numCfg<NonNullable<PackSnapshot['wrap']>>('wrap', [
    ['epoxyMm', 0, 50],
    ['foamMm', 0, 50],
    ['filmMm', 0, 50],
  ]);

  if (
    c.errors.length > 0 ||
    cellModelId === undefined || gridPattern === undefined || gapMm === undefined ||
    cells === undefined || enclosure === undefined
  ) {
    return { ok: false, errors: c.errors.length > 0 ? c.errors : ['root: 校验失败'] };
  }

  // 只组装已知字段，未知字段在此被剥离。
  const snapshot: PackSnapshot = {
    cellModelId: cellModelId as PackSnapshot['cellModelId'],
    gridPattern,
    gapMm,
    cells,
    enclosure,
  };
  if (layers !== undefined) snapshot.layers = layers;
  if (enclosureShape !== undefined) snapshot.enclosureShape = enclosureShape;
  if (enclosureColors !== undefined) snapshot.enclosureColors = enclosureColors;
  if (enclosureAutoFit !== undefined) snapshot.enclosureAutoFit = enclosureAutoFit;
  if (logoText !== undefined) snapshot.logoText = logoText;
  if (useCase !== undefined) snapshot.useCase = useCase;
  if (labelInfo !== undefined) snapshot.labelInfo = labelInfo;
  if (components !== undefined) {
    // 旧数据只有 face：迁移到面片口径（补 surfaceId，face 同步为派生值）
    snapshot.components = normalizeComponents(components, enclosure, outline, lid);
  }
  if (cutouts !== undefined) snapshot.cutouts = cutouts;
  if (manualLinks !== undefined) snapshot.manualLinks = manualLinks;
  if (customCell !== undefined) snapshot.customCell = customCell;
  if (bms !== undefined) snapshot.bms = bms;
  if (holder !== undefined) snapshot.holder = holder;
  if (wrap !== undefined) snapshot.wrap = wrap;
  if (outline !== undefined) snapshot.outline = outline;
  if (keepOuts !== undefined) snapshot.keepOuts = keepOuts;
  if (lid !== undefined) snapshot.lid = lid;
  // 询盘回挂引用（可选，旧工程无此字段；非法则剥离不报错，保证旧分享链接可开）
  if (isObj(input.inquiryRef)) {
    const ref = input.inquiryRef as Obj;
    if (
      typeof ref.inquiryId === 'string' &&
      ref.inquiryId.length > 0 &&
      ref.inquiryId.length <= 80 &&
      typeof ref.version === 'number' &&
      Number.isInteger(ref.version) &&
      ref.version >= 1
    ) {
      snapshot.inquiryRef = {
        inquiryId: ref.inquiryId,
        version: ref.version,
        customerName:
          typeof ref.customerName === 'string' ? ref.customerName.slice(0, 80) : undefined,
      };
    }
  }
  return { ok: true, snapshot };
}
