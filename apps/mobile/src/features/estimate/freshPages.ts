/** #5555: the opened draft whose module pages are not what they should be now — with the document to save; null — nothing to do. Pure (RecountDrafts.tsx saves it) */
import type { DB, Estimate, EstimateDoc, Role } from "@/data/types";
import { isForeign } from "@/features/foreignDeal";
import { pageCopiesOf, withModulePages } from "@/modules/registry";
import { exemptDoc } from "@/features/estimateDoc";
import { hasPhoto } from "./drawingPage";

/** the estimate this screen shows: its own screen, or the panel beside the list on 1280 */
export const openedEstimate = (path: string, open?: unknown): string | undefined => {
  const [a, b, c] = path.split("/").filter(Boolean);
  if (a === "estimate" && b && b !== "new" && !c) return b;
  return a === "estimates" && typeof open === "string" && open ? open : undefined;
};

/** the document with the pages of now; null — they are so already, or it is no draft with a document of ours */
export function freshPages(db: DB, e: Pick<Estimate, "id" | "status" | "doc" | "customerId" | "propertyId">): EstimateDoc | null {
  if (e.status !== "draft" || !e.doc) return null;
  const doc = withModulePages(db, { id: e.id, customerId: e.customerId, propertyId: e.propertyId, doc: e.doc });
  return doc === e.doc ? null : doc;
}

export function staleHere(db: DB, path: string, open?: unknown): { id: string; customerId: string; propertyId: string; title: string; doc: EstimateDoc; leadId?: string } | null {
  const id = openedEstimate(path, open), e = id ? db.estimates.find((x) => x.id === id) : undefined;
  if (!e || isForeign(e) || e.pricesHidden) return null;
  const doc = freshPages(db, e);
  return doc && { id: e.id, customerId: e.customerId, propertyId: e.propertyId, title: e.title, doc, ...(e.leadId ? { leadId: e.leadId } : {}) };
}

/**
 * The send itself, once the message's window has opened: the draft goes as it is NOW — while the window stood open it may have been edited (another phone, the app's own recount),
 * and what this screen read before would be written over that. Saved first only when it must be another one: a client become tax exempt (04 §12), a page with the drawing that is
 * not of now. Null — the estimate is another client's meanwhile (#5243): neither saved nor sent.
 */
export function sendAsNow<U>(store: { dbNow: () => DB; estimateStillOf: (id: string, seen: string) => boolean; saveEstimate: (x: { id: string; customerId: string; propertyId: string; title: string; doc: EstimateDoc; leadId?: string }) => unknown; sendEstimate: (id: string, token: string, seen: string) => U }, id: string, r: { token: string; seen: string }): U | null {
  if (!store.estimateStillOf(id, r.seen)) return null;
  const db = store.dbNow(), e = db.estimates.find((x) => x.id === id);
  if (e?.status === "draft" && e.doc) {
    const free = exemptDoc(e.doc, db.customers.find((c) => c.id === e.customerId)?.taxExempt), doc = freshPages(db, { ...e, doc: free }) ?? free;
    if (doc !== e.doc) store.saveEstimate({ id, customerId: e.customerId, propertyId: e.propertyId, title: e.title, doc, ...(e.leadId ? { leadId: e.leadId } : {}) });
  }
  return store.sendEstimate(id, r.token, r.seen);
}

/** the copies that are not there, of the open estimates of this person's to write; `tried` — those that could not be made on this phone: nobody is asked about them again. Pure */
export function missingCopies(db: DB, role: Role, tried: ReadonlySet<string> = new Set()) {
  const have = new Map((db.files ?? []).map((f) => [f.id, f])), seen = new Set<string>();
  return db.estimates
    .filter((e) => (e.status === "draft" || e.status === "sent") && !isForeign(e) && !e.pricesHidden && (role !== "tech" || e.createdBy === db.me))
    .filter((e) => (Array.isArray(e.doc?.pages) ? e.doc!.pages! : []).some((p) => p?.photo && hasPhoto(p) && !tried.has(p.photo.file) && (!have.get(p.photo.file) || have.get(p.photo.file)!.upload)))
    .flatMap((e) => pageCopiesOf(db, e))
    .filter(({ copy }) => { const f = have.get(copy.file); return (!f || !!f.upload) && !tried.has(copy.file) && !seen.has(copy.file) && !!seen.add(copy.file); });
}
