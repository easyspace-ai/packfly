import { describe, expect, test } from 'bun:test';
import {
  DEFAULT_SUBTITLE_STYLE,
  hexToRgba,
  sanitizeSubtitleStyle,
  subtitleLayout,
  subtitlePreviewPx,
} from '../src/utils/subtitleStyle';
import { clampDemoZoom, demoZoomFromPinch, demoZoomFromWheel } from '../src/utils/demoTimeline';

describe('subtitle style', () => {
  test('default is clear caliber: large bold, stroke, translucent bar', () => {
    expect(DEFAULT_SUBTITLE_STYLE.fontSize).toBeGreaterThanOrEqual(40);
    expect(DEFAULT_SUBTITLE_STYLE.bold).toBe(true);
    expect(DEFAULT_SUBTITLE_STYLE.strokeWidth).toBeGreaterThan(0);
    expect(DEFAULT_SUBTITLE_STYLE.bgOpacity).toBeGreaterThan(0.3);
    expect(DEFAULT_SUBTITLE_STYLE.bgOpacity).toBeLessThan(0.8);
  });

  test('sanitize clamps ranges and falls back on invalid fields', () => {
    const s = sanitizeSubtitleStyle({
      fontSize: 999,
      color: 'red',
      strokeWidth: -3,
      strokeColor: '#AABBCC',
      bgOpacity: 2,
      position: 'left',
      bold: 'yes',
    });
    expect(s.fontSize).toBe(64);
    expect(s.color).toBe(DEFAULT_SUBTITLE_STYLE.color);
    expect(s.strokeWidth).toBe(0);
    expect(s.strokeColor).toBe('#aabbcc');
    expect(s.bgOpacity).toBe(1);
    expect(s.position).toBe('bottom');
    expect(s.bold).toBe(true);
    expect(sanitizeSubtitleStyle(null)).toEqual(DEFAULT_SUBTITLE_STYLE);
    expect(sanitizeSubtitleStyle('junk')).toEqual(DEFAULT_SUBTITLE_STYLE);
  });

  test('layout scales with canvas width and respects position', () => {
    const v = subtitleLayout(DEFAULT_SUBTITLE_STYLE, 720, 1280);
    expect(v.titlePx).toBe(DEFAULT_SUBTITLE_STYLE.fontSize);
    expect(v.barY + v.barH).toBeLessThan(1280);
    expect(v.barY).toBeGreaterThan(1280 / 2);
    const wide = subtitleLayout(DEFAULT_SUBTITLE_STYLE, 1280, 720);
    // 横版按高封顶（720/1000），字幕条不占四分之一画面高
    expect(wide.titlePx).toBe(Math.round(DEFAULT_SUBTITLE_STYLE.fontSize * 0.72));
    expect(wide.barH).toBeLessThan(720 * 0.16);
    const top = subtitleLayout({ ...DEFAULT_SUBTITLE_STYLE, position: 'top' }, 720, 1280);
    const mid = subtitleLayout({ ...DEFAULT_SUBTITLE_STYLE, position: 'middle' }, 720, 1280);
    expect(top.barY).toBeLessThan(mid.barY);
    expect(mid.barY).toBeLessThan(v.barY);
    // 顶部位置避开参数卡（约画布高 10% 以下）
    expect(top.barY).toBeGreaterThan(1280 * 0.1);
  });

  test('preview px proportional to export size and frame width', () => {
    const a = subtitlePreviewPx(DEFAULT_SUBTITLE_STYLE);
    const b = subtitlePreviewPx({ ...DEFAULT_SUBTITLE_STYLE, fontSize: 64 });
    expect(b.titlePx).toBeGreaterThan(a.titlePx);
    expect(a.titlePx).toBeGreaterThan(20);
    // 框宽=导出宽 720 时预览字号与导出一致；框越窄字号等比越小
    expect(subtitlePreviewPx(DEFAULT_SUBTITLE_STYLE, 720).titlePx).toBe(
      DEFAULT_SUBTITLE_STYLE.fontSize,
    );
    expect(subtitlePreviewPx(DEFAULT_SUBTITLE_STYLE, 360).titlePx).toBeLessThan(a.titlePx);
  });

  test('hexToRgba', () => {
    expect(hexToRgba('#ffffff', 0.5)).toBe('rgba(255,255,255,0.5)');
    expect(hexToRgba('#0f172a', 2)).toBe('rgba(15,23,42,1)');
    expect(hexToRgba('nope', 0.5)).toBe('rgba(15,23,42,0.5)');
  });
});

describe('demo zoom', () => {
  test('clamp range and NaN fallback', () => {
    expect(clampDemoZoom(100)).toBe(3);
    expect(clampDemoZoom(0.01)).toBe(0.25);
    expect(clampDemoZoom(Number.NaN)).toBe(1);
  });

  test('wheel up zooms in, down zooms out, ctrl pinch finer per px but responsive', () => {
    expect(demoZoomFromWheel(1, -120, 0, false)).toBeGreaterThan(1.1);
    expect(demoZoomFromWheel(1, 120, 0, false)).toBeLessThan(0.9);
    expect(demoZoomFromWheel(1, -3, 1, false)).toBeGreaterThan(1.1); // 行模式
    expect(demoZoomFromWheel(3, -500, 0, false)).toBe(3); // 钳制
  });

  test('pinch distance ratio', () => {
    expect(demoZoomFromPinch(1, 100, 150)).toBeCloseTo(1.5);
    expect(demoZoomFromPinch(1, 0, 150)).toBe(1);
    expect(demoZoomFromPinch(2, 100, 200)).toBe(3);
  });
});
