/**
 * #4450 (rule 34, DS §12.2а п.7): what «Связано» of an object's «⌄» has — its links (client → lead → estimate → job → invoice) and
 * the modules' rows of an estimate (Gutters «Чертёж»). One answer for the panel (`ObjectFold`: draw the group or not) and the group
 * (`RelatedBlock`): an estimate without a lead and a job still shows its drawing. Pure — test `test/relatedRows.test.ts`.
 */
import type { DB, Role } from "@/data/types";
import { relatedOf, type RelatedKind, type RelatedOf } from "@/features/related";
import { placeActions } from "@/modules/registry";

/** the modules' rows of «Связано»: only an estimate's (the module's place `estimate`) */
export function relatedModuleRows(db: DB, of: RelatedOf, role: Role) {
  const est = of.type === "estimate" ? db.estimates.find((x) => x.id === of.id) : undefined;
  return est ? placeActions("estimate", db.company, { role, estimateId: est.id, estimate: est }, undefined, db.moduleData) : [];
}

/** «Связано» has a row: a link the screen does not hide, or a module's row (`hide` is for the links only — a module's row is always shown) */
export function hasRelatedRows(db: DB, of: RelatedOf, role: Role, hide: RelatedKind[] = []): boolean {
  return relatedOf(db, of, role).some((l) => !hide.includes(l.kind)) || relatedModuleRows(db, of, role).length > 0;
}
