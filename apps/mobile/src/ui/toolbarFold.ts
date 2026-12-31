/**
 * #5559 (founder 30.12): the toolbar that folds out — a press on the chosen tool puts its kinds in the row in place of the neighbours. The
 * plate never changes its size: one pure rule says where each option stands inside the closed cells' length (test/toolbarFold.test.ts).
 * The pressed place is kept: the head («Настройки» of a tool, ✕ of the storeys) stands under the finger that opened the row, so a second
 * tap on the same place — a quick one too — is the head's.
 */
export interface FoldSpan { start: number; len: number }

export interface FoldLayout {
  before: FoldSpan[];
  head: FoldSpan;
  after: FoldSpan[];
  /** the whole length the row needs is there: no option is narrower than its word or the finger's zone */
  fits: boolean;
}

/** `slots` — the closed cells along the plate, `gap` between them, `at` — the pressed one; `head`, `before`, `after` — the least lengths */
export function foldLayout({ slots, gap, at, head, before, after }: { slots: readonly number[]; gap: number; at: number; head: number; before: readonly number[]; after: readonly number[] }): FoldLayout {
  const sum = (a: readonly number[]) => a.reduce((n, x) => n + x, 0);
  const total = sum(slots) + gap * Math.max(0, slots.length - 1);
  const start = sum(slots.slice(0, at)) + gap * at;
  const own = slots[at] ?? 0;
  const len = Math.max(own, head);
  // a head wider than the cell grows to both sides; where a neighbour's word needs the room, it gives way
  const lo = sum(before);
  const hi = total - sum(after) - len;
  const from = Math.max(lo, Math.min(start + own / 2 - len / 2, hi));
  const spread = (mins: readonly number[], a: number, room: number): FoldSpan[] => {
    const more = mins.length ? (room - sum(mins)) / mins.length : 0;
    let x = a;
    return mins.map((m) => {
      const s = { start: x, len: m + more };
      x += s.len;
      return s;
    });
  };
  return { before: spread(before, 0, from), head: { start: from, len }, after: spread(after, from + len, total - from - len), fits: lo <= hi };
}

/** the option's word in at most two lines: «Traditional Box» → «Traditional», «Box» */
export const foldLines = (word: string): string[] => {
  const w = word.trim().split(/\s+/);
  return w.length > 1 ? [w[0]!, w.slice(1).join(" ")] : w;
};

/** Inter 600's letters, 1/100 of the size (`600SemiBold`): the words are laid out before they are drawn, so nothing jumps */
const LETTERS: readonly [number, string][] = [[27, "ijlí"], [28, "I "], [36, "t"], [39, "f"], [40, "r"], [43, "1"], [45, "г"], [47, "-"], [50, "т"], [52, "з"], [55, "s"], [57, "kxzLкхя"], [58, "aJавьá7"], [59, "cvyFсуэГ"], [60, "eелчé"], [61, "oEбопЕó"], [62, "hnuийнñú5"], [63, "bdgpqр2"], [64, "цЗ369"], [65, "PдБР8"], [66, "BRSZВЯ0"], [67, "TъТ4"], [68, "У"], [71, "KКЧ"], [72, "XYХ"], [73, "ADVА"], [74, "CUСЭ"], [75, "GHфЛНП"], [76, "NИЦ"], [77, "OО"], [78, "Q"], [79, "ы"], [80, "м"], [84, "wФ"], [85, "жш"], [86, "юД"], [88, "щ"], [91, "m"], [93, "MМ"], [98, "Ш"], [101, "Щ"], [103, "W"], [104, "ЖЮ"]];
/** the width of a line of the row's word: its size and tracking (em) */
export const foldWordW = (line: string, fs: number, track: number): number => [...line].reduce((n, ch) => n + (LETTERS.find(([, s]) => s.includes(ch))?.[0] ?? 80) / 100 + track, 0) * fs;
/** how many lines a text of Inter 600 takes in `width`, broken at the spaces; a word wider than the line — as good as no room at all */
export const linesOf = (text: string, width: number, fs: number): number => {
  let n = 1, x = 0;
  for (const word of text.trim().split(/\s+/)) {
    const w = foldWordW(word, fs, 0), sp = x ? foldWordW(" ", fs, 0) : 0;
    if (w > width) return Infinity;
    if (x + sp + w > width) { n++; x = w; } else x += sp + w;
  }
  return n;
};
