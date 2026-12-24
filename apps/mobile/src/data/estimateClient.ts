/**
 * #5245: whose estimate a save says it is. A save names the client and the address the estimate had ON THIS PHONE when the editor
 * opened (`clientFrom`) and the ones it has now. The same — the person did not touch the client: the server's one stays, whoever he is.
 * Another — the person chose him: the server writes him and the lines together, only while it still has the first one
 * (save_estimate_for_client); refused — the later saves counted for the chosen client go with it, one card. Pure: test/estimateClient.test.ts.
 */
import type { Op } from "@/cloud/ops";
import { sameClient } from "@/features/clients";
import type { DB, Estimate, EstimateClientAt, ID } from "./types";
import type { OwnedItem, Owner } from "./outboxOwner";

type SaveOp = Extract<Op, { k: "estimate.save" }>;
const samePair = (a: EstimateClientAt, b: EstimateClientAt) => a.customerId === b.customerId && a.propertyId === b.propertyId;
const isMine = (o: OwnedItem, who: Owner | null) => !!who && (!o.owner || (o.owner.userId === who.userId && o.owner.companyId === who.companyId));

/** the person changed the client (or the address) in this save; an op of an older build does not say — false */
export const changesClient = (op: Op): op is SaveOp & { clientFrom: EstimateClientAt } =>
  op.k === "estimate.save" && !!op.clientFrom && !samePair(op.clientFrom, op);

/** a client the server refused for an estimate: an editor opened while he still stood there began from him, not from the server's */
export interface RefusedClient { to: ID; from: EstimateClientAt }

/**
 * the client a save of the estimate goes with. `given` — what the editor has, with what it was opened with (`from`); without `from` (a module,
 * the card) the client is not that screen's to change — the estimate's own. `locked` — an estimate that went out keeps its client (#2406).
 */
export function clientOfSave(
  db: Pick<DB, "customers">, prev: Pick<Estimate, "customerId" | "propertyId"> | undefined,
  given: EstimateClientAt & { from?: EstimateClientAt }, locked: boolean, refused?: RefusedClient,
): EstimateClientAt & { from?: EstimateClientAt } {
  if (!prev) return { customerId: given.customerId, propertyId: given.propertyId };
  const now = { customerId: prev.customerId, propertyId: prev.propertyId };
  if (locked || !given.from) return { ...now, from: now };
  // the lines were counted for a client the server refused: the save says so again (and is refused), never «nobody touched the client»
  const from = refused && given.from.customerId === refused.to && !sameClient(db, refused.to, prev.customerId) ? refused.from : given.from;
  return samePair(from, given) ? { ...now, from: now } : { customerId: given.customerId, propertyId: given.propertyId, from };
}

/** the version of an estimate whose lines on the phone the server refused: no save made from them passes until the estimate is read again */
const STALE_ROW = -1;
export const isStaleVersion = (e: Pick<Estimate, "serverVersion"> | undefined): boolean => e?.serverVersion?.rowVersion === STALE_ROW;

/**
 * a save that changed the client is refused for good: what leaves the queue with it. The later saves that go on from the chosen client were
 * counted for him — they leave too, `card` is the last of them (each save carries the whole estimate). A later save that goes BACK to the
 * first client stays: it is the person's last word, and to the server it changes nothing (`returned`).
 */
export function refusedClientSave(items: readonly OwnedItem[], who: Owner | null, item: OwnedItem, db: Pick<DB, "customers">): { items: OwnedItem[]; gone: OwnedItem[]; card: OwnedItem; returned: boolean } {
  const op = item.op;
  const gone: OwnedItem[] = [item];
  if (!changesClient(op)) return { items: items.filter((x) => x.id !== item.id), gone, card: item, returned: false };
  const first = op.clientFrom;
  let at = op.customerId;
  let back: OwnedItem | undefined;
  for (const o of items.slice(items.findIndex((x) => x.id === item.id) + 1)) {
    if (o.op.k !== "estimate.save" || o.op.id !== op.id || !isMine(o, who)) continue;
    if (!sameClient(db, at, (o.op.clientFrom ?? o.op).customerId)) break; // made with the client the server has: not of this change
    if (sameClient(db, first.customerId, o.op.customerId)) {
      back = { ...o, op: { ...o.op, clientFrom: first } };
      break;
    }
    gone.push(o);
    at = o.op.customerId;
  }
  return {
    items: items.filter((x) => !gone.some((g) => g.id === x.id)).map((x) => (x.id === back?.id ? back : x)),
    gone, card: gone[gone.length - 1]!, returned: !!back,
  };
}

/** the phone shows the first client again at once; the lines there are still the refused ones — nothing made from them is saved (STALE_ROW) */
export function withFirstClient(d: DB, op: SaveOp): DB {
  const from = op.clientFrom;
  if (!from || !d.estimates.some((e) => e.id === op.id)) return d;
  return { ...d, estimates: d.estimates.map((e) => (e.id === op.id ? { ...e, ...from, serverVersion: { versionId: op.base?.versionId ?? op.versionId, rowVersion: STALE_ROW } } : e)) };
}
