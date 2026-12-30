/**
 * The work changed after the client signed (#5522, the founder's answer to question 51): what of one part of the job comes off or on, at which price, and the
 * sum of the change order. Any trade; whole cents and decimals, no screen and no drawing here.
 *
 * What comes off is priced as the client signed it — never by the price list of now — and never more than he still owes for the part; what was added by an
 * earlier change comes off at the price of that change. The estimate's percent discount goes with what it was given for: a line of its own, so that every
 * other line says the signed price; a discount in dollars stays whole; a thing added after the signature never had one (#3856).
 */
import { bps, dec, roundCents, type Dec, type DecLike } from "./decimal.js";
import { discountBps, lineTotal, type Discount, type OptionTotals, type TaxContext } from "./estimate.js";
import { changeOrderTotals } from "./changeOrder.js";

/** a line of the signed option of this part (what the client took) */
export interface SignedLot {
  id: string;
  quantity: DecLike;
  unitPriceCents: number;
}
/** an approved change of the part since, in the order they were approved: more (> 0) or less (< 0), at the price it was agreed at */
export interface AgreedChange {
  quantity: DecLike;
  unitPriceCents: number;
  /** the signed line it was of */
  id?: string;
}
export interface PartChange {
  /** how much is taken off (< 0) or put on (> 0) now */
  quantity: string;
  unitPriceCents: number;
  /** it is of what was signed: the estimate's percent discount was given for it */
  discounted: boolean;
  /** the signed line */
  id?: string;
}

/**
 * One part: `change` — how much more or less of it there is («all» — nothing of it is left); `ofAdded` — so much of a minus is of things an
 * earlier change added. `addCents` — the price of what is more than signed (none — the signed one).
 */
export function partChange(signed: readonly SignedLot[], agreed: readonly AgreedChange[], change: DecLike | "all", o: { ofAdded?: DecLike; addCents?: number } = {}): PartChange[] {
  interface Lot { q: Dec; p: number; id?: string }
  const lots: Lot[] = signed.map((l) => ({ q: dec(l.quantity), p: l.unitPriceCents, id: l.id })).filter((l) => l.q.gt(0));
  const more: Lot[] = [];
  const off: Lot[] = [];
  const out: PartChange[] = [];
  /** the last that came goes first */
  const pull = (from: Lot[], q: Dec, last: boolean, then: (l: Lot, n: Dec) => void): Dec => {
    for (const l of last ? [...from].reverse() : [...from]) {
      if (!q.gt(0)) break;
      const n = l.q.gt(q) ? q : l.q;
      if (!n.gt(0)) continue;
      l.q = l.q.minus(n);
      q = q.minus(n);
      then(l, n);
    }
    return q;
  };
  const back = (l: Lot, n: Dec) => { lots.find((x) => x.id === l.id)!.q = lots.find((x) => x.id === l.id)!.q.plus(n); };
  for (const a of agreed) {
    const q = dec(a.quantity);
    if (q.gt(0)) {
      const left = pull(off, q, true, back);
      if (left.gt(0)) more.push({ q: left, p: a.unitPriceCents });
    } else {
      const mine = a.id === undefined ? lots : [...lots.filter((l) => l.id === a.id), ...lots.filter((l) => l.id !== a.id)];
      const fromSigned = (n: Dec) => pull(mine, n, false, (l, x) => off.push({ q: x, p: a.unitPriceCents, id: l.id! }));
      // a minus of a signed line is of that line; any other — of what was added
      if (a.id === undefined) fromSigned(pull(more, q.neg(), true, () => {}));
      else pull(more, fromSigned(q.neg()), true, () => {});
    }
  }
  const take = (discounted: boolean) => (l: Lot, n: Dec) => out.push({ quantity: n.neg().toString(), unitPriceCents: l.p, discounted, ...(l.id !== undefined ? { id: l.id } : {}) });
  if (change === "all") {
    const all = (ls: Lot[]) => ls.reduce((a, l) => a.plus(l.q), dec(0));
    pull(more, all(more), true, take(false));
    pull(lots, all(lots), false, take(true));
  } else {
    const q = dec(change);
    if (q.lt(0)) {
      const added = dec(o.ofAdded ?? 0).abs(), want = q.neg();
      const first = added.gt(want) ? want : added;
      const left = pull(more, first, true, take(false)).plus(want.minus(first));
      pull(more, pull(lots, left, false, take(true)), true, take(false));
    } else if (q.gt(0)) {
      const left = pull(off, q, true, (l, n) => out.push({ quantity: n.toString(), unitPriceCents: l.p, discounted: true, id: l.id! }));
      if (left.gt(0)) out.push({ quantity: left.toString(), unitPriceCents: o.addCents ?? signed[0]?.unitPriceCents ?? 0, discounted: false, ...(signed[0] ? { id: signed[0].id } : {}) });
    }
  }
  // one line a price
  return out.reduce<PartChange[]>((a, x) => {
    const had = a.find((y) => y.unitPriceCents === x.unitPriceCents && y.discounted === x.discounted && y.id === x.id);
    if (had) had.quantity = dec(had.quantity).plus(x.quantity).toString();
    else a.push({ ...x });
    return a;
  }, []);
}

export interface ChangedLine {
  quantity: DecLike;
  unitPriceCents: number;
  /** as in the signed estimate: labour of an older one may not be taxed */
  taxable: boolean;
  discounted: boolean;
}
/** an amount of the document in two lines: what is taxed and what is not (0 — no line) */
export interface TaxSplit { taxable: number; untaxed: number }
export interface SignedChangeTotals {
  /** the estimate's discount going back with what came off: > 0 against a minus */
  discount: TaxSplit;
  /** «Оставить за материалы»: as asked, never more than `keepMax` */
  keep: TaxSplit;
  /** the most that may be kept, before tax: the whole minus — the document never becomes a plus by it; 0 — the change is no minus */
  keepMax: number;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
}

/**
 * The document's sums, as the server counts them (app.change_order_count: a line to the cent, the tax once): the lines, the discount's own line(s) and what
 * is kept for the materials. What is kept is taken from the taxed part of the minus first: all of it kept — $0, tax and all.
 */
export function signedChangeTotals(lines: readonly ChangedLine[], tax: TaxContext, discount: Discount, keepCents = 0): SignedChangeTotals {
  if (!Number.isSafeInteger(keepCents)) throw new RangeError("signed change: whole cents only");
  const own = lines.map((l) => ({ ...l, cents: lineTotal({ name: "", quantity: l.quantity, unitPriceCents: l.unitPriceCents }) }));
  const sum = (f: (l: (typeof own)[number]) => boolean) => own.filter(f).reduce((s, l) => s + l.cents, 0);
  const pct = discount?.kind === "pct" ? bps(discountBps(discount.value)) : dec(0);
  const offT = roundCents(dec(sum((l) => l.discounted && l.taxable)).mul(pct));
  const offAll = roundCents(dec(sum((l) => l.discounted)).mul(pct));
  // (never −0: JSON and === tell it from 0)
  const disc: TaxSplit = { taxable: 0 - offT || 0, untaxed: offT - offAll || 0 };
  const netT = sum((l) => l.taxable) + disc.taxable, netU = sum((l) => !l.taxable) + disc.untaxed;
  const totals = (t: number, u: number): OptionTotals =>
    changeOrderTotals([{ name: "", quantity: 1, unitPriceCents: t, taxable: true }, { name: "", quantity: 1, unitPriceCents: u }], tax);
  const keepMax = Math.max(0, netT < 0 ? -(netT + netU) : -totals(netT, netU).total) || 0;
  const kept = Math.min(Math.max(0, keepCents), keepMax);
  const keepT = Math.min(kept, Math.max(0, -netT));
  const end = totals(netT + keepT, netU + kept - keepT);
  return { discount: disc, keep: { taxable: keepT, untaxed: kept - keepT }, keepMax, subtotalCents: end.subtotal || 0, taxCents: end.tax || 0, totalCents: end.total || 0 };
}
