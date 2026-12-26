/**
 * What to order for one material of a job (docs/specs/90 §3.1, §3.9, #5318): the job's need − our own − what is ordered already. Any trade.
 * Everything is in the item's own unit but `packs`. Decimal, never floats.
 */
import { dec, type DecLike } from "./decimal.js";
import { purchasePacks } from "./purchase.js";

export interface OrderNeedInput {
  need: DecLike;
  /** our own the person said he has (may be more than the need: the job became smaller) */
  own?: DecLike;
  /** «do not order»: nothing more is offered; what is ordered already is not «too much» by it */
  skipped?: boolean;
  /** «do not order» about a part only — so much of what was still to order (some was ordered already) */
  skip?: DecLike;
  /** the lines sent to a supplier: packs, and the pack size AS IT WAS in the line (none — one unit a pack) */
  ordered?: readonly { qty: DecLike; packSize?: DecLike | null }[];
  /** the item's pack size now */
  packSize?: DecLike | null;
}
export interface OrderNeed {
  /** our own that goes into this job: never more than it needs */
  own: string;
  /** our own the job does not need any more */
  ownFree: string;
  /** ordered already */
  ordered: string;
  /** still to order */
  order: string;
  /** still missing, and not to be ordered: the person said so */
  dropped: string;
  /** …in whole purchase units, rounded up */
  packs: string;
  checkPack: boolean;
  /** ordered more than needed: the most that whole packs of these lines, left out, would take off (what the rounding up added does not count) */
  over: string;
}

const packOf = (p: DecLike | null | undefined) => (p !== undefined && p !== null && String(p).trim() !== "" && dec(p).gt(0) ? dec(p) : dec(1));

type Dec = ReturnType<typeof dec>;
const STEPS = 2000;
/**
 * The most that can be left out in whole packs and still not be more than `extra` (1 × 50 and 1 × 1 with 14 too much — 1, not 14).
 * Packs of a few sizes are tried through; past STEPS tries — the best found so far (never more than can really be left out).
 */
function wholePacks(extra: Dec, bySize: Map<string, Dec>): Dec {
  const packs = [...bySize].map(([p, n]) => ({ p: dec(p), n: n.floor() })).filter((x) => x.n.gt(0)).sort((a, b) => b.p.cmp(a.p));
  let best = dec(0);
  let steps = 0;
  const go = (i: number, sum: Dec): void => {
    if (sum.gt(best)) best = sum;
    const x = packs[i];
    if (!x || best.eq(extra)) return;
    const fit = extra.minus(sum).div(x.p).floor();
    for (let k = fit.lt(x.n) ? fit : x.n; !k.isNegative(); k = k.minus(1)) {
      if (++steps > STEPS || best.eq(extra)) return;
      go(i + 1, sum.plus(k.times(x.p)));
    }
  };
  go(0, dec(0));
  return best;
}

export function orderNeed(i: OrderNeedInput): OrderNeed {
  const need = dec(i.need);
  const mine = dec(i.own ?? 0);
  const skip = dec(i.skip ?? 0);
  if (need.isNegative() || mine.isNegative() || skip.isNegative()) throw new Error("quantity must be ≥ 0");
  const zero = dec(0);
  const own = i.skipped ? zero : mine.gt(need) ? need : mine;
  // what the supplier is to bring in all
  const want = need.minus(own);
  let ordered = zero;
  const bySize = new Map<string, Dec>();
  for (const l of i.ordered ?? []) {
    const q = dec(l.qty);
    if (q.isNegative()) throw new Error("quantity must be ≥ 0");
    if (q.isZero()) continue;
    const p = packOf(l.packSize);
    ordered = ordered.plus(q.times(p));
    bySize.set(p.toString(), (bySize.get(p.toString()) ?? zero).plus(q));
  }
  const left = want.minus(ordered);
  const missing = left.gt(0) ? left : zero;
  const dropped = i.skipped || skip.gt(missing) ? missing : skip;
  const order = missing.minus(dropped);
  const over = left.isNegative() ? wholePacks(left.negated(), bySize) : zero;
  return {
    own: own.toString(), ownFree: mine.minus(own).toString(), ordered: ordered.toString(), order: order.toString(), dropped: dropped.toString(),
    ...purchasePacks(order, i.packSize), over: over.toString(),
  };
}

/** whole purchase units → the item's own unit (no pack size — a pack is the unit) */
export const packsToUnits = (packs: DecLike, packSize?: DecLike | null): string => dec(packs).times(packOf(packSize)).toString();
