/**
 * 演示字幕样式（纯逻辑，可单测）：预览与导出合成共用同一口径。
 * fontSize 以「导出画布宽 720px 时的标题字号」为基准，导出时按画布宽等比缩放，
 * 预览时按固定比例缩小显示，保证所见即所得。
 */

export type SubtitlePosition = 'top' | 'middle' | 'bottom';

export interface SubtitleStyle {
  /** 标题字号（导出 720 宽基准 px，范围 24–64） */
  fontSize: number;
  /** 字幕颜色（标题与副文案同色，副文案自动降透明度） */
  color: string;
  /** 描边粗细（导出基准 px，0–12，0=无描边） */
  strokeWidth: number;
  strokeColor: string;
  /** 背景条不透明度 0–1（0=无底条，靠描边保证可读） */
  bgOpacity: number;
  position: SubtitlePosition;
  bold: boolean;
}

export const SUBTITLE_STYLE_KEY = 'openpack_subtitle_style_v1';

/** 默认清晰口径：大号粗体 + 深描边 + 半透明底条 */
export const DEFAULT_SUBTITLE_STYLE: SubtitleStyle = {
  fontSize: 42,
  color: '#ffffff',
  strokeWidth: 7,
  strokeColor: '#0f172a',
  bgOpacity: 0.55,
  position: 'bottom',
  bold: true,
};

export const SUBTITLE_COLOR_PRESETS: Array<{ label: string; value: string }> = [
  { label: '白色', value: '#ffffff' },
  { label: '亮黄', value: '#fde047' },
  { label: '琥珀', value: '#fbbf24' },
  { label: '青色', value: '#67e8f9' },
  { label: '绿色', value: '#86efac' },
  { label: '黑色', value: '#111827' },
];

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const isHexColor = (v: unknown): v is string =>
  typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);

/** 任意输入（旧存档/手改）归一化为合法样式，非法字段回落默认 */
export function sanitizeSubtitleStyle(raw: unknown): SubtitleStyle {
  const d = DEFAULT_SUBTITLE_STYLE;
  if (!raw || typeof raw !== 'object') return { ...d };
  const r = raw as Partial<Record<keyof SubtitleStyle, unknown>>;
  return {
    fontSize: clamp(
      typeof r.fontSize === 'number' && Number.isFinite(r.fontSize) ? r.fontSize : d.fontSize,
      24,
      64,
    ),
    color: isHexColor(r.color) ? r.color.toLowerCase() : d.color,
    strokeWidth: clamp(
      typeof r.strokeWidth === 'number' && Number.isFinite(r.strokeWidth)
        ? r.strokeWidth
        : d.strokeWidth,
      0,
      12,
    ),
    strokeColor: isHexColor(r.strokeColor) ? r.strokeColor.toLowerCase() : d.strokeColor,
    bgOpacity: clamp(
      typeof r.bgOpacity === 'number' && Number.isFinite(r.bgOpacity) ? r.bgOpacity : d.bgOpacity,
      0,
      1,
    ),
    position:
      r.position === 'top' || r.position === 'middle' || r.position === 'bottom'
        ? r.position
        : d.position,
    bold: typeof r.bold === 'boolean' ? r.bold : d.bold,
  };
}

export function loadSubtitleStyle(): SubtitleStyle {
  try {
    const raw = localStorage.getItem(SUBTITLE_STYLE_KEY);
    return sanitizeSubtitleStyle(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...DEFAULT_SUBTITLE_STYLE };
  }
}

export function saveSubtitleStyle(style: SubtitleStyle): void {
  try {
    localStorage.setItem(SUBTITLE_STYLE_KEY, JSON.stringify(sanitizeSubtitleStyle(style)));
  } catch {
    // 本地偏好存不了不影响使用
  }
}

/** #rrggbb + alpha → rgba()，非法颜色回落深蓝底 */
export function hexToRgba(hex: string, alpha: number): string {
  const a = clamp(alpha, 0, 1);
  if (!isHexColor(hex)) return `rgba(15,23,42,${a})`;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export interface SubtitleLayout {
  titlePx: number;
  detailPx: number;
  strokePx: number;
  /** 背景条高度 px */
  barH: number;
  /** 背景条顶边 y（画布坐标） */
  barY: number;
  titleY: number;
  detailY: number;
}

/**
 * 导出合成布局：字号按画布宽相对 720 基准缩放；位置决定底条落在上/中/下，
 * 上下留边距避开参数卡（顶部）与画面边缘。
 */
export function subtitleLayout(
  style: SubtitleStyle,
  canvasW: number,
  canvasH: number,
): SubtitleLayout {
  const scale = canvasW / 720;
  const titlePx = Math.round(style.fontSize * scale);
  const detailPx = Math.round(style.fontSize * 0.72 * scale);
  const strokePx = Math.round(style.strokeWidth * scale * 10) / 10;
  const padY = Math.round(18 * scale);
  const gap = Math.round(8 * scale);
  const barH = padY * 2 + titlePx + gap + detailPx;
  const margin = Math.round(canvasH * 0.045);
  const barY =
    style.position === 'top'
      ? margin + Math.round(canvasH * 0.1) // 避开顶部参数卡
      : style.position === 'middle'
        ? Math.round((canvasH - barH) / 2)
        : canvasH - margin - barH;
  return {
    titlePx,
    detailPx,
    strokePx,
    barH,
    barY,
    titleY: barY + padY + titlePx * 0.86,
    detailY: barY + padY + titlePx + gap + detailPx * 0.86,
  };
}

/** 预览字号：与导出同比例缩小（720 基准 → 视口预览约 0.6 倍） */
export function subtitlePreviewPx(style: SubtitleStyle): { titlePx: number; detailPx: number } {
  return {
    titlePx: Math.round(style.fontSize * 0.6),
    detailPx: Math.round(style.fontSize * 0.72 * 0.6),
  };
}
