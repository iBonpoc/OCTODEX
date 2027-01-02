/**
 * The points of a PNG, for the phone's app (#5634): it has no canvas to read a picture's pixels from, but it can save one as PNG — and that file is read here.
 * Pure: bytes in, RGBA out, a few milliseconds at a time; the packed part is opened by `fflate`. Only what a phone writes: 8 or 16 bits a channel (16 — a photo of
 * wide colours on an iPhone; the finer half is left out), grey or colour, with or without the transparent part, never interlaced. Anything else, a file cut short
 * throws: the caller's answer is then «no bar». Its check sums are not looked at: the app wrote the file a moment ago.
 */
import { Unzlib } from "fflate/browser"; // the phone's own file of it, in the tests too

/** bytes of the packed part opened between two pauses */
const PACK = 16384;
/** rows between two pauses */
const PAUSE = 4;
const SIGN = [137, 80, 78, 71, 13, 10, 26, 10];
/** a PNG's kind of colour → how many numbers a point has */
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 };

export interface Pixels { w: number; h: number; /** RGBA */ data: Uint8ClampedArray }

/** every `next()` is a few milliseconds of work */
export function* pngPixels(f: Uint8Array): Generator<void, Pixels> {
  if (SIGN.some((b, i) => f[i] !== b)) throw new Error("not a PNG");
  const u32 = (i: number) => ((f[i]! << 24) | (f[i + 1]! << 16) | (f[i + 2]! << 8) | f[i + 3]!) >>> 0;
  const kindAt = (i: number) => String.fromCharCode(f[i]!, f[i + 1]!, f[i + 2]!, f[i + 3]!);
  if (f.length < 33 || kindAt(12) !== "IHDR") throw new Error("no PNG header");
  const w = u32(16), h = u32(20), bits = f[24]!, ch = CHANNELS[f[25]!];
  if (!w || !h || !ch || (bits !== 8 && bits !== 16) || f[28] !== 0) throw new Error("a PNG of another kind");
  const packed: Uint8Array[] = [];
  for (let p = 33; p + 12 <= f.length; ) {
    const n = u32(p), kind = kindAt(p + 4);
    if (kind === "IDAT") for (let i = 0; i < n; i += PACK) packed.push(f.subarray(p + 8 + i, p + 8 + Math.min(n, i + PACK)));
    if (kind === "IEND") break;
    p += 12 + n;
  }

  const wide = bits >> 3, bpp = ch * wide, row = w * bpp, raw = new Uint8Array((row + 1) * h);
  let got = 0;
  const open = new Unzlib((part) => { raw.set(part, got); got += part.length; }); // more than the picture needs — `set` throws
  for (let i = 0; i < packed.length; i++) { open.push(packed[i]!, i === packed.length - 1); yield; }
  if (got !== raw.length) throw new Error("a PNG cut short");

  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  const grey = ch < 3, g = grey ? 0 : wide, b = grey ? 0 : wide * 2;
  for (let y = 0, o = 0; y < h; y++) {
    const s = y * (row + 1) + 1, e = s + row, up = row + 1, how = raw[s - 1]!;
    // each byte is written as its difference from the one before it, the one above, or both (PNG, §9)
    if (how === 1) for (let i = s + bpp; i < e; i++) raw[i] = raw[i]! + raw[i - bpp]!;
    else if (how === 2) { if (y) for (let i = s; i < e; i++) raw[i] = raw[i]! + raw[i - up]!; }
    else if (how === 3) for (let i = s; i < e; i++) raw[i] = raw[i]! + (((i - bpp >= s ? raw[i - bpp]! : 0) + (y ? raw[i - up]! : 0)) >> 1);
    else if (how === 4) for (let i = s; i < e; i++) {
      const in1 = i - bpp >= s, l = in1 ? raw[i - bpp]! : 0, t = y ? raw[i - up]! : 0, c = in1 && y ? raw[i - up - bpp]! : 0;
      const dl = Math.abs(t - c), dt = Math.abs(l - c), dc = Math.abs(l + t - c - c);
      raw[i] = raw[i]! + (dl <= dt && dl <= dc ? l : dt <= dc ? t : c);
    }
    else if (how !== 0) throw new Error("a broken PNG");
    for (let i = s; i < e; i += bpp, o += 4) { data[o] = raw[i]!; data[o + 1] = raw[i + g]!; data[o + 2] = raw[i + b]!; }
    if (y % PAUSE === 0) yield;
  }
  return { w, h, data };
}
