import { useCallback, useMemo, useRef, useState } from "react";
import type { TypedEvent } from "@/ui/numberInput";
import type { TotalsRow } from "./totalsModes";

/**
 * #5051: what is typed in the estimate's totals rows (and in the tax row of an order to a supplier) and does not count — ONE rule for
 * all of them. A press of «Отправить» / «Готово» first takes the focus out of the field: the field shows the kept value again, and the
 * press used to find nothing wrong (10 % typed over with «150» went out as 10 %). So a wrong text is remembered past the leaving:
 * - `open` — unfinished («.»): no words yet, but it is not the value; `openLeft` — left so: still no words (a line that comes under the
 *   row at the leaving moves the button from under the finger, and the press is lost), the press says them;
 * - `wrong` — the words are under the row;
 * - `left` — the person left it: the kept value is in the field, the words stay («Осталось 10 %»);
 * - `seen` — the cursor is in the field again, the kept value in front of the person, since `at`. The stopped press puts the cursor there
 *   ITSELF, so a double press is not an answer: less than `SEEN_MS` there and the press still stops (left that soon — `left` again);
 * - `passed` — seen and gone on: nothing stops, the words are not red any more — a quiet line of the same height (were it taken away at
 *   the leaving, the button would move from under the finger).
 * A right text, the row turned to another mode or a value set from outside — nothing to say.
 */
export type TypedState = "open" | "openLeft" | "wrong" | "left" | "seen" | "passed";
/** what the stopped press was going to do */
export type Did = "send" | "save";
export interface TypedRow {
  s: TypedState;
  /** a number past the ceiling: the words say the ceiling */
  over?: true;
  /** `seen`: since when (ms) */
  at?: number;
  /** the press that was stopped here: «Не отправлено — проверьте скидку» stands over the words until the field is typed in */
  told?: Did;
}
export type TypedRows = Partial<Record<TotalsRow, TypedRow>>;

/** how long the cursor is in the field before leaving it means «I saw what is kept»: longer than a double press, shorter than reading */
export const SEEN_MS = 700;

/** the rows as they stand on the screen */
const ORDER: readonly TotalsRow[] = ["discount", "tax", "deposit"];

const sawIt = (r: TypedRow, now: number) => now - (r.at ?? now) >= SEEN_MS;

function nextRow(was: TypedRow | undefined, e: TypedEvent, now: number): TypedRow | undefined {
  if (e === "right") return undefined;
  if (e === "open" || e === "wrong") return { s: e };
  if (e === "over") return { s: "wrong", over: true };
  if (!was) return undefined;
  const to = (s: TypedState, at?: number): TypedRow => ({ s, ...(was.over ? { over: true as const } : {}), ...(was.told ? { told: was.told } : {}), ...(at === undefined ? {} : { at }) });
  if (e === "enter") return was.s === "left" ? to("seen", now) : was.s === "openLeft" ? undefined : was;
  if (was.s === "open") return to("openLeft");
  if (was.s === "wrong") return to("left");
  if (was.s === "seen") return to(sawIt(was, now) ? "passed" : "left");
  return was;
}

export function nextTyped(rows: TypedRows, row: TotalsRow, e: TypedEvent, now: number): TypedRows {
  const was = rows[row];
  const next = nextRow(was, e, now);
  if (next === was || (next && was && next.s === was.s && next.over === was.over && next.at === was.at)) return rows;
  const { [row]: _gone, ...rest } = rows;
  return next ? { ...rest, [row]: next } : rest;
}

/** the rows that stop «Отправить» / «Готово», in the screen's order */
export const stoppingRows = (rows: TypedRows, now: number): TotalsRow[] =>
  ORDER.filter((k) => {
    const r = rows[k];
    return !!r && r.s !== "passed" && !(r.s === "seen" && sawIt(r, now));
  });

/** the press was stopped: an unfinished text gets its words too; `first` — the row the cursor goes to says what did not happen */
export const toldRows = (rows: TypedRows, first?: { row: TotalsRow; did: Did }): TypedRows =>
  ORDER.reduce<TypedRows>((r, k) => {
    const was = r[k];
    if (!was) return r;
    const { told: _old, ...rest } = was;
    return { ...r, [k]: { ...rest, s: was.s === "open" ? "wrong" : was.s === "openLeft" ? "left" : was.s, ...(first?.row === k ? { told: first.did } : {}) } };
  }, rows);

/** the words under the row: red while they ask for something, quiet once the person has gone on */
export const wordsOf = (r: TypedRow | undefined): "bad" | "quiet" | null => (!r || r.s === "open" || r.s === "openLeft" ? null : r.s === "passed" ? "quiet" : "bad");

/** the ref is read by the press: it comes right after the field was left, maybe before the screen is drawn again */
export function useTypedRows() {
  const [rows, setRows] = useState<TypedRows>({});
  const live = useRef(rows);
  const put = useCallback((next: TypedRows) => {
    if (next === live.current) return;
    live.current = next;
    setRows(next);
  }, []);
  return useMemo(
    () => ({
      rows,
      on: (row: TotalsRow) => (e: TypedEvent) => put(nextTyped(live.current, row, e, performance.now())),
      /** the rows that stop the press (their words are shown from now on); `did` — said at the first of them; none — said elsewhere
       *  (the open line comes first) */
      stop: (did?: Did) => {
        const out = stoppingRows(live.current, performance.now());
        put(toldRows(live.current, did && out[0] ? { row: out[0], did } : undefined));
        return out.map((row) => ({ row, over: !!live.current[row]?.over }));
      },
      clear: () => put({}),
    }),
    [rows, put],
  );
}
