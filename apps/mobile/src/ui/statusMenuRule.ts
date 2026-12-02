/**
 * The rules of `StatusMenu` — the status «светится» and changes from a menu at its badge (DS §9 А10, Б0 rows 9–10; #3441;
 * founder «да» 02.12.2026 — #3429). Pure: no react-native, so vitest reads them.
 * - No transitions for this status and role — the badge has no «⌄» and does not press (`none`).
 * - Up to 6 items — a menu at the badge; more than 6, or the big system text (`fontScale` ≥ 1,35) — the same items as a sheet with
 *   `ActionList` (Б0 «Общие правила»: one number for every menu).
 * - Items are VERBS (commands), never a check: the menu is not a choice of a value. What a press does is seen before it
 *   (the founder: «просто меняется статус или что-то открывается?»): an item done at once has nothing on the right and gives the
 *   toast «Статус: … · Вернуть» 5 s; an item that opens the next step (a sheet with the reason, a date, «Как подписал») has «›»
 *   — the `ActionList` rule (DS §9в.3). The dangerous ones are the last group of their own, red.
 */
import { actionOrder, type ActionShape } from "./actionListRule";
import { choiceHints, type ChoiceHint } from "./choiceRowRule";
import { PEOPLE_MENU_MAX } from "./peopleFieldRule";
import { STAT_ONE_COLUMN_SCALE } from "./statTileLogic";

/** the big system text from which a menu becomes a sheet-list (DS §4.3, Б0; one number with the stat tiles' one column) */
export const BIG_TEXT_SCALE = STAT_ONE_COLUMN_SCALE;

export type StatusMenuWay = "none" | "menu" | "sheet";

/** how the badge opens its transitions */
export function statusMenuWay({ items, fontScale = 1 }: { items: number; fontScale?: number }): StatusMenuWay {
  if (items <= 0) return "none";
  return items > PEOPLE_MENU_MAX || fontScale >= BIG_TEXT_SCALE ? "sheet" : "menu";
}

export interface StatusMenuShape extends ActionShape {
  title: string;
}

export interface StatusMenuRow {
  key: string;
  label: string;
  /** never: the status menu has no checks — its items are commands (DS А10) */
  selected: false;
  destructive: boolean;
  next: boolean;
  dim: boolean;
  /** the first of its group after a line (not the dangerous group: the menu draws that line itself) */
  group: boolean;
  hints: ChoiceHint[];
}

/** the rows of the menu in their order: given groups, the dangerous ones last; «›» on a step; no checks */
export function statusMenuRows(items: readonly StatusMenuShape[]): StatusMenuRow[] {
  const ordered = actionOrder(items);
  return ordered.map((it, i) => {
    const prev = ordered[i - 1];
    return {
      key: it.key,
      label: it.title,
      selected: false,
      destructive: !!it.danger,
      next: !!it.next,
      dim: !!it.dim,
      group: !!prev && !it.danger && !prev.danger && (prev.group ?? 0) !== (it.group ?? 0),
      hints: choiceHints({ kind: "action", next: it.next, screen: it.screen, danger: it.danger }),
    };
  });
}
