import { useCallback, useMemo, useRef, useState } from "react";
import type { TypedEvent } from "@/ui/numberInput";
import type { TotalsRow } from "./totalsModes";

/**
 * #5051: what is typed in the estimate's totals rows and does not count — ONE rule for all of them. A press of «Отправить» / «Готово»
 * first takes the focus out of the field: the field shows the kept value again, and the press used to find nothing wrong (10 % typed
 * over with «150» went out as 10 %). So a wrong text is remembered past the leaving:
 * - `open` — unfinished («.»): no words yet, but it is not the value; `openLeft` — left so: still no words (a line that comes under the
 *   row at the leaving moves the button from under the finger, and the press is lost), the press says them;
 * - `wrong` — the words are under the row;
 * - `left` — the person left it: the kept value is in the field, the words stay («Осталось 10 %»);
 * - `seen` — the person has been in the field again and saw what is kept: the words stay, nothing stops any more.
 * A right text, the row turned to another mode or a value set from outside — nothing to say.
 */
export type TypedState = "open" | "openLeft" | "wrong" | "left" | "seen";
export type TypedRows = Partial<Record<TotalsRow, TypedState>>;

/** the rows as they stand on the screen */
const ORDER: readonly TotalsRow[] = ["discount", "tax", "deposit"];

export function nextTyped(rows: TypedRows, row: TotalsRow, e: TypedEvent): TypedRows {
  const was = rows[row];
  const now: TypedState | undefined =
    e === "right" ? undefined
    : e === "enter" ? (was === "left" ? "seen" : was === "openLeft" ? undefined : was)
    : e === "left" ? (was === "open" ? "openLeft" : "left")
    : e;
  if (now === was) return rows;
  const { [row]: _gone, ...rest } = rows;
  return now ? { ...rest, [row]: now } : rest;
}

/** the rows that stop «Отправить» / «Готово», in the screen's order */
export const stoppingRows = (rows: TypedRows): TotalsRow[] => ORDER.filter((r) => !!rows[r] && rows[r] !== "seen");

/** the press was stopped: an unfinished text gets its words too */
export const toldRows = (rows: TypedRows): TypedRows => ORDER.reduce<TypedRows>((r, k) => (r[k] === "open" ? { ...r, [k]: "wrong" } : r[k] === "openLeft" ? { ...r, [k]: "left" } : r), rows);

/** the words under the row */
export const saysWrong = (s: TypedState | undefined): boolean => !!s && s !== "open" && s !== "openLeft";

/** the ref is read by the press: it comes right after the field was left, maybe before the screen is drawn again */
export function useTypedRows() {
  const [rows, setRows] = useState<TypedRows>({});
  const now = useRef(rows);
  const put = useCallback((next: TypedRows) => {
    if (next === now.current) return;
    now.current = next;
    setRows(next);
  }, []);
  return useMemo(
    () => ({
      rows,
      on: (row: TotalsRow) => (e: TypedEvent) => put(nextTyped(now.current, row, e)),
      /** the rows that stop the press (their words are shown from now on) */
      stop: () => {
        const out = stoppingRows(now.current);
        put(toldRows(now.current));
        return out;
      },
      clear: () => put({}),
    }),
    [rows, put],
  );
}
