/** #5555: the opened draft whose module pages are not what they should be now — with the document to save; null — nothing to do. Pure (RecountDrafts.tsx saves it) */
import type { DB, Estimate, EstimateDoc, Role } from "@/data/types";
import { isForeign } from "@/features/foreignDeal";
import { pageCopiesOf, withModulePages } from "@/modules/registry";
import { hasPhoto } from "./drawingPage";

/** the estimate this screen shows: its own screen, or the panel beside the list on 1280 */
export const openedEstimate = (path: string, open?: unknown): string | undefined => {
  const [a, b, c] = path.split("/").filter(Boolean);
  if (a === "estimate" && b && b !== "new" && !c) return b;
  return a === "estimates" && typeof open === "string" && open ? open : undefined;
};

/** the document with the pages of now; null — they are so already, or it is no draft with a document of ours */
export function freshPages(db: DB, e: Pick<Estimate, "id" | "status" | "doc">): EstimateDoc | null {
  if (e.status !== "draft" || !e.doc) return null;
  const doc = withModulePages(db, { id: e.id, doc: e.doc });
  return doc === e.doc ? null : doc;
}

export function staleHere(db: DB, path: string, open?: unknown): { id: string; customerId: string; propertyId: string; title: string; doc: EstimateDoc; leadId?: string } | null {
  const id = openedEstimate(path, open), e = id ? db.estimates.find((x) => x.id === id) : undefined;
  if (!e || isForeign(e) || e.pricesHidden) return null;
  const doc = freshPages(db, e);
  return doc && { id: e.id, customerId: e.customerId, propertyId: e.propertyId, title: e.title, doc, ...(e.leadId ? { leadId: e.leadId } : {}) };
}

/** the copies that are not there, of the open estimates of this person's to write. Pure */
export function missingCopies(db: DB, role: Role) {
  const have = new Map((db.files ?? []).map((f) => [f.id, f])), seen = new Set<string>();
  return db.estimates
    .filter((e) => (e.status === "draft" || e.status === "sent") && !isForeign(e) && !e.pricesHidden && (role !== "tech" || e.createdBy === db.me))
    .filter((e) => (Array.isArray(e.doc?.pages) ? e.doc!.pages! : []).some((p) => p?.photo && hasPhoto(p) && (!have.get(p.photo.file) || have.get(p.photo.file)!.upload)))
    .flatMap((e) => pageCopiesOf(db, e))
    .filter(({ copy }) => { const f = have.get(copy.file); return (!f || !!f.upload) && !seen.has(copy.file) && !!seen.add(copy.file); });
}
