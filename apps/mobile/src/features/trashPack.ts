/** #5432: the words of «Корзина» that need no screen — why it cannot be deleted, and the toast of a pack. Pure: test/trash.test.ts */
import type { DB } from "@/data/types";
import type { DictKey } from "@/i18n/ru";
import { trashBlock, type TrashBlock, type TrashCut } from "./trash";

/** the second line of the pale «Удалить» */
export const TRASH_NOTE = {
  signed: "c5432.note.signed", sentOnce: "c5432.note.sent", hasEstimate: "c5432.note.estimate", booked: "c5432.note.booked",
  wasBooked: "c5432.note.wasBooked", measured: "c5432.note.measured", hasDocs: "c5432.note.hasDocs",
} as const satisfies Record<TrashBlock, DictKey>;
/** the toast after a pack (DS Б14): how many went, how many stayed and — when it is the same for all of them — why. Never «в Корзине» when nothing went */
export function packSaid({ go, kept }: TrashCut, db: DB): { key: DictKey; params: Record<string, number>; why?: DictKey } {
  const n = go.length;
  const k = kept.length;
  if (!k) return { key: n > 1 ? "c5432.sel.gone" : n ? "c5432.gone.lead" : "c5432.sel.already", params: { n } };
  const why = new Set(kept.map((id) => { const b = trashBlock(db, "lead", id); return b && TRASH_NOTE[b]; }));
  const one = why.size === 1 ? [...why][0] : null;
  return { key: n ? (one ? "c5432.sel.partWhy" : "c5432.sel.part") : one ? "c5432.sel.zeroWhy" : "c5432.sel.zero", params: { n, k }, ...(one ? { why: one } : {}) };
}
