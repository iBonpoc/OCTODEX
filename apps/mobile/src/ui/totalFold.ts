import { component } from "@octo/design-tokens";

/**
 * #2363 q72 (founder 21.11.2026: «вариант А — при прокрутке „Итого“ сворачивается в капсулу с суммой, нажатие раскрывает»; #5146 А3, 23.12: кнопки
 * остаются, сжимается только итог).
 * A pure step of the fold by the page's offset: folded after `down` pt scrolled down since the last turn, open again after `up` pt
 * scrolled up, at the top, or at the end of the list (`max` — the furthest offset). `anchor` is where the direction last turned — a finger that jitters by a point does not flap it.
 * #4959: a tap on the folded total opens it (`foldByTap`) and it stays open while the same scroll still runs — the offsets keep
 * coming closer than `quiet` ms apart (`at`, the moment of the offset); before, the rest of that scroll folded it again under the finger.
 */
export type FoldState = { folded: boolean; anchor: number; /** #4959: opened by a tap — the moment of the last offset of that scroll */ held?: number };

export const foldStart: FoldState = { folded: false, anchor: 0 };

/** a tap on the folded total at the moment `at`: open, and held there while the scroll that was running goes on */
export const foldByTap = (at: number): FoldState => ({ folded: false, anchor: Number.MAX_SAFE_INTEGER, held: at });

export function foldStep(s: FoldState, y: number, k: { down: number; up: number; quiet: number } = component.totalFold, max = Number.MAX_SAFE_INTEGER, at = 0): FoldState {
  if (y <= 0) return { folded: false, anchor: 0 };
  if (s.held !== undefined && at - s.held < k.quiet) return { folded: false, anchor: y, held: at };
  // the end of the list: the whole «Итого» with «Готово» (the last lines are read with their total)
  if (y >= max - k.up) return { folded: false, anchor: y };
  if (!s.folded) {
    if (y - s.anchor > k.down) return { folded: true, anchor: y };
    return y < s.anchor ? { folded: false, anchor: y } : s;
  }
  if (s.anchor - y >= k.up) return { folded: false, anchor: y };
  return y > s.anchor ? { folded: true, anchor: y } : s;
}
