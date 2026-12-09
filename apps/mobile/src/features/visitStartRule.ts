/**
 * #3780 п.4 (DS А8 «Время», З19): «Начало» выезда — ОДНО поле, без «− 10:00 AM +» под ним. Список — один, по времени
 * (as Apple Calendar, Jobber): every step of the day `from`…`to`; each row says what that start is — «свободно», «занято»
 * (who is busy then; the form's `formWarnings` rule) or «нерабочее время» (outside the company's hours / a day off). Past starts of
 * today are not offered (saving there is refused, `past`); the chosen minute is always in the list. Pure — test/visitStartRule.test.ts.
 */
import type { DB, ID, Visit } from "@/data/types";
import { atMinute, formWarnings, type Hours } from "./schedule";

export type StartItem = { minute: number; state: "free" | "busy" | "off"; busy?: Visit[] };

export function startItems(
  db: Pick<DB, "visits">,
  f: { techId: ID | ID[] | null; day: string; durationMin: number; exceptId?: ID },
  chosen: number,
  opts: { hours: Hours; from: number; to: number; now?: number; tz?: string },
): StartItem[] {
  const now = opts.now ?? Date.now();
  const step = Math.max(1, opts.hours.stepMin);
  const minutes = new Set<number>();
  for (let m = opts.from; m <= opts.to; m += step) minutes.add(m);
  minutes.add(chosen);
  const out: StartItem[] = [];
  for (const minute of [...minutes].sort((a, b) => a - b)) {
    const start = atMinute(f.day, minute, opts.tz);
    if (minute !== chosen && Date.parse(start) < now) continue;
    const w = formWarnings(db, { techId: f.techId, start, durationMin: f.durationMin, exceptId: f.exceptId }, { now, hours: opts.hours, tz: opts.tz });
    const busy = w.find((x) => x.key === "busy");
    if (busy && busy.key === "busy") out.push({ minute, state: "busy", busy: busy.visits });
    else if (w.some((x) => x.key === "outOfHours")) out.push({ minute, state: "off" });
    else out.push({ minute, state: "free" });
  }
  return out;
}
