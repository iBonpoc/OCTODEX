/** The math of the day strip (src/ui/dayStrip.tsx, BUILD-SPEC §1 «DayStrip»): which days, where it scrolls, how a pill looks. */
import { component } from "@octo/design-tokens";
import { addDays, weekStart, type DayKey } from "@/features/calendar";
import type { DayLoad } from "@/features/planFeed";

/** how many weeks the strip holds: the one before the picked day's, its own and two after (a swipe sideways, no arrows) */
export const STRIP_WEEKS_BEFORE = 1;
export const STRIP_WEEKS = 4;
const pill = component.dayPill;

/** the days of the strip around a day: from the Monday a week before, four weeks */
export function stripDays(k: DayKey): DayKey[] {
  const from = addDays(weekStart(k), -7 * STRIP_WEEKS_BEFORE);
  return Array.from({ length: 7 * STRIP_WEEKS }, (_, i) => addDays(from, i));
}

/** where the strip scrolls (DS макет 2): the picked day's week stands at the row's start — «Пн 16 … Вс 22» fill a 390 row (7 × 46 + 6 × 6
 *  = 358); `w` is kept for the callers (a row narrower than a week still starts at its Monday) */
export function stripOffset(i: number, w: number): number {
  void w;
  return Math.max(0, Math.floor(i / 7) * 7 * (pill.w + pill.gap));
}

/** what a pill looks like (DS §12.12 «Пилюли дней»): the picked one is the accent's TONE with a 1.5 accent frame and its words in
 *  `accText` — not a fill (the Plan's one yellow fill is the segment «День»); today has its number in `accText` */
export function pillLook(selected: boolean, today: boolean): { fill: "acc" | "surf"; edge: "accEdge" | "transparent"; num: "onAcc" | "accText" | "ink"; head: "onAcc" | "mut"; bold: boolean } {
  return { fill: selected ? "acc" : "surf", edge: selected ? "accEdge" : "transparent", num: selected ? "onAcc" : today ? "accText" : "ink", head: selected ? "onAcc" : "mut", bold: selected || today };
}

/** the dot under a pill's number: nothing in the day — none; a visit with nobody on it — warn; else muted (on the picked one — accText) */
export function pillDot(load: DayLoad | undefined, selected: boolean): "none" | "onAcc" | "warn" | "mut" {
  if (!load?.n) return "none";
  return selected ? "onAcc" : load.unassigned ? "warn" : "mut";
}
