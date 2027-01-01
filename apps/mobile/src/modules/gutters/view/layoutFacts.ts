/**
 * #5555: the numbers on the client's page with the drawing over the photo — from the LINES of the estimate alone (stage 0 п.4): what the client reads beside the
 * picture is what he pays for, whatever the drawing says now. Nothing is counted here but sums of the lines; from the drawing come only words that hold no quantity
 * (which storeys are drawn, which D stands where, which of the corners are inside), and only where the drawing and the lines agree.
 *  - each option of the estimate has its own numbers (good / better); the lines the client may add himself are counted apart, `optional`, by the very same rules;
 *  - a hidden line and a line of nothing are not said; a line without the module's `source` (typed by hand) is not known for what it is — only counted, `others`;
 *  - feet are billed up to a whole foot, line by line, so the storeys may not add up to the total: then no storey says its feet.
 *  - feet rounded up by hand stay: up to 5 % over the drawing is a reserve, it is said as the line says it (`roomy`).
 *  - a line changed for another («Заменить» keeps the module's `source`) or renamed is no more what its key says: its quantity counts, its name is said, the
 *    properties, storey and corner kind of the key are not.
 *  - a thing whose lines are partly hidden or measured in something else, or say another number than the picture beside them shows, is named without a number:
 *    «3» beside six on the picture is not true.
 *  - the picture shows no more than the estimate has. Which gutters are in it cannot be told — there is no page at all (`page: null`), not the whole house.
 * Apart from them, never in one object with what the client reads, — `layoutDiffs`: where the drawing and the lines do not agree, for the warning before the
 * estimate is sent. Hidden lines count there: hidden is on purpose.
 */
import { LINE_GROUPS, activeLines, computeGutterParts, dec, isBundled, wholeFt, type CustomLine, type GutterRulesOverride, type LineGroup } from "@octo/estimating-engine";
import type { EstimateDoc } from "@/data/types";
import { guardShare } from "../canvas/partKind";
import { storyOf } from "../canvas/scene";
import { countsIn, KEY, sourceOf } from "../deletedLines";
import { runLengthIn, toMeasurement, type CornerChoice, type Drawing, type DrawnRun } from "../geometry";
import { matchKey } from "../prices";
import { onPage, sound, type Story } from "./photoLayout";
import { wholeLengths } from "./wholeLengths";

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
  /** #5571: some of it the client reads only as «Other materials / labor / services»: of which kinds, no name and no number. What they are of stays on the drawing */
  rest?: LineGroup[];
}
/**
 * What of the drawing stands on the page of this option: only what is in the estimate, and what the client may add — apart. By the storeys of the lines (the module writes a
 * line of the work for each): a storey, or its downspouts, with no line is not drawn. Ids of the drawing: for `photoLayout`, never for the client.
 */
export interface OnPage {
  runs: ReadonlySet<string>; ds: ReadonlySet<string>;
  /** …those of them the client may add */
  optional: ReadonlySet<string>;
  /** the corners that are marked; of a corner the client may add — in `optional` too */
  corners: ReadonlySet<string>;
  /** what each length read off the photo says, whole feet: together — the numbers printed under the drawing (`wholeLengths`). By the drawing: a number a person changed in a line changes no length */
  feet: ReadonlyMap<string, number>;
  /** the lines are just what is drawn, and the option has no other gutters beside them. Not — a line is hidden, changed for another, in another unit or of another length: what is marked may be not what is paid for */
  proven: boolean;
}
export interface Facts {
  optionId: string;
  name: string;
  /** what the estimate has, … */
  in: PartFacts;
  /** … and what the client may add himself, all of it apart: in no number of `in` */
  optional: PartFacts;
  /** null — nothing of the drawing is in the option, or which of its gutters are cannot be told (`noPage` of layoutDiffs) */
  page: OnPage | null;
}
/** how the lines were counted: the company's rules at that version of them (`rulesOfVersion`) and its way of corners. None — the engine's own */
export interface Counted { rules?: GutterRulesOverride; corner?: CornerChoice }
/** for who sends the estimate, never for the client */
export interface OptionDiffs {
  optionId: string;
  diffs: Diff[];
  /** lines the client sees that are of no measurement: typed by hand, or of another one — not on this page */
  others: number;
}
export type Diff = QtyDiff | { /** there is no page of this option, and why: nothing of the drawing is in it, or its lines do not say which of the gutters are */ what: "noPage"; why: "empty" | "lines" } | { /** gutters that are not of this drawing, typed by hand or of another measurement: the page cannot say that only the marked ones are included */ what: "otherGutters"; lines: string[] } | { /** some lines of a thing are hidden from the client, the others are not: the page names it without a number */ what: "partHidden"; part: Is; lines: string[] } | { what: "replaced"; lineId: string; /** the module wrote … */ was: string; /** … and the line says now */ now: string; /** the line is measured in something else now: its number is not on the page */ unit?: { was: string; now: string } };
export interface QtyDiff {
  what: "gutter" | "gutterKind" | "gutterFloor" | "downspouts" | "downspoutFloor" | "downspoutFt" | "rainChain" | "corners" | "cornerKind" | "removal" | "guard" | "guardKind" | "splashGuard";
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
interface Row extends Piece { id: string; name: string; /** the name the module wrote, when the line has another now */ was?: string; unit?: { was: string; now: string }; optional: boolean; hidden: boolean; /** it has a price, and the client does not read its name (#5571) */ rest?: LineGroup }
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
/** the client does not read it: hidden at $0, or with a price — «Other materials» (#5571) */
export const unread = (l: CustomLine) => hiddenLine(l) || isBundled(l);

/** «lf», «LF», «FT » are feet as well */
const unitOf = (u: unknown) => { const x = String(u ?? "").trim().toLowerCase().replace(/\.$/, ""); return x === "lf" ? "ft" : x; };
/** some of its lines the client does not see, or their number is of another unit; the rest he sees */
const partly = (rs: readonly Row[], why: (r: Row) => boolean) => rs.some(why) && rs.some((r) => !r.hidden && !r.rest && r.qty.gt(0));

/** the lines of the measurement in an option, those the engine counts (an emptied one is none); a quantity that is no number, nothing or less — no line */
function rowsOf(lines: readonly CustomLine[], measurementId: string): Row[] {
  return activeLines([...lines]).flatMap((l): Row[] => {
    const s = sourceOf(l);
    // (the one removal of the option may be another measurement's and count this one too, #5457)
    if (!s || typeof s.key !== "string" || !countsIn(l, measurementId)) return [];
    let qty: Dec;
    try { qty = dec(String(l.quantity)); } catch { return []; }
    if (!qty.isFinite() || !qty.gt(0)) return [];
    const p = piece(s.key, qty), base = { ...p, id: l.id, name: l.name, optional: !!l.optional, hidden: hiddenLine(l), ...(isBundled(l) && !hiddenLine(l) ? { rest: l.group } : {}) };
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
const agrees = (line: Dec, drawn: Dec, is?: Is) => line.sub(drawn).abs().lt("0.01") || line.eq(wholeFt(drawn)) || roomy(line, drawn, is);
/** feet a person rounded up by hand (240 for 238): up to 5 % over the drawing is a reserve, not a disagreement. Less than is drawn is one, and so is a piece too many */
const RESERVE = "1.05", BY_FOOT: ReadonlySet<Is> = new Set<Is>(["gutter", "install", "downspout", "chain", "guard"]);
const roomy = (line: Dec, drawn: Dec, is?: Is) => !!is && BY_FOOT.has(is) && drawn.gt(0) && line.gte(drawn) && line.lte(drawn.mul(RESERVE));

/** the drawing counted by the engine, by the lines' keys */
type Drawn = (is: Is) => Piece[];
function drawnParts(drawing: Drawing, how: Counted = {}): Drawn {
  if (!drawing.runs.length) return () => [];
  const all = computeGutterParts(toMeasurement(sound(drawing), how.corner), how.rules).parts.filter((p) => p.use !== "purchase").map((p) => piece(matchKey(p), dec(p.qty)));
  return (is) => all.filter((p) => p.is === is);
}
/** as many, whatever the kinds: as drawn, or each line up to a whole foot */
const asMany = (l: readonly Piece[], d: readonly Piece[], is?: Is) => agrees(sum(l), sum(d), is) || sum(l).eq(d.reduce((n, x) => n.add(wholeFt(x.qty)), ZERO));

/** the lengths of the page's gutters: by the line each is billed in — as the engine itself puts it — and by its storey */
function feetOf(runs: readonly DrawnRun[], state: ReadonlyMap<string, State>, storyBy: ReadonlyMap<string, Story>, how: Counted): Map<string, number> {
  const lines = new Map<string, string>();
  const lineOf = (r: DrawnRun) => {
    const { profile, size, material, gauge, finish, color, tbd } = r.attrs, k = JSON.stringify([profile, size, material, gauge, finish, color, tbd]);
    if (!lines.has(k)) lines.set(k, computeGutterParts(toMeasurement({ runs: [r], downspouts: [] }, how.corner), how.rules).parts.find((p) => p.use !== "purchase" && p.section === "gutter" && p.unit === "ft")?.key ?? k);
    return lines.get(k)!;
  };
  return wholeLengths(runs.filter((r) => state.has(r.id)).map((r) => { const s = state.get(r.id)!; return { id: r.id, ft: dec(runLengthIn(r)).div(12), byPhoto: !!r.byPhoto, line: `${s} ${lineOf(r)}`, floor: `${s} ${storyBy.get(r.id)}` }; }));
}

type Doc = Pick<EstimateDoc, "options">;
type Page = ReturnType<typeof onPage>;
/** a hidden line is in the estimate too: the client gets it, he is only not told. In the estimate, or his to add */
type State = "in" | "optional";
const STATES = ["in", "optional"] as const;
const ofState = (rs: readonly Row[], s: State) => rs.filter((r) => r.optional === (s === "optional"));

/** names of gutters as people type them, and lengths: a line of one's own with either may be a gutter that is not on this drawing */
const GUTTERY = /gutter|down\s?spout|eaves?\s?trough|canalet|canal[oó]n|bajante|водосто|водослив|ж[её]лоб|гаттер|даунспаут/i;
const FEET = /^(l\.?\s?f|lin(ear)?\.?\s?(ft|feet|foot)|ft|feet|foot|фт|фут(а|ов)?|pies?)\.?$/i;
/** the lines the client sees that may be gutters of another place: of another measurement, or typed by hand. A service of another kind (painting) is none */
function otherGutters(lines: readonly CustomLine[], measurementId: string): string[] {
  return activeLines([...lines]).filter((l) => {
    if (unread(l) || countsIn(l, measurementId)) return false;
    const s = sourceOf(l), is = s?.module === KEY && typeof s.key === "string" ? isOf(attrsOf(s.key)) : undefined;
    return (is !== undefined && is !== "removal" && is !== "splash") || GUTTERY.test(l.name) || FEET.test(String(l.unit ?? "").trim());
  }).map((l) => l.id);
}

/** all that the numbers of the page read of the estimate, option by option: its id, its name and the rest. No price, no line of other work: they change nothing on the page */
export const factLines = (doc: Pick<EstimateDoc, "options">, measurementId: string): [id: string, name: string, lines: unknown[], others: boolean][] =>
  doc.options.map((o) => [o.id, o.name, activeLines([...o.lines]).flatMap((l) => { const s = sourceOf(l); return s && countsIn(l, measurementId) ? [[s.key, s.name, s.unit, l.name, String(l.quantity), l.unit, !!l.optional, hiddenLine(l), ...(isBundled(l) ? [l.group] : [])]] : []; }), otherGutters(o.lines, measurementId).length > 0]);

/** what of the drawing is in these lines and what the client may add, with both counted as the lines are */
interface Set2 { page: OnPage; drawn: Record<State, Drawn>; pipes: Record<State, Drawn>; /** the gutters a guard of these lines may be on */ guarded: Record<State, ReadonlySet<string>> }

/**
 * The gutters of the page, by the storeys of the work (the module writes a line for each): never more than the lines pay for. null — they do not say which:
 * a storey whose gutter is in the material and not in the work, or fewer feet than those gutters have.
 */
function runsOf(rows: readonly Row[], page: Page, storyBy: ReadonlyMap<string, Story>, count: (runs: ReadonlySet<string>) => Drawn): Map<string, State> | null {
  const gutter = rows.filter((r) => r.is === "gutter"), install = rows.filter((r) => r.is === "install"), every = [...gutter, ...install];
  if (!every.length) return new Map();
  const all = page.runs.map((r) => r.id), byWork = install.length > 0 && install.every((r) => r.story);
  const states = new Set(every.map((r) => r.optional));
  // no storeys in the lines: the whole drawing in one way, or it is not known what
  if (!byWork && states.size > 1) return null;
  const out = new Map(all.flatMap((id): [string, State][] => {
    const rs = byWork ? install.filter((r) => r.story === storyBy.get(id)) : every;
    return rs.length ? [[id, rs.every((r) => r.optional) ? "optional" : "in"]] : [];
  }));
  // (a line in another unit has no feet: the other one must say them)
  const known = [gutter, install].filter((rs) => rs.length && !rs.some((r) => r.unit));
  if (!known.length) return null;
  for (const s of STATES) {
    const d = count(new Set([...out].filter(([, x]) => x === s).map(([id]) => id)));
    for (const rs of known) {
      const is = rs[0]!.is!, l = ofState(rs, s), pieces = d(is), floors = is === "install" && byWork;
      const covers = (x: readonly Piece[], y: readonly Piece[]) => sum(x).gte(sum(y).sub("0.01"));
      if (floors ? [1, 2, 3, 4].some((n) => !covers(l.filter((r) => r.story === n), pieces.filter((r) => r.story === n))) : !covers(l, pieces)) return null;
      // more feet of material than those storeys have, and there are other storeys: some of them may be paid for
      if (is === "gutter" && out.size < all.length && !asMany(l, pieces)) return null;
    }
  }
  return out;
}

/** the downspouts and Rain Chains of the page: those whose lines say which they are, the others are not drawn */
function pipesOf(rows: readonly Row[], page: Page, storyBy: ReadonlyMap<string, Story>, count: (ds: ReadonlySet<string>) => Drawn): Map<string, State> {
  const of = (is: Is) => rows.filter((r) => r.is === is), out = new Map<string, State>();
  const put = (ds: readonly { id: string }[], s: State) => { for (const x of ds) out.set(x.id, s); };
  const pipes = page.downspouts.filter((x) => !x.chain), chains = page.downspouts.filter((x) => x.chain), idsOf = (ds: readonly { id: string }[]) => new Set(ds.map((x) => x.id));
  /** all of them at once: only when every line is one way and there is enough in them */
  const whole = (rs: readonly Row[], ds: readonly { id: string }[], is: Is) => {
    for (const s of STATES) if (ds.length && ofState(rs, s).length && !rs.some((r) => r.unit) && (s === "in" || !ofState(rs, "in").length) && sum(ofState(rs, s)).gte(sum(count(idsOf(ds))(is)).sub("0.01"))) put(ds, s);
  };
  const work = of("dsWork");
  if (work.length && work.every((r) => r.story)) for (const story of new Set(work.map((r) => r.story!))) {
    const rs = work.filter((r) => r.story === story), ds = pipes.filter((x) => storyBy.get(x.runId) === story), s = ofState(rs, "in").length ? "in" : "optional";
    // (fewer than are drawn: which of them, the line does not say)
    if (sum(ofState(rs, s)).gte(ds.length)) put(ds, s);
  }
  else if (work.length) whole(work, pipes, "dsWork");
  else whole(of("downspout"), pipes, "downspout");
  whole(of("chain"), chains, "chain");
  return out;
}

function pageOf(rows: readonly Row[], drawing: Drawing, page: Page, storyBy: ReadonlyMap<string, Story>, others: boolean, how: Counted): Set2 | "empty" | "lines" {
  const byRuns = (runs: ReadonlySet<string>) => drawnParts({ ...drawing, runs: drawing.runs.filter((r) => runs.has(r.id)), downspouts: drawing.downspouts.filter((x) => runs.has(x.runId)) }, how);
  const byDs = (ds: ReadonlySet<string>) => (ds.size ? drawnParts({ ...drawing, downspouts: drawing.downspouts.filter((x) => ds.has(x.id)) }, how) : () => []);
  const ids = (m: ReadonlyMap<string, State>, ...s: State[]) => new Set([...m].filter(([, x]) => s.includes(x)).map(([id]) => id));
  const of = (is: Is) => rows.filter((r) => r.is === is);
  const runs = runsOf(rows, page, storyBy, byRuns);
  if (!runs) return "lines";
  const ds = pipesOf(rows, page, storyBy, byDs);
  if (!runs.size && !ds.size) return "empty";
  const shown = byRuns(ids(runs, ...STATES)), inside = byRuns(ids(runs, "in"));
  const pipes: Record<State, Drawn> = { in: byDs(ids(ds, "in")), optional: byDs(ids(ds, "optional")) };

  // what stands on the gutters — corners, guard, splash guards — is in the estimate when its own line is and its gutter too (of a corner both); all of the rest of it is the
  // client's to add with a line of its own, on the gutters he has already as well (a guard offered for a gutter that is in)
  const onRuns = new Set<Is>(["corner", "guard", "splash"]), sure = (is: Is) => ofState(of(is), "in").length > 0;
  const corner = of("corner"), at = page.corners.filter((c) => c.runs.every((x) => runs.has(x.id)));
  const mine = (s: State) => at.filter((c) => (sure("corner") && c.runs.every((x) => runs.get(x.id) === "in")) === (s === "in"));
  const less = (d: readonly Piece[]) => d.map((x) => ({ ...x, qty: ZERO.sub(x.qty) })), added = byRuns(ids(runs, "optional"));
  const included: Drawn = (is) => (onRuns.has(is) && !sure(is) ? [] : inside(is));
  const drawn: Record<State, Drawn> = { in: included, optional: (is) => (onRuns.has(is) ? [...shown(is), ...less(included(is))] : added(is)) };
  const corners = new Map(STATES.flatMap((s) => (ofState(corner, s).length && !corner.some((r) => r.unit) && sum(ofState(corner, s)).gte(mine(s).length) ? mine(s).map((c): [string, State] => [c.id, s]) : [])));

  const kindOf = (is: Is) => (x: Piece) => (is === "corner" ? x.at.corner ?? "" : x.key), partOf = (is: Is, s: State) => (is === "downspout" || is === "dsWork" || is === "chain" ? pipes[s](is) : drawn[s](is));
  // each thing the lines have is just what is drawn; what they do not have at all is not in the estimate
  const same = (["gutter", "install", "downspout", "dsWork", "chain", "corner", "guard", "splash"] as const).every((is) => !of(is).length || STATES.every((s) => (onRuns.has(is) && !ofState(of(is), s).length ? true : !unlike(ofState(of(is), s), partOf(is, s), kindOf(is), is).length)));
  // the thing and its work go together
  const pairs = ([["gutter", "install"], ["downspout", "dsWork"]] as const).every(([a, b]) => of(a).length > 0 === of(b).length > 0);
  const plain = !rows.some((r) => r.is && r.is !== "removal" && (r.hidden || r.unit || r.was !== undefined));
  return {
    page: { runs: ids(runs, ...STATES), ds: ids(ds, ...STATES), corners: ids(corners, ...STATES), optional: new Set([...ids(runs, "optional"), ...ids(ds, "optional"), ...ids(corners, "optional")]), feet: feetOf(page.runs, runs, storyBy, how), proven: same && pairs && plain && !others },
    drawn, pipes, guarded: { in: ids(runs, "in"), optional: ids(runs, ...(sure("guard") ? ["optional" as const] : STATES)) },
  };
}

/** what these lines say: those of the estimate, or those the client may add */
function partFacts(rows: readonly Row[], page: Page, on: Set2 | undefined, state: State, storyBy: ReadonlyMap<string, Story>): PartFacts {
  const kept = [...new Set(rows.flatMap((r) => (r.rest && r.qty.gt(0) ? [r.rest] : [])))], seen = rows.filter((r) => !r.hidden && !r.rest && r.qty.gt(0)), of = (is: Is) => seen.filter((r) => r.is === is), own = (id: string) => !!on && on.page.optional.has(id) === (state === "optional");
  const drawn: Drawn = on ? on.drawn[state] : () => [], piped: Drawn = on ? on.pipes[state] : () => [];
  const part = (is: Is) => partly(rows.filter((r) => r.is === is), (r) => r.hidden || !!r.rest || !!r.unit);
  /** its number is what the picture shows */
  const told = (is: Is, d: Drawn = drawn) => !part(is) && asMany(of(is), d(is), is);
  const kindsOf = (is: Is, d?: Drawn): KindFact[] => (told(is, d) ? kinds(of(is)) : kinds(of(is)).map(({ ft: _ft, ...k }) => k));
  const runs = page.runs.filter((r) => on?.page.runs.has(r.id) && own(r.id)), pipes = page.downspouts.filter((x) => on?.page.ds.has(x.id) && own(x.id));
  const nosOf = (ds: readonly { id: string }[]) => ds.map((x) => page.no.ds.get(x.id)!).sort((a, b) => a - b);

  const gutter = of("gutter"), total = sum(gutter), install = new Map<Story, Dec>();
  for (const r of of("install")) if (r.story) install.set(r.story, (install.get(r.story) ?? ZERO).add(r.qty));
  const adds = gutter.length > 0 && install.size > 0 && told("gutter") && told("install") && sum([...install.values()].map((qty) => ({ qty }))).sub(total).abs().lt("0.01");
  const stories = gutter.length || install.size ? [...new Set<Story>([...runs.map((r) => storyBy.get(r.id)!), ...install.keys()])].sort() : [];

  const dsFt = of("downspout"), dsWork = of("dsWork"), chain = of("chain"), corners = of("corner"), splash = of("splash"), n = n4(sum(corners));
  const squares = pipes.filter((x) => !x.chain), dsStories = [...new Set(squares.map((x) => storyBy.get(x.runId)!))].sort();
  const counted = !part("dsWork") && sum(dsWork).eq(squares.length) && dsStories.every((story) => dsWork.some((r) => !r.story) || sum(dsWork.filter((r) => r.story === story)).eq(squares.filter((x) => storyBy.get(x.runId) === story).length));
  // which of them are inside: as they are marked, while the bought ones say the same of themselves
  const at = page.corners.filter((c) => on?.page.corners.has(c.id) && own(c.id)), inside = at.filter((c) => !c.outward).length;
  const turns = corners.every((r) => r.was === undefined) && !unlike(corners, drawn("corner"), (x) => x.at.corner ?? "").length;
  const guard = kindsOf("guard").map((g): GuardFact => {
    const with0 = page.runs.filter((r) => on?.guarded[state].has(r.id) && guardShare(r) > 0);
    // (one kind of guard on the drawing: whose storeys they are is known)
    const sure = g.ft !== undefined && drawn("guard").length > 0 && drawn("guard").every((p) => p.key === g.key);
    return { ...g, ...(sure ? { stories: [...new Set(with0.map((r) => storyBy.get(r.id)!))].sort() } : {}) };
  });
  return {
    ...(gutter.length ? { gutter: { ...(told("gutter") ? { ft: n4(total) } : {}), kinds: kindsOf("gutter") } } : {}),
    floors: stories.map((story) => ({ story, ...(adds && install.has(story) ? { ft: n4(install.get(story)!) } : {}) })),
    ...(dsFt.length || dsWork.length ? {
      downspouts: {
        ...(dsWork.length && counted ? { count: squares.length } : {}),
        ...(dsFt.length && told("downspout", piped) ? { ft: n4(sum(dsFt)) } : {}),
        kinds: kindsOf("downspout", piped),
        // the storeys of a line that does not say its own (renamed, replaced) are not said
        floors: !dsWork.length || !counted || dsWork.some((r) => !r.story) ? [] : dsStories.map((story) => { const nos = nosOf(squares.filter((x) => storyBy.get(x.runId) === story)); return { story, count: nos.length, nos }; }),
      },
    } : {}),
    ...(chain.length ? { rainChain: { ...(told("chain", piped) ? { ft: n4(sum(chain)) } : {}), nos: nosOf(pipes.filter((x) => x.chain)) } } : {}),
    ...(corners.length ? { corners: part("corner") || n !== at.length ? {} : { count: n, ...(turns ? { outside: n - inside, inside } : {}) } } : {}),
    ...(of("removal").length ? { removal: true as const } : {}),
    guard,
    ...(splash.length ? { splashGuard: told("splash") ? { count: n4(sum(splash)) } : {} } : {}),
    ...(kept.length ? { rest: LINE_GROUPS.filter((g) => kept.includes(g)) } : {}),
  };
}

const storiesOf = (page: Page): ReadonlyMap<string, Story> => new Map(page.runs.map((r) => [r.id, storyOf(r.attrs.story) as Story]));

export function layoutFacts(doc: Doc, measurementId: string, drawing: Drawing, how: Counted = {}): LayoutFacts {
  const page = onPage(drawing), storyBy = storiesOf(page);
  const options = doc.options.map((o): Facts => {
    const rows = rowsOf(o.lines, measurementId), on = pageOf(rows, drawing, page, storyBy, otherGutters(o.lines, measurementId).length > 0, how), set = typeof on === "string" ? undefined : on;
    const say = (s: State) => partFacts(ofState(rows, s), page, set, s, storyBy);
    return { optionId: o.id, name: o.name, in: say("in"), optional: say("optional"), page: set?.page ?? null };
  });
  const bare = options.map(({ optionId: _i, name: _n, page: p, ...f }) => JSON.stringify([f, p && [[...p.runs], [...p.ds], [...p.corners], [...p.optional], p.proven]]));
  return { options, same: bare.every((x) => x === bare[0]), ...(page.runs.some((r) => Number(r.attrs.story) > 4) ? { up: true as const } : {}) };
}

/** where the estimate's lines and the drawing are not the same, by option */
export function layoutDiffs(doc: Doc, measurementId: string, drawing: Drawing, how: Counted = {}): OptionDiffs[] {
  const drawn = drawnParts(drawing, how), page = onPage(drawing), storyBy = storiesOf(page);
  return doc.options.map((o) => {
    const rows = rowsOf(o.lines, measurementId), other = otherGutters(o.lines, measurementId), on = pageOf(rows, drawing, page, storyBy, other.length > 0, how);
    return {
      optionId: o.id,
      diffs: [...(typeof on === "string" ? [{ what: "noPage" as const, why: on }] : []), ...diffsOf(rows, drawn), ...(other.length ? [{ what: "otherGutters" as const, lines: other }] : [])],
      others: activeLines([...o.lines]).filter((l) => !unread(l) && !countsIn(l, measurementId)).length,
    };
  });
}

const IS_OF: Record<QtyDiff["what"], Is> = {
  gutter: "gutter", gutterKind: "gutter", gutterFloor: "install", downspouts: "dsWork", downspoutFloor: "dsWork", downspoutFt: "downspout", rainChain: "chain",
  corners: "corner", cornerKind: "corner", removal: "removal", guard: "guard", guardKind: "guard", splashGuard: "splash",
};
/** the line a difference is about — where whoever sends the estimate puts it right; none — the estimate has no such line. The longest of several */
export function diffLine(doc: Doc, measurementId: string, optionId: string, d: Diff): string | undefined {
  if (d.what === "replaced") return d.lineId;
  if (d.what === "partHidden" || d.what === "otherGutters") return d.lines[0];
  const rows = rowsOf(doc.options.find((o) => o.id === optionId)?.lines ?? [], measurementId).sort((a, b) => b.qty.cmp(a.qty)), of = (...is: Is[]) => rows.filter((r) => !!r.is && is.includes(r.is));
  // (which of the gutters are in cannot be told: by their work, or by the gutter itself)
  if (d.what === "noPage") return (of("install")[0] ?? of("gutter")[0])?.id;
  const mine = of(IS_OF[d.what]);
  return (mine.find((r) => (!d.story || r.story === d.story) && (!d.corner || r.at.corner === d.corner)) ?? mine[0])?.id;
}

/** the same thing by `by` in the lines and in the drawing: where the two are not the same */
function unlike(l: readonly Piece[], d: readonly Piece[], by: (x: Piece) => string, is?: Is) {
  const ks = [...new Set([...d, ...l].map(by))].sort();
  return ks.map((k) => ({ k, l: sum(l.filter((x) => by(x) === k)), d: sum(d.filter((x) => by(x) === k)) })).filter((x) => !agrees(x.l, x.d, is));
}

function diffsOf(rows: readonly Row[], drawn: Drawn): Diff[] {
  const out: Diff[] = [], of = (is: Is) => rows.filter((r) => r.is === is);
  for (const r of rows) if (r.is && r.was !== undefined) out.push({ what: "replaced", lineId: r.id, was: r.was, now: r.name, ...(r.unit ? { unit: r.unit } : {}) });
  // (the removal is one position without a number: a hidden line of it changes nothing)
  for (const is of ["gutter", "install", "downspout", "dsWork", "chain", "corner", "guard", "splash"] as const) if (partly(of(is), (r) => r.hidden)) out.push({ what: "partHidden", part: is, lines: of(is).filter((r) => r.hidden).map((r) => r.id) });
  const say = (what: QtyDiff["what"], d: Dec, l: Dec, of1: Pick<QtyDiff, "story" | "corner"> = {}) => { out.push({ what, ...of1, drawing: n4(d), lines: n4(l) }); };
  const compare = (is: Is, by: (x: Piece) => string) => unlike(of(is), drawn(is), by, is);
  /** (a replaced line is said already: that its kind is another one is no news) */
  const swapped = (is: Is) => of(is).some((r) => r.was !== undefined);
  const whole = (is: Is, what: QtyDiff["what"]) => { if (!asMany(of(is), drawn(is), is)) say(what, sum(drawn(is)), sum(of(is))); };
  /** as many feet, but of another kind (a colour changed after the estimate was written) */
  const kind = (is: Is, what: QtyDiff["what"]) => { if (asMany(of(is), drawn(is), is) && !swapped(is) && compare(is, (x) => x.key).length) say(what, sum(drawn(is)), sum(of(is))); };
  whole("gutter", "gutter");
  kind("gutter", "gutterKind");
  for (const x of compare("install", (y) => String(y.story ?? ""))) if (x.k) say("gutterFloor", x.d, x.l, { story: Number(x.k) as Story });
  whole("dsWork", "downspouts");
  for (const x of compare("dsWork", (y) => String(y.story ?? ""))) if (x.k) say("downspoutFloor", x.d, x.l, { story: Number(x.k) as Story });
  whole("downspout", "downspoutFt");
  whole("chain", "rainChain");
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
