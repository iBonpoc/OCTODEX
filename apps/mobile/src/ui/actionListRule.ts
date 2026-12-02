/**
 * The rules of `ActionList` (DS §9в, §10 Б1 «Шторка действий»; #3388, #3402, founder «да» 02.12.2026 — #3429). Pure: no react-native.
 * - Groups go in the order they are given; the DANGEROUS actions are always the last group of their own (red word with its icon),
 *   whatever group they were given in.
 * - A press of an action that is done at once does it, closes the sheet and shows the toast «… · Вернуть» 5 s (rule 5);
 *   a press of a `next` row opens the next step (a page of the same sheet): no close, no toast.
 * - A pale row (`dim`) does nothing but say why (offline, no rights): DS §10 table, row 29. The reason is also its subtitle, up front.
 */
export interface ActionShape {
  key: string;
  /** red, last, its own group */
  danger?: boolean;
  /** opens the next step: «›» on the right */
  next?: boolean;
  /** with `next`: the step is a separate screen — the sheet closes first, then the screen opens (Б1) */
  screen?: boolean;
  /** the group it belongs to (default 0); groups stand in the order of their first row */
  group?: number;
  /** pale: the press says this reason and does nothing */
  dim?: string;
}

/** the rows in their groups: given groups in order, the dangerous ones pulled out into one last group */
export function actionGroups<T extends ActionShape>(items: readonly T[]): T[][] {
  const order: number[] = [];
  const by = new Map<number, T[]>();
  const danger: T[] = [];
  for (const it of items) {
    if (it.danger) {
      danger.push(it);
      continue;
    }
    const g = it.group ?? 0;
    if (!by.has(g)) {
      by.set(g, []);
      order.push(g);
    }
    by.get(g)!.push(it);
  }
  const groups = order.map((g) => by.get(g)!);
  return danger.length ? [...groups, danger] : groups;
}

/** the rows in the order they are drawn (for a test or a screen reader's count) */
export function actionOrder<T extends ActionShape>(items: readonly T[]): T[] {
  return actionGroups(items).flat();
}

export type ActionPlan = { run: boolean; close: boolean; toast: boolean; why?: string };

/** what a press does: a pale row only says why; a step opens its page; an action runs, closes the sheet and gives «Вернуть» */
export function actionPress(it: ActionShape): ActionPlan {
  if (it.dim) return { run: false, close: false, toast: true, why: it.dim };
  if (it.next) return { run: true, close: !!it.screen, toast: false };
  return { run: true, close: true, toast: true };
}

/** the line under the title: a pale row shows its reason there up front («Скопировать ссылку · Нужна сеть», mockup A of #3388) */
export function actionSubtitle(it: { subtitle?: string; dim?: string }): string | undefined {
  return it.dim ?? it.subtitle;
}
