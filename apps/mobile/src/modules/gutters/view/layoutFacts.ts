/**
 * #5555: the numbers on the client's page with the drawing over the photo — from the LINES of the estimate alone (stage 0 п.4): what the client reads beside the
 * picture is what he pays for, whatever the drawing says now. Nothing is counted here but sums of the lines; from the drawing come only words that hold no quantity
 * (which storeys are drawn, which D stands where, which of the corners are inside), and only where the drawing and the lines agree.
 *  - each option of the estimate has its own numbers (good / better); a line the client may add himself is apart, `optional`;
 *  - a hidden line and a line of nothing are not said; a line without the module's `source` (typed by hand) is not known for what it is — only counted, `others`;
 *  - feet are billed up to a whole foot, line by line, so the storeys may not add up to the total: then no storey says its feet.
 * Beside them — `diffs`: where the drawing and the lines do not agree, for the warning before the estimate is sent. Hidden lines count there: hidden is on purpose.
 */
import { computeGutterParts, dec, wholeFt, type CustomLine } from "@octo/estimating-engine";
import type { EstimateDoc } from "@/data/types";
import { guardShare } from "../canvas/partKind";
import { storyOf } from "../canvas/scene";
import { KEY, ofMeasurement, sourceOf } from "../deletedLines";
import { toMeasurement, type Drawing } from "../geometry";
import { matchKey } from "../prices";
import { onPage, type Story } from "./photoLayout";

/** a kind of gutter, downspout or guard: its line's name, the properties of its key (profile, size, material, colour …) for the small words in brackets */
export interface KindFact { key: string; name: string; attrs: Record<string, string>; ft: number; optional?: true }
/** pieces: in the estimate, and those the client may add */
export interface CountFact { count: number; optional?: number }
export interface GuardFact extends KindFact { /** the storeys it is drawn on; none — the drawing and the line do not agree */ stories?: Story[] }

export interface Facts {
  optionId: string;
  name: string;
  /** `ft` — without what the client may add; one row a kind when they differ */
  gutter?: { ft: number; kinds: KindFact[] };
  /** every storey that is drawn or paid for; no `ft` — the storeys do not add up to the total */
  floors: { story: Story; ft?: number }[];
  /** `count` — absent when the estimate has no line that counts them (only their feet) */
  downspouts?: Partial<CountFact> & { ft?: number; kinds: KindFact[]; /** `nos` — the drawing's own D numbers; none — another number of them is in the line */ floors: (CountFact & { story: Story; nos?: number[] })[] };
  rainChain?: { ft: number; optional?: true; nos: number[] };
  /** `outside` + `inside` = `count`, or neither is said */
  corners?: CountFact & { outside?: number; inside?: number };
  /** the old system comes off: one position, no feet */
  removal?: { optional?: true };
  guard: GuardFact[];
  splashGuard?: CountFact;
  /** lines the client sees that are of no measurement: typed by hand, or of another one — not on this page */
  others: number;
  diffs: Diff[];
}
export interface Diff {
  what: "gutter" | "gutterKind" | "gutterFloor" | "downspouts" | "downspoutFloor" | "corners" | "removal" | "guard" | "splashGuard";
  story?: Story;
  /** feet or pieces by the drawing … */
  drawing: number;
  /** … and in the lines of the estimate */
  lines: number;
}
export interface LayoutFacts { options: Facts[]; /** every option says the same: one table is enough */ same: boolean }

type Dec = ReturnType<typeof dec>;
interface Row { key: string; at: Record<string, string>; name: string; qty: Dec; optional: boolean; hidden: boolean }
const ZERO = dec(0);
const sum = (rs: readonly { qty: Dec }[]) => rs.reduce((n, r) => n.add(r.qty), ZERO);
const n4 = (d: Dec) => Math.round(d.toNumber() * 1e4) / 1e4;

const attrsOf = (key: string): Record<string, string> => Object.fromEntries(key.split("|").slice(1).map((p) => [p.slice(0, p.indexOf("=")), p.slice(p.indexOf("=") + 1)]));
const storyIn = (at: Readonly<Record<string, string>>): Story => storyOf(Number(at.story)) as Story;

/** what the line of a key is of, on this page; any other part — nothing */
type Is = "gutter" | "install" | "downspout" | "dsWork" | "chain" | "corner" | "removal" | "guard" | "splash";
function isOf(at: Readonly<Record<string, string>>): Is | undefined {
  switch (at.work) {
    case "install": return "install";
    case "downspout": return "dsWork";
    // a corner cut on site is its work, a bought one is its part: a corner is one of the two
    case "corner_cut": return "corner";
    case "system_removal": case "tearoff": case "tearoff_ds": return "removal";
    case undefined: break;
    default: return undefined;
  }
  switch (at.part) {
    case "gutter": return "gutter";
    case "downspout": return "downspout";
    case "rain_chain": return "chain";
    case "miter": return "corner";
    case "guard_run": return "guard";
    case "splash_guard": return "splash";
    default: return undefined;
  }
}

/** the lines of the measurement in an option; a quantity that is no number, nothing or less — no line */
function rowsOf(lines: readonly CustomLine[], measurementId: string): Row[] {
  return lines.flatMap((l): Row[] => {
    const s = sourceOf(l);
    // the one removal of the option may be another measurement's and count this one too (#5457)
    if (!s || typeof s.key !== "string" || !(ofMeasurement(l, measurementId) || (s.module === KEY && !!s.removal && Object.hasOwn(s.removal, measurementId)))) return [];
    let qty: Dec;
    try { qty = dec(String(l.quantity)); } catch { return []; }
    if (!qty.isFinite() || !qty.gt(0)) return [];
    // (a hidden line with a price is a visible one: the engine's rule)
    return [{ key: s.key, at: attrsOf(s.key), name: l.name, qty, optional: !!l.optional, hidden: l.clientVisible === false && l.unitPriceCents === 0 }];
  });
}

function kinds(rows: readonly Row[]): KindFact[] {
  const by = new Map<string, Row[]>();
  for (const r of rows) { const k = `${r.optional ? 1 : 0}${r.key}`; by.set(k, [...(by.get(k) ?? []), r]); }
  return [...by.values()].map((rs) => ({ key: rs[0]!.key, name: rs[0]!.name, attrs: rs[0]!.at, ft: n4(sum(rs)), ...(rs[0]!.optional ? { optional: true as const } : {}) }));
}
const count = (rows: readonly Row[]): CountFact => {
  const more = n4(sum(rows.filter((r) => r.optional)));
  return { count: n4(sum(rows.filter((r) => !r.optional))), ...(more ? { optional: more } : {}) };
};

/** the feet of a line are the drawing's: as drawn, or up to a whole foot (since version 18) */
const agrees = (line: Dec, drawn: Dec) => line.sub(drawn).abs().lt("0.01") || line.eq(wholeFt(drawn));

/** the drawing counted by the engine, by the lines' keys — only what no setting of the company changes: how long a downspout is, it does not say */
function drawnParts(drawing: Drawing) {
  const by = new Map<Is, { key: string; at: Record<string, string>; qty: Dec }[]>();
  for (const p of computeGutterParts(toMeasurement(drawing)).parts) {
    if (p.use === "purchase") continue;
    const key = matchKey(p), at = attrsOf(key), is = isOf(at);
    if (is) by.set(is, [...(by.get(is) ?? []), { key, at, qty: dec(p.qty) }]);
  }
  return (is: Is) => by.get(is) ?? [];
}

export function layoutFacts(doc: Pick<EstimateDoc, "options">, measurementId: string, drawing: Drawing): LayoutFacts {
  const page = onPage(drawing), drawn = drawnParts(drawing);
  const storyByRun = new Map(page.runs.map((r) => [r.id, storyOf(r.attrs.story) as Story]));
  const pipes = page.downspouts.filter((x) => !x.chain), nosAt = (story: Story) => pipes.filter((x) => storyByRun.get(x.runId) === story).map((x) => page.no.ds.get(x.id)!).sort((a, b) => a - b);
  const inside = page.corners.filter((c) => !c.outward).length;
  const drawnStories = [...new Set(storyByRun.values())];

  const options = doc.options.map((o): Facts => {
    const every = rowsOf(o.lines, measurementId), seen = every.filter((r) => !r.hidden);
    const of = (is: Is, rs: readonly Row[] = seen) => rs.filter((r) => isOf(r.at) === is);
    const must = (rs: readonly Row[]) => rs.filter((r) => !r.optional);
    const byStory = (rs: readonly { at: Record<string, string>; qty: Dec }[]) => { const m = new Map<Story, Dec>(); for (const r of rs) m.set(storyIn(r.at), (m.get(storyIn(r.at)) ?? ZERO).add(r.qty)); return m; };

    const gutter = of("gutter"), total = sum(must(gutter)), install = byStory(must(of("install")));
    const adds = gutter.length > 0 && install.size > 0 && sum([...install.values()].map((qty) => ({ qty }))).sub(total).abs().lt("0.01");
    // a storey only the client may add has no feet among those that add up to the total
    const stories = [...new Set<Story>([...drawnStories, ...install.keys()])].sort();

    const dsFt = of("downspout"), dsWork = of("dsWork"), dsStories = [...new Set(dsWork.map((r) => storyIn(r.at)))].sort();
    const chain = of("chain"), corners = of("corner"), removal = of("removal"), splash = of("splash");
    const cornerCount = count(corners), agree = !cornerCount.optional && cornerCount.count === page.corners.length;
    const guard = kinds(of("guard")).map((g): GuardFact => {
      const own = drawn("guard").filter((p) => p.key === g.key), on = page.runs.filter((r) => guardShare(r) > 0);
      // (one kind of guard on the drawing: whose storeys they are is known)
      const sure = own.length > 0 && drawn("guard").every((p) => p.key === g.key) && agrees(dec(g.ft), sum(own));
      return { ...g, ...(sure ? { stories: [...new Set(on.map((r) => storyByRun.get(r.id)!))].sort() } : {}) };
    });

    return {
      optionId: o.id,
      name: o.name,
      ...(gutter.length ? { gutter: { ft: n4(total), kinds: kinds(gutter) } } : {}),
      floors: stories.map((story) => ({ story, ...(adds && install.has(story) ? { ft: n4(install.get(story)!) } : {}) })),
      ...(dsFt.length || dsWork.length ? {
        downspouts: {
          ...(dsWork.length ? count(dsWork) : {}),
          ...(dsFt.length ? { ft: n4(sum(must(dsFt))) } : {}),
          kinds: kinds(dsFt),
          floors: dsStories.map((story) => {
            const rs = dsWork.filter((r) => storyIn(r.at) === story), nos = nosAt(story);
            return { story, ...count(rs), ...(sum(rs).eq(nos.length) ? { nos } : {}) };
          }),
        },
      } : {}),
      ...(chain.length ? { rainChain: { ft: n4(sum(chain)), ...(chain.every((r) => r.optional) ? { optional: true as const } : {}), nos: page.downspouts.filter((x) => x.chain).map((x) => page.no.ds.get(x.id)!).sort((a, b) => a - b) } } : {}),
      ...(corners.length ? { corners: { ...cornerCount, ...(agree ? { outside: page.corners.length - inside, inside } : {}) } } : {}),
      ...(removal.length ? { removal: removal.every((r) => r.optional) ? { optional: true as const } : {} } : {}),
      guard,
      ...(splash.length ? { splashGuard: count(splash) } : {}),
      others: o.lines.filter((l) => !(l.clientVisible === false && l.unitPriceCents === 0) && l.name.trim() !== "" && !ofMeasurement(l, measurementId) && !sourceOf(l)?.removal?.[measurementId]).length,
      diffs: diffsOf(every, drawn),
    };
  });
  const bare = options.map(({ optionId: _i, name: _n, diffs: _d, others: _o, ...f }) => JSON.stringify(f));
  return { options, same: bare.every((x) => x === bare[0]) };
}

function diffsOf(rows: readonly Row[], drawn: ReturnType<typeof drawnParts>): Diff[] {
  const out: Diff[] = [], of = (is: Is) => rows.filter((r) => isOf(r.at) === is);
  const say = (what: Diff["what"], d: Dec, l: Dec, story?: Story) => { out.push({ what, ...(story ? { story } : {}), drawing: n4(d), lines: n4(l) }); };
  /** the same thing by `by` in the drawing and in the lines: where the two are not the same */
  const compare = (is: Is, by: (x: { key: string; at: Record<string, string> }) => string) => {
    const l = of(is), d = drawn(is), ks = [...new Set([...d, ...l].map(by))].sort();
    return ks.map((k) => ({ k, l: sum(l.filter((x) => by(x) === k)), d: sum(d.filter((x) => by(x) === k)) })).filter((x) => !agrees(x.l, x.d));
  };
  /** all of it together: as drawn, or each line up to a whole foot */
  const asMany = (is: Is) => { const l = sum(of(is)); return agrees(l, sum(drawn(is))) || l.eq(drawn(is).reduce((n, x) => n.add(wholeFt(x.qty)), ZERO)); };
  const whole = (is: Is, what: Diff["what"]) => { if (!asMany(is)) say(what, sum(drawn(is)), sum(of(is))); };
  const gutter = compare("gutter", (x) => x.key);
  if (gutter.length) {
    // as many feet, but of another kind (a colour changed after the estimate was written)
    say(asMany("gutter") ? "gutterKind" : "gutter", sum(drawn("gutter")), sum(of("gutter")));
  }
  for (const x of compare("install", (y) => String(storyIn(y.at)))) say("gutterFloor", x.d, x.l, Number(x.k) as Story);
  whole("dsWork", "downspouts");
  for (const x of compare("dsWork", (y) => String(storyIn(y.at)))) say("downspoutFloor", x.d, x.l, Number(x.k) as Story);
  whole("corner", "corners");
  // the removal is one position of whatever comes off: it is there or it is not
  if (drawn("removal").length > 0 !== of("removal").length > 0) say("removal", dec(drawn("removal").length ? 1 : 0), dec(of("removal").length ? 1 : 0));
  whole("guard", "guard");
  whole("splash", "splashGuard");
  return out;
}

/** «D1–D3, D5»: the numbers of a storey, those in a row as one */
export function dsRange(nos: readonly number[]): string {
  const out: [number, number][] = [];
  for (const n of [...nos].sort((a, b) => a - b)) { const last = out[out.length - 1]; if (last && n === last[1] + 1) last[1] = n; else out.push([n, n]); }
  return out.map(([a, b]) => (a === b ? `D${a}` : `D${a}–D${b}`)).join(", ");
}
