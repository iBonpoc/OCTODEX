/**
 * #5387: a change the server refused goes from the queue to the list of refused changes (outboxRejected.ts) without a moment when the
 * phone has it nowhere. The two are two records on the device, and the device may refuse one of them (full storage) or the app may be
 * closed between them. So:
 *   1. in ONE write of the queue the op goes and its card takes its place (`refusedItem`);
 *   2. the card is put on the list and shown;
 *   3. only when the list is read back from the device with the card in it, the card leaves the queue (`withoutCards`).
 * The op itself is nowhere after step 1: nothing can send it again, a payment least of all.
 *
 * An older version of the app may find such a record in the queue. It is written as a waiting change of a module nobody has
 * (`parked`, #808): the older version does not send it and sends the rest past it; were it ever let go, it has no handler and is refused
 * on the phone, before any request. It waits there for the update. Pure: test/refusedHandover.test.ts.
 */
import { isRefused, REFUSED_MODULE, type OwnedItem } from "./outboxOwner";
import type { RejectedOp } from "./outboxRejected";

export { isRefused };

/** the cards of one refused op, as a record of the queue; never under the op's own id: that op is gone */
export function refusedItem(opId: string, cards: readonly RejectedOp[]): OwnedItem {
  const owner = cards[0]?.owner;
  return {
    id: `refused-${opId}`, at: cards[0]?.at ?? new Date().toISOString(), tries: 0, ...(owner ? { owner } : {}), parked: true, parkedFor: REFUSED_MODULE,
    op: { k: "module.op", module: REFUSED_MODULE, kind: "cards", payload: { cards: [...cards] } },
  };
}

const cardsIn = (o: OwnedItem): RejectedOp[] => {
  const cards = isRefused(o) && o.op.k === "module.op" ? o.op.payload.cards : undefined;
  return Array.isArray(cards) ? (cards as RejectedOp[]) : [];
};
/** every card still in the queue, whoever's */
export const cardsWaiting = (items: readonly OwnedItem[]): RejectedOp[] => items.flatMap(cardsIn);

/** is this card (or a later one of the same record) on the list */
export const hasCard = (list: readonly RejectedOp[], c: RejectedOp): boolean => list.some((x) => x.id === c.id && x.at >= c.at);
/** the list with the cards still in the queue; the same list when it has them all */
export function withWaiting(list: readonly RejectedOp[], cards: readonly RejectedOp[]): RejectedOp[] {
  return cards.reduce<RejectedOp[]>((l, c) => (hasCard(l, c) ? l : [...l.filter((x) => x.id !== c.id), c]), list as RejectedOp[]);
}

/** the queue without the cards `gone` says are done with (on the list, taken away, erased); the same queue when there are none */
export function withoutCards(items: readonly OwnedItem[], gone: (c: RejectedOp) => boolean): OwnedItem[] {
  if (!cardsWaiting(items).some(gone)) return items as OwnedItem[];
  return items.flatMap((o) => {
    const cards = cardsIn(o);
    const left = cards.filter((c) => !gone(c));
    if (left.length === cards.length) return [o];
    return left.length && o.op.k === "module.op" ? [{ ...o, op: { ...o.op, payload: { cards: left } } }] : [];
  });
}
