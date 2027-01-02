/**
 * #5624 (the founder 01.01: «цвет у гаттерса это спецификация только… у него цена одинаковая»): a gutter (a downspout) in another colour is the same line of the
 * estimate under another word. The section remembers the colour each of them was counted in (`colours`), so it is known, not guessed, which ones
 * changed it. This is a step of its own BEFORE the count: the lines as they stand are put under the colours of now — nothing else of them changes, not
 * the sum of their quantities, prices or decisions — and the count that follows (`resyncAll`) knows nothing of colours. Of each part:
 * - all the gutters of a line are of one new colour — it is that line under the new word (its id, its place, its copies);
 * - some of them are — they are a line of their own, as the one they left; a typed quantity is divided with them;
 * - two lines are of one colour now: alike — one line; with different prices or decisions — both, each of its own gutters (`source.els`, #5314);
 * - a part a person deleted is deleted in its new colour. Pure.
 */
import { dec } from "@octo/estimating-engine";
import { billQty, handChanges, elsOf, kindOfKey, openKey, typedPieces, type DrawingCount, type HandQty, type LineSource, type LotMemo, type ModuleLine, type Pin } from "./estimate";

type Ours = ModuleLine & { source: LineSource };
type Dec = ReturnType<typeof dec>;
export type Colours = Readonly<Record<string, string>>;

/** the part a key names without its colour; none — it has no colour, or what it is waits for a choice */
export function partOfKey(key: string): string | undefined {
  const ps = key.split("|"), rest = ps.filter((p) => !p.startsWith("color="));
  return ps.length - rest.length === 1 && !openKey(key) ? rest.join("|") : undefined;
}
export const colourOf = (key: string) => key.split("|").find((p) => p.startsWith("color="))?.slice(6);
const inColour = (key: string, colour: string) => key.split("|").map((p) => (p.startsWith("color=") ? `color=${colour}` : p)).join("|");

/**
 * An estimate that remembers no colours yet (made before this build): only where there is one reading — all its gutters were of one colour and are all of
 * another now, as many feet; its downspouts the same. Else nothing is said of them.
 */
function oneColour(old: readonly Ours[], next: readonly Ours[], d: DrawingCount, deleted: LotMemo["is"]): Colours {
  const out: Record<string, string> = {};
  for (const [part, ids] of [["part=gutter", d.runs], ["part=downspout", d.downspouts]] as const) {
    const of = (ls: readonly Ours[]) => ls.filter((l) => l.source.key.split("|").includes(part));
    const was = of(old), now = of(next);
    const [l, n] = [was[0], now[0]];
    if (!l || !n || now.length !== 1 || deleted(n.source.key) || was.some((x) => x.source.key !== l.source.key) || partOfKey(l.source.key) === undefined || partOfKey(l.source.key) !== partOfKey(n.source.key)) continue;
    if (Number(l.source.qty) !== Number(n.source.qty)) continue;
    for (const e of ids) out[e] = colourOf(l.source.key)!;
  }
  return out;
}

const num = (q: unknown): Dec | undefined => {
  try {
    return dec(String(q));
  } catch {
    return undefined;
  }
};
const ZERO = dec(0);
/** a number of pieces typed by hand (#5407) moved with its gutters: it is the person's in the new number too */
function remark(l: Ours, was: Ours) {
  const { typed: _t, ...src } = l.source;
  l.source = typedPieces(was) === undefined ? src : { ...src, typed: String(l.quantity) };
}
const least = (a: Dec, b: Dec) => (a.lt(b) ? a : b);

/** what the step asks of the estimate's lines */
export interface ColourRules {
  mine: (l: ModuleLine) => l is Ours;
  /** the line under the word of the new line's colour: its key, name, item */
  under: (l: Ours, n: Ours) => Ours;
  /** two lines that may be one: the same price and the same decisions */
  alike: (a: Ours, b: Ours) => boolean;
  /** an id for a part of a line, the same on every phone */
  partId: (l: Ours, key: string) => string;
}
/** the option's lines under the colours of now, and what the count is to remember; none — no colour changed */
export function underColours(was: readonly ModuleLine[], next: readonly Ours[], d: DrawingCount | undefined, memo: LotMemo, r: ColourRules): { lines: ModuleLine[]; gone: Pin[]; hq: HandQty[] } | undefined {
  if (!d?.colours) return undefined;
  const now = d.colours, live = was.filter(r.mine).filter((l) => !l.source.gone);
  const before = memo.colours ?? oneColour(live, next, d, memo.is);
  if (!Object.keys(now).some((e) => before[e] !== undefined && before[e] !== now[e])) return undefined;

  // what each gutter and downspout adds to each part of a colour: a downspout's parts are the downspout's, not its gutter's
  const parts = new Map<string, Map<string, { q: Dec; n: Ours }>>();
  const pipes = [...d.downspouts].sort(), runs = new Set(d.runs);
  for (const e of Object.keys(now).sort()) {
    const off = runs.has(e) ? pipes : [];
    const all = d.without(off), less = d.without([...off, e].sort());
    for (const n of next) {
      const part = partOfKey(n.source.key), q = part === undefined || colourOf(n.source.key) !== now[e] ? ZERO : dec(all.get(n.source.key) ?? "0").sub(dec(less.get(n.source.key) ?? "0"));
      if (q.gt(0)) parts.set(part!, (parts.get(part!) ?? new Map()).set(e, { q, n }));
    }
  }

  let lines = [...was];
  const gone = [...memo.gone];
  let hq = [...memo.hq];
  let any = false;
  for (const [part, els] of parts) {
    if (![...els.keys()].some((e) => before[e] !== undefined && before[e] !== now[e])) continue;
    const mine = lines.filter(r.mine).filter((l) => !l.source.gone && partOfKey(l.source.key) === part);
    // (a second line of the part's own, or of the same gutters, is a person's copy)
    const stateOf = (l: Ours) => JSON.stringify([l.source.key, l.source.only ? elsOf(l).sort() : null]);
    const first: Ours[] = [], copies = new Map<Ours, Ours[]>();
    for (const l of mine) {
      const own = first.find((x) => stateOf(x) === stateOf(l));
      if (own) copies.set(own, [...(copies.get(own) ?? []), l]);
      else first.push(l);
    }
    // (a copy of a line whose gutters have joined another since is that one's)
    for (const l of [...first]) {
      const its = elsOf(l), into = l.source.only ? first.find((x) => x !== l && x.source.key === l.source.key && (!x.source.only || elsOf(x).length > its.length) && its.every((e) => elsOf(x).includes(e))) : undefined;
      if (!into) continue;
      first.splice(first.indexOf(l), 1);
      copies.set(into, [...(copies.get(into) ?? []), l, ...(copies.get(l) ?? [])]);
    }
    const kind = kindOfKey(next.find((n) => partOfKey(n.source.key) === part)!.source.key);
    // (of a line that waits for a choice, or deleted with one: theirs)
    const held = new Set([...lines.filter(r.mine).filter((l) => !l.source.gone && kindOfKey(l.source.key) === kind).flatMap(elsOf), ...gone.filter((p) => kindOfKey(p.k) === kind).flatMap((p) => p.e)]);
    const free = [...els.keys()].filter((e) => !held.has(e) && before[e] !== undefined);
    /** the gutters each line is of: its own, and of the part's own line the ones of its colour nobody holds */
    const of = new Map<Ours, string[]>();
    for (const l of first) {
      const colour = colourOf(l.source.key), rest = l.source.only ? [] : free.filter((e) => before[e] === colour);
      of.set(l, [...elsOf(l).filter((e) => els.has(e)), ...rest]);
    }
    // deleted: the gutters of the deleted colours that are of another one now go with them
    const cut = new Map<string, string[]>();
    for (const e of free) {
      const from = inColour(next.find((n) => partOfKey(n.source.key) === part)!.source.key, before[e]!);
      if (before[e] !== now[e] && memo.is(from) && ![...of.values()].some((x) => x.includes(e))) cut.set(from, [...(cut.get(from) ?? []), e]);
    }
    for (const [k, e] of cut) gone.push({ k, e });
    any ||= cut.size > 0;
    const lots = [...of].filter(([l, es]) => es.some((e) => now[e] !== colourOf(l.source.key)));
    if (!lots.length) continue;
    any = true;

    interface Piece { from: Ours; line: Ours; els: string[]; /** 0 — the line stays, 1 — the whole line, 2 — a part of it */ rank: number; copies: Ours[] }
    const at = new Map<string, Piece[]>();
    const put = (key: string, p: Piece) => at.set(key, [...(at.get(key) ?? []), p]);
    for (const l of first) {
      const es = of.get(l)!, key = l.source.key, its = copies.get(l) ?? [];
      const by = new Map<string, string[]>();
      for (const e of es) by.set(els.get(e)!.n.source.key, [...(by.get(els.get(e)!.n.source.key) ?? []), e]);
      if (![...by.keys()].some((k) => k !== key)) {
        put(key, { from: l, line: l, els: es, rank: 0, copies: its });
        continue;
      }
      // the line stays with the gutters of its colour, else with the most of them
      const feet = (k: string) => by.get(k)!.reduce((q, e) => q.add(els.get(e)!.q), ZERO);
      const home = by.has(key) ? key : [...by.keys()].sort((a, b) => feet(b).cmp(feet(a)) || (a < b ? -1 : 1))[0]!;
      const n = (k: string) => els.get(by.get(k)![0]!)!.n;
      let drawn = num(l.source.qty) ?? ZERO, typed = num(l.quantity);
      for (const k of [...by.keys()].filter((x) => x !== home).sort()) {
        const q = dec(billQty(feet(k).toString(), l.unit, l.source.engineVersion)), part1 = typed && least(typed, q);
        // (a quantity that is the drawing's stays so; a typed one is divided: what is over stays with the line, no more is billed than was typed)
        const same = !!typed && !handChanges(l).qty;
        drawn = drawn.gt(q) ? drawn.sub(q) : ZERO;
        typed = typed && (same ? drawn : typed.sub(part1!));
        const piece = { ...l, id: r.partId(l, k), quantity: same || !part1 ? q.toString() : part1.toString(), source: { ...l.source, qty: q.toString() } };
        remark(piece, l);
        put(k, { from: l, line: r.under(piece, n(k)), els: by.get(k)!, rank: 2, copies: [] });
      }
      const rest = { ...l, quantity: typed ? typed.toString() : l.quantity, source: { ...l.source, qty: drawn.toString() } };
      remark(rest, l);
      put(home, { from: l, line: home === key ? rest : r.under(rest, n(home)), els: by.get(home)!, rank: home === key ? 0 : 1, copies: home === key ? its : its.map((c) => r.under(c, n(home))) });
    }

    // one colour: the lines that are alike are one; of several left the part's own is plain, the others are of their gutters
    const done = new Map<Ours, ModuleLine[]>();
    for (const [key, pieces] of at) {
      const left: Piece[] = [];
      for (const p of pieces.sort((a, b) => a.rank - b.rank || first.indexOf(a.from) - first.indexOf(b.from))) {
        const into = left.find((x) => r.alike(x.line, p.line));
        if (!into) {
          left.push(p);
          continue;
        }
        const q = num(into.line.quantity), more = num(p.line.quantity), hand = handChanges(into.line).qty ? into.line : p.line;
        into.line = { ...into.line, ...(q && more ? { quantity: q.add(more).toString() } : {}), source: { ...into.line.source, qty: (num(into.line.source.qty) ?? ZERO).add(num(p.line.source.qty) ?? ZERO).toString() } };
        remark(into.line, hand);
        into.els = [...into.els, ...p.els];
        into.copies = [...into.copies, ...p.copies];
      }
      // (gutters of this colour a person deleted: what is left plain is theirs)
      const own = memo.is(key) ? undefined : left.find((p) => p.from.source.key === key && !p.from.source.only) ?? left[0];
      for (const p of left) {
        const as = (l: Ours): Ours => {
          const { els: _e, only: _o, own: _w, ...src } = l.source;
          // (its gutters that are of no colour of this part now — erased, waiting for a choice again, of another size — are still its to answer for)
          const away = p.rank < 2 ? elsOf(p.from).filter((e) => !els.has(e)) : [];
          return { ...l, source: p === own ? src : { ...src, els: [...new Set([...p.els, ...away])].sort(), only: true } };
        };
        done.set(p.from, [...(done.get(p.from) ?? []), as(p.line), ...p.copies.map(as)]);
      }
    }
    // each where its line stood; a line's copies after it
    const all = new Set<ModuleLine>(mine);
    lines = lines.flatMap((l) => (done.has(l as Ours) ? done.get(l as Ours)! : all.has(l) ? [] : [l]));
    // the typed quantities are in the lines: an older word about these gutters says nothing any more
    hq = hq.filter((x) => (x.k ? partOfKey(x.k) !== part : !(kindOfKey(x.c.slice(0, x.c.lastIndexOf("#"))) === kind && x.e.length > 0 && x.e.every((e) => els.has(e)))));
  }
  return any ? { lines, gone, hq } : undefined;
}
