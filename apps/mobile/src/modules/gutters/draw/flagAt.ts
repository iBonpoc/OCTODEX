/**
 * Where the flag of a downspout in the hand stands (#5546, the founder 30.12: «непонятно, на каком расстоянии он находится… флажком, чтобы было понятно, куда он
 * перетянется. Типа как тонкой линией, на палочке»). The mark stays its own size on the gutter — right where it will stand; from it a thin stick goes up past
 * the finger, the flag with the words flies at its top. No room above — the flag stands at the top beside the finger; no room there either — below. Pure: px of
 * the screen, no turn of the canvas in it — the flag is always level.
 */
export type Pt = readonly [number, number];
export interface FlagBox { l: number; t: number; r: number; b: number }
export interface FlagPlace { left: number; top: number; /** the stick: from the edge of the mark (its ring) to the flag */ from: Pt; to: Pt; way: "up" | "side" | "down" }

export const meets = (a: FlagBox, b: FlagBox) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;

/** `free` — the canvas less what lies over it; `not` — a thing standing inside it (the compass); `pole` — from the mark to the flag, `side` — past the finger sideways, `mark` — half of the mark with its ring */
export function flagAt(at: Pt, flag: { w: number; h: number }, free: FlagBox, pole: number, side: number, mark: number, not?: FlagBox | null): FlagPlace {
  const p = place(at, flag, free, pole, side, not), way = Math.hypot(p.to[0] - at[0], p.to[1] - at[1]) || 1, k = Math.min(1, mark / way);
  return { ...p, from: [at[0] + (p.to[0] - at[0]) * k, at[1] + (p.to[1] - at[1]) * k] };
}

function place(at: Pt, flag: { w: number; h: number }, free: FlagBox, pole: number, side: number, not?: FlagBox | null): Omit<FlagPlace, "from"> {
  const [x, y] = at, fits = (left: number, top: number) => {
    const b = { l: left, t: top, r: left + flag.w, b: top + flag.h };
    return b.l >= free.l && b.r <= free.r && b.t >= free.t && b.b <= free.b && !(not && meets(b, not));
  };
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(Math.max(lo, hi), v));
  // up: the stick is the flag's own edge; it flies to the right, by the right edge of the screen — to the left
  const up = y - pole - flag.h;
  for (const left of [x, x - flag.w]) if (fits(left, up)) return { left, top: up, to: [x, up], way: "up" };
  // (narrow free space: the stick meets the flag somewhere along its foot)
  const mid = clamp(x - flag.w / 2, free.l, free.r - flag.w);
  if (fits(mid, up)) return { left: mid, top: up, to: [clamp(x, mid, mid + flag.w), up + flag.h], way: "up" };
  // beside the finger, the roomier side first
  const right = x + side, left = x - side - flag.w, top = clamp(y - pole - flag.h, free.t, free.b - flag.h);
  for (const l of free.r - x >= x - free.l ? [right, left] : [left, right]) if (fits(l, top)) return { left: l, top, to: [l === right ? l : l + flag.w, top + flag.h / 2], way: "side" };
  const low = clamp(y + pole, free.t, free.b - flag.h);
  return { left: mid, top: low, to: [clamp(x, mid, mid + flag.w), low], way: "down" };
}

/** how far it stands from both ends of its gutter, whole inches that make the gutter's own length, in the order they are on the screen: the left (or the upper) first */
export function flagWay(a: Pt, b: Pt, atIn: number, lengthIn: number): { arrows: readonly [string, string]; near: readonly [number, number] } {
  const dx = b[0] - a[0], dy = b[1] - a[1], level = Math.abs(dx) >= Math.abs(dy), turned = level ? dx < 0 : dy < 0;
  const one = Math.min(Math.round(lengthIn), Math.max(0, Math.round(atIn))), two = Math.max(0, lengthIn - one);
  return { arrows: level ? ["←", "→"] : ["↑", "↓"], near: turned ? [two, one] : [one, two] };
}
