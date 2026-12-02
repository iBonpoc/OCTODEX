/**
 * The arc colour picker's math (sample S20 «Arc carousel», founder 29.11 #3218 and 02.12 #3479: «вначале надо сделать дугу»; DS §9б.6а).
 * Pure functions, no React — so the rules a phone's finger depends on are unit-tested (CLAUDE.md rule 27а): the bounds, the card
 * under the finger, no jump on release, no reset when the palette re-renders. The view (`arcColorPicker.tsx`) only calls these.
 *
 * Model: `pos` is a float index — 0 is the first card in the centre, 1 the second, … The card `i` sits at `r = i − pos` steps from the
 * centre; each step turns it `stepDeg` round a circle of `radius` below the row. A drag of `dx` points moves `pos` by `−dx / spacing`,
 * where `spacing` is the arc length of one step — so the centre card moves exactly with the finger.
 */

export interface ArcGeometry {
  /** radius of the circle the cards ride on, pt */
  radius: number;
  /** turn between two neighbouring cards, degrees */
  stepDeg: number;
}

const RAD = Math.PI / 180;

/** arc length of one step: a drag of this many points moves one card */
export function arcSpacing(g: ArcGeometry): number {
  return g.radius * g.stepDeg * RAD;
}

export function clampIndex(i: number, n: number): number {
  if (n <= 0) return 0;
  return Math.min(n - 1, Math.max(0, Math.round(i)));
}

/** past the ends the row gives way by a third of the drag, never more than one step (an iOS-like rubber band) */
export const RUBBER = 1 / 3;

/** where `pos` is while the finger drags `dx` points from the `start` position */
export function dragPos(start: number, dx: number, spacing: number, n: number): number {
  if (n <= 1 || spacing <= 0) return 0;
  const raw = start - dx / spacing;
  const max = n - 1;
  if (raw < 0) return -Math.min(1, -raw * RUBBER);
  if (raw > max) return max + Math.min(1, (raw - max) * RUBBER);
  return raw;
}

/** a flick carries at most 3 cards; a long palette (13+, the size where lists get a search) — 8, as a wheel carries far */
export function flickCards(n: number): number {
  return n >= 13 ? 8 : 3;
}

/** how far a flick carries: velocity (pt/s) × this many seconds, then rounded to a card */
export const FLICK_S = 0.18;

/**
 * The card the row settles on after release. Reduced motion — no inertia: the nearest card. Otherwise the flick carries
 * `velocity × FLICK_S`, at most `maxCards` cards, and never back past where the finger left it (no jump the wrong way).
 */
export function snapIndex(pos: number, velocityX: number, spacing: number, n: number, o: { reduceMotion?: boolean; maxCards?: number } = {}): number {
  if (n <= 1) return 0;
  if (o.reduceMotion || spacing <= 0) return clampIndex(pos, n);
  const carry = (-velocityX * FLICK_S) / spacing;
  const max = o.maxCards ?? flickCards(n);
  const limited = Math.max(-max, Math.min(max, carry));
  const target = Math.round(pos + limited);
  // a slow drag that ends between two cards keeps the direction of travel: never settles behind the finger
  if (carry > 0 && target < Math.floor(pos)) return clampIndex(Math.floor(pos), n);
  if (carry < 0 && target > Math.ceil(pos)) return clampIndex(Math.ceil(pos), n);
  return clampIndex(target, n);
}

export interface CardPose {
  /** offset from the centre slot, pt */
  x: number;
  y: number;
  rotateDeg: number;
  scale: number;
  opacity: number;
}

/** cards fade out between this step and the next; a phone shows ±1, a wide screen ±2 (how many fit — `stepsThatFit`) */
export const VISIBLE_STEPS = 3;

/** the pose of a card `r` steps from the centre (fractional while the row moves) */
export function cardPose(r: number, g: ArcGeometry, o: { minScale?: number } = {}): CardPose {
  const a = r * g.stepDeg * RAD;
  const d = Math.min(1, Math.abs(r));
  const minScale = o.minScale ?? 0.86;
  const far = Math.abs(r) - VISIBLE_STEPS + 1;
  return {
    x: g.radius * Math.sin(a),
    y: g.radius * (1 - Math.cos(a)),
    rotateDeg: r * g.stepDeg,
    scale: 1 - (1 - minScale) * d,
    opacity: far <= 0 ? 1 : Math.max(0, 1 - far),
  };
}

/** the card the row is on after the palette changed: the same colour by key, else the nearest valid index (never a reset to 0) */
export function indexAfterChange(keys: readonly string[], selectedKey: string | null | undefined, prevIndex: number): number {
  if (selectedKey != null) {
    const i = keys.indexOf(selectedKey);
    if (i >= 0) return i;
  }
  return clampIndex(prevIndex, keys.length);
}

/** what the screen reader says on a card: «Цвет: Musket Brown, 3 из 12» (the words come from i18n) */
export function a11yPosition(i: number, n: number): { n: number; of: number } {
  return { n: clampIndex(i, n) + 1, of: Math.max(0, n) };
}

/** how many steps either side are on the row: a card counts while any of it is inside half the row's width (at least 1, at most 2) */
export function stepsThatFit(halfWidth: number, g: ArcGeometry, cardW: number): number {
  let k = 0;
  while (k < VISIBLE_STEPS - 1 && cardPose(k + 1, g).x - cardW / 2 < halfWidth) k++;
  return Math.max(1, k);
}

/** the row's height: the card, how low the outermost shown card rides, and the corner its turn lifts below — no empty band under it */
export function rowHeight(g: ArcGeometry, card: { w: number; h: number }, steps: number, top: number, minScale?: number): number {
  const p = cardPose(steps, g, { minScale });
  const a = Math.abs(p.rotateDeg) * RAD;
  // the lowest point of the turned, shrunk card below its centre; the centre card's own bottom is the floor
  const low = p.y + p.scale * ((card.h / 2) * Math.cos(a) + (card.w / 2) * Math.sin(a));
  return Math.ceil(top * 2 + card.h / 2 + Math.max(card.h / 2, low));
}

/** the window of cards to draw around the row's place now (while dragging too — no gap at the edge on a long drag) */
export function drawWindow(at: number, n: number, steps = VISIBLE_STEPS + 1): [number, number] {
  const c = Math.round(at);
  return [Math.max(0, c - steps), Math.min(n - 1, c + steps)];
}

/** the carousel shows the palette only: «Без покраски» (`none`) and the special group (`top`) stay in the list */
export function carouselColors<T extends { none?: boolean; top?: boolean }>(colors: readonly T[]): T[] {
  return colors.filter((x) => !x.none && !x.top);
}

/** the chosen card is the value, not the centre: nothing chosen — no card marked (−1) */
export function chosenIndex(keys: readonly string[], value: string | null | undefined): number {
  return value == null ? -1 : keys.indexOf(value);
}

/**
 * The card's size for the row's width (#3555 «образцы крупнее»; designer #3611): on a phone `share` of the row (≈ 72 %), never wider
 * than `maxW` (820 / 1280); the height keeps the card's proportion `maxH / maxW` (a paper paint chip, taller than wide).
 */
export function cardSize(rowWidth: number, c: { maxW: number; maxH: number; share: number }): { w: number; h: number } {
  const w = Math.round(Math.min(c.maxW, Math.max(0, rowWidth) * c.share));
  return { w, h: Math.round((w * c.maxH) / c.maxW) };
}

/** the arc for a card `w` wide: one step's arc length is the card's width — the side cards (shrunk) peek at the edges, never overlap */
export function arcFor(w: number, stepDeg: number): ArcGeometry {
  return { radius: w / (stepDeg * RAD), stepDeg };
}

/** a colour is light (WCAG relative luminance > 0.5): the full-screen sample then gets dark status-bar icons */
export function isLight(hex: string | undefined): boolean {
  if (!hex) return false;
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return false;
  const n = parseInt(m[1]!, 16);
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return L > 0.5;
}

/** the full-screen sample pages by a sideways swipe: past `min` points (or a quick flick) — the next / previous colour, inside the list */
export function pageStep(dx: number, velocityX: number, i: number, n: number, min = 60): number {
  const go = Math.abs(dx) >= min || Math.abs(velocityX) >= 800 ? (dx < 0 ? 1 : -1) : 0;
  return clampIndex(i + go, n);
}
