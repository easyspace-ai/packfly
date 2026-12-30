/**
 * 演示构图（纯逻辑，可单测）：取景框即导出裁切区。
 *
 * 口径（2026-12-30 zhao 实测反馈后定）：
 * - 预览取景框 = 容器内按目标画幅取的最大矩形（四周留 3% 边），
 *   导出合成直接裁切画布上同一矩形铺满成片，不再 contain+背景层双层合成；
 * - 脚本相机距离按工程包围盒 fit-to-frame 计算：整包（含环绕时最大投影）
 *   完整落在框内，竖版主体宽度约占框宽 88%；用户缩放 100% = 该适配构图。
 */

export interface FrameRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 取景框占容器的比例（宽高各留 3% 边） */
export const DEMO_FRAME_FILL = 0.94;

/** 预览底部播放坞预留高度（px）：取景框避开坞，字幕预览不被遮挡 */
export const DEMO_FRAME_BOTTOM_RESERVE = 132;

/** 容器内按目标画幅居中的最大取景矩形（预览框与导出裁切共用） */
export function aspectFrameRect(
  containerW: number,
  containerH: number,
  aspectW: number,
  aspectH: number,
  fill: number = DEMO_FRAME_FILL,
  bottomReserve: number = 0,
): FrameRect {
  const availH = Math.max(1, containerH - bottomReserve);
  const maxW = Math.max(1, containerW * fill);
  const maxH = Math.max(1, availH * fill);
  const scale = Math.min(maxW / aspectW, maxH / aspectH);
  const w = aspectW * scale;
  const h = aspectH * scale;
  return { x: (containerW - w) / 2, y: (availH - h) / 2, w, h };
}

export interface DemoFitInput {
  /** 包围盒宽/深（世界单位，与相机距离同口径） */
  boxW: number;
  boxD: number;
  /** 包围盒底/顶 y（爆炸展开时含上下展开量） */
  yMin: number;
  yMax: number;
  /** 相机注视点 y */
  targetY: number;
  fovDeg: number;
  viewportW: number;
  viewportH: number;
  aspectW: number;
  aspectH: number;
  elevationDeg: number;
  /** 主体宽度占框宽上限（默认 0.88） */
  fillWidth?: number;
  /** 主体高度占框高上限（默认 0.8，给参数卡/字幕留带） */
  fillHeight?: number;
  /** 取景框底部预留（播放坞），与预览/导出裁切同口径 */
  bottomReserve?: number;
}

interface Vec {
  x: number;
  y: number;
  z: number;
}
const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec, b: Vec): Vec => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const norm = (a: Vec): Vec => {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};

/**
 * 包围盒在给定机位下占取景框的宽/高比例（透视投影 8 角点精确计算）。
 * 返回值 1 = 正好占满框宽/框高。
 */
export function projectedBoxFrameFractions(
  input: DemoFitInput & { distance: number; azimuthDeg: number },
): { width: number; height: number; offsetX: number; offsetY: number } {
  const frame = aspectFrameRect(input.viewportW, input.viewportH, input.aspectW, input.aspectH, DEMO_FRAME_FILL, input.bottomReserve ?? 0);
  const fw = frame.w / input.viewportW; // 框半宽（NDC）
  const fh = frame.h / input.viewportH;
  const tanV = Math.tan(((input.fovDeg / 2) * Math.PI) / 180);
  const tanH = tanV * (input.viewportW / input.viewportH);
  const az = (input.azimuthDeg * Math.PI) / 180;
  const el = (input.elevationDeg * Math.PI) / 180;
  const target: Vec = { x: 0, y: input.targetY, z: 0 };
  const pos: Vec = {
    x: Math.sin(az) * Math.cos(el) * input.distance,
    y: input.targetY + Math.sin(el) * input.distance,
    z: Math.cos(az) * Math.cos(el) * input.distance,
  };
  const forward = norm(sub(target, pos));
  const right = norm(cross(forward, { x: 0, y: 1, z: 0 }));
  const up = cross(right, forward);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const cx of [-input.boxW / 2, input.boxW / 2]) {
    for (const cy of [input.yMin, input.yMax]) {
      for (const cz of [-input.boxD / 2, input.boxD / 2]) {
        const v = sub({ x: cx, y: cy, z: cz }, pos);
        const depth = Math.max(1e-6, dot(v, forward));
        const nx = dot(v, right) / (depth * tanH);
        const ny = dot(v, up) / (depth * tanV);
        minX = Math.min(minX, nx);
        maxX = Math.max(maxX, nx);
        minY = Math.min(minY, ny);
        maxY = Math.max(maxY, ny);
      }
    }
  }
  const cx = ((frame.x + frame.w / 2) / input.viewportW) * 2 - 1;
  const cy = 1 - ((frame.y + frame.h / 2) / input.viewportH) * 2;
  return {
    width: (maxX - minX) / (2 * fw),
    height: (maxY - minY) / (2 * fh),
    // 主体中心相对框中心的偏移（框半宽/半高为 1）：框上移避坞时主体偏下
    offsetX: ((maxX + minX) / 2 - cx) / fw,
    offsetY: ((maxY + minY) / 2 - cy) / fh,
  };
}

/**
 * fit-to-frame 相机距离：环绕全方位角（每 15° 采样）下主体宽/高
 * 都不超占框上限的最小距离（二分求解，透视口径）。
 */
export function fitDemoCameraDistance(input: DemoFitInput): number {
  const fillW = input.fillWidth ?? 0.88;
  const fillH = input.fillHeight ?? 0.8;
  const fits = (distance: number) => {
    for (let az = 0; az < 360; az += 15) {
      const f = projectedBoxFrameFractions({ ...input, distance, azimuthDeg: az });
      if (f.width > fillW || f.height > fillH) return false;
      // 完整入框：中心偏移 + 半幅不超框边（留 2% 边）
      if (Math.abs(f.offsetX) + f.width > 0.98) return false;
      if (Math.abs(f.offsetY) + f.height > 0.98) return false;
    }
    return true;
  };
  let lo = 0.5;
  let hi = 4;
  while (!fits(hi) && hi < 400) hi *= 1.6;
  for (let i = 0; i < 42; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}
