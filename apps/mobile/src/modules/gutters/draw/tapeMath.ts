/**
 * The tape's arithmetic, pure (spec 33, #1315): where a pulled tape settles, and when a mark deserves a tick in the hand.
 */

/** the mark a tape settles on: the nearest whole one inside 1..max (a drag ends between marks; the value never does) */
export const settleAt = (f: number, max: number): number => Math.min(max, Math.max(1, Math.round(f)));

/** the least time between two ticks (ms): a flick runs over a mark every few ms — the hand gets a tick, not a buzz */
export const TICK_GAP_MS = 28;

/** a tick (`haptics.selection`) is due when the value moved to another mark and the last tick was long enough ago */
export const tickDue = (from: number, to: number, lastTickMs: number, nowMs: number): boolean => to !== from && nowMs - lastTickMs >= TICK_GAP_MS;

/**
 * #1562 (founder 09.12, leader smena 28: «лента тянется пальцем под неподвижным центром, но только в пределах 0…1″ (упоры в 0 и 1″,
 * без инерции, без перехода через дюйм)»): the whole inches (centimetres) are typed in the fields, the tape gives the fraction — it moves
 * only inside one whole unit of `span` marks (16 sixteenths, 10 mm). `base` — the unit's first mark; the stops: `lo`, `hi` (never below
 * the first mark, nor past the scale's end).
 */
export const unitOf = (v: number, span: number): number => Math.floor(v / span) * span;
export const stopsOf = (base: number, span: number, max: number): { lo: number; hi: number } => ({ lo: Math.max(1, base), hi: Math.min(max, base + span) });
/**
 * Where the tape is under the finger (marks): from the mark it held when touched (`start`), moved by the finger's path `dx` (px; dragged
 * left, more comes out), one mark per `tick` px, held at the stops — no give, nothing past them. Only the touch and the path: a redraw in
 * between (the value written back by the window, #2414) never moves it.
 */
export const pullIn = (start: number, dx: number, tick: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, start - dx / tick));
/** px per mark: the whole unit and a mark at each side fill the tape's width (every division labelled, #1562), never less than `min` (the token) */
export const tickFor = (w: number, span: number, min: number): number => Math.max(min, Math.floor(w / (span + 2)));
/** the mark a tap lands on: the nearest one to the finger, inside the stops */
export const tapAt = (at: number, fromCentrePx: number, tick: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, Math.round(at + fromCentrePx / tick)));
/** where a glide to a tapped mark is at share `s` (0…1) of its time: eased out, as the app's moves (`motion.durBase`) */
export const glideAt = (from: number, to: number, s: number): number => from + (to - from) * (1 - Math.pow(1 - Math.min(1, Math.max(0, s)), 3));

/** a text's width in its font sizes (digits and ′ ″ /, the app's sans): a little wide on purpose, so a label never touches */
export const TEXT_EM = 0.62;
export const textWidth = (s: string, fontSize: number): number => s.length * fontSize * TEXT_EM;
/**
 * #3916: a whole length at its inch («25′ 6″», founder 09.11) stands beside the red whole length under the centre only where they do
 * not touch: `dx` — from the centre to the label's mark, both widths and the gap between them in px.
 */
export const sideClear = (dx: number, centreW: number, labelW: number, gap: number): boolean => Math.abs(dx) >= (centreW + labelW) / 2 + gap;

/** #4909 п.5: a division's label stands whole inside the tape or not at all — half of «9/16» cut at the edge reads «9/»; the fade at
 *  the sides stays (the tape runs into the dark), a label it would cut is simply not drawn */
export const fitsIn = (x: number, textW: number, w: number): boolean => x - textW / 2 >= 0 && x + textW / 2 <= w;

/** #4909 п.10: a whole length at the tape's edge («25′ 7″», founder 09.11: at every inch; #1562: both ends of the inch shown) is
 *  moved inside to stand whole — also when its mark is just past the edge (the tape draws marks one step past it): the label says
 *  where the next inch is */
export const clampIn = (x: number, textW: number, w: number): number => Math.min(Math.max(x, textW / 2), w - textW / 2);
