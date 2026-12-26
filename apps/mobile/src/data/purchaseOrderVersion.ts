/**
 * #5257: the version of a purchase order and an op that goes to the server twice. The phone counts the order's row_version
 * itself — one step for each of its own ops; when an answer is lost (no network, the app closed) the op goes again, and a
 * second step on the server would leave the phone behind: the next «Отметить получение» would be refused as stale though
 * nobody else touched the order. So before an op writes again, the server's order is compared with what this person's op —
 * or a later one of the same queue (after a reload several go again) — would have left there. The same person, the very
 * version and the very content: it is there already. Anything else is someone's edit and stays a conflict (po_stale).
 * Pure: test/opsPurchaseOrderRepeat.test.ts.
 */
import type { Op } from "@/cloud/ops";
import type { DB, PurchaseOrder, PurchaseOrderLine } from "./types";
import { PO_LINE_SNAPSHOT, poLineToRow, poToRow } from "@/features/purchaseOrderRows";
import { linesEditable, withoutSending } from "@/features/purchaseOrders";

export type PoOp = Extract<Op, { k: "po.save" | "po.receive" | "po.unsend" }>;
/** the order on the server now: its row and its lines (not the ones taken out) */
export type PoOnServer = { row: Record<string, unknown>; lines: readonly Record<string, unknown>[] };

const isPoOp = (op: Op): op is PoOp => op.k === "po.save" || op.k === "po.receive" || op.k === "po.unsend";
const orderIdOf = (op: PoOp) => (op.k === "po.save" ? op.order.id : op.id);

/** the ops on the same order that wait behind this one, in their order (none for an op that is not an order's) */
export function laterOrderOps(op: Op, behind: readonly Op[]): PoOp[] {
  if (!isPoOp(op)) return [];
  const id = orderIdOf(op);
  return behind.filter((x): x is PoOp => isPoOp(x) && orderIdOf(x) === id);
}

/**
 * #5318: the server refused this person's save or sending of the order (the store took it and what was built on it out of the queue): the phone
 * still shows his version, the server has another one. Until it is read nothing made from it is written — the version says so (as
 * estimateClient STALE_ROW); a read puts the server's.
 */
const UNREAD_ROW = -1;
export const isUnreadOrder = (o: Pick<PurchaseOrder, "rowVersion"> | undefined): boolean => o?.rowVersion === UNREAD_ROW;
export const withUnreadOrder = (d: DB, id: string): DB =>
  d.purchaseOrders?.some((o) => o.id === id) ? { ...d, purchaseOrders: d.purchaseOrders.map((o) => (o.id === id ? { ...o, rowVersion: UNREAD_ROW } : o)) } : d;

/** the version the order has right after the op (undefined — the phone did not know the version) */
const versionAfter = (op: PoOp): number | undefined =>
  op.k === "po.save" ? op.order.rowVersion : op.rowVersion === undefined ? undefined : op.rowVersion + 1;

/** a quantity as the server keeps it: numeric(12, 3), the 4th digit rounded away */
const sameQty = (a: unknown, b: unknown) => Math.abs(Number(a) - Number(b)) <= 0.0005 + 1e-9;

const RECEIVING = ["sent", "partially_received", "received"];
const same = (key: string, mine: unknown, theirs: unknown): boolean => {
  if (mine === null || mine === undefined || theirs === null || theirs === undefined) return (mine ?? null) === (theirs ?? null);
  // the server writes a time its own way (+00:00, no trailing zeros)
  if (key === "sent_at") return Date.parse(String(mine)) === Date.parse(String(theirs));
  if (key === "qty") return sameQty(mine, theirs);
  if (key === "bom_qty") return Number(mine) === Number(theirs);
  // #5318: numeric(14, 4) both ways
  if (key === "pack_size") return Number(mine) === Number(theirs);
  // the receiving statuses are po_receive's: a save never moves an order between them (t26_po_guard)
  if (key === "status" && RECEIVING.includes(String(mine))) return RECEIVING.includes(String(theirs));
  return String(mine) === String(theirs);
};
/** #5318: a server before 20261226290000 has no such columns (the row was read whole: not there at all) — nothing to compare */
const notYet = (key: string, theirs: Record<string, unknown>) => !(key in theirs) && (PO_LINE_SNAPSHOT as readonly string[]).includes(key);
const sameRow = (mine: Record<string, unknown>, theirs: Record<string, unknown>) => Object.entries(mine).every(([k, x]) => notYet(k, theirs) || same(k, x, theirs[k]));

/** the line on the server is this one */
export const poLineIsThere = (l: PurchaseOrderLine, theirs: Record<string, unknown>, orderId: string, companyId: string): boolean => sameRow(poLineToRow(l, orderId, companyId), theirs);
/** the order's lines on the server are the ones this save writes */
export const poLinesAreThere = (o: PurchaseOrder, now: PoOnServer, companyId: string): boolean =>
  now.lines.length === o.lines.length && o.lines.every((l) => now.lines.some((x) => x.id === l.id && poLineIsThere(l, x, o.id, companyId)));

export const poHeaderIsThere = (o: PurchaseOrder, now: PoOnServer, companyId: string): boolean => sameRow(poToRow(o, companyId), now.row);
/** the header and the lines on the server are the ones this save writes (the lines — only when it writes them) */
export function poContentIsThere(op: Extract<PoOp, { k: "po.save" }>, now: PoOnServer, companyId: string): boolean {
  const o = op.order;
  return poHeaderIsThere(o, now, companyId) && (!linesEditable(o) || poLinesAreThere(o, now, companyId));
}

/**
 * is the server's order the one this person's ops leave: `ops` — the op being sent and the later ones, in their order. It
 * stands at one of them when the version and the person are that op's, its quantities are there (a marking), and so is
 * everything the last save up to it wrote.
 */
export function poOpsAreThere(ops: readonly PoOp[], now: PoOnServer, companyId: string, userId: string): boolean {
  if (now.row.updated_by !== userId) return false;
  let save: Extract<PoOp, { k: "po.save" }> | undefined;
  for (const op of ops) {
    if (op.k === "po.save") save = op;
    // #5411: the sending taken back: what the save wrote, as a draft
    if (op.k === "po.unsend" && save) save = { ...save, order: withoutSending(save.order) };
    if (versionAfter(op) !== Number(now.row.row_version)) continue;
    const marked = op.k === "po.save" || (op.k === "po.unsend" ? now.row.status === "draft" : op.lines.length > 0 && op.lines.every((l) => now.lines.some((x) => x.id === l.id && sameQty(x.received_qty, l.received))));
    if (marked && (!save || poContentIsThere(save, now, companyId))) return true;
  }
  return false;
}
