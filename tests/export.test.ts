// @ts-expect-error bun:test types are not installed in this repo yet
import { describe, expect, test } from 'bun:test';
import { crc32, makeZip } from '../src/export/zipStore';
import { boxStl, cylinderStl } from '../src/export/stl';
import { buildUnfoldDxf, irregularUnfoldLayout, isConvexOutline, unfoldMode } from '../src/export/unfoldDxf';
import { buildStepFaceted } from '../src/export/stepFaceted';
import { decodeShare, encodeShare } from '../src/export/shareCodec';
import { encodeGif } from '../src/export/gif';
import type { PackSnapshot } from '../src/types/pack';

describe('zipStore', () => {
  test('crc32 matches known check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  test('makeZip writes local header, central directory and EOCD', () => {
    const zip = makeZip([
      { name: 'a.txt', data: 'hello' },
      { name: '零件.stl', data: new Uint8Array([1, 2, 3]) },
    ]);
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    expect(view.getUint32(0, true)).toBe(0x04034b50); // local header
    // EOCD is the last 22 bytes, entry count = 2
    expect(view.getUint32(zip.length - 22, true)).toBe(0x06054b50);
    expect(view.getUint16(zip.length - 22 + 10, true)).toBe(2);
    const text = new TextDecoder().decode(zip);
    expect(text).toContain('a.txt');
    expect(text).toContain('hello');
  });
});

describe('stl', () => {
  test('box has 12 facets and solid wrapper', () => {
    const stl = boxStl('enclosure', 0, 50, 0, 400, 100, 200);
    expect(stl.startsWith('solid enclosure')).toBe(true);
    expect(stl.trimEnd().endsWith('endsolid enclosure')).toBe(true);
    expect(stl.match(/facet normal/g)?.length).toBe(12);
    expect(stl).toContain('facet normal 0.000000 1.000000 0.000000'); // top face +Y
  });

  test('cylinder facet count is 4*seg', () => {
    const stl = cylinderStl('cell', 0, 0, 0, 9, 65, 8);
    expect(stl.match(/facet normal/g)?.length).toBe(32);
  });
});

describe('unfoldDxf', () => {
  const dxf = buildUnfoldDxf(
    { innerW: 400, innerD: 200, innerH: 150, wallT: 2 },
    [
      { id: 'c1', label: 'screen', face: 'front', shape: 'round-rect', widthMm: 86, heightMm: 54, u: 0, v: 0 },
      { id: 'c2', label: 'port', face: 'right', shape: 'circle', widthMm: 34, heightMm: 34, u: 10, v: -20 },
      { id: 'c3', label: 'vent', face: 'top', shape: 'polygon', widthMm: 48, heightMm: 38, u: 0, v: 0, points: [{ x: -24, y: -19 }, { x: 24, y: -19 }, { x: 0, y: 19 }] },
    ],
    { bendRadiusMm: 3, kFactor: 0.44 },
  );

  test('contains all four layers and face labels', () => {
    for (const layer of ['OUTLINE', 'BEND', 'CUT', 'TEXT']) {
      expect(dxf).toContain(layer);
    }
    for (const face of ['BOTTOM', 'FRONT', 'BACK', 'LEFT', 'RIGHT', 'TOP']) {
      expect(dxf).toContain(face);
    }
  });

  test('has 5 bend lines and cutout contours incl. a circle', () => {
    expect(dxf.match(/LINE\n8\nBEND\n/g)?.length).toBe(5);
    expect(dxf).toContain('CIRCLE');
    expect(dxf.match(/\n8\nCUT\n/g)?.length).toBe(3);
    expect(dxf.trimEnd().endsWith('EOF')).toBe(true);
  });
});


describe('irregular unfoldDxf', () => {
  // L shape: 400x200 inner, upper-right notch (same shape as the L preset).
  const outline = [
    { x: -200, z: -100 },
    { x: 200, z: -100 },
    { x: 200, z: 0 },
    { x: 0, z: 0 },
    { x: 0, z: 100 },
    { x: -200, z: 100 },
  ];
  const dims = { innerW: 400, innerD: 200, innerH: 150, wallT: 2 };

  test('layout: outer perimeter, segment lengths sum, reflex vertex is 270', () => {
    const layout = irregularUnfoldLayout(outline, 2);
    expect(layout.segments.length).toBe(6);
    expect(layout.perimeterMm).toBeCloseTo(1216, 6);
    const sum = layout.segments.reduce((a, seg) => a + seg.lengthMm, 0);
    expect(sum).toBeCloseTo(layout.perimeterMm, 9);
    expect(layout.segments[0].lengthMm).toBeCloseTo(404, 6); // bottom edge + 2*wall
    const angles = layout.segments.map((seg) => Math.round(seg.endInteriorAngleDeg));
    expect(angles).toEqual([90, 90, 270, 90, 90, 90]);
    expect(layout.bbox.width).toBeCloseTo(404, 6);
    expect(layout.bbox.depth).toBeCloseTo(204, 6);
  });

  test('dxf: sidewall strip with per-vertex bends, plates, seam, labels', () => {
    const dxf = buildUnfoldDxf(dims, [], { outline });
    for (const label of ['SIDEWALL', 'BOTTOM', 'TOP', 'SEAM V1', 'IRREGULAR UNFOLD']) {
      expect(dxf).toContain(label);
    }
    expect(dxf.match(/LINE\n8\nBEND\n/g)?.length).toBe(5); // 6 vertices, seam not bent
    expect(dxf).toContain('V4 270'); // reflex bend labelled with its interior angle
    expect(dxf).toContain('S1 404.000');
    expect(dxf.trimEnd().endsWith('EOF')).toBe(true);
  });

  test('side cutouts map to a facing segment or warn, never silently drop', () => {
    const mapped = buildUnfoldDxf(
      dims,
      [{ id: 'a', label: 'port', face: 'front', shape: 'circle', widthMm: 30, heightMm: 30, u: -100, v: 0 }],
      { outline },
    );
    expect(mapped).toContain('CIRCLE');
    expect(mapped).not.toContain('NOT MAPPED');
    // u=+100 on the front face is over the L notch: no segment faces it there.
    const unmapped = buildUnfoldDxf(
      dims,
      [{ id: 'b', label: 'port', face: 'front', shape: 'circle', widthMm: 30, heightMm: 30, u: 100, v: 0 }],
      { outline },
    );
    expect(unmapped).toContain('WARNING SIDE CUTOUTS NOT MAPPED: 1');
    expect(unmapped).not.toContain('CIRCLE');
  });

  test('invalid outline falls back to rectangle with a do-not-cut warning', () => {
    const dxf = buildUnfoldDxf(dims, [], {
      outline: [
        { x: -200, z: -100 },
        { x: 200, z: 100 },
        { x: 200, z: -100 },
        { x: -200, z: 100 },
      ],
    });
    expect(dxf).toContain('WARNING OUTLINE INVALID');
    expect(dxf).toContain('FRONT');
  });
});

describe('stepFaceted', () => {
  const step = buildStepFaceted([
    { name: 'enclosure', boxes: [{ cx: 0, cy: 75, cz: 0, w: 404, h: 154, d: 204 }] },
    { name: 'bms', boxes: [{ cx: 0, cy: 160, cz: 0, w: 120, h: 8, d: 80 }, { cx: 0, cy: 170, cz: 0, w: 60, h: 4, d: 40 }] },
  ]);

  test('header declares faceted, not B-rep', () => {
    expect(step).toContain('ISO-10303-21;');
    expect(step).toContain('NOT a true B-rep');
    expect(step).toContain('AUTOMOTIVE_DESIGN');
  });

  test('one solid brep per box, 6 faces each', () => {
    expect(step.match(/MANIFOLD_SOLID_BREP/g)?.length).toBe(3);
    expect(step.match(/CLOSED_SHELL/g)?.length).toBe(3);
    expect(step.match(/ADVANCED_FACE/g)?.length).toBe(18);
    expect(step.match(/=PLANE\(/g)?.length).toBe(18);
    expect(step).toContain('SI_UNIT(.MILLI.,.METRE.)');
  });
});

describe('shareCodec', () => {
  test('round-trips a snapshot including Chinese text', () => {
    const snapshot = {
      cellModelId: 'cyl-21700',
      gridPattern: 'rect',
      gapMm: 2,
      cells: [],
      enclosure: { innerW: 400, innerD: 200, innerH: 150, wallT: 2 },
      logoText: '排芯 OpenPack 演示包',
    } as unknown as PackSnapshot;
    const encoded = encodeShare(snapshot);
    expect(encoded.startsWith('v1.')).toBe(true);
    expect(encoded).not.toContain('+');
    expect(encoded).not.toContain('/');
    expect(decodeShare(encoded)).toEqual(snapshot);
  });

  test('rejects unknown version', () => {
    expect(() => decodeShare('v9.abc')).toThrow();
  });
});

describe('gif', () => {
  function frame(width: number, height: number, seed: number, delayCs: number) {
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        rgba[i] = (x * 4 + seed) % 256;
        rgba[i + 1] = (y * 4) % 256;
        rgba[i + 2] = ((x + y) * 2) % 256;
        rgba[i + 3] = 255;
      }
    }
    return { width, height, rgba, delayCs };
  }

  test('encodes header, loop extension, frames and trailer', () => {
    const gif = encodeGif([frame(64, 64, 0, 10), frame(64, 64, 40, 10), frame(64, 64, 80, 20)]);
    expect(new TextDecoder().decode(gif.slice(0, 6))).toBe('GIF89a');
    expect(gif[gif.length - 1]).toBe(0x3b);
    const text = new TextDecoder('latin1').decode(gif);
    expect(text).toContain('NETSCAPE2.0');
    // One graphic control extension per frame.
    let gce = 0;
    for (let i = 0; i + 2 < gif.length; i++) {
      if (gif[i] === 0x21 && gif[i + 1] === 0xf9 && gif[i + 2] === 0x04) gce++;
    }
    expect(gce).toBe(3);
  });

  test('rejects empty and mismatched frames', () => {
    expect(() => encodeGif([])).toThrow();
    expect(() => encodeGif([frame(8, 8, 0, 10), frame(16, 8, 0, 10)])).toThrow();
  });
});

describe('one-piece net unfold', () => {
  const dims = { innerW: 400, innerD: 200, innerH: 150, wallT: 2 };
  const chamfer = [
    { x: -164, z: -100 }, { x: 164, z: -100 }, { x: 200, z: -64 }, { x: 200, z: 64 },
    { x: 164, z: 100 }, { x: -164, z: 100 }, { x: -200, z: 64 }, { x: -200, z: -64 },
  ];
  const lShape = [
    { x: -200, z: -100 }, { x: 200, z: -100 }, { x: 200, z: 0 },
    { x: 0, z: 0 }, { x: 0, z: 100 }, { x: -200, z: 100 },
  ];

  test('convexity and mode selection', () => {
    expect(isConvexOutline(chamfer)).toBe(true);
    expect(isConvexOutline(lShape)).toBe(false);
    expect(unfoldMode(chamfer)).toBe('one-piece');
    expect(unfoldMode(lShape)).toBe('two-piece');
    expect(unfoldMode(undefined)).toBe('rect-cross');
  });

  test('convex outline exports one-piece net: bend per edge, lid separate', () => {
    const dxf = buildUnfoldDxf(dims, [], { outline: chamfer });
    expect(dxf).toContain('ONE-PIECE NET UNFOLD');
    expect(dxf).toContain('BOTTOM');
    expect(dxf).toContain('TOP');
    expect(dxf).not.toContain('SIDEWALL');
    expect(dxf.match(/LINE\n8\nBEND\n/g)?.length).toBe(8);
  });

  test('concave outline still exports two-piece', () => {
    const dxf = buildUnfoldDxf(dims, [], { outline: lShape });
    expect(dxf).toContain('2-PIECE REFERENCE');
    expect(dxf).not.toContain('ONE-PIECE');
  });

  test('side cutout maps onto flap', () => {
    const dxf = buildUnfoldDxf(
      dims,
      [{ id: 'a', label: 'port', face: 'front', shape: 'circle', widthMm: 30, heightMm: 30, u: 0, v: 0 }],
      { outline: chamfer },
    );
    expect(dxf).toContain('CIRCLE');
    expect(dxf).not.toContain('NOT MAPPED');
  });
});
