/**
 * #5314: the open choices of an estimate's and a job's measurements — for the estimate's banner and the supplier order's hold. The drawing is
 * the truth (chosen there — gone here at once), never the written lines. Pure.
 */
import type { DB, Estimate, Job } from "@/data/types";
import type { DictKey } from "@/i18n";
import { lineOpen, shownQtyUnit, unsummed } from "@/features/estimateDoc";
import type { ModuleHold, ModuleNote } from "../registry";
import { fromElements } from "./canvas/model";
import { anyOpen, openOf, pricedOpen, type OpenChoices } from "./canvas/undecided";
import { gutterData } from "./data";
import { measurementsOfEstimate } from "./estimateLink";
import { openList } from "./openText";
import { jobMeasurements } from "./purchase";

const DRAW = "/module/gutters/draw";
export interface OpenMeasurement { id: string; open: OpenChoices }
const openOfMeasurement = (db: Pick<DB, "moduleData">, id: string): OpenChoices => openOf(fromElements(gutterData(db as DB).elements.filter((x) => x.measurementId === id)));
const firstOpen = (db: Pick<DB, "moduleData">, ids: readonly string[]): OpenMeasurement | null => {
  for (const id of ids) {
    const open = openOfMeasurement(db, id);
    if (anyOpen(open)) return { id, open };
  }
  return null;
};
export const openOfEstimate = (db: DB, e: Estimate) => firstOpen(db, measurementsOfEstimate(db.moduleData?.gutters, e).map((m) => m.id));
const hold = (x: OpenMeasurement): ModuleHold => ({ titleKey: "mod.gutters.open.title", what: (t) => openList(t, x.open), href: `${DRAW}?m=${encodeURIComponent(x.id)}&choose=1&from=doc` });
/** the feet that have no price: «gutter 56′ · downspout 10′» */
function openFeet(e: Estimate): string {
  const lines = (e.doc?.options ?? []).slice(0, 1).flatMap((o) => o.lines);
  return lines.filter((l) => lineOpen(l) && /part=(gutter|downspout)\b/.test(String((l.source as { key?: string }).key))).map((l) => `${String((l.source as { key?: string }).key).includes("part=downspout") ? "downspout" : "gutter"} ${shownQtyUnit(l.quantity, l.unit)}`).join(" · ");
}
export function openNote(x: OpenMeasurement, e: Estimate): ModuleNote | null {
  // what the client has in hand is priced as it went: a drawing opened again after it says «Замер изменился» — never «нет суммы» here
  if (e.status === "sent" && anyOpen(pricedOpen(x.open)) && !unsummed(e)) return null;
  // a company that prices each colour apart has no price until the colour is chosen either (spec 89 §3 п.4): its lines say so
  const byColour = (e.doc?.options ?? []).some((o) => o.lines.some((l) => lineOpen(l) && ((l.source as { open?: string[] }).open ?? []).includes("color")));
  const priced = byColour ? x.open : pricedOpen(x.open);
  const stops = anyOpen(priced);
  const words = [...new Set([...priced.run, ...priced.ds])];
  const one = words.length === 1 && x.open.run.length + x.open.ds.length === 1;
  return {
    id: "open",
    labelKey: "mod.gutters.open.choose",
    hintKey: stops ? "mod.gutters.open.estStops" : "mod.gutters.open.estColor",
    hold: {
      ...hold(x),
      stops,
      step: (t) => t((one ? `mod.gutters.open.step.${words[0]}` : "mod.gutters.open.step.many") as DictKey),
      unsummed: (t) => t(words.length === 1 ? "mod.gutters.open.sum1" : "mod.gutters.open.sumN", { what: words.map((w) => t(`mod.gutters.open.w.${w}` as DictKey)).join(", "), where: openFeet(e) }),
    },
  };
}
export function openOfJob(db: DB, job: Job): ModuleHold | null {
  const x = firstOpen(db, jobMeasurements(db, job));
  return x ? hold(x) : null;
}
