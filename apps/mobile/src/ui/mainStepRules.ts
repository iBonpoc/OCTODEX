import { component, font, motion, space } from "@octo/design-tokens";

/**
 * MainStep's rules, pure (BUILD-SPEC §1 MainStepBar):
 * - the layout of the compact bar (one row, the main button on the right by its words): alone; «вторая + главная»; «итог + кнопка»;
 *   a held step's reason takes the left place (the second one then goes into «⋯»). A second label longer than `pair.labelMax` does not stand in the row — it goes
 *   into «⋯» (the screen puts it there; `secondInMore` says so).
 * - the loading phases: nothing for `spinnerDelayMs` (a fast step does not flash), then the spinner, after `actionTimeoutMs` — «Не получилось».
 */
export type MainStepLayout = "single" | "pair" | "total";

export function mainStepLayout(p: { second?: { label: string } | null; total?: unknown; reason?: string }): { layout: MainStepLayout; secondInMore: boolean } {
  if (p.total) return { layout: "total", secondInMore: !!p.second };
  // #3348: the hint stands OVER the buttons now (no longer in their row) — it does not push the second one into «⋯»
  if (!p.second) return { layout: "single", secondInMore: false };
  if (p.second.label.length > component.pair.labelMax) return { layout: "single", secondInMore: true };
  return { layout: "pair", secondInMore: false };
}

export type LoadPhase = "idle" | "wait" | "spinner" | "failed";

export function loadPhase(loading: boolean, elapsedMs: number): LoadPhase {
  if (!loading) return "idle";
  if (elapsedMs < motion.spinnerDelayMs) return "wait";
  if (elapsedMs < motion.actionTimeoutMs) return "spinner";
  return "failed";
}

/**
 * #5146 А3 (founder 23.12: «сворачивается очень резко… чтобы оно было плавно»): the estimate's bar folds by `p` 0 → 1 — the
 * buttons stay, the card's top comes down by `d` (what the two-line total gave up to its one line); the two-line total is gone by
 * the half, the one line comes after it. Pure: test/totalFoldMotion.test.ts.
 */
export function totalFoldFrame(p: number, d: number): { shift: number; openOpacity: number; foldedOpacity: number } {
  "worklet";
  return { shift: p * Math.max(0, d), openOpacity: Math.max(0, 1 - 2 * p), foldedOpacity: Math.max(0, 2 * p - 1) };
}

/** how long and by what curve `p` goes: `durBase` easeOut; reduced motion — at once */
export function totalFoldTiming(reduce: boolean): { ms: number; bezier: readonly [number, number, number, number] } {
  return { ms: reduce ? 0 : motion.durBase, bezier: motion.easeOut };
}

/**
 * Review 27.11 (#2935, «налог ˎ» cut on 390): the bar's sum shrinks to fit its room — never cut — down to the next size of the scale
 * below its own (`title` 22 → `figureSm` 18): the least part it may take. Pure: test/mainStepRules.test.ts.
 */
export function shrinkFloor(fs: number = font.size.title): number {
  const below = Object.values(font.size).filter((x) => x < fs);
  return below.length ? Math.max(...below) / fs : 1;
}

/** the width the bar's total needs not to be cut: its caption line whole, the sum at its `shrinkFloor` (rounded up) */
export function totalNeed(caption: number, sum: number, floor: number = shrinkFloor()): number {
  return Math.max(caption, Math.ceil(sum * floor));
}

/** the total gets its own line over the buttons when it and the buttons (`right`, natural) do not stand in one `row` (gap `space[3]`);
 *  nothing measured yet — one row */
export function stackedBar(m: { row: number; right: number; need: number }, was = false): boolean {
  // round 2 (Ж2): once two lines in an editing session, two lines until the editor is closed — typing a price never makes the
  // bar jump between one line and two (the MainStep keeps `was` for its life: the editor's)
  if (was) return true;
  if (!(m.row > 0 && m.right > 0 && m.need > 0)) return false;
  return m.need + space[3] + m.right > m.row;
}

/**
 * #3878 (DS Б1 «Клавиатура»; руководитель смены 22 по ревью design-reviewer): while the keyboard is up the pinned bar (`bar`) keeps
 * the hint that says WHY the step is early (the default — a grey or a not-ready button without its «why» is worse than the room it
 * takes) and drops only a hint that says what WILL happen (`note`), the person is typing. The loading line (spinner, «Не получилось»)
 * always stays; `top` (in the content) — always.
 */
export function barReasonShown(p: { placement: "top" | "bar"; keyboard: boolean; note?: boolean; busy?: boolean }): boolean {
  return p.placement !== "bar" || !p.keyboard || !p.note || !!p.busy;
}
