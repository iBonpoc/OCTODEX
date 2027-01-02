/**
 * #5245: whose estimate a save says it is. A save names the client and the address the estimate had ON THIS PHONE when the editor
 * opened (`clientFrom`) and the ones it has now. The same — the person did not touch the client: the server's one stays, whoever he is.
 * Another — the person chose him: the server writes him and the lines together, only while it still has the first one
 * (save_estimate_for_client); refused — the later saves counted for the chosen client go with it, one card. Pure: test/estimateClient.test.ts.
 */
import type { Op } from "@/cloud/ops";
import { sameClient } from "@/features/clients";
import type { DB, Estimate, EstimateClientAt, EstimateClientOpened, ID } from "./types";
import { sameRun, type OwnedItem, type Owner } from "./outboxOwner";

type SaveOp = Extract<Op, { k: "estimate.save" }>;
export const samePair = (a: EstimateClientAt, b: EstimateClientAt) => a.customerId === b.customerId && a.propertyId === b.propertyId;
const isMine = (o: OwnedItem, who: Owner | null) => !!who && (!o.owner || (o.owner.userId === who.userId && o.owner.companyId === who.companyId));

/** the person changed the client (or the address) in this save; an op of an older build does not say — false */
export const changesClient = (op: Op): op is SaveOp & { clientFrom: EstimateClientAt } =>
  op.k === "estimate.save" && !!op.clientFrom && !samePair(op.clientFrom, op);

/** what an editor opens with: the estimate's client now, and — chosen on this phone and not on the server yet — the one the server knows */
export const clientOpened = (e: Pick<Estimate, "customerId" | "propertyId" | "clientUnsent">): EstimateClientOpened =>
  ({ customerId: e.customerId, propertyId: e.propertyId, ...(e.clientUnsent ? { unsent: e.clientUnsent } : {}) });

/**
 * the client a save of the estimate goes with. `given` — what the editor has, with what it was opened with (`from`); without `from` (a module,
 * the card) the client is not that screen's to change — the estimate's own. `locked` — an estimate that went out keeps its client (#2406).
 */
export function clientOfSave(
  db: Pick<DB, "customers">, prev: Pick<Estimate, "customerId" | "propertyId"> | undefined,
  given: EstimateClientAt & { from?: EstimateClientOpened }, locked: boolean,
): EstimateClientAt & { from?: EstimateClientAt } {
  if (!prev) return { customerId: given.customerId, propertyId: given.propertyId };
  const now = { customerId: prev.customerId, propertyId: prev.propertyId };
  if (locked || !given.from) return { ...now, from: now };
  // opened with a client the server did not have yet, and the estimate is not his now (refused, discarded, another one there): the lines were
  // counted for him — the save says «from the server's first client to him» again, never «nobody touched the client»
  const { unsent, customerId, propertyId } = given.from;
  const his = sameClient(db, customerId, prev.customerId) && (propertyId === prev.propertyId || unsent?.customerId !== customerId);
  const from = unsent && !his ? unsent : { customerId, propertyId };
  return samePair(from, given) ? { ...now, from: now } : { customerId: given.customerId, propertyId: given.propertyId, from };
}

/**
 * #5245 С6: the client an open editor goes over to. The estimate has another one now (a moved lead, an edit on another phone) and the person
 * chose none here — the save would leave the estimate's own (clientOfSave), so the screen, the tax and the Terms are his already. Undefined —
 * nothing to change, or the choice is the person's.
 */
export function clientToFollow(db: Pick<DB, "customers">, live: EstimateClientAt | undefined, shown: EstimateClientAt, from: EstimateClientOpened | undefined, locked: boolean): EstimateClientAt | undefined {
  if (!live || !from || samePair(live, shown)) return undefined;
  const now = { customerId: live.customerId, propertyId: live.propertyId };
  return samePair(clientOfSave(db, live, { ...shown, from }, locked), now) ? now : undefined;
}

/** the client the server knows, while the phone shows another one chosen here (none — they are the same) */
export function unsentClient(prev: Pick<Estimate, "customerId" | "propertyId" | "clientUnsent"> | undefined, at: EstimateClientAt, from: EstimateClientAt | undefined): EstimateClientAt | undefined {
  if (!prev || !from) return undefined;
  const first = prev.clientUnsent ?? (samePair(from, at) ? undefined : from);
  return first && !samePair(first, at) ? first : undefined;
}

/** the version of an estimate whose lines on the phone the server refused: no save made from them passes until the estimate is read again */
const STALE_ROW = -1;
export const isStaleVersion = (e: Pick<Estimate, "serverVersion"> | undefined): boolean => e?.serverVersion?.rowVersion === STALE_ROW;

/** the later saves that go on from the client this one chose (counted for him), and the one that goes back to the first client, if any. One sent
 *  again from a card was typed before this one and does not hold it (#5618, sameRun): never of its chain */
export function clientChain(items: readonly OwnedItem[], who: Owner | null, item: OwnedItem, db: Pick<DB, "customers"> = { customers: [] }): { later: OwnedItem[]; back?: OwnedItem } {
  const op = item.op;
  const later: OwnedItem[] = [];
  if (!changesClient(op)) return { later };
  const first = op.clientFrom;
  let at = op.customerId;
  for (const o of items.slice(items.findIndex((x) => x.id === item.id) + 1)) {
    if (o.op.k !== "estimate.save" || o.op.id !== op.id || !isMine(o, who) || !sameRun(o, item)) continue;
    if (!sameClient(db, at, (o.op.clientFrom ?? o.op).customerId)) break; // made with the client the server has: not of this change
    // back: from another client, or to the first address too (an edit after a change of the address alone goes on from it)
    if (sameClient(db, first.customerId, o.op.customerId) && (o.op.propertyId === first.propertyId || !sameClient(db, first.customerId, at))) return { later, back: o };
    later.push(o);
    at = o.op.customerId;
  }
  return { later };
}

/**
 * a save that changed the client leaves the queue for good (refused, or «Отменить изменение…»), and with it the later ones of clientChain:
 * `card` is the last of them (each save carries the whole estimate). A save that goes BACK to the first client stays: it is the person's last
 * word, and to the server it changes no client now (`back` — its id).
 */
export function dropClientSave(items: readonly OwnedItem[], who: Owner | null, item: OwnedItem, db?: Pick<DB, "customers">): { items: OwnedItem[]; gone: OwnedItem[]; card: OwnedItem; back?: ID } {
  const { later, back } = clientChain(items, who, item, db);
  const gone = [item, ...later];
  const ids = new Set(gone.map((g) => g.id));
  const from = changesClient(item.op) ? item.op.clientFrom : undefined;
  return {
    items: items.filter((x) => !ids.has(x.id)).map((x) => (x.id === back?.id && x.op.k === "estimate.save" ? { ...x, op: { ...x.op, clientFrom: from } } : x)),
    gone, card: gone[gone.length - 1]!, ...(back ? { back: back.id } : {}),
  };
}

/** the phone shows the first client again at once; the lines there are still the refused ones — nothing made from them is saved (STALE_ROW) */
export function withFirstClient(d: DB, op: SaveOp): DB {
  const from = op.clientFrom;
  if (!from || !d.estimates.some((e) => e.id === op.id)) return d;
  return { ...d, estimates: d.estimates.map((e) => (e.id === op.id ? { ...e, ...from, clientUnsent: e.clientUnsent && !samePair(e.clientUnsent, from) ? e.clientUnsent : undefined, serverVersion: { versionId: op.base?.versionId ?? op.versionId, rowVersion: STALE_ROW } } : e)) };
}

/** a save that wrote the client is on the server: he is the one it knows now (the phone may show another, chosen after). #5571: so did the
 *  save of a new estimate (it names no first client) — the changes of him made while it waited are in it */
export function withSentClient(d: DB, op: Op): DB {
  if (op.k !== "estimate.save" || (op.clientFrom && !changesClient(op))) return d;
  const e = d.estimates.find((x) => x.id === op.id);
  if (!e?.clientUnsent) return d;
  const at = { customerId: op.customerId, propertyId: op.propertyId };
  return { ...d, estimates: d.estimates.map((x) => (x.id === e.id ? { ...x, clientUnsent: samePair(x, at) ? undefined : at } : x)) };
}
