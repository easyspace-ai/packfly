import type { LidConfig, OutlinePoint } from '../types/pack';
import { pointInPolygon } from './outline';

/**
 * 盖型几何（阶梯盖 / 随形凸盖，参数化近似）
 * ------------------------------------------
 * 表达取舍：不做任意多面体。阶梯盖 = 一条轴向分割线分高低两区
 * （覆盖 L 形仓高低两段、局部抬高避让/降低贴合）；凸盖 = 一个矩形凸包
 * （覆盖局部避让凸包）。两者都归结为高度函数 lidHeightAt(x,z)，
 * 面片派生、净高校验、3D 成形、展开参考图共用同一口径。
 * 旧工程无 lid 字段 = 平盖，高度恒 0，零迁移。
 */

export const DEFAULT_LID: LidConfig = { type: 'flat' };

export function normalizeLid(lid?: LidConfig | null): LidConfig {
  if (!lid || lid.type === 'flat') return { type: 'flat' };
  if (lid.type === 'stepped') {
    return {
      type: 'stepped',
      stepAxis: lid.stepAxis === 'z' ? 'z' : 'x',
      stepSplitMm: finiteOr(lid.stepSplitMm, 0),
      stepHeightMm: clamp(finiteOr(lid.stepHeightMm, 40), -160, 160),
    };
  }
  return {
    type: 'dome',
    domeCenterXMm: finiteOr(lid.domeCenterXMm, 0),
    domeCenterZMm: finiteOr(lid.domeCenterZMm, 0),
    domeWidthMm: clamp(finiteOr(lid.domeWidthMm, 220), 60, 900),
    domeDepthMm: clamp(finiteOr(lid.domeDepthMm, 160), 60, 900),
    domeHeightMm: clamp(finiteOr(lid.domeHeightMm, 45), 5, 180),
  };
}

function finiteOr(v: number | undefined, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}
function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** 盖面相对平盖的高度增量（mm）。阶梯区/凸包内为正（抬高）或负（降低）。 */
export function lidHeightAt(lid: LidConfig | undefined, x: number, z: number): number {
  const cfg = normalizeLid(lid);
  if (cfg.type === 'stepped') {
    const coord = cfg.stepAxis === 'z' ? z : x;
    return coord >= (cfg.stepSplitMm ?? 0) ? (cfg.stepHeightMm ?? 0) : 0;
  }
  if (cfg.type === 'dome') {
    const hw = (cfg.domeWidthMm ?? 0) / 2;
    const hd = (cfg.domeDepthMm ?? 0) / 2;
    const inside =
      Math.abs(x - (cfg.domeCenterXMm ?? 0)) <= hw &&
      Math.abs(z - (cfg.domeCenterZMm ?? 0)) <= hd;
    return inside ? (cfg.domeHeightMm ?? 0) : 0;
  }
  return 0;
}

/** 凸盖矩形（x/z mm），非凸盖返回 null。 */
export function domeRect(
  lid: LidConfig | undefined,
): { xMin: number; xMax: number; zMin: number; zMax: number; heightMm: number } | null {
  const cfg = normalizeLid(lid);
  if (cfg.type !== 'dome') return null;
  const hw = (cfg.domeWidthMm ?? 0) / 2;
  const hd = (cfg.domeDepthMm ?? 0) / 2;
  const cx = cfg.domeCenterXMm ?? 0;
  const cz = cfg.domeCenterZMm ?? 0;
  return {
    xMin: cx - hw,
    xMax: cx + hw,
    zMin: cz - hd,
    zMax: cz + hd,
    heightMm: cfg.domeHeightMm ?? 0,
  };
}

/** Sutherland–Hodgman：多边形按 axis 坐标 <=/>= split 裁剪。 */
export function clipPolygonAxis(
  poly: OutlinePoint[],
  axis: 'x' | 'z',
  splitMm: number,
  keep: 'le' | 'ge',
): OutlinePoint[] {
  if (poly.length < 3) return [];
  const coord = (p: OutlinePoint) => (axis === 'x' ? p.x : p.z);
  const inside = (p: OutlinePoint) =>
    keep === 'le' ? coord(p) <= splitMm + 1e-9 : coord(p) >= splitMm - 1e-9;
  const out: OutlinePoint[] = [];
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i];
    const prev = poly[(i + poly.length - 1) % poly.length];
    const curIn = inside(cur);
    const prevIn = inside(prev);
    if (curIn !== prevIn) {
      const t = (splitMm - coord(prev)) / (coord(cur) - coord(prev) || 1e-9);
      out.push({
        x: prev.x + (cur.x - prev.x) * t,
        z: prev.z + (cur.z - prev.z) * t,
      });
    }
    if (curIn) out.push({ ...cur });
  }
  return out.length >= 3 ? out : [];
}

/** 阶梯立面段：分割线与多边形的交段（另一轴的 min/max），无交段返回 null。 */
export function stepRiserSpan(
  poly: OutlinePoint[],
  axis: 'x' | 'z',
  splitMm: number,
): { min: number; max: number } | null {
  const others: number[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const ca = axis === 'x' ? a.x : a.z;
    const cb = axis === 'x' ? b.x : b.z;
    if ((ca - splitMm) * (cb - splitMm) < 0) {
      const t = (splitMm - ca) / (cb - ca);
      others.push(axis === 'x' ? a.z + (b.z - a.z) * t : a.x + (b.x - a.x) * t);
    }
  }
  if (others.length < 2) return null;
  return { min: Math.min(...others), max: Math.max(...others) };
}

export function polygonAreaMm2(poly: OutlinePoint[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    a += p.x * q.z - q.x * p.z;
  }
  return Math.abs(a) / 2;
}

/**
 * 盖板展开面积增量（相对平盖，mm²，参考口径）：
 * 阶梯盖 = 立面面积（交段长 × |高度差|）；凸盖 = 围边面积（周长 × 高度）。
 * 顶面面积不变（阶梯两区/凸包顶与平盖投影相同），故增量只有竖面。
 */
export function lidExtraAreaMm2(
  lid: LidConfig | undefined,
  outerPolygon: OutlinePoint[],
): number {
  const cfg = normalizeLid(lid);
  if (cfg.type === 'stepped') {
    const span = stepRiserSpan(outerPolygon, cfg.stepAxis ?? 'x', cfg.stepSplitMm ?? 0);
    if (!span) return 0;
    return (span.max - span.min) * Math.abs(cfg.stepHeightMm ?? 0);
  }
  if (cfg.type === 'dome') {
    const w = cfg.domeWidthMm ?? 0;
    const d = cfg.domeDepthMm ?? 0;
    return 2 * (w + d) * (cfg.domeHeightMm ?? 0);
  }
  return 0;
}

export interface LidIssue {
  level: 'fail' | 'warn';
  message: string;
}

/** 盖型参数合法性（相对内轮廓判定）。 */
export function validateLid(
  lid: LidConfig | undefined,
  innerPolygon: OutlinePoint[],
  innerHMm: number,
): LidIssue[] {
  const cfg = normalizeLid(lid);
  const issues: LidIssue[] = [];
  if (cfg.type === 'flat') return issues;
  const xs = innerPolygon.map((p) => p.x);
  const zs = innerPolygon.map((p) => p.z);
  if (cfg.type === 'stepped') {
    const axis = cfg.stepAxis ?? 'x';
    const split = cfg.stepSplitMm ?? 0;
    const h = cfg.stepHeightMm ?? 0;
    const lo = axis === 'x' ? Math.min(...xs) : Math.min(...zs);
    const hi = axis === 'x' ? Math.max(...xs) : Math.max(...zs);
    if (split <= lo + 20 || split >= hi - 20) {
      issues.push({
        level: 'fail',
        message: `阶梯分割线 ${Math.round(split)}mm 太靠近仓壁（内腔 ${Math.round(lo)}~${Math.round(hi)}mm），一侧区域过窄无法成形`,
      });
    }
    if (Math.abs(h) < 10) {
      issues.push({ level: 'warn', message: `阶梯高度差仅 ${Math.round(h)}mm，钣金折弯难以成形，建议 ≥10mm 或改平盖` });
    }
    if (h < 0 && innerHMm + h < 40) {
      issues.push({
        level: 'fail',
        message: `阶梯降低 ${Math.round(-h)}mm 后该区净高仅 ${Math.round(innerHMm + h)}mm，过低`,
      });
    }
  } else {
    const rect = domeRect(cfg);
    if (rect) {
      const corners: OutlinePoint[] = [
        { x: rect.xMin, z: rect.zMin },
        { x: rect.xMax, z: rect.zMin },
        { x: rect.xMin, z: rect.zMax },
        { x: rect.xMax, z: rect.zMax },
      ];
      if (!corners.every((c) => pointInPolygon(c, innerPolygon))) {
        issues.push({ level: 'fail', message: '凸盖区域超出仓体轮廓，凸包四角必须落在内腔内' });
      }
      const margin = Math.min(
        rect.xMin - Math.min(...xs),
        Math.max(...xs) - rect.xMax,
        rect.zMin - Math.min(...zs),
        Math.max(...zs) - rect.zMax,
      );
      if (margin >= 0 && margin < 25) {
        issues.push({
          level: 'warn',
          message: `凸盖距仓壁仅 ${Math.round(margin)}mm，法兰螺钉（沉头 M4）与折弯边空间不足，建议 ≥25mm`,
        });
      }
    }
  }
  return issues;
}

/** 盖型中文描述（交付说明 / UI / BOM 用）。 */
export function lidDescription(lid: LidConfig | undefined): string {
  const cfg = normalizeLid(lid);
  if (cfg.type === 'stepped') {
    const axisName = cfg.stepAxis === 'z' ? 'Z' : 'X';
    const h = cfg.stepHeightMm ?? 0;
    return `阶梯盖：沿 ${axisName} ${Math.round(cfg.stepSplitMm ?? 0)}mm 分割，${axisName}≥分割区${h >= 0 ? '抬高' : '降低'} ${Math.abs(Math.round(h))}mm，法兰沉头 M4`;
  }
  if (cfg.type === 'dome') {
    return `随形凸盖：凸包 ${Math.round(cfg.domeWidthMm ?? 0)}×${Math.round(cfg.domeDepthMm ?? 0)}mm，中心 (${Math.round(cfg.domeCenterXMm ?? 0)}, ${Math.round(cfg.domeCenterZMm ?? 0)})，凸起 ${Math.round(cfg.domeHeightMm ?? 0)}mm，法兰沉头 M4`;
  }
  return '平盖·平齐合箱，法兰沉头 M4';
}
