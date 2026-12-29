/**
 * Share-link codec: PackSnapshot JSON -> "v1.<base64url(utf8(json))>".
 * Hand-rolled UTF-8 + base64url so it runs anywhere (no btoa/TextEncoder
 * dependency). No compression: links get long for large packs; callers
 * should strip cost/price fields before sharing with customers.
 */
import type { PackSnapshot } from '../types/pack';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const PREFIX = 'v1.';

function utf8Encode(s: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < s.length; i++) {
    let cp = s.codePointAt(i) as number;
    if (cp > 0xffff) i++; // skip low surrogate
    if (cp < 0x80) {
      bytes.push(cp);
    } else if (cp < 0x800) {
      bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp < 0x10000) {
      bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f),
      );
    }
  }
  return new Uint8Array(bytes);
}

function utf8Decode(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    let cp: number;
    let len: number;
    if (b < 0x80) {
      cp = b;
      len = 1;
    } else if ((b & 0xe0) === 0xc0) {
      cp = b & 0x1f;
      len = 2;
    } else if ((b & 0xf0) === 0xe0) {
      cp = b & 0x0f;
      len = 3;
    } else if ((b & 0xf8) === 0xf0) {
      cp = b & 0x07;
      len = 4;
    } else {
      throw new Error('invalid UTF-8 in share payload');
    }
    if (i + len > bytes.length) throw new Error('truncated UTF-8 in share payload');
    for (let j = 1; j < len; j++) {
      const cb = bytes[i + j];
      if ((cb & 0xc0) !== 0x80) throw new Error('invalid UTF-8 in share payload');
      cp = (cp << 6) | (cb & 0x3f);
    }
    out += String.fromCodePoint(cp);
    i += len;
  }
  return out;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += ALPHABET[b0 >> 2];
    out += ALPHABET[((b0 & 0x03) << 4) | (b1 >> 4)];
    if (i + 1 < bytes.length) out += ALPHABET[((b1 & 0x0f) << 2) | (b2 >> 6)];
    if (i + 2 < bytes.length) out += ALPHABET[b2 & 0x3f];
  }
  return out;
}

function base64UrlDecode(s: string): Uint8Array {
  const lookup = new Map<string, number>();
  for (let i = 0; i < ALPHABET.length; i++) lookup.set(ALPHABET[i], i);
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const ch of s) {
    const value = lookup.get(ch);
    if (value === undefined) throw new Error(`invalid base64url character: ${ch}`);
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  return new Uint8Array(bytes);
}

export function encodeShare(snapshot: PackSnapshot): string {
  return PREFIX + base64UrlEncode(utf8Encode(JSON.stringify(snapshot)));
}

/**
 * Decode a share payload. Returns unknown on purpose: the caller must run
 * the result through the same schema validation as imported JSON before
 * trusting it as a PackSnapshot.
 */
export function decodeShare(s: string): unknown {
  const trimmed = s.trim();
  if (!trimmed.startsWith(PREFIX)) {
    throw new Error(`unsupported share payload version (expected ${PREFIX}...)`);
  }
  const json = utf8Decode(base64UrlDecode(trimmed.slice(PREFIX.length)));
  return JSON.parse(json) as unknown;
}
