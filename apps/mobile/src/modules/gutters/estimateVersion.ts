/**
 * #5149: an estimate that was sent or signed is counted by the parts rule that wrote ITS lines — everywhere: the measurement's card and review,
 * the crew's sheet, the client's drawing, the supplier's order and the invoice's «Materials» say its number. Today's rule is for a new
 * estimate, for a draft after «Обновить смету» and for a measurement without a sent estimate. Pure — no cloud client (purchase.ts, the invoice's pages).
 */
import { computeGutterParts, dec, type GutterRulesOverride, type MeasurementInput, type PartQty } from "@octo/estimating-engine";
import type { DB, Estimate } from "@/data/types";
import { rulesOfVersion } from "./settings";
import { stickKey } from "./view/spec";

const KEY = "gutters";
type Src = { module?: unknown; measurementId?: unknown; engineVersion?: unknown; at?: unknown; gone?: unknown };
const sourcesOf = (e: Pick<Estimate, "doc"> | undefined, measurementId: string, first?: string): Src[] =>
  [...(e?.doc?.options ?? [])].sort((a, b) => Number(b.id === first) - Number(a.id === first)).flatMap((o) => o.lines)
    .map((l) => l.source as Src | undefined).filter((s): s is Src => s?.module === KEY && s.measurementId === measurementId);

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

/**
 * The parts by those rules. Before 10 ft a storey the sticks were cut from the common length and came out fewer than the estimate's feet
 * (50 against 80 ft): the order says the estimate's number too — never less than its line. By today's rules — the engine's as they are.
 */
export function partsByRules(m: MeasurementInput, over: GutterRulesOverride): PartQty[] {
  const parts = computeGutterParts(m, over).parts;
  if (over.dsPerStory !== false) return parts;
  const feet = new Map(parts.filter((p) => p.section === "downspouts" && !p.attrs.part && !p.attrs.stickIn).map((p) => [stickKey(p.attrs), Number(p.qty)]));
  return parts.map((p) => {
    const need = p.attrs.stickIn && p.section === "downspouts" ? Math.ceil(((feet.get(stickKey(p.attrs)) ?? 0) * 12) / Number(p.attrs.stickIn)) : 0;
    return need > Number(p.qty) ? { ...p, qty: dec(need).toString() } : p;
  });
}
