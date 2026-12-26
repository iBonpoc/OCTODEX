/**
 * #5149: what was sent or signed never changes by itself: its measurement — the card, the review, the canvas, the crew's sheet, the client's
 * drawing, the supplier's order, the invoice's «Materials» — is counted by the parts rule that wrote ITS lines, and says what it said then
 * (before version 16 — 46′ in the review, 50 ft ordered, 80 ft in the estimate: coordinator 23.12). Today's rule, one number everywhere, is for
 * a new estimate, a draft after «Обновить смету» and a measurement without a sent estimate. Pure — no cloud client (purchase.ts, the invoice's pages).
 */
import type { GutterRulesOverride } from "@octo/estimating-engine";
import type { DB, Estimate } from "@/data/types";
import { rulesOfVersion } from "./settings";

const KEY = "gutters";
type Src = { module?: unknown; measurementId?: unknown; engineVersion?: unknown; at?: unknown; gone?: unknown; removal?: unknown };
const sourcesOf = (e: Pick<Estimate, "doc"> | undefined, measurementId: string, first?: string): Src[] =>
  [...(e?.doc?.options ?? [])].sort((a, b) => Number(b.id === first) - Number(a.id === first)).flatMap((o) => o.lines)
    .map((l) => l.source as Src | undefined).filter((s): s is Src => s?.module === KEY && (s.measurementId === measurementId || (!!s.removal && Object.hasOwn(s.removal as object, measurementId))));

/** when this measurement's lines were last written in the estimate ("" — not said) */
export const lastWrite = (e: Pick<Estimate, "doc">, measurementId: string): string =>
  sourcesOf(e, measurementId).reduce((m, s) => (typeof s.at === "string" && s.at > m ? s.at : m), "");

/** the estimate written last (the cloud lists estimates by id — a random order, review M8b №3); ties: the later in the list */
export const lastWritten = <E extends Pick<Estimate, "doc">>(list: readonly E[], measurementId: string): E | undefined =>
  list.reduce<E | undefined>((best, e) => (!best || lastWrite(e, measurementId) >= lastWrite(best, measurementId) ? e : best), undefined);

/** the version of the parts rule that wrote this measurement's lines — of the option the client signed first; a line kept by hand after its part
 *  was gone keeps an old version and does not count; none — older than the mark */
export const linesVersion = (est: Pick<Estimate, "doc" | "approval"> | undefined, measurementId: string): unknown =>
  sourcesOf(est, measurementId, est?.approval?.optionId).find((s) => !s.gone && s.engineVersion !== undefined)?.engineVersion;

/**
 * The rules this measurement is counted by for its estimate: the signed one, else the sent one (the last written of them). None — today's
 * rules. `draft` — the client's drawing: a draft not updated yet says what its lines say.
 */
export function estimateRules(db: Pick<DB, "estimates" | "company">, measurementId: string, draft = false): GutterRulesOverride | undefined {
  const mine = db.estimates.filter((e) => e.status !== "declined" && sourcesOf(e, measurementId).length > 0);
  const of = (...st: Estimate["status"][]) => lastWritten(mine.filter((e) => st.includes(e.status)), measurementId);
  const est = of("approved", "awaiting_countersign") ?? of("sent") ?? (draft ? of("draft") : undefined);
  return est ? rulesOfVersion(db.company?.modules?.[KEY]?.settings, linesVersion(est, measurementId)) : undefined;
}
