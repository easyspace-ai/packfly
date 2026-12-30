import { describe, expect, test } from 'bun:test';
import { perfSettings, perfTierFor } from '../src/utils/perfTier';
import {
  CELL_SPECS,
  evaluateClearances,
  findCollidingCellIds,
  generateMatrixCells,
  getCellFootprintMm,
} from '../src/utils/packMath';
import type { CellInstance } from '../src/types/pack';

describe('性能档位', () => {
  test('自动档位按数量分级', () => {
    expect(perfTierFor(48)).toBe('full');
    expect(perfTierFor(240)).toBe('full');
    expect(perfTierFor(241)).toBe('balanced');
    expect(perfTierFor(600)).toBe('balanced');
    expect(perfTierFor(601)).toBe('fluid');
    expect(perfTierFor(1000)).toBe('fluid');
  });
  test('手动覆盖：画质强制全量、流畅强制降级', () => {
    expect(perfTierFor(1000, 'quality')).toBe('full');
    expect(perfSettings(1000, 'quality').instanced).toBe(false);
    expect(perfTierFor(100, 'fluid')).toBe('balanced');
    expect(perfSettings(100, 'fluid').instanced).toBe(true);
  });
  test('大阵列设置：实例化+支架框+阴影降级', () => {
    const s = perfSettings(1000);
    expect(s.instanced).toBe(true);
    expect(s.holder).toBe('frame');
    expect(s.shadowMapSize).toBe(1024);
    expect(s.maxPixelRatio).toBeLessThanOrEqual(1.5);
    const small = perfSettings(48);
    expect(small.instanced).toBe(false);
    expect(small.holder).toBe('full');
    expect(small.shadowMapSize).toBe(2048);
  });
});

/** O(n²) 参考实现，验证空间网格索引等价 */
function bruteColliding(cells: CellInstance[], specId: string): Set<string> {
  const spec = CELL_SPECS[specId];
  const fp = getCellFootprintMm(spec);
  const out = new Set<string>();
  for (let i = 0; i < cells.length; i++) {
    for (let j = i + 1; j < cells.length; j++) {
      const a = cells[i];
      const b = cells[j];
      if ((a.layerIndex ?? 0) !== (b.layerIndex ?? 0)) continue;
      let hit: boolean;
      if (spec.form === 'cylindrical') {
        const d = spec.diameterMm + 0.25;
        hit = (a.x - b.x) ** 2 + (a.z - b.z) ** 2 < d * d;
      } else {
        hit = Math.abs(a.x - b.x) < fp.w + 0.25 && Math.abs(a.z - b.z) < fp.d + 0.25;
      }
      if (hit) {
        out.add(a.id);
        out.add(b.id);
      }
    }
  }
  return out;
}

// 确定性伪随机，避免 flaky
function seededRandom(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

describe('空间网格碰撞索引等价性', () => {
  for (const specId of ['21700', 'eve280', 'blade600']) {
    test(`${specId} 随机阵列（含重叠/多层）与两两判定一致`, () => {
      const spec = CELL_SPECS[specId];
      const rand = seededRandom(42);
      const cells: CellInstance[] = Array.from({ length: 400 }, (_, i) => ({
        id: `c${i}`,
        x: Math.round((rand() - 0.5) * 1200),
        z: Math.round((rand() - 0.5) * 1200),
        layerIndex: i % 7 === 0 ? 1 : 0,
        seriesGroup: 1,
        polarity: 'pos_up' as const,
      }));
      const fast = findCollidingCellIds(cells, spec);
      const slow = bruteColliding(cells, specId);
      expect([...fast].sort()).toEqual([...slow].sort());
      expect(fast.size).toBeGreaterThan(0); // 确实有碰撞样本
    });
  }

  test('规则阵列无碰撞、evaluateClearances 口径不变', () => {
    const spec = CELL_SPECS['21700'];
    const cells = generateMatrixCells(25, 40, spec, spec.defaultGapMm, 'rect', 1);
    expect(cells.length).toBe(1000);
    expect(findCollidingCellIds(cells, spec).size).toBe(0);
    const report = evaluateClearances(cells, spec, {
      innerW: 624,
      innerD: 964,
      innerH: 102,
      wallT: 3,
    });
    expect(report.collidingCellIds.size).toBe(0);
    expect(report.outOfBoundsCellIds.size).toBe(0);
  });

  test('贴边临界距离判定不漏（阈值 ±0.1mm）', () => {
    const spec = CELL_SPECS['21700'];
    const mk = (id: string, x: number): CellInstance => ({
      id,
      x,
      z: 0,
      layerIndex: 0,
      seriesGroup: 1,
      polarity: 'pos_up',
    });
    // 直径 21，阈值 21.25
    expect(findCollidingCellIds([mk('a', 0), mk('b', 21.15)], spec).size).toBe(2);
    expect(findCollidingCellIds([mk('a', 0), mk('b', 21.35)], spec).size).toBe(0);
    // 跨格边界（格宽 21.25，x=21.2 与 42.3 分属相邻格）
    expect(findCollidingCellIds([mk('a', 21.2), mk('b', 42.3)], spec).size).toBe(2);
  });
});
