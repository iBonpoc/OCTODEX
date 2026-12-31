/**
 * #5555: the numbers on the client's page with the drawing over the photo — from the LINES of the estimate alone (stage 0 п.4): what the client reads beside the
 * picture is what he pays for, whatever the drawing says now. Nothing is counted here but sums of the lines; from the drawing come only words that hold no quantity
 * (which storeys are drawn, which D stands where, which of the corners are inside), and only where the drawing and the lines agree.
 *  - each option of the estimate has its own numbers (good / better); the lines the client may add himself are counted apart, `optional`, by the very same rules;
 *  - a hidden line and a line of nothing are not said; a line without the module's `source` (typed by hand) is not known for what it is — only counted, `others`;
 *  - feet are billed up to a whole foot, line by line, so the storeys may not add up to the total: then no storey says its feet.
 *  - a line changed for another («Заменить» keeps the module's `source`) or renamed is no more what its key says: its quantity counts, its name is said, the
 *    properties, storey and corner kind of the key are not.
 *  - a thing whose lines are partly hidden or measured in something else is named without a number: «3» beside six on the picture is not true.
 * Apart from them, never in one object with what the client reads, — `layoutDiffs`: where the drawing and the lines do not agree, for the warning before the
 * estimate is sent. Hidden lines count there: hidden is on purpose.
 */
import { activeLines, computeGutterParts, dec, wholeFt, type CustomLine } from "@octo/estimating-engine";
import type { EstimateDoc } from "@/data/types";
import { guardShare } from "../canvas/partKind";
import { storyOf } from "../canvas/scene";
import { countsIn, sourceOf } from "../deletedLines";
import { toMeasurement, type Drawing } from "../geometry";
import { matchKey } from "../prices";
import { onPage, sound, type Story } from "./photoLayout";

/** a kind of gutter, downspout or guard: its line's name, the properties of its key (profile, size, material, colour …) for the small words in brackets — none of a replaced line */
export interface KindFact { key: string; name: string; attrs: Record<string, string>; ft?: number }
export interface GuardFact extends KindFact { /** the storeys it is drawn on; none — the drawing and the line do not agree */ stories?: Story[] }

/** what a set of lines says. No `ft` / `count` anywhere below — not all of the lines of that thing are said. Nothing here is ever 0 */
export interface PartFacts {
  /** one row a kind when they differ */
  gutter?: { ft?: number; kinds: KindFact[] };
  /** every storey that is drawn or paid for; no `ft` — the storeys do not add up to the total */
  floors: { story: Story; ft?: number }[];
  /** no `count` — the estimate has no line that counts them (only their feet); no `floors` — a line does not say its storey */
  downspouts?: { count?: number; ft?: number; kinds: KindFact[]; /** `nos` — the drawing's own D numbers; none — another number of them is in the line */ floors: { story: Story; count: number; nos?: number[] }[] };
  rainChain?: { ft?: number; nos: number[] };
  /** `outside` + `inside` = `count`, or neither is said */
  corners?: { count?: number; outside?: number; inside?: number };
  /** the old system comes off: one position, no feet */
  removal?: true;
  guard: GuardFact[];
  splashGuard?: { count?: number };
}
/**
 * What of the drawing stands on the page of this option: only what is in the estimate, and what the client may add — apart. By the storeys of the lines (the module writes a
 * line of the work for each): a storey, or its downspouts, with no line is not drawn. Ids of the drawing: for `photoLayout`, never for the client.
 */
export interface OnPage {
  runs: ReadonlySet<string>; ds: ReadonlySet<string>;
  /** …those of them the client may add */
  optional: ReadonlySet<string>;
  corners: "in" | "optional" | "out";
  /** the lines are just what is drawn. Not — a line is hidden, changed for another, in another unit or of another length: what is marked may be not what is paid for */
  proven: boolean;
}
export interface Facts {
  optionId: string;
  name: string;
  /** what the estimate has, … */
  in: PartFacts;
  /** … and what the client may add himself, all of it apart: in no number of `in` */
  optional: PartFacts;
  page: OnPage;
}
/** for who sends the estimate, never for the client */
export interface OptionDiffs {
  optionId: string;
  diffs: Diff[];
  /** lines the client sees that are of no measurement: typed by hand, or of another one — not on this page */
  others: number;
}
export type Diff = QtyDiff | { /** some lines of a thing are hidden from the client, the others are not: the page names it without a number */ what: "partHidden"; part: Is; lines: string[] } | { what: "replaced"; lineId: string; /** the module wrote … */ was: string; /** … and the line says now */ now: string; /** the line is measured in something else now: its number is not on the page */ unit?: { was: string; now: string } };
export interface QtyDiff {
  what: "gutter" | "gutterKind" | "gutterFloor" | "downspouts" | "downspoutFloor" | "corners" | "cornerKind" | "removal" | "guard" | "guardKind" | "splashGuard";
  story?: Story;
  /** of `cornerKind`: which corners; none — those cut on site, their line does not say */
  corner?: string;
  /** feet or pieces by the drawing … */
  drawing: number;
  /** … and in the lines of the estimate */
  lines: number;
}
export interface LayoutFacts { options: Facts[]; /** every option says the same: one table is enough */ same: boolean; /** a gutter of the fifth storey or higher is among those of the «4th» */ up?: true }

type Dec = ReturnType<typeof dec>;
interface Row extends Piece { id: string; name: string; /** the name the module wrote, when the line has another now */ was?: string; unit?: { was: string; now: string }; optional: boolean; hidden: boolean }
/** a line, or a part of the drawing: `is` — what it is of, `at` — the properties of its key, `story` — of an install or a downspout */
interface Piece { is?: Is; key: string; at: Record<string, string>; story?: Story; qty: Dec }
const ZERO = dec(0);
const sum = (rs: readonly { qty: Dec }[]) => rs.reduce((n, r) => n.add(r.qty), ZERO);
const n4 = (d: Dec) => Math.round(d.toNumber() * 1e4) / 1e4;

const attrsOf = (key: string): Record<string, string> => Object.fromEntries(key.split("|").slice(1).map((p) => [p.slice(0, p.indexOf("=")), p.slice(p.indexOf("=") + 1)]));
const piece = (key: string, qty: Dec): Piece => { const at = attrsOf(key); return { is: isOf(at), key, at, story: storyOf(Number(at.story)) as Story, qty }; };

/** what the line of a key is of, on this page; any other part — nothing */
export type Is = "gutter" | "install" | "downspout" | "dsWork" | "chain" | "corner" | "removal" | "guard" | "splash";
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

const hiddenLine = (l: CustomLine) => l.clientVisible === false && l.unitPriceCents === 0; // (one with a price is a visible one: the engine's rule)

/** «lf», «LF», «FT » are feet as well */
const unitOf = (u: unknown) => { const x = String(u ?? "").trim().toLowerCase().replace(/\.$/, ""); return x === "lf" ? "ft" : x; };
/** some of its lines the client does not see, or their number is of another unit; the rest he sees */
const partly = (rs: readonly Row[], why: (r: Row) => boolean) => rs.some(why) && rs.some((r) => !r.hidden && r.qty.gt(0));

/** the lines of the measurement in an option, those the engine counts (an emptied one is none); a quantity that is no number, nothing or less — no line */
function rowsOf(lines: readonly CustomLine[], measurementId: string): Row[] {
  return activeLines([...lines]).flatMap((l): Row[] => {
    const s = sourceOf(l);
    // (the one removal of the option may be another measurement's and count this one too, #5457)
    if (!s || typeof s.key !== "string" || !countsIn(l, measurementId)) return [];
    let qty: Dec;
    try { qty = dec(String(l.quantity)); } catch { return []; }
    if (!qty.isFinite() || !qty.gt(0)) return [];
    const p = piece(s.key, qty), base = { ...p, id: l.id, name: l.name, optional: !!l.optional, hidden: hiddenLine(l) };
    // measured in something else (the unit is changed in the line itself, its name stays): its number is no feet and no pieces of this
    const unit = typeof s.unit === "string" && unitOf(l.unit) !== unitOf(s.unit) ? { was: s.unit, now: l.unit } : undefined;
    if (!unit && (typeof s.name !== "string" || l.name === s.name)) return [base];
    // another thing in its place
    return [{ ...base, was: typeof s.name === "string" ? s.name : l.name, key: `~${l.name}`, at: {}, story: undefined, ...(unit ? { unit, qty: ZERO } : {}) }];
  });
}

function kinds(rows: readonly Row[]): KindFact[] {
  const by = new Map<string, Row[]>();
  for (const r of rows) by.set(r.key, [...(by.get(r.key) ?? []), r]);
  return [...by.values()].map((rs) => ({ key: rs[0]!.key, name: rs[0]!.name, attrs: rs[0]!.at, ft: n4(sum(rs)) }));
}

/** the feet of a line are the drawing's: as drawn, or up to a whole foot (since version 18) */
const agrees = (line: Dec, drawn: Dec) => line.sub(drawn).abs().lt("0.01") || line.eq(wholeFt(drawn));

/** the drawing counted by the engine, by the lines' keys — only what no setting of the company changes: how long a downspout is, it does not say */
function drawnParts(drawing: Drawing) {
  const all = computeGutterParts(toMeasurement(sound(drawing))).parts.filter((p) => p.use !== "purchase").map((p) => piece(matchKey(p), dec(p.qty)));
  return (is: Is) => all.filter((p) => p.is === is);
}

type Doc = Pick<EstimateDoc, "options">;
type Page = ReturnType<typeof onPage>;
type State = "in" | "optional" | "out";
/** a hidden line is in the estimate too: the client gets it, he is only not told */
const stateOf = (rs: readonly Row[]): State => (!rs.length ? "out" : rs.every((r) => r.optional) ? "optional" : "in");

/** the drawing of these gutters alone, counted */
function partsOf(drawing: Drawing, runs: ReadonlySet<string>) {
  return runs.size ? drawnParts({ ...drawing, runs: drawing.runs.filter((r) => runs.has(r.id)), downspouts: drawing.downspouts.filter((x) => runs.has(x.runId)) }) : () => [];
}

function pageOf(rows: readonly Row[], drawing: Drawing, page: Page, storyBy: ReadonlyMap<string, Story>): OnPage {
  const of = (is: Is) => rows.filter((r) => r.is === is), gutter = of("gutter"), install = of("install"), work = of("dsWork"), pipe = of("downspout"), chain = of("chain"), corner = of("corner");
  const ids = (m: ReadonlyMap<string, State>, ...s: State[]) => new Set([...m].filter(([, x]) => s.includes(x)).map(([id]) => id));
  const every = (f: (story: Story) => State) => new Map(page.runs.map((r) => [r.id, f(storyBy.get(r.id)!)]));
  /** the lines of a thing are these gutters of the drawing, to the foot: those in the estimate and those the client may add */
  const agree = (is: "gutter" | "install", m: ReadonlyMap<string, State>) =>
    !of(is).length || (["in", "optional"] as const).every((s) => !unlike(of(is).filter((r) => r.optional === (s === "optional")), partsOf(drawing, ids(m, s))(is), (x) => x.key).length);
  // the work says its storeys; without it — the gutter itself, all of it one way
  const byWork = install.length > 0 && install.every((r) => r.story), whole = every(() => stateOf(gutter));
  let runs = byWork ? every((s) => stateOf(install.filter((r) => r.story === s))) : install.length ? every(() => stateOf(install)) : whole;
  let proven = agree("gutter", runs) && agree("install", runs);
  // the feet of the gutter are of the whole house, though a storey has no line of work: nothing paid for is left out of the picture, but it is not sure either
  if (!proven && gutter.length && [...whole.values()].some((x) => x !== "out") && agree("gutter", whole)) runs = whole;

  const pipes = page.downspouts.filter((x) => !x.chain), counted = work.length > 0 && work.every((r) => r.story);
  const ds = new Map(page.downspouts.map((x): [string, State] => [x.id, x.chain ? stateOf(chain) : stateOf(counted ? work.filter((r) => r.story === storyBy.get(x.runId)) : work.length ? work : pipe)]));
  if (work.length || pipe.length) proven &&= counted && [...new Set([...work.map((r) => r.story!), ...pipes.map((x) => storyBy.get(x.runId)!)])].every((s) => {
    const rs = work.filter((r) => r.story === s), n = pipes.filter((x) => storyBy.get(x.runId) === s).length;
    return !rs.length || (new Set(rs.map((r) => r.optional)).size === 1 && sum(rs).eq(n));
  });

  // (the pipe itself in the estimate and its work to add, or some of it so and some so: no mark says that)
  const ways = (rs: readonly Row[]) => [...new Set(rs.map((r) => r.optional))].sort().join();
  if (ways(chain).includes(",") || (pipe.length && work.length && ways(pipe) !== ways(work))) proven = false;

  const corners = stateOf(corner), shown = ids(runs, "in", "optional");
  if (corners !== "out") {
    const like = (rs: readonly Row[], on: ReadonlySet<string>) => !unlike(rs, partsOf(drawing, on)("corner"), (x) => x.at.corner ?? "").length;
    proven &&= like(corner, shown) && (corners === "optional" || like(corner.filter((r) => !r.optional), ids(runs, "in")));
  }
  proven &&= ![...gutter, ...install, ...work, ...pipe, ...chain, ...corner].some((r) => r.hidden || r.unit || r.was !== undefined);
  return { runs: shown, ds: ids(ds, "in", "optional"), optional: new Set([...ids(runs, "optional"), ...ids(ds, "optional")]), corners, proven };
}

/** what these lines say: those of the estimate, or those the client may add; `on` — the gutters and downspouts of the drawing that are theirs */
function partFacts(rows: readonly Row[], page: Page, on: OnPage, own: (id: string) => boolean, storyBy: ReadonlyMap<string, Story>, drawn: ReturnType<typeof drawnParts>): PartFacts {
  const seen = rows.filter((r) => !r.hidden && r.qty.gt(0)), of = (is: Is) => seen.filter((r) => r.is === is);
  const part = (is: Is) => partly(rows.filter((r) => r.is === is), (r) => r.hidden || !!r.unit);
  /** the kinds of a thing, without feet when not all of its lines are said */
  const kindsOf = (is: Is): KindFact[] => (part(is) ? kinds(of(is)).map(({ ft: _ft, ...k }) => k) : kinds(of(is)));
  const runs = page.runs.filter((r) => on.runs.has(r.id) && own(r.id)), pipes = page.downspouts.filter((x) => on.ds.has(x.id) && own(x.id));
  const nosOf = (ds: readonly { id: string }[]) => ds.map((x) => page.no.ds.get(x.id)!).sort((a, b) => a - b);

  const gutter = of("gutter"), total = sum(gutter), install = new Map<Story, Dec>();
  for (const r of of("install")) if (r.story) install.set(r.story, (install.get(r.story) ?? ZERO).add(r.qty));
  const adds = gutter.length > 0 && install.size > 0 && !part("gutter") && !part("install") && sum([...install.values()].map((qty) => ({ qty }))).sub(total).abs().lt("0.01");
  const stories = gutter.length || install.size ? [...new Set<Story>([...runs.map((r) => storyBy.get(r.id)!), ...install.keys()])].sort() : [];

  const dsFt = of("downspout"), dsWork = of("dsWork"), dsStories = [...new Set(dsWork.flatMap((r) => r.story ?? []))].sort();
  const chain = of("chain"), corners = of("corner"), splash = of("splash"), n = n4(sum(corners));
  // bought corners say themselves which they are; those cut on site (one line for all) and at a bay — as drawn, while the line and the drawing agree
  const at = page.corners.filter((c) => c.runs.every((r) => on.runs.has(r.id))), inside = at.filter((c) => !c.outward).length;
  const turns = corners.every((r) => r.at.corner === "out" || r.at.corner === "in")
    ? { outside: n4(sum(corners.filter((r) => r.at.corner === "out"))), inside: n4(sum(corners.filter((r) => r.at.corner === "in"))) }
    : n === at.length && corners.every((r) => r.was === undefined) && (on.proven || !unlike(corners, drawn("corner"), (x) => x.at.corner ?? "").length)
      ? { outside: at.length - inside, inside } : {};
  const guard = kindsOf("guard").map((g): GuardFact => {
    const mine = drawn("guard").filter((p) => p.key === g.key), with0 = page.runs.filter((r) => guardShare(r) > 0);
    // (one kind of guard on the drawing: whose storeys they are is known)
    const sure = g.ft !== undefined && mine.length > 0 && drawn("guard").every((p) => p.key === g.key) && agrees(dec(g.ft), sum(mine));
    return { ...g, ...(sure ? { stories: [...new Set(with0.map((r) => storyBy.get(r.id)!))].sort() } : {}) };
  });
  return {
    ...(gutter.length ? { gutter: { ...(part("gutter") ? {} : { ft: n4(total) }), kinds: kindsOf("gutter") } } : {}),
    floors: stories.map((story) => ({ story, ...(adds && install.has(story) ? { ft: n4(install.get(story)!) } : {}) })),
    ...(dsFt.length || dsWork.length ? {
      downspouts: {
        ...(dsWork.length && !part("dsWork") ? { count: n4(sum(dsWork)) } : {}),
        ...(dsFt.length && !part("downspout") ? { ft: n4(sum(dsFt)) } : {}),
        kinds: kindsOf("downspout"),
        // a line whose storey is not known (renamed, replaced): the storeys would not add up to the count, so none is said
        floors: part("dsWork") || dsWork.some((r) => !r.story) ? [] : dsStories.map((story) => {
          const q = sum(dsWork.filter((r) => r.story === story)), nos = nosOf(pipes.filter((x) => !x.chain && storyBy.get(x.runId) === story));
          return { story, count: n4(q), ...(q.eq(nos.length) ? { nos } : {}) };
        }),
      },
    } : {}),
    ...(chain.length ? { rainChain: { ...(part("chain") ? {} : { ft: n4(sum(chain)) }), nos: nosOf(pipes.filter((x) => x.chain)) } } : {}),
    ...(corners.length ? { corners: part("corner") ? {} : { count: n, ...turns } } : {}),
    ...(of("removal").length ? { removal: true as const } : {}),
    guard,
    ...(splash.length ? { splashGuard: part("splash") ? {} : { count: n4(sum(splash)) } } : {}),
  };
}

export function layoutFacts(doc: Doc, measurementId: string, drawing: Drawing): LayoutFacts {
  const page = onPage(drawing), drawn = drawnParts(drawing), storyBy = new Map(page.runs.map((r) => [r.id, storyOf(r.attrs.story) as Story]));
  const options = doc.options.map((o): Facts => {
    const rows = rowsOf(o.lines, measurementId), on = pageOf(rows, drawing, page, storyBy);
    // (a thing with a line in the estimate and another to add: its marks are of the estimate)
    const say = (optional: boolean) => partFacts(rows.filter((r) => r.optional === optional), page, on, (id) => on.optional.has(id) === optional, storyBy, drawn);
    return { optionId: o.id, name: o.name, in: say(false), optional: say(true), page: on };
  });
  const bare = options.map(({ optionId: _i, name: _n, page: p, ...f }) => JSON.stringify([f, [...p.runs], [...p.ds], [...p.optional], p.corners, p.proven]));
  return { options, same: bare.every((x) => x === bare[0]), ...(page.runs.some((r) => Number(r.attrs.story) > 4) ? { up: true as const } : {}) };
}

/** where the estimate's lines and the drawing are not the same, by option */
export function layoutDiffs(doc: Doc, measurementId: string, drawing: Drawing): OptionDiffs[] {
  const drawn = drawnParts(drawing);
  return doc.options.map((o) => ({
    optionId: o.id,
    diffs: diffsOf(rowsOf(o.lines, measurementId), drawn),
    others: activeLines([...o.lines]).filter((l) => !hiddenLine(l) && !countsIn(l, measurementId)).length,
  }));
}

/** the same thing by `by` in the lines and in the drawing: where the two are not the same */
function unlike(l: readonly Piece[], d: readonly Piece[], by: (x: Piece) => string) {
  const ks = [...new Set([...d, ...l].map(by))].sort();
  return ks.map((k) => ({ k, l: sum(l.filter((x) => by(x) === k)), d: sum(d.filter((x) => by(x) === k)) })).filter((x) => !agrees(x.l, x.d));
}

function diffsOf(rows: readonly Row[], drawn: ReturnType<typeof drawnParts>): Diff[] {
  const out: Diff[] = [], of = (is: Is) => rows.filter((r) => r.is === is);
  for (const r of rows) if (r.is && r.was !== undefined) out.push({ what: "replaced", lineId: r.id, was: r.was, now: r.name, ...(r.unit ? { unit: r.unit } : {}) });
  // (the removal is one position without a number: a hidden line of it changes nothing)
  for (const is of ["gutter", "install", "downspout", "dsWork", "chain", "corner", "guard", "splash"] as const) if (partly(of(is), (r) => r.hidden)) out.push({ what: "partHidden", part: is, lines: of(is).filter((r) => r.hidden).map((r) => r.id) });
  const say = (what: QtyDiff["what"], d: Dec, l: Dec, of1: Pick<QtyDiff, "story" | "corner"> = {}) => { out.push({ what, ...of1, drawing: n4(d), lines: n4(l) }); };
  const compare = (is: Is, by: (x: Piece) => string) => unlike(of(is), drawn(is), by);
  /** (a replaced line is said already: that its kind is another one is no news) */
  const swapped = (is: Is) => of(is).some((r) => r.was !== undefined);
  /** all of it together: as drawn, or each line up to a whole foot */
  const asMany = (is: Is) => { const l = sum(of(is)); return agrees(l, sum(drawn(is))) || l.eq(drawn(is).reduce((n, x) => n.add(wholeFt(x.qty)), ZERO)); };
  const whole = (is: Is, what: QtyDiff["what"]) => { if (!asMany(is)) say(what, sum(drawn(is)), sum(of(is))); };
  /** as many feet, but of another kind (a colour changed after the estimate was written) */
  const kind = (is: Is, what: QtyDiff["what"]) => { if (asMany(is) && !swapped(is) && compare(is, (x) => x.key).length) say(what, sum(drawn(is)), sum(of(is))); };
  whole("gutter", "gutter");
  kind("gutter", "gutterKind");
  for (const x of compare("install", (y) => String(y.story ?? ""))) if (x.k) say("gutterFloor", x.d, x.l, { story: Number(x.k) as Story });
  whole("dsWork", "downspouts");
  for (const x of compare("dsWork", (y) => String(y.story ?? ""))) if (x.k) say("downspoutFloor", x.d, x.l, { story: Number(x.k) as Story });
  whole("corner", "corners");
  // bought corners are of a kind each: 7 outside and 1 inside are not 6 and 2, though both are 8
  if (!swapped("corner") && [...of("corner"), ...drawn("corner")].some((x) => x.at.corner)) for (const x of compare("corner", (y) => y.at.corner ?? "")) say("cornerKind", x.d, x.l, x.k ? { corner: x.k } : {});
  // the removal is one position of whatever comes off: it is there or it is not
  if (drawn("removal").length > 0 !== of("removal").length > 0) say("removal", dec(drawn("removal").length ? 1 : 0), dec(of("removal").length ? 1 : 0));
  whole("guard", "guard");
  kind("guard", "guardKind");
  whole("splash", "splashGuard");
  return out;
}

/** «D1–D3, D5»: the numbers of a storey, those in a row as one */
export function dsRange(nos: readonly number[]): string {
  const out: [number, number][] = [];
  for (const n of [...nos].sort((a, b) => a - b)) { const last = out[out.length - 1]; if (last && n === last[1] + 1) last[1] = n; else out.push([n, n]); }
  return out.map(([a, b]) => (a === b ? `D${a}` : `D${a}–D${b}`)).join(", ");
}
