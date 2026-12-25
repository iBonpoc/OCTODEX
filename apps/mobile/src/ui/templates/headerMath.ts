/**
 * The one header's motion, pure (design/gorix-ds/GORIX-DS.md §12.12 «Сворачивающаяся шапка»; rule 27а — the math is tested, the phone is
 * not a browser). The scroll leads, not a timer: every look below is a function of the page's scroll `y` alone, so a finger that
 * stops halfway holds the header halfway, and a bounce above 0 is the open header. Only transform and opacity (LAYOUT-RULES §8 п.5).
 *
 * Root of a tab (0–64): the 13 line fades 0–24; the big block stands still for the first 16 (`hold`) and then goes up with the page —
 * «уезжает вверх на 48» on 16–64; the 30 title shrinks to `foldScale` on 16–64 and fades on 40–64; the small title in the row comes
 * in on 40–64 (and slides 8 → 0); the avatar 40 → 36 on 48–64. Folded from 64. The row's plate + line — on every kind as soon as
 * the page goes under the row (`plateAt`, #5372).
 * Object (0–112): the quick actions fade 0–48 and go up 12; the two lines right of the rule fade 32–72; the name waits on 0–56
 * (`hold`), then shrinks 56–112 (30 → 17), goes up into the row and right to the place right of «←» (`shiftX` 48), fades 80–112
 * while the small one comes in; the parent's word fades 56–80; «＋» leaves the row 96–112 (into «⋯»).
 * Nothing is drawn over the row: the big block is cut at the row's bottom (`bigClip`) — it goes UNDER the row, never over «←», the
 * avatar or the small title, at every `y`.
 * Let go between the ends: the nearer end (the half 32 / 56), `durBase` easeOut; a fling down folds at once. Reduce Motion: no shift
 * and no scale — at the half the big block and the small title swap by a fade (`durFast`).
 */
import { component, font } from "@octo/design-tokens";

export type HeaderKind = "root" | "object" | "editor";

const H = component.header;

/** 0 … 1 along a … b (clamped; a ≥ b — a step at a) */
export function ramp(y: number, a: number, b: number): number {
  "worklet";
  if (b <= a) return y >= a ? 1 : 0;
  if (!(y > a)) return 0;
  if (y >= b) return 1;
  return (y - a) / (b - a);
}

const lerp = (from: number, to: number, p: number) => {
  "worklet";
  return from + (to - from) * p;
};

/**
 * The one-line title's scale (DS: «сжимается до 22,5 по fitMinScale, потом «…»»): its natural width `nat` in the `room` it has —
 * 1 when it fits, down to `font.fitMinScale` (30 → 22,5); past that the caller cuts it with «…» at that scale. Not measured — 1.
 */
export function fitScale(nat: number, room: number, min: number = font.fitMinScale): number {
  "worklet";
  if (!(nat > 0) || !(room > 0) || room >= nat - 0.5) return 1;
  return Math.max(min, room / nat);
}

/**
 * #5377: may the big title and its «⌄» / «?» be shown — its width measured, the line's room known, and for a wrapped name its
 * widest line too. Before that the title is one long line in a narrow box and the marks would stand on its letters.
 */
export function fitReady(nat: number, room: number, wrap: boolean, shareKnown: boolean): boolean {
  return nat > 0 && room > 0 && (!wrap || shareKnown);
}

/** #5280: how much of a wrapped name's box its widest line takes (0…1); nothing measured — all of it */
export function widestShare(lines: readonly number[], box: number): number {
  const widest = Math.max(0, ...lines);
  return box > 0 && widest > 0 ? Math.min(1, widest / box) : 1;
}

/**
 * #4593 (founder 17.12, #4588 п.5 А; DS §12.12): an object's big title — up to `font.fitLines` (2) lines at full size, with a large
 * system text size (`fontScale` ≥ `fitLinesLargeFrom`) up to `fitLinesLarge` (3); a longer one shrinks down to `fitMinScale` in those
 * lines, then «…». `nat` — its one-line natural width, `room` — the line's width. Words do not fill the lines to the end, so every
 * line after the first counts `WRAP_FILL` of the room. `lines` 1 — the one-line title as before.
 */
export const WRAP_FILL = 0.85;
export function fitLines(nat: number, room: number, fontScale = 1): { lines: number; scale: number } {
  "worklet";
  if (!(nat > 0) || !(room > 0) || room >= nat - 0.5) return { lines: 1, scale: 1 };
  const lines = fontScale >= font.fitLinesLargeFrom ? font.fitLinesLarge : font.fitLines;
  const cap = room * (1 + (lines - 1) * WRAP_FILL);
  return { lines, scale: nat <= cap ? 1 : Math.max(font.fitMinScale, cap / nat) };
}

/**
 * #3697: a one-line fit's natural width belongs to the text (and the system text size) it was measured for. Read for another text it
 * is 0 — «measure again» in the SAME drawing that shows the new words (the measuring layer is keyed by `fitKey` and remounts, so its
 * layout comes again). A reset by an effect after the drawing missed it: the layer had already laid out the new words with no
 * `onLayout` on it, nothing changed after the reset, and the text stayed in its measuring box («Итого $1,(» on 390).
 */
export type FitMeasure = { key: string; w: number };
export const fitKey = (text: string, fontScale: number): string => `${fontScale}|${text}`;
export function natFor(m: FitMeasure, key: string): number {
  return m.key === key ? m.w : 0;
}
/** the box's width while it is (re)measured: the last measured width (the box never collapses to a space's width between two
 *  sums — 308 caught «$123,456.78» in a 5-wide box), nothing at the first drawing */
export const fitBoxWidth = (m: FitMeasure, nat: number): number | undefined => (nat > 0 ? nat : m.w > 0 ? m.w : undefined);
/** the room the box had, read only for the width it was laid out at (`box`): a room measured for another width (the box while
 *  re-measuring) would shrink the new words into the old box for a frame — unknown instead (scale 1, the box clips) */
export type FitRoom = { box: number | undefined; w: number };
export const roomFor = (r: FitRoom, box: number | undefined): number => (r.box === box || cramped(r, box) ? r.w : 0);
/** #5212: a box laid out narrower than it asked for IS the line's room, whatever it asks for next, as long as that is no less —
 *  its width does not change then, so no new `onLayout` comes («Сентябрь» picked next to «Сегодня» stayed cut under «⌄») */
const cramped = (r: FitRoom, box: number | undefined): boolean => r.box !== undefined && box !== undefined && r.w < r.box - 0.5 && box >= r.w;

/** where the header is folded (pt of scroll); an editor never folds */
export function foldEnd(kind: HeaderKind): number {
  "worklet";
  return kind === "root" ? H.root.end : kind === "object" ? H.object.end : 0;
}

/** the half of the way: let go before it — the header opens, past it — it folds; Reduce Motion swaps here */
export function foldHalf(kind: HeaderKind): number {
  "worklet";
  return foldEnd(kind) / 2;
}

/**
 * How long the big block stands still (pt of scroll, v2 table): root 16, object 56 — never more than `holdMax`, the room the page
 * gives it below (what fades out under the name: an object without quick actions has less), so the held block never meets the
 * content coming up under it.
 */
export function holdOf(kind: HeaderKind, holdMax?: number): number {
  "worklet";
  const h = kind === "root" ? H.root.hold : kind === "object" ? H.object.hold : 0;
  return holdMax !== undefined && holdMax >= 0 ? Math.min(h, holdMax) : h;
}

/**
 * The cut of the big block at the row's bottom (the block's own top when open): the clip window goes DOWN by this (pt) as the page
 * goes up, so it stays at the row's bottom, and the block inside goes up by the same plus its own `titleY` — whatever went above the
 * row's bottom is not drawn. 0 at rest and on a bounce (y < 0).
 */
export function bigClip(y: number): number {
  "worklet";
  return y > 0 ? y : 0;
}

/** what every part of the header looks like at a scroll `y` */
export interface HeaderFrame {
  /** the 13 line over the title (the date, «Демо») / the parent's word next to «←» */
  kick: number;
  /** the big title: opacity, scale (from its left), and its own shift over the scroll's: `titleY` down (the hold), `titleX` right */
  title: number;
  titleScale: number;
  titleY: number;
  titleX: number;
  /** the two lines right of the rule (an object) */
  sub: number;
  /** quick actions, the address line (an object): opacity and the shift up */
  actions: number;
  actionsY: number;
  /** the small title in the row: opacity and its slide (8 → 0) */
  mini: number;
  miniY: number;
  /** the row's ground (`ov`) and line */
  plate: number;
  /** «＋» in the row (an object folds it into «⋯») */
  plus: number;
  /** the «Демо» dot on the avatar / at «←» once the plate with the word is gone */
  demoDot: number;
  /** the root avatar 40 → 36 */
  avatarScale: number;
}

const OPEN: HeaderFrame = { kick: 1, title: 1, titleScale: 1, titleY: 0, titleX: 0, sub: 1, actions: 1, actionsY: 0, mini: 0, miniY: H.root.miniShift, plate: 0, plus: 1, demoDot: 0, avatarScale: 1 };

/**
 * #5372: the folded row's ground at scroll `y` — as soon as the page goes under the row (a quarter of `bar`), on every kind: the
 * row's words are never read over the page's words, whatever stands under the row and however fast it came there.
 */
export function plateAt(y: number, reduce = false): number {
  "worklet";
  return reduce ? (y > 0 ? 1 : 0) : ramp(y, 0, H.bar / 4);
}

/**
 * The look at scroll `y`. `reduce` (Reduce Motion): the parts are only 0 or 1 by the half — the caller fades between them in
 * `durFast` — and nothing moves or scales.
 */
export function headerFrame(kind: HeaderKind, y: number, reduce = false, holdMax?: number): HeaderFrame {
  "worklet";
  const yy = y > 0 ? y : 0;
  if (kind === "editor") {
    // one line, never folds: the plate only says the page went under it
    return { ...OPEN, kick: 1, mini: 1, miniY: 0, plate: plateAt(y, reduce), plus: 1 };
  }
  if (reduce) {
    const past = y >= foldHalf(kind) ? 1 : 0;
    const off = 1 - past;
    return { kick: off, title: off, titleScale: 1, titleY: 0, titleX: 0, sub: off, actions: off, actionsY: 0, mini: past, miniY: 0, plate: plateAt(y, true), plus: kind === "object" ? off : 1, demoDot: past, avatarScale: 1 };
  }
  if (kind === "root") {
    const r = H.root;
    const kick = 1 - ramp(y, 0, r.kickEnd);
    return {
      kick,
      title: 1 - ramp(y, r.titleFadeFrom, r.end),
      titleScale: lerp(1, H.foldScale, ramp(y, r.titleFrom, r.end)),
      titleY: Math.min(yy, holdOf(kind, holdMax)),
      titleX: 0,
      sub: kick,
      actions: 1,
      actionsY: 0,
      mini: ramp(y, r.miniFrom, r.end),
      miniY: lerp(r.miniShift, 0, ramp(y, r.miniFrom, r.end)),
      plate: plateAt(y),
      plus: 1,
      demoDot: 1 - kick,
      avatarScale: lerp(1, H.avatarFold, ramp(y, r.avatarFrom, r.end)),
    };
  }
  const o = H.object;
  const parent = 1 - ramp(y, o.parentFrom, o.parentEnd);
  const actionsP = ramp(y, 0, o.actionsEnd);
  return {
    kick: parent,
    title: 1 - ramp(y, o.titleFadeFrom, o.end),
    titleScale: lerp(1, H.foldScale, ramp(y, o.titleFrom, o.end)),
    titleY: Math.min(yy, holdOf(kind, holdMax)),
    titleX: lerp(0, o.shiftX, ramp(y, o.titleFrom, o.end)),
    sub: 1 - ramp(y, o.subFrom, o.subEnd),
    actions: 1 - actionsP,
    actionsY: -o.actionsShift * actionsP,
    mini: ramp(y, o.miniFrom, o.end),
    miniY: lerp(o.miniShift, 0, ramp(y, o.miniFrom, o.end)),
    plate: plateAt(y),
    plus: 1 - ramp(y, o.plusFrom, o.end),
    demoDot: 1 - parent,
    avatarScale: 1,
  };
}

/**
 * Where the big title's top is on the screen at `y`, from the block's open top (= the row's bottom): its own place in the block `at`
 * (pt), moved by the scroll and the hold; and what of it shows — the part below the row's bottom (0 … 1 of its height `h`, scaled).
 */
export function titleOnScreen(kind: HeaderKind, y: number, at: number, h: number, holdMax?: number): { top: number; bottom: number; shown: number } {
  "worklet";
  const f = headerFrame(kind, y, false, holdMax);
  const top = at - (y > 0 ? y : 0) + f.titleY;
  const bottom = top + h * f.titleScale;
  const vis = Math.max(0, bottom - Math.max(0, top));
  return { top, bottom, shown: h > 0 ? Math.min(1, vis / (h * f.titleScale)) : 0 };
}

/**
 * Let go (the finger lifted, or a fling ran out) at `y` with the speed `velocity` (pt/ms, down the page positive): where the page
 * goes — `null` when it stays (at an end, past the header, an editor). Between 0 and the end: the nearer end by the half; a fling down
 * (≥ `header.flick`) folds at once, a fling up opens. `max` — how far the page scrolls at all: a page that cannot reach the end
 * never settles (the settle to the end ran into the page's bottom and left the header half folded — #4015, the estimate e5).
 */
export function settleTarget(kind: HeaderKind, y: number, velocity = 0, max = Infinity): number | null {
  "worklet";
  const end = foldEnd(kind);
  if (end <= 0 || !(y > 0) || y >= end || max < end - 0.5) return null;
  if (velocity >= H.flick) return end;
  if (velocity <= -H.flick) return 0;
  return y >= end / 2 ? end : 0;
}

/**
 * The web has no finger to lift: the page that stood still `header.pauseMs` is let go. Only strictly between the open and the folded
 * header (0 < y < end) — a jump to the very end (an e2e `scrollTo`, the end of the list) or to the top never moves; `null` — stay.
 */
export function pauseTarget(kind: HeaderKind, y: number, max = Infinity): number | null {
  "worklet";
  return settleTarget(kind, y, 0, max);
}

/**
 * The room under a page that scrolls, but less than the header's fold (#4015): without it the header could only half fold. 0 for a
 * page that does not scroll at all (the header stays open, as in iOS) and for one that scrolls far enough. `room` — the extra already
 * added (it is not the page's own length).
 */
export function foldRoom(kind: HeaderKind, contentH: number, viewH: number, room = 0): number {
  "worklet";
  const end = foldEnd(kind);
  const max = contentH - room - viewH;
  return end > 0 && max > 0.5 && max < end ? Math.ceil(end - max) : 0;
}

/** the open contacts panel over the folded header: the page went further than `header.panelCloseScroll` from where it opened */
export function panelCloses(openedAt: number, y: number): boolean {
  "worklet";
  return Math.abs(y - openedAt) > H.panelCloseScroll;
}

/** the folded stage the row's controls follow (touches, «＋» into «⋯»): 0 open, 1 past the half, 2 folded */
export function foldStage(kind: HeaderKind, y: number): 0 | 1 | 2 {
  "worklet";
  const end = foldEnd(kind);
  if (end <= 0) return 0;
  if (y >= end) return 2;
  return y >= end / 2 ? 1 : 0;
}

/**
 * Reduce Motion: between the open and the folded look by `p` (0 … 1, the caller's fade of `durFast` started at the half) — only the
 * opacities mix; the scale, the slides and the avatar stay as they are (1 / 0) in both looks, so nothing moves. The row's two words
 * stand in one place (#5372): the parent's is gone by the middle of the fade, only then the small title comes (and back the same way).
 */
export function reducedFrame(kind: HeaderKind, p: number): HeaderFrame {
  "worklet";
  const a = headerFrame(kind, 0, true);
  const b = headerFrame(kind, foldEnd(kind), true);
  const q = Math.min(1, Math.max(0, p));
  const m = (x: number, z: number) => {
    "worklet";
    return x + (z - x) * q;
  };
  return {
    kick: a.kick * Math.max(0, 1 - 2 * q),
    title: m(a.title, b.title),
    titleScale: 1,
    titleY: 0,
    titleX: 0,
    sub: m(a.sub, b.sub),
    actions: m(a.actions, b.actions),
    actionsY: 0,
    mini: b.mini * Math.max(0, 2 * q - 1),
    miniY: 0,
    plate: m(a.plate, b.plate),
    plus: m(a.plus, b.plus),
    demoDot: m(a.demoDot, b.demoDot),
    avatarScale: 1,
  };
}

/**
 * What the header's parts draw now: the scroll `y`, or with Reduce Motion the caller's fade 0 ↔ 1 (`fade`). An editor never folds,
 * so it has no fade to wait for: its plate follows the scroll at once — else with Reduce Motion it never came, and the title lay
 * over the form's fields (#5029).
 */
export function frameNow(kind: HeaderKind, y: number, reduce: boolean, fade: number, holdMax?: number): HeaderFrame {
  "worklet";
  // the plate follows the scroll, not the fade: a jump puts the page under the row before the fade has run (#5372)
  return reduce && kind !== "editor" ? { ...reducedFrame(kind, fade), plate: plateAt(y, true) } : headerFrame(kind, y, reduce, holdMax);
}

/**
 * The sticky strip under the pinned row (DS: the sections strip / the segment stick to the row's bottom): the scroll's own sticking
 * holds a strip at the page's top edge; the row covers the first `off` pt of it. From where the strip meets the row (`top − off`)
 * it goes down as the page goes up, so it stands still right under the row; from `top` on — `off` (the scroll holds it).
 * Not measured yet (`top` 0) or no row — no shift.
 */
export function stickShift(y: number, top: number, off: number): number {
  "worklet";
  if (!(top > 0) || !(off > 0)) return 0;
  return Math.min(off, Math.max(0, y - (top - off)));
}
