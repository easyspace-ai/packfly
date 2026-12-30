/**
 * 电芯编号贴纸的纯逻辑：编号覆盖口径与纹理图集布局。
 *
 * 编号语义与既有实现一致：编号 = 电芯在 cells 数组中的序号（idx + 1），
 * 只在最上层电芯顶面显示（下层被上层遮挡，贴了也看不见）。
 * 单层阵列时每支电芯都有编号。
 */

export interface NumberStickerEntry {
  /** 显示编号（1 起） */
  num: number;
  xMm: number;
  zMm: number;
  /** true = 正极朝上（红环），false = 负极朝上（蓝环） */
  isPosUp: boolean;
}

interface CellLike {
  x: number;
  z: number;
  polarity: string;
  layerIndex?: number;
}

/** 顶层电芯的编号条目；编号保持全局序号，不因分层重新计数。 */
export function numberStickerEntries(cells: CellLike[]): NumberStickerEntry[] {
  if (cells.length === 0) return [];
  const maxLayer = cells.reduce((m, c) => Math.max(m, c.layerIndex ?? 0), 0);
  const entries: NumberStickerEntry[] = [];
  cells.forEach((cell, idx) => {
    if ((cell.layerIndex ?? 0) !== maxLayer) return;
    entries.push({
      num: idx + 1,
      xMm: cell.x,
      zMm: cell.z,
      isPosUp: cell.polarity === 'pos_up',
    });
  });
  return entries;
}

export interface AtlasLayout {
  cols: number;
  rows: number;
  tilePx: number;
}

/**
 * 图集布局：count 个编号排成近方形网格。
 * tile 固定 128px，几百支也只是一张 ≤2048px 的纹理。
 */
export function atlasLayout(count: number): AtlasLayout {
  const n = Math.max(1, count);
  const cols = Math.min(32, Math.ceil(Math.sqrt(n)));
  const rows = Math.ceil(n / cols);
  // 图集边长封顶 2048px：编号越多 tile 越小，3 位数在 64px tile 仍可读
  const tilePx = Math.min(128, Math.floor(2048 / Math.max(cols, rows)));
  return { cols, rows, tilePx };
}

/** 第 i 个编号在图集中的格子坐标（列, 行），行从上往下。 */
export function atlasTile(layout: AtlasLayout, i: number): { col: number; row: number } {
  return { col: i % layout.cols, row: Math.floor(i / layout.cols) };
}
