/**
 * The arc colour picker's math (sample S20 «Arc carousel», founder 29.11 #3218 and 02.12 #3479: «вначале надо сделать дугу»; DS §9б.7).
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
  const max = o.maxCards ?? 3;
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

/** cards further than this many steps from the centre are not drawn (only ~5 fit on a phone) */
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
