/**
 * Minimal GIF89a encoder with LZW compression.
 * Color quantization is a fixed 3-3-2 palette (256 colors): simple and
 * predictable, banding on gradients is expected. Good enough for demo
 * animation previews; use WebM/PNG for customer-facing quality.
 * Pure function, no DOM.
 */

export interface GifFrame {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  /** Frame delay in centiseconds (1/100 s). */
  delayCs: number;
}

function palette332(): Uint8Array {
  const pal = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    const r3 = (i >> 5) & 0x07;
    const g3 = (i >> 2) & 0x07;
    const b2 = i & 0x03;
    pal[i * 3] = (r3 << 5) | (r3 << 2) | (r3 >> 1);
    pal[i * 3 + 1] = (g3 << 5) | (g3 << 2) | (g3 >> 1);
    pal[i * 3 + 2] = (b2 << 6) | (b2 << 4) | (b2 << 2) | b2;
  }
  return pal;
}

function quantize(frame: GifFrame): Uint8Array {
  const { width, height, rgba } = frame;
  const indices = new Uint8Array(width * height);
  for (let i = 0; i < indices.length; i++) {
    const r = rgba[i * 4];
    const g = rgba[i * 4 + 1];
    const b = rgba[i * 4 + 2];
    indices[i] = ((r >> 5) << 5) | ((g >> 5) << 2) | (b >> 6);
  }
  return indices;
}

/** GIF LZW: min code size 8, clear=256, EOI=257, max 12-bit codes. */
function lzwEncode(indices: Uint8Array): Uint8Array {
  const CLEAR = 256;
  const EOI = 257;
  const out: number[] = [];
  let bitBuffer = 0;
  let bitCount = 0;
  let codeSize = 9;
  let nextCode = 258;
  let dict = new Map<number, number>();

  const emit = (code: number) => {
    bitBuffer |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      out.push(bitBuffer & 0xff);
      bitBuffer >>= 8;
      bitCount -= 8;
    }
  };
  const reset = () => {
    dict = new Map();
    nextCode = 258;
    codeSize = 9;
  };

  emit(CLEAR);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    const existing = dict.get(key);
    if (existing !== undefined) {
      prefix = existing;
      continue;
    }
    emit(prefix);
    if (nextCode < 4096) {
      dict.set(key, nextCode);
      nextCode++;
      // Decoder lags one entry behind the encoder; widen codes once the
      // next assignable code passes the current code-size capacity.
      if (nextCode > (1 << codeSize) && codeSize < 12) codeSize++;
    } else {
      emit(CLEAR);
      reset();
    }
    prefix = k;
  }
  emit(prefix);
  emit(EOI);
  if (bitCount > 0) out.push(bitBuffer & 0xff);
  return new Uint8Array(out);
}

function subBlocks(data: Uint8Array): Uint8Array {
  const chunks: number[] = [];
  for (let i = 0; i < data.length; i += 255) {
    const len = Math.min(255, data.length - i);
    chunks.push(len);
    for (let j = 0; j < len; j++) chunks.push(data[i + j]);
  }
  chunks.push(0);
  return new Uint8Array(chunks);
}

export function encodeGif(frames: GifFrame[]): Uint8Array {
  if (frames.length === 0) throw new Error('encodeGif: no frames');
  const { width, height } = frames[0];
  for (const frame of frames) {
    if (frame.width !== width || frame.height !== height) {
      throw new Error('encodeGif: all frames must share dimensions');
    }
    if (frame.rgba.length < width * height * 4) {
      throw new Error('encodeGif: rgba buffer too small');
    }
  }

  const parts: Uint8Array[] = [];
  const push = (bytes: number[] | Uint8Array) =>
    parts.push(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  const u16 = (v: number) => [v & 0xff, (v >> 8) & 0xff];

  // Header + logical screen descriptor (global palette, 256 colors).
  push([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]); // GIF89a
  push([...u16(width), ...u16(height), 0xf7, 0x00, 0x00]);
  push(palette332());

  // NETSCAPE2.0 looping extension (loop forever).
  push([0x21, 0xff, 0x0b]);
  push([...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)));
  push([0x03, 0x01, 0x00, 0x00, 0x00]);

  for (const frame of frames) {
    const delay = Math.max(0, Math.min(0xffff, Math.round(frame.delayCs)));
    // Graphic control extension.
    push([0x21, 0xf9, 0x04, 0x00, ...u16(delay), 0x00, 0x00]);
    // Image descriptor.
    push([0x2c, ...u16(0), ...u16(0), ...u16(width), ...u16(height), 0x00]);
    push([8]); // LZW minimum code size
    push(subBlocks(lzwEncode(quantize(frame))));
  }

  push([0x3b]); // trailer

  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const part of parts) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}
