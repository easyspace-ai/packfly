import { describe, expect, test } from 'bun:test';
import { EXTRA_CELL_SPECS } from '../src/data/cellLibrary';
import {
  loadPriceOverrides,
  PRICE_OVERRIDES_KEY,
  sanitizePriceOverrides,
  savePriceOverrides,
} from '../src/data/prices';
import { MAX_CELLS, parsePackSnapshot } from '../src/io/schema';

const validSnapshot = () => ({
  cellModelId: '32140',
  gridPattern: 'rect',
  gapMm: 2,
  layers: 1,
  cells: [
    { id: 'c1', x: -17, z: 0, seriesGroup: 1, polarity: 'pos_up' },
    { id: 'c2', x: 17, z: 0, seriesGroup: 1, polarity: 'neg_up', layerIndex: 0 },
  ],
  enclosure: { innerW: 200, innerD: 120, innerH: 170, wallT: 1.5 },
  components: [{ id: 'k1', type: 'anderson', face: 'front', u: 0, v: 0, rotDeg: 0 }],
  cutouts: [
    { id: 'h1', label: '充电口', face: 'front', shape: 'circle', widthMm: 34, heightMm: 34, u: 40, v: 0 },
  ],
  manualLinks: [{ id: 'm1', fromCellId: 'c1', toCellId: 'c2', layer: 'top', waypoints: [{ x: 0, z: 20 }] }],
});

describe('parsePackSnapshot', () => {
  test('合法快照通过且字段完整', () => {
    const r = parsePackSnapshot(validSnapshot());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.snapshot.cellModelId).toBe('32140');
    expect(r.snapshot.cells).toHaveLength(2);
    expect(r.snapshot.enclosure.innerW).toBe(200);
    expect(r.snapshot.components?.[0].type).toBe('anderson');
    expect(r.snapshot.cutouts?.[0].shape).toBe('circle');
    expect(r.snapshot.manualLinks?.[0].waypoints).toEqual([{ x: 0, z: 20 }]);
  });

  test('扩容电芯 id（不在 CellModelId 联合内）也能过', () => {
    const r = parsePackSnapshot({ ...validSnapshot(), cellModelId: 'lfp-33140' });
    expect(r.ok).toBe(true);
  });

  test('未知字段被剥离', () => {
    const dirty = {
      ...validSnapshot(),
      evil: 'x',
      cells: [{ ...validSnapshot().cells[0], hack: 1 }],
      enclosure: { ...validSnapshot().enclosure, extra: true },
    };
    const r = parsePackSnapshot(dirty);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect('evil' in r.snapshot).toBe(false);
    expect('hack' in r.snapshot.cells[0]).toBe(false);
    expect('extra' in r.snapshot.enclosure).toBe(false);
  });

  test('非对象/缺字段拒绝', () => {
    expect(parsePackSnapshot(null).ok).toBe(false);
    expect(parsePackSnapshot('x').ok).toBe(false);
    expect(parsePackSnapshot([]).ok).toBe(false);
    const noCells: Record<string, unknown> = { ...validSnapshot() };
    delete noCells.cells;
    const r = parsePackSnapshot(noCells);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join()).toContain('cells');
  });

  test('NaN / Infinity / 字符串数值拒绝', () => {
    const nan = validSnapshot();
    nan.cells[0].x = Number.NaN;
    expect(parsePackSnapshot(nan).ok).toBe(false);
    const inf = validSnapshot();
    inf.enclosure.innerW = Number.POSITIVE_INFINITY;
    expect(parsePackSnapshot(inf).ok).toBe(false);
    const str = { ...validSnapshot(), gapMm: '2' };
    expect(parsePackSnapshot(str).ok).toBe(false);
  });

  test('电芯数量超限拒绝，恰好上限通过', () => {
    const mk = (n: number) => ({
      ...validSnapshot(),
      cells: Array.from({ length: n }, (_, i) => ({
        id: `c${i}`, x: 0, z: 0, seriesGroup: 1, polarity: 'pos_up',
      })),
    });
    expect(parsePackSnapshot(mk(MAX_CELLS)).ok).toBe(true);
    const over = parsePackSnapshot(mk(MAX_CELLS + 1));
    expect(over.ok).toBe(false);
    if (!over.ok) expect(over.errors.join()).toContain(String(MAX_CELLS));
  });

  test('非法枚举与越界数值拒绝', () => {
    const badPolarity = validSnapshot();
    (badPolarity.cells[0] as Record<string, unknown>).polarity = 'sideways';
    expect(parsePackSnapshot(badPolarity).ok).toBe(false);

    const badGroup = validSnapshot();
    badGroup.cells[0].seriesGroup = 0;
    expect(parsePackSnapshot(badGroup).ok).toBe(false);

    const badEnc = validSnapshot();
    badEnc.enclosure.innerH = -10;
    expect(parsePackSnapshot(badEnc).ok).toBe(false);

    const badComp = validSnapshot();
    (badComp.components[0] as Record<string, unknown>).type = 'laser';
    expect(parsePackSnapshot(badComp).ok).toBe(false);

    const badLink = validSnapshot();
    (badLink.manualLinks[0] as Record<string, unknown>).layer = 'middle';
    expect(parsePackSnapshot(badLink).ok).toBe(false);
  });

  test('空 cells 拒绝', () => {
    expect(parsePackSnapshot({ ...validSnapshot(), cells: [] }).ok).toBe(false);
  });
});

describe('EXTRA_CELL_SPECS', () => {
  test('至少 12 款且 id 唯一、不与内置 6 款冲突', () => {
    expect(EXTRA_CELL_SPECS.length).toBeGreaterThanOrEqual(12);
    const ids = EXTRA_CELL_SPECS.map((s) => s.id as string);
    expect(new Set(ids).size).toBe(ids.length);
    for (const builtin of ['32140', '21700', '18650', 'eve280', 'blade600', 'pouch50']) {
      expect(ids).not.toContain(builtin);
    }
  });

  test('每款字段完整且数值合理', () => {
    for (const s of EXTRA_CELL_SPECS) {
      expect(s.name.length).toBeGreaterThan(0);
      expect(s.shortName.length).toBeGreaterThan(0);
      expect(['cylindrical', 'prismatic', 'pouch', 'blade']).toContain(s.form);
      expect(s.diameterMm).toBeGreaterThan(0);
      expect(s.heightMm).toBeGreaterThan(0);
      expect(s.nominalVoltage).toBeGreaterThan(2);
      expect(s.nominalVoltage).toBeLessThan(5);
      expect(s.capacityAh).toBeGreaterThan(0);
      expect(s.weightG).toBeGreaterThan(0);
      expect(s.internalResistanceMohm).toBeGreaterThan(0);
      expect(s.defaultGapMm).toBeGreaterThan(0);
      expect(s.oemSleeveColor).toMatch(/^#[0-9a-f]{6}$/i);
      expect(s.oemSleeveLabel.length).toBeGreaterThan(0);
      expect(s.unitPriceCny).toBeGreaterThan(0);
      if (s.form !== 'cylindrical') {
        expect(s.widthMm).toBeGreaterThan(0);
        expect(s.depthMm).toBeGreaterThan(0);
      }
    }
  });
});

describe('prices', () => {
  test('sanitize 剥离非法值', () => {
    const out = sanitizePriceOverrides({
      cellUnitPriceCny: 30,
      laborPerWeldCny: -1,
      bmsBaseCny: Number.NaN,
      holderUnitCny: 'x',
      busbarPricePerKg: { copper: 78, nickel: 'bad', aluminum: 32 },
      evil: 1,
    });
    expect(out).toEqual({ cellUnitPriceCny: 30, busbarPricePerKg: { copper: 78 } });
    expect(sanitizePriceOverrides(null)).toEqual({});
    expect(sanitizePriceOverrides('x')).toEqual({});
  });

  test('localStorage 往返（无 localStorage 时守卫跳过）', () => {
    const store = new Map<string, string>();
    const mock = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    };
    const g = globalThis as Record<string, unknown>;
    const had = 'localStorage' in g;
    const prev = g.localStorage;
    g.localStorage = mock;
    try {
      expect(loadPriceOverrides()).toEqual({});
      savePriceOverrides({ cellUnitPriceCny: 26.5, busbarPricePerKg: { nickel: 165 } });
      expect(store.has(PRICE_OVERRIDES_KEY)).toBe(true);
      expect(loadPriceOverrides()).toEqual({
        cellUnitPriceCny: 26.5,
        busbarPricePerKg: { nickel: 165 },
      });
      store.set(PRICE_OVERRIDES_KEY, '{坏JSON');
      expect(loadPriceOverrides()).toEqual({});
    } finally {
      if (had) g.localStorage = prev;
      else delete g.localStorage;
    }
    // 无 localStorage 环境：不抛错
    if (typeof localStorage === 'undefined') {
      expect(loadPriceOverrides()).toEqual({});
      expect(() => savePriceOverrides({ bmsBaseCny: 100 })).not.toThrow();
    }
  });
});
