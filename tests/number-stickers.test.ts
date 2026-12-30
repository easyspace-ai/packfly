import { describe, expect, test } from 'bun:test';
import {
  atlasLayout,
  atlasTile,
  numberStickerEntries,
} from '../src/utils/numberStickers';

const cell = (x: number, z: number, polarity = 'pos_up', layerIndex = 0) => ({
  x,
  z,
  polarity,
  layerIndex,
});

describe('numberStickerEntries 编号覆盖', () => {
  test('单层阵列每支都有编号，序号为全局 idx+1', () => {
    const cells = Array.from({ length: 60 }, (_, i) =>
      cell((i % 10) * 34, Math.floor(i / 10) * 34, i % 2 ? 'neg_up' : 'pos_up'),
    );
    const entries = numberStickerEntries(cells);
    expect(entries.length).toBe(60);
    expect(entries.map((e) => e.num)).toEqual(
      Array.from({ length: 60 }, (_, i) => i + 1),
    );
    // 极性环口径：pos_up 红环 / neg_up 蓝环
    expect(entries[0].isPosUp).toBe(true);
    expect(entries[1].isPosUp).toBe(false);
  });

  test('多层只贴顶层，编号不重新计数', () => {
    const cells = [
      cell(0, 0, 'pos_up', 0),
      cell(34, 0, 'neg_up', 0),
      cell(0, 0, 'neg_up', 1),
      cell(34, 0, 'pos_up', 1),
    ];
    const entries = numberStickerEntries(cells);
    expect(entries.map((e) => e.num)).toEqual([3, 4]);
  });

  test('无 layerIndex 字段按单层处理；空阵列返回空', () => {
    expect(
      numberStickerEntries([{ x: 1, z: 2, polarity: 'pos_up' }]).length,
    ).toBe(1);
    expect(numberStickerEntries([])).toEqual([]);
  });
});

describe('atlasLayout 图集布局', () => {
  test('几百支也是一张 ≤2048px 纹理', () => {
    for (const n of [1, 48, 60, 256, 512, 1000]) {
      const { cols, rows, tilePx } = atlasLayout(n);
      expect(cols * rows).toBeGreaterThanOrEqual(n);
      expect(cols * tilePx).toBeLessThanOrEqual(4096);
      expect(rows * tilePx).toBeLessThanOrEqual(4096);
    }
    const l512 = atlasLayout(512);
    expect(l512.cols * l512.tilePx).toBeLessThanOrEqual(2048);
    expect(l512.rows * l512.tilePx).toBeLessThanOrEqual(2048);
  });

  test('格子坐标不重叠且在图集内', () => {
    const layout = atlasLayout(60);
    const seen = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const { col, row } = atlasTile(layout, i);
      expect(col).toBeLessThan(layout.cols);
      expect(row).toBeLessThan(layout.rows);
      seen.add(`${col},${row}`);
    }
    expect(seen.size).toBe(60);
  });
});
