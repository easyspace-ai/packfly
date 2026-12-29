// @ts-expect-error bun:test types are not installed in this repo yet
import { describe, expect, test } from 'bun:test';
import { buildSamplingPins, buildSamplingSvg } from '../src/export/sampling';
import { buildBusbarFlatDxf } from '../src/export/busbarFlatDxf';
import { buildHolderDxf } from '../src/export/holderDxf';
import { CELL_SPECS, computeBusbarSegments } from '../src/utils/packMath';
import type { CellInstance, EnclosureDims } from '../src/types/pack';

const spec = CELL_SPECS['32140'];
const enclosure: EnclosureDims = { innerW: 466, innerD: 194, innerH: 172, wallT: 1.5 };

/** 4S2P grid, 34mm pitch */
function makeCells(): CellInstance[] {
  const cells: CellInstance[] = [];
  for (let s = 1; s <= 4; s++) {
    for (let p = 0; p < 2; p++) {
      cells.push({
        id: `c${s}_${p}`,
        x: (s - 2.5) * 68,
        z: (p - 0.5) * 34,
        seriesGroup: s,
        polarity: s % 2 === 1 ? 'pos_up' : 'neg_up',
      });
    }
  }
  return cells;
}

describe('sampling', () => {
  test('pins B0..B4 with cumulative nominal voltage', () => {
    const pins = buildSamplingPins(makeCells(), spec);
    expect(pins.length).toBe(5);
    expect(pins[0]).toMatchObject({ pin: 'B0', seriesGroup: 0, expectedVoltage: 0 });
    expect(pins[1].expectedVoltage).toBeCloseTo(3.2);
    expect(pins[4]).toMatchObject({ pin: 'B4', seriesGroup: 4 });
    expect(pins[4].expectedVoltage).toBeCloseTo(12.8);
    expect(pins[2].cellIds).toEqual(['c2_0', 'c2_1']);
  });

  test('empty cells -> no pins', () => {
    expect(buildSamplingPins([], spec)).toEqual([]);
  });

  test('svg contains B0 marker, voltage table and Chinese labels', () => {
    const svg = buildSamplingSvg(makeCells(), spec, enclosure);
    expect(svg).toContain('<svg');
    expect(svg).toContain('B0');
    expect(svg).toContain('B4');
    expect(svg).toContain('12.80 V');
    expect(svg).toContain('采样线期望电压表');
    expect(svg).toContain('总负');
  });
});

describe('busbarFlatDxf', () => {
  test('layers, one strip per segment, weld circles', () => {
    const cells = makeCells();
    const segments = computeBusbarSegments(cells, spec);
    const dxf = buildBusbarFlatDxf(segments, spec, 1.5, '紫铜排');
    for (const layer of ['CUT', 'WELD', 'TEXT']) expect(dxf).toContain(layer);
    const cutCount = dxf.split('\n').filter((l, i, a) => l === 'LWPOLYLINE' && a[i + 2] === 'CUT').length;
    expect(cutCount).toBe(segments.length);
    expect(dxf).toContain('CIRCLE');
    expect(dxf).toContain('紫铜排');
    expect(dxf).toContain('EOF');
  });
});

describe('holderDxf', () => {
  test('hole count equals cell count (cylindrical)', () => {
    const cells = makeCells();
    const dxf = buildHolderDxf(cells, spec, enclosure, { wallMm: 1.2, heightMm: 12, material: 'pc-abs' });
    for (const layer of ['CUT', 'HOLE', 'TEXT']) expect(dxf).toContain(layer);
    const holeCount = dxf.split('\n').filter((l, i, a) => l === 'CIRCLE' && a[i + 2] === 'HOLE').length;
    expect(holeCount).toBe(cells.length);
    expect(dxf).toContain(`holes ${cells.length}`);
  });

  test('prismatic cells get rectangular holes', () => {
    const eve = CELL_SPECS['eve280'];
    const cells = makeCells().slice(0, 2);
    const dxf = buildHolderDxf(cells, eve, enclosure);
    const holePolys = dxf.split('\n').filter((l, i, a) => l === 'LWPOLYLINE' && a[i + 2] === 'HOLE').length;
    expect(holePolys).toBe(2);
  });
});
