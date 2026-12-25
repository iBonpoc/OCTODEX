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
 * on the phone, before any request. It waits there for the update.
 *
 * The card is longer than a short op (a payment), so on a full device write 1 may not fit, and the device would keep the op — sent again
 * after a restart. Then the op stays in the queue with a capital first letter in its kind (`heldBack`): not one character longer, so it
 * fits where the op was. No version knows such a kind, none sends it; the card is made from it again. Pure: test/refusedHandover.test.ts.
 */
import type { Op } from "@/cloud/ops";
import { isHeldBack, isRefused, REFUSED_MODULE, type OwnedItem } from "./outboxOwner";
import { overCard, REJECTED_KEEP_MS, rejectedOf, type RejectedOp } from "./outboxRejected";

export { isRefused };

/** the cards of one refused op, as a record of the queue; never under the op's own id: that op is gone */
export function refusedItem(opId: string, cards: readonly RejectedOp[]): OwnedItem {
  const owner = cards[0]?.owner;
  return {
    id: `refused-${opId}`, at: cards[0]?.at ?? new Date().toISOString(), tries: 0, ...(owner ? { owner } : {}), parked: true, parkedFor: REFUSED_MODULE,
    op: { k: "module.op", module: REFUSED_MODULE, kind: "cards", payload: { cards: [...cards] } },
  };
}

const recased = (o: OwnedItem, k: string): OwnedItem => ({ ...o, op: { ...o.op, k } as Op });
/** the cards made at the refusal, while the app is open: they say more (the reason) than one made again from the op */
const madeCards = new Map<string, RejectedOp[]>();
/** the refused op itself, as no version sends it: exactly as long as it was. Its time becomes the refusal's: nobody sends it, and after a
 *  restart the card's own time is known (an erasing sign-out leaves what was refused after its question, #5152) */
export function heldBack(item: OwnedItem, cards: RejectedOp[]): OwnedItem {
  madeCards.set(item.id, cards);
  return { ...recased(item, item.op.k[0]!.toUpperCase() + item.op.k.slice(1)), at: cards[0]?.at ?? item.at };
}
/** after a restart. Dated 30 days ago or more (held back before its time was the refusal's: when it was made) — now: it must not go unseen */
function cardAgain(o: OwnedItem): RejectedOp[] {
  const at = Date.parse(o.at);
  const card = rejectedOf(recased(o, o.op.k[0]!.toLowerCase() + o.op.k.slice(1)), o.error ?? "", Date.now() - at < REJECTED_KEEP_MS ? at : Date.now(), null);
  const cards = card ? [card] : [];
  madeCards.set(o.id, cards);
  return cards;
}
/** the op is held back only when it is shorter than its card: a signature's drawing is not kept for nothing */
export const holdsShorter = (item: OwnedItem, waits: OwnedItem): boolean => JSON.stringify(item).length < JSON.stringify(waits).length;

const cardsIn = (o: OwnedItem): RejectedOp[] => {
  if (isHeldBack(o)) return madeCards.get(o.id) ?? cardAgain(o);
  const cards = isRefused(o) && o.op.k === "module.op" ? o.op.payload.cards : undefined;
  return Array.isArray(cards) ? (cards as RejectedOp[]) : [];
};
/** every card still in the queue, whoever's; two of one record — one, in the order of the queue, dated by the latest of the
 *  two: on the list it covers both, and they leave the queue together (one held back is dated anew after a restart) */
export const cardsWaiting = (items: readonly OwnedItem[]): RejectedOp[] =>
  items.flatMap(cardsIn).reduce<RejectedOp[]>((l, c) => {
    const was = l.find((x) => x.id === c.id);
    return was ? [...l.filter((x) => x !== was), { ...overCard(was, c), at: was.at > c.at ? was.at : c.at }] : [...l, c];
  }, []);

/** is this card (or a later one of the same record) on the list */
export const hasCard = (list: readonly RejectedOp[], c: RejectedOp): boolean => list.some((x) => x.id === c.id && x.at >= c.at);
/** the list with the cards still in the queue; the same list when it has them all */
export function withWaiting(list: readonly RejectedOp[], cards: readonly RejectedOp[]): RejectedOp[] {
  return cards.reduce<RejectedOp[]>((l, c) => (hasCard(l, c) ? l : [...l.filter((x) => x.id !== c.id), overCard(l.find((x) => x.id === c.id), c)]), list as RejectedOp[]);
}

/** the queue without the cards `gone` says are done with (on the list, taken away, erased); the same queue when there are none */
export function withoutCards(items: readonly OwnedItem[], gone: (c: RejectedOp) => boolean): OwnedItem[] {
  // one that makes no card (nothing to tell) is done with too
  if (!items.some((o) => isRefused(o) && (!cardsIn(o).length || cardsIn(o).some(gone)))) return items as OwnedItem[];
  return items.flatMap((o) => {
    if (!isRefused(o)) return [o];
    const cards = cardsIn(o);
    const left = cards.filter((c) => !gone(c));
    if (!left.length) return [];
    if (isHeldBack(o)) return [o];
    if (left.length === cards.length) return [o];
    return o.op.k === "module.op" ? [{ ...o, op: { ...o.op, payload: { cards: left } } }] : [];
  });
}

/** one refusal: its record of the queue (`refusedItem` or `heldBack`), its cards, the op refused and the later changes that went with it */
export interface RefusedGroup {
  waits: OwnedItem;
  cards: RejectedOp[];
  item: OwnedItem;
  gone: readonly string[];
}
/**
 * The queue the device holds, with each refusal's own records there made one that nobody sends; nothing else changes. What the card is made
 * from may not be there (a later save of the same estimate, only in memory) or be longer than what is (an expense with its corrections):
 * `whole` — the refusal's record takes their place; not `whole` — one of theirs is held back itself, so the queue gets no longer
 */
export function heldOnDevice(there: readonly OwnedItem[], groups: readonly RefusedGroup[], whole: boolean): OwnedItem[] {
  return groups.reduce<OwnedItem[]>((queue, g) => {
    const own = queue.filter((o) => !isRefused(o) && (o.id === g.item.id || g.gone.includes(o.id)));
    const keep = own.find((o) => o.id === g.item.id) ?? own[own.length - 1];
    return queue.flatMap((o) => (!own.includes(o) ? [o] : o !== keep ? [] : [whole ? g.waits : heldBack(o, g.cards)]));
  }, [...there]);
}
