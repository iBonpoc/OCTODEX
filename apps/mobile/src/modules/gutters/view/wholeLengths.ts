/**
 * #5555: the lengths on the client's drawing add up to the number printed under it. The feet of a line are billed whole, up (`wholeFt`); a length read off the photo is only
 * said in whole feet, so each of them rounded up by itself gives more than the total (283 beside 275). Here each takes its whole feet, and the feet that are missing go to those
 * with the greatest remainder — never a foot off the real one. What was entered by hand is said as it was entered and is not touched: with its inches the sum is within the last
 * foot of the total, and rounded up — the total.
 * Kept in every number the page prints: of each kind of gutter, and of each storey as long as the storeys add up to the total (else they are printed without feet).
 * Pure. For the client's page alone: the contractor's canvas has its own rule.
 */
import { dec, wholeFt } from "@octo/estimating-engine";

export interface WallLength { id: string; /** its real length, feet */ ft: ReturnType<typeof dec>; /** read off the photo; else — entered by hand */ byPhoto: boolean; /** the line of the estimate it is billed in: the kind of gutter, included or optional */ line: string; /** included or optional, with its storey */ floor: string }

/** half of 1/32″: a length of 26 feet less a trace of adding up is 26 */
const NOISE = "0.002";
const ZERO = dec(0);

/** whole feet for each length read off the photo, by its id */
export function wholeLengths(walls: readonly WallLength[]): Map<string, number> {
  const free = walls.filter((w) => w.byPhoto).map((w) => {
    const lo = w.ft.add(NOISE).floor(), rest = w.ft.sub(lo).toNumber();
    // a wall under a foot is the first to take one: «0′» is no length
    return { ...w, lo: lo.toNumber(), can: wholeFt(w.ft).gt(lo), more: false, want: rest + (lo.gt(0) ? 0 : 1) };
  });
  /** how many feet more the lengths of a group take to give its total */
  const missing = (by: "line" | "floor") => new Map([...new Set(walls.map((w) => w[by]))].map((k) => {
    const all = walls.filter((w) => w[by] === k), hand = all.filter((w) => !w.byPhoto).reduce((n, w) => n.add(w.ft), ZERO), own = free.filter((w) => w[by] === k);
    const total = wholeFt(all.reduce((n, w) => n.add(w.ft), ZERO));
    return [k, Math.max(0, Math.min(own.filter((w) => w.can).length, total.sub(hand).add(NOISE).floor().toNumber() - own.reduce((n, w) => n + w.lo, 0)))] as const;
  }));
  const lines = missing("line"), floors = missing("floor"), sum = (m: ReadonlyMap<string, number>) => [...m.values()].reduce((n, x) => n + x, 0);
  // (the sort is stable: of equal remainders — the first one drawn, on every phone the same)
  for (const [k, n] of lines) for (const w of free.filter((x) => x.line === k && x.can).sort((p, q) => q.want - p.want).slice(0, n)) w.more = true;

  // the storeys too: a foot goes from a wall of one storey to a wall of another in the same line — over a third storey, when no line has both. A line keeps its number
  if (sum(lines) === sum(floors)) {
    const off = (f: string) => free.filter((w) => w.floor === f && w.more).length - floors.get(f)!;
    const step = (from: string, to: string) => {
      let best: { give: (typeof free)[number]; take: (typeof free)[number]; cost: number } | undefined;
      for (const give of free) if (give.floor === from && give.more) for (const take of free) if (take.floor === to && take.line === give.line && take.can && !take.more) {
        const cost = give.want - take.want;
        if (!best || cost < best.cost) best = { give, take, cost };
      }
      return best;
    };
    for (;;) {
      const from = [...floors.keys()].find((f) => off(f) > 0);
      if (from === undefined) break;
      const back = new Map<string, string | undefined>([[from, undefined]]);
      let to: string | undefined;
      for (const f of back.keys()) {
        if (off(f) < 0) { to = f; break; }
        for (const g of floors.keys()) if (!back.has(g) && step(f, g)) back.set(g, f);
      }
      if (to === undefined) break;
      for (let g = to, f = back.get(g); f !== undefined; g = f, f = back.get(g)) { const s = step(f, g)!; s.give.more = false; s.take.more = true; }
    }
  }
  return new Map(free.map((w) => [w.id, w.lo + (w.more ? 1 : 0)]));
}
