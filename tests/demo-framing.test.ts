import { describe, expect, test } from 'bun:test';
import {
  aspectFrameRect,
  fitDemoCameraDistance,
  projectedBoxFrameFractions,
  type DemoFitInput,
} from '../src/utils/demoFraming';

/** zhao 实测工程 510×338×240mm（世界单位 MM=0.01，含壁厚约 514×342×244） */
const pack: Omit<DemoFitInput, 'viewportW' | 'viewportH' | 'aspectW' | 'aspectH'> = {
  boxW: 5.14,
  boxD: 3.42,
  yMin: 0,
  yMax: 2.44,
  targetY: 1.22,
  fovDeg: 36,
  elevationDeg: 24,
};

function maxFractions(input: DemoFitInput, distance: number) {
  let width = 0;
  let height = 0;
  for (let az = 0; az < 360; az += 5) {
    const f = projectedBoxFrameFractions({ ...input, distance, azimuthDeg: az });
    width = Math.max(width, f.width);
    height = Math.max(height, f.height);
  }
  return { width, height };
}

describe('aspectFrameRect（取景框=导出裁切区）', () => {
  test('竖版框在宽容器内居中、画幅精确、四周留边', () => {
    const r = aspectFrameRect(1500, 850, 720, 1280);
    expect(r.w / r.h).toBeCloseTo(9 / 16, 6);
    expect(r.h).toBeCloseTo(850 * 0.94, 6);
    expect(r.x).toBeCloseTo((1500 - r.w) / 2, 6);
    expect(r.y).toBeCloseTo(850 * 0.03, 6);
  });

  test('横版框与窄容器下都取最大内接矩形', () => {
    const wide = aspectFrameRect(1500, 850, 1280, 720);
    expect(wide.w).toBeCloseTo(1500 * 0.94, 6);
    expect(wide.w / wide.h).toBeCloseTo(16 / 9, 6);
    const narrow = aspectFrameRect(500, 900, 1280, 720);
    expect(narrow.w).toBeCloseTo(500 * 0.94, 6);
    expect(narrow.y).toBeGreaterThan(0);
  });

  test('底部坞预留：框避开播放坞且画幅不变', () => {
    const r = aspectFrameRect(1600, 838, 720, 1280, 0.94, 132);
    expect(r.w / r.h).toBeCloseTo(9 / 16, 6);
    expect(r.y + r.h).toBeLessThanOrEqual(838 - 132);
    const fit = fitDemoCameraDistance({
      ...pack,
      viewportW: 1600,
      viewportH: 838,
      aspectW: 720,
      aspectH: 1280,
      fillWidth: 0.88,
      fillHeight: 0.66,
      bottomReserve: 132,
    });
    const f = maxFractions(
      { ...pack, viewportW: 1600, viewportH: 838, aspectW: 720, aspectH: 1280, bottomReserve: 132 },
      fit,
    );
    expect(f.width).toBeLessThanOrEqual(0.92);
    expect(f.height).toBeLessThanOrEqual(0.67);
  });

  test('导出裁切：画布像素上同一矩形画幅与成片一致（铺满无留白）', () => {
    const crop = aspectFrameRect(3000, 1700, 720, 1280);
    expect(crop.w / crop.h).toBeCloseTo(720 / 1280, 6);
  });
});

describe('fitDemoCameraDistance', () => {
  test('竖版：整包环绕全程入框，主体宽度约占框宽 85–92%', () => {
    const input: DemoFitInput = {
      ...pack,
      viewportW: 1500,
      viewportH: 850,
      aspectW: 720,
      aspectH: 1280,
      fillWidth: 0.88,
      fillHeight: 0.66,
    };
    const d = fitDemoCameraDistance(input);
    const f = maxFractions(input, d);
    expect(f.width).toBeGreaterThan(0.85);
    expect(f.width).toBeLessThanOrEqual(0.92);
    expect(f.height).toBeLessThanOrEqual(0.66);
    // 再近 10% 必然有方位角出框（fit 是最小距离口径）
    expect(maxFractions(input, d * 0.9).width).toBeGreaterThan(0.88);
  });

  test('横版不退化：高度约束下整包入框且距离明显近于竖版', () => {
    const vertical = fitDemoCameraDistance({
      ...pack,
      viewportW: 1500,
      viewportH: 850,
      aspectW: 720,
      aspectH: 1280,
      fillWidth: 0.88,
      fillHeight: 0.66,
    });
    const input: DemoFitInput = {
      ...pack,
      viewportW: 1500,
      viewportH: 850,
      aspectW: 1280,
      aspectH: 720,
      fillWidth: 0.88,
      fillHeight: 0.86,
    };
    const d = fitDemoCameraDistance(input);
    const f = maxFractions(input, d);
    expect(f.width).toBeLessThanOrEqual(0.88);
    expect(f.height).toBeGreaterThan(0.8);
    expect(f.height).toBeLessThanOrEqual(0.87);
    expect(d).toBeLessThan(vertical * 0.6);
  });

  test('爆炸展开（含上下展开量）竖版仍完整入框', () => {
    const input: DemoFitInput = {
      ...pack,
      yMin: -0.45,
      yMax: 2.44 + 1.28,
      targetY: (-0.45 + 2.44 + 1.28) / 2,
      viewportW: 1500,
      viewportH: 850,
      aspectW: 720,
      aspectH: 1280,
      elevationDeg: 30,
      fillWidth: 0.88,
      fillHeight: 0.8,
    };
    const f = maxFractions(input, fitDemoCameraDistance(input));
    expect(f.width).toBeLessThanOrEqual(0.92);
    expect(f.height).toBeLessThanOrEqual(0.81);
  });

  test('不同包围盒：大箱/小箱/高箱 fit 后都入框且占宽达标', () => {
    const boxes = [
      { boxW: 9, boxD: 6, yMax: 3.5 }, // 大储能箱
      { boxW: 2.2, boxD: 1.6, yMax: 1.4 }, // 小包
      { boxW: 3, boxD: 3, yMax: 5 }, // 高箱
    ];
    for (const b of boxes) {
      const input: DemoFitInput = {
        ...pack,
        boxW: b.boxW,
        boxD: b.boxD,
        yMax: b.yMax,
        targetY: b.yMax / 2,
        viewportW: 1440,
        viewportH: 810,
        aspectW: 720,
        aspectH: 1280,
        fillWidth: 0.88,
        fillHeight: 0.9,
      };
      const f = maxFractions(input, fitDemoCameraDistance(input));
      expect(f.width).toBeLessThanOrEqual(0.92);
      expect(f.height).toBeLessThanOrEqual(0.91);
      expect(Math.max(f.width, f.height)).toBeGreaterThan(0.8); // 尽量占满
    }
  });

  test('高俯仰装配步（48°）竖版入框', () => {
    const input: DemoFitInput = {
      ...pack,
      viewportW: 1500,
      viewportH: 850,
      aspectW: 720,
      aspectH: 1280,
      elevationDeg: 48,
      fillWidth: 0.88,
      fillHeight: 0.66,
    };
    const f = maxFractions(input, fitDemoCameraDistance(input));
    expect(f.width).toBeLessThanOrEqual(0.92);
    expect(f.height).toBeLessThanOrEqual(0.67);
  });
});
