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
/** which things (a downspout) a signed part's change is of: taken off since and not put back; added since and still there. One that was made longer or shorter
 *  since is in both: what came with it and what went are still its own */
export interface ThingsNow { out: ReadonlySet<string>; in: ReadonlySet<string> }
/** an approved change of the part since, in the order they were approved: more (> 0) or less (< 0), at the price it was agreed at */
export interface AgreedChange {
  quantity: DecLike;
  unitPriceCents: number;
  /** the signed line it was of */
  id?: string;
  /** the document it is of (`moved`) */
  doc?: string;
  /** the things it took off or put on; none — a line that does not say (what comes back then is the last that went) */
  things?: readonly string[];
  /** of more: a signed quantity put back, not a new one */
  back?: boolean;
  /** …as things stood when it was agreed */
  still?: ThingsNow;
}
/** what a document took off, or how much of that came back: `worth` — at the prices it came off at; `now` — by the change being counted, not by an agreed one */
export type Moved = (m: { doc: string; how: "off" | "back"; worth: Dec; now: boolean }) => void;
export interface PartChange {
  /** how much is taken off (< 0) or put on (> 0) now */
  quantity: string;
  unitPriceCents: number;
  /** it is of what was signed: the estimate's percent discount was given for it */
  discounted: boolean;
  /** the signed line */
  id?: string;
  /** the things it is of */
  things?: string[];
  /** it came back at the price of what went last: which one that was is not known */
  guess?: true;
}
/** so much of the part by some of the things; `q` with its sign */
export interface MovedThings { q: DecLike; things: readonly string[] }
/** what the change of a part is made of, by whose it is: what comes back must come back as it went */
export interface PartMoves {
  /** taken off: things added since the signature; signed ones */
  added?: MovedThings;
  signed?: MovedThings;
  /** put back: signed things; things added since and taken off again */
  back?: MovedThings;
  again?: MovedThings;
  /** put on: new things */
  fresh?: MovedThings;
  /** more or less of it without a thing going or coming: the things that stay and are other than before (a gutter made longer) */
  rest?: DecLike | MovedThings;
  /** nothing of the part is left */
  none?: boolean;
  /** the work is as signed again: whatever is off comes back, whatever was added goes */
  asSigned?: boolean;
  /** after the change every signed quantity of the part is there again (added things may be too): how much more than signed there is, by the drawing */
  overNow?: DecLike;
  /** how the things stand after the change */
  still?: ThingsNow;
  /** before the change: how much more of the part there is than was signed, by the drawing; how much of it is of the added things */
  over?: DecLike;
  ofAdded?: DecLike;
}

/**
 * One part of the work: what comes off or on now, at which price. A ledger: the signed lots, the added ones and what is off are kept apart, and a thing comes
 * back as it went — at its price, with its discount, from its document. So the work as signed again is $0 in all, whatever was done in between and in which
 * order. `change` — how much more or less («all» — nothing of it is left), or by whose it is (PartMoves). `addCents` — the price of what is more than signed
 * (none — the signed one). `moved` — told whose minus comes back. `still` — how the things stand before the change.
 */
export function partChange(signed: readonly SignedLot[], agreed: readonly AgreedChange[], change: DecLike | "all" | PartMoves, o: { addCents?: number; moved?: Moved; still?: ThingsNow } = {}): PartChange[] {
  interface Lot { q: Dec; p: number; id?: string; doc?: string; things: readonly string[]; /** it went with a signed thing */ his?: boolean; /** what it is in the answer, when it went by this very change */ now?: Out }
  type Out = Omit<PartChange, "quantity"> & { q: Dec };
  type Which = (l: Lot) => boolean;
  const zero = dec(0), any: Which = () => true;
  const lots: Lot[] = signed.map((l) => ({ q: dec(l.quantity), p: l.unitPriceCents, id: l.id, things: [] })).filter((l) => l.q.gt(0));
  const more: Lot[] = [];
  const off: Lot[] = [];
  const out: Out[] = [];
  const all = (ls: Lot[]) => ls.reduce((a, l) => a.plus(l.q), zero);
  const pos = (q: Dec) => (q.gt(0) ? q : zero);
  const min = (a: Dec, b: Dec) => (a.lt(b) ? a : b);
  /** `q` of these lots, the last that came first; how much is not there */
  const pull = (from: Lot[], q: Dec, which: Which, then: (l: Lot, n: Dec) => void, last = true): Dec => {
    for (const l of last ? [...from].reverse() : [...from]) {
      if (!q.gt(0)) break;
      const n = min(l.q, q);
      if (!n.gt(0) || !which(l)) continue;
      l.q = l.q.minus(n);
      q = q.minus(n);
      then(l, n);
    }
    return q;
  };
  const tell = (how: "off" | "back", l: Lot, n: Dec, now: boolean) => { if (l.doc !== undefined) o.moved?.({ doc: l.doc, how, worth: n.times(l.p), now }); };
  const of = (things: readonly string[] | undefined): Which => (l) => !!things && l.things.some((x) => things.includes(x));
  const unsaid: Which = (l) => !l.things.length;
  /** nobody's any more: the things it is of are not off (are not there) */
  const free = (set: ReadonlySet<string> | undefined): Which => (l) => !!l.things.length && !l.things.some((x) => set?.has(x));
  const isSigned: Which = (l) => l.id !== undefined;
  /** …into the signed lot it was of; what is of no signed line is an added one again */
  const home = (l: Lot, n: Dec, p: number, things: readonly string[]) => {
    const own = lots.find((x) => x.id === l.id && l.id !== undefined);
    if (own) own.q = own.q.plus(n);
    else more.push({ q: n, p, things });
  };

  for (const a of agreed) {
    const q = dec(a.quantity), things = a.things ?? [], doc: Which = (l) => l.doc !== undefined && l.doc === a.doc;
    if (q.gt(0)) {
      const back = (l: Lot, n: Dec) => { tell("back", l, n, false); home(l, n, a.unitPriceCents, things); };
      let left = q;
      if (a.back) for (const w of [of(things), doc, free(a.still?.out), any]) left = pull(off, left, (l) => isSigned(l) && w(l), back);
      else left = things.length ? pull(off, left, (l) => !isSigned(l) && of(things)(l), back) : pull(off, left, unsaid, back);
      // (what is said to have come back is never a new one)
      if (left.gt(0) && !a.back) more.push({ q: left, p: a.unitPriceCents, things });
    } else {
      const went = (l: Lot, n: Dec) => {
        const lot: Lot = { q: n, p: a.unitPriceCents, things, his: things.some((x) => a.still?.out.has(x)), ...(l.id !== undefined ? { id: l.id } : {}), ...(a.doc !== undefined ? { doc: a.doc } : {}) };
        off.push(lot);
        tell("off", lot, n, false);
      };
      let left = q.neg();
      // a minus of a signed line is of that line; any other — of what was added
      const fromMore = () => { for (const w of [of(things), free(a.still?.in), any]) left = pull(more, left, w, went); };
      if (a.id === undefined) fromMore();
      else left = pull(lots, left, (l) => l.id === a.id, went, false);
      left = pull(lots, left, any, went, false);
      if (a.id !== undefined) fromMore();
    }
  }

  /** a signed thing is there again, and a part of it that had come as an added one is not to come once more: what was kept of it goes back all the same */
  const settle = (still: ThingsNow | undefined, now: boolean) => {
    if (still) for (const l of off) if (l.his && l.id === undefined && l.q.gt(0) && free(still.out)(l)) { tell("back", l, l.q, now); l.q = zero; }
  };
  settle(o.still, false);

  const add = (x: Out) => { if (x.q.isZero()) return x; out.push(x); return x; };
  const take = (things: readonly string[], discounted: boolean) => (l: Lot, n: Dec) => {
    const now = add({ q: n.neg(), unitPriceCents: l.p, discounted, ...(l.id !== undefined ? { id: l.id } : {}), ...(things.length ? { things: [...things] } : {}) });
    off.push({ q: n, p: l.p, things, now, ...(l.id !== undefined ? { id: l.id } : {}) });
  };
  const give = (things: readonly string[], guess = false) => (l: Lot, n: Dec) => {
    tell("back", l, n, true);
    home(l, n, l.p, things);
    // it went by this very change: it did not go
    if (l.now) l.now.q = l.now.q.plus(n);
    else add({ q: n, unitPriceCents: l.p, discounted: isSigned(l), ...(l.id !== undefined ? { id: l.id } : {}), ...(things.length ? { things: [...things] } : {}), ...(guess ? { guess: true as const } : {}) });
  };
  const isNew = (q: Dec, things: readonly string[], p = o.addCents ?? signed[0]?.unitPriceCents ?? 0) => {
    if (!q.gt(0)) return;
    add({ q, unitPriceCents: p, discounted: false, ...(signed[0] ? { id: signed[0].id } : {}), ...(things.length ? { things: [...things] } : {}) });
    more.push({ q, p, things });
  };

  const m: PartMoves = change === "all" ? { none: true } : typeof change === "object" && !("minus" in change) ? change : { rest: change as DecLike };
  const q = (x: MovedThings | undefined) => dec(x?.q ?? 0), t = (x: MovedThings | undefined) => x?.things ?? [];
  // (taking a thing off may leave more of a part of the others: that is not the thing's own)
  const changed: MovedThings = typeof m.rest === "object" && "things" in m.rest ? m.rest : { q: (m.rest as DecLike | undefined) ?? 0, things: [] };
  let rest = q(changed).plus(pos(q(m.added))).plus(pos(q(m.signed))).minus(pos(q(m.back).neg())).minus(pos(q(m.again).neg())).minus(pos(q(m.fresh).neg()));
  let added = pos(q(m.added).neg()), taken = pos(q(m.signed).neg()), fresh = pos(q(m.fresh));
  // a new one in the place of one that goes: the same part stays
  const net = (plus: Dec): Dec => {
    const a = min(plus, taken), b = min(plus.minus(a), added);
    taken = taken.minus(a);
    added = added.minus(b);
    return plus.minus(a).minus(b);
  };
  const both = min(fresh, pos(rest.neg()));
  fresh = net(fresh.minus(both));
  rest = rest.gt(0) ? net(rest) : rest.plus(both);

  // before the change: a quantity of the added things that stands in signed lots (they came in the place of signed ones)
  let inPlace = m.ofAdded === undefined ? zero : pos(dec(m.ofAdded).minus(all(more)));
  // …and signed quantity that is off by the drawing and was never deducted (less was signed than the drawing has)
  const short = m.over === undefined ? zero : pos(all(more).minus(all(off.filter(isSigned))).minus(m.over));
  const goneIn = free(m.still?.in), goneOut = free(m.still?.out);

  added = pull(more, added, of(t(m.added)), take(t(m.added), false));
  for (const w of [unsaid, goneIn]) added = pull(more, added, w, take(t(m.added), false));
  const mine = min(added, inPlace);
  inPlace = inPlace.minus(mine);
  added = added.minus(mine).plus(pull(lots, mine, any, take(t(m.added), true), false));
  added = pull(more, added, any, take(t(m.added), false));
  pull(lots, added, any, take(t(m.added), true), false);

  taken = pull(more, taken, of(t(m.signed)), take(t(m.signed), false));
  taken = pull(lots, taken, any, take(t(m.signed), true), false);
  for (const w of [unsaid, goneIn]) taken = pull(more, taken, w, take(t(m.signed), false));

  // (what a thing was given since comes off first, at its own price)
  if (rest.lt(0)) pull(more, pull(lots, pull(more, rest.neg(), of(changed.things), take(changed.things, false)), any, take(changed.things, true), false), unsaid, take(changed.things, false));

  let back = pull(off, pos(q(m.back)), of(t(m.back)), give(t(m.back)));
  back = pos(back.minus(short));
  back = pull(off, back, (l) => isSigned(l) && goneOut(l), give(t(m.back)));
  back = pull(off, back, unsaid, give(t(m.back), true));
  inPlace = min(back, inPlace);
  isNew(inPlace, t(m.back));
  isNew(pull(off, back.minus(inPlace), isSigned, give(t(m.back), true)), t(m.back));

  isNew(pull(off, pos(q(m.again)), of(t(m.again)), give(t(m.again))), t(m.again));
  isNew(pull(off, pull(off, pos(rest), of(changed.things), give(changed.things)), unsaid, give(changed.things)), changed.things);
  isNew(fresh, t(m.fresh));

  // more was deducted than the drawing had of it (a number typed above the count): with the last of it back, the rest is due too
  if (m.overNow !== undefined) pull(off, pos(dec(m.overNow).minus(all(more)).plus(all(off.filter(isSigned)))), isSigned, give(t(m.back)));
  if (m.none || m.asSigned) pull(more, all(more), any, take([], false));
  if (m.none) pull(lots, all(lots), any, take(t(m.signed), true), false);
  if (m.asSigned) pull(off, all(off), isSigned, give(t(m.back)));

  settle(m.still, true);

  // one line a price, what goes and what comes apart
  return out.filter((x) => !x.q.isZero()).reduce<Out[]>((a, x) => {
    const had = a.find((y) => y.unitPriceCents === x.unitPriceCents && y.discounted === x.discounted && y.id === x.id && y.q.gt(0) === x.q.gt(0) && !y.guess === !x.guess);
    if (!had) return [...a, { ...x }];
    had.q = had.q.plus(x.q);
    if (x.things) had.things = [...new Set([...(had.things ?? []), ...x.things])];
    return a;
  }, []).map(({ q: n, ...x }) => ({ quantity: n.toString(), ...x }));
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
  /** what was kept of an earlier minus and goes back with what is put back (≤ 0) */
  back: TaxSplit;
  /** the most that may be kept, before tax: the whole minus — the document never becomes a plus by it; 0 — the change is no minus */
  keepMax: number;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
}

/**
 * The document's sums, as the server counts them (app.change_order_count: a line to the cent, the tax once): the lines, the discount's own line(s) and what
 * is kept for the materials. What is kept is taken from the taxed part of the minus first: all of it kept — $0, tax and all.
 * `back` — how much of what was kept before is not to be kept any more (≥ 0): the client gets the part back and pays for it once.
 */
export function signedChangeTotals(lines: readonly ChangedLine[], tax: TaxContext, discount: Discount, keepCents = 0, back: TaxSplit = { taxable: 0, untaxed: 0 }): SignedChangeTotals {
  if (![keepCents, back.taxable, back.untaxed].every(Number.isSafeInteger)) throw new RangeError("signed change: whole cents only");
  const own = lines.map((l) => ({ ...l, cents: lineTotal({ name: "", quantity: l.quantity, unitPriceCents: l.unitPriceCents }) }));
  const sum = (f: (l: (typeof own)[number]) => boolean) => own.filter(f).reduce((s, l) => s + l.cents, 0);
  const pct = discount?.kind === "pct" ? bps(discountBps(discount.value)) : dec(0);
  const offT = roundCents(dec(sum((l) => l.discounted && l.taxable)).mul(pct));
  const offAll = roundCents(dec(sum((l) => l.discounted)).mul(pct));
  // (never −0: JSON and === tell it from 0)
  const disc: TaxSplit = { taxable: 0 - offT || 0, untaxed: offT - offAll || 0 };
  const netT = sum((l) => l.taxable) + disc.taxable - back.taxable, netU = sum((l) => !l.taxable) + disc.untaxed - back.untaxed;
  const totals = (t: number, u: number): OptionTotals =>
    changeOrderTotals([{ name: "", quantity: 1, unitPriceCents: t, taxable: true }, { name: "", quantity: 1, unitPriceCents: u }], tax);
  const keepMax = Math.max(0, netT < 0 ? -(netT + netU) : -totals(netT, netU).total) || 0;
  const kept = Math.min(Math.max(0, keepCents), keepMax);
  const keepT = Math.min(kept, Math.max(0, -netT));
  const end = totals(netT + keepT, netU + kept - keepT);
  return { discount: disc, keep: { taxable: keepT, untaxed: kept - keepT }, back: { taxable: 0 - back.taxable || 0, untaxed: 0 - back.untaxed || 0 }, keepMax, subtotalCents: end.subtotal || 0, taxCents: end.tax || 0, totalCents: end.total || 0 };
}

/**
 * What was kept for the materials (question 51) goes back with what is put back, as much of it as came back: `docs` — the agreed documents that kept
 * something: how much, what they took off and how much of that is back, this change with it. `already` — what earlier changes gave back.
 */
export function keptBack(docs: readonly { kept: TaxSplit; off: DecLike; back: DecLike }[], already: TaxSplit): TaxSplit {
  const due = (k: keyof TaxSplit) => Math.max(0, docs.reduce((s, d) => {
    const off = dec(d.off), back = dec(d.back);
    return !off.gt(0) || !back.gt(0) ? s : s + (back.gte(off) ? d.kept[k] : roundCents(dec(d.kept[k]).mul(back).div(off)));
  }, 0) - already[k]);
  return { taxable: due("taxable"), untaxed: due("untaxed") };
}
