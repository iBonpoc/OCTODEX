/**
 * #5173: the crew's ticks on the sheet («загрузили», «сделали») — a help for the hands of this phone, not a record: nothing is written off,
 * nobody else sees them (the stock's «Забрал» is #5318). Kept through a reload and offline, the last jobs only. Pure.
 */
export type CrewMarks = { job: string; done: string[] }[];
export const CREW_MARKS_KEY = "octo.mod.gutters.crewMarks.v1";
/** jobs whose ticks are kept: a sheet of a month ago needs none */
const KEEP = 20;
/** the tick stands on the thing AND its quantity: the estimate asks for more — it is not loaded yet, the tick is gone */
export const markKey = (r: { id: string; value: string }): string => `${r.id}|${r.value}`;

export const marksOf = (m: CrewMarks, job: string): ReadonlySet<string> => new Set(m.find((x) => x.job === job)?.done ?? []);
export function withMark(m: CrewMarks, job: string, id: string, done: boolean): CrewMarks {
  const set = new Set(marksOf(m, job));
  if (done) set.add(id);
  else set.delete(id);
  return [{ job, done: [...set] }, ...m.filter((x) => x.job !== job)].slice(0, KEEP);
}
export const validMarks = (v: unknown): v is CrewMarks => Array.isArray(v) && v.every((x) => !!x && typeof x.job === "string" && Array.isArray(x.done));
