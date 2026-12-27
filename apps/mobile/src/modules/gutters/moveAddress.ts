/**
 * #5511: a measurement goes to an address — chosen in «Привязать» / «Сменить адрес», or the estimate's own (the card's banner). The
 * measurement and its estimate never part in silence:
 * - its estimate that has not gone to the client yet and stands on this measurement alone goes to the same address (its address, its drawing's
 *   sheet, the title the app gave it) — all with one «Вернуть»;
 * - a sent or a signed one, one that holds another measurement too, one of another client, one this person may not change — stays as it is and is given back
 *   (`left`): the toast says so, and the measurement's card keeps saying it (`estimateElsewhere`).
 * A lead of the SAME client stays the measurement's lead; an address of another client — the address only (as `relink`).
 */
import type { DB, Estimate, Property } from "@/data/types";
import { clientOpened } from "@/data/estimateClient";
import type { GuardedUndo } from "@/data/undo";
import { sentOnceAt } from "@/features/estimateStatus";
import { propertyTitle } from "@/features/properties";
import type { DictKey } from "@/i18n";
import type { MeasurementRow } from "./canvas/model";
import { gutterData, measurementOf, relink, undoAll } from "./data";
import { estimateOfMeasurement, estimatesOf, measurementsOfEstimate, pageIdOf, withMeasurementPage } from "./estimateLink";
import { headOfEstimate, type EstimateStore } from "./view/estimateInput";

export interface MovedAddress {
  undo: GuardedUndo | null;
  /** its estimate went along */
  moved: boolean;
  /** an estimate of it that stays at another address */
  left?: Estimate;
}

/** may this estimate go to the new address with its measurement */
function goesAlong(db: DB, e: Estimate, p: Property, w: { role: string; me?: string }): boolean {
  if (e.status !== "draft" || sentOnceAt(e) || !e.doc || e.customerId !== p.customerId) return false;
  if (measurementsOfEstimate(gutterData(db), e).length !== 1) return false;
  // the server's app.can_edit_estimate: the office, or a tech on his own draft
  return w.role !== "tech" || (!!e.createdBy && e.createdBy === w.me);
}

/** the app's own title follows the address («Gutters — 12 Oak St», «… (2)»); one a person typed stays */
const retitled = (title: string, was: string, now: string) => (title === was || (title.startsWith(`${was} (`) && /^ \(\d+\)$/.test(title.slice(was.length))) ? now : title);

export function moveAddress(store: EstimateStore, measurementId: string, p: Property): MovedAddress {
  const found = measurementOf(gutterData(store.db), measurementId);
  if (!found) return { undo: null, moved: false };
  const { m, elements } = found;
  // the address may have been made a moment ago: this render's store does not have it yet
  const db: DB = store.db.properties.some((x) => x.id === p.id) ? store.db : { ...store.db, properties: [...store.db.properties, p] };
  const lead = m.leadId ? db.leads.find((l) => l.id === m.leadId) : undefined;
  const to = { propertyId: p.id, ...(lead?.customerId === p.customerId ? { leadId: lead.id } : {}) };
  const undos: unknown[] = [relink(store, measurementId, to)];
  if (!undos[0] && m.propertyId !== p.id) return { undo: null, moved: false }; // the module is off: nothing is written, the estimate neither
  const at: MeasurementRow = { ...m, propertyId: p.id, leadId: to.leadId ?? null };
  let moved = false;
  let left: Estimate | undefined;
  for (const e of estimatesOf(db, measurementId)) {
    if (e.propertyId === p.id || e.status === "declined") continue;
    if (!goesAlong(db, e, p, { role: store.role, me: db.me })) {
      left = left ?? e;
      continue;
    }
    const was = headOfEstimate({ ...store, db }, m, elements);
    const now = headOfEstimate({ ...store, db }, at, elements);
    const page = now.page && e.doc!.pages?.some((x) => x?.id === pageIdOf(measurementId)) ? now.page : undefined;
    undos.push(store.saveEstimate({
      id: e.id, customerId: e.customerId, propertyId: p.id, clientFrom: clientOpened(e),
      title: retitled(e.title, was.title, now.title),
      doc: page ? withMeasurementPage(e.doc!, measurementId, page) : e.doc!,
      ...(e.leadId ? { leadId: e.leadId } : {}),
    }));
    moved = true;
  }
  return { undo: undos.some((u) => u != null) ? undoAll(store, undos) : null, moved, ...(left ? { left } : {}) };
}

/** what the toast says of it: both went («Адрес замера и сметы: …»), the estimate stays («… Смета EST-0006 осталась на прежнем») or there is none */
export function movedSaid(t: (k: DictKey, p?: Record<string, string>) => string, r: MovedAddress, p: Property): string {
  const place = propertyTitle(p) || t("lead.noAddress");
  if (r.left) return r.left.number ? t("mod.gutters.addr.left", { place, n: r.left.number }) : t("mod.gutters.addr.leftNoNum", { place });
  return t(r.moved ? "mod.gutters.addr.doneEst" : "mod.gutters.addr.done", { place });
}

/** the measurement's estimate at ANOTHER address than the measurement (moved after it was sent, or the estimate's address was changed) */
export function estimateElsewhere(db: Pick<DB, "estimates" | "properties">, m: Pick<MeasurementRow, "id" | "propertyId">): { estimate: Estimate; place: Property } | null {
  const e = m.propertyId ? estimateOfMeasurement(db, m.id) : undefined;
  if (!e || e.propertyId === m.propertyId) return null;
  const place = db.properties.find((x) => x.id === e.propertyId);
  return place ? { estimate: e, place } : null;
}
