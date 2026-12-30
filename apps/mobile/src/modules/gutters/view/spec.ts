/**
 * «Просмотр замера» (founder 09.11, #698; spec 33 П20.25 п.3): what the drawing is made of, as a list to read before an
 * estimate or a cut — the gutters (№, along the wall / along the face, storey, profile and size, colour), the corners (the
 * cut of each of their gutters), the downspouts (elbows, offsets) and the parts with their quantities. Pure: the drawing
 * and the engine's parts in, rows out (the screen words them). Numbers are the drawing's own: gutter №n is the n-th
 * drawn (as the corner sheet says «Желоб n»), DS n the n-th downspout (as the canvas label).
 */
import { outletOf } from "../draw/outletPick";
import { partNos } from "../canvas/partNo";
import { bendOf, dec, dsStoryOf, outletSplashRun, defaultOffsetsFor, downspoutLengthIn, downspoutOrderIn, typedHeightIn, fieldBendOf, type Dec, type GutterSection, resolveGutterRules, type GutterRulesOverride, type MeasuredDownspout, type MeasurementInput, type PartQty } from "@octo/estimating-engine";
import type { DictKey } from "@/i18n";
import { cornerCut, findCorners, toMeasurement, type Drawing, type FoundCorner } from "../geometry";
import { manyStories, storyOf, type Story } from "../canvas/scene";
import { elbowCounts } from "../canvas/attrs";
import { openForCount } from "../canvas/undecided";
import { ABOUT, fmtLen, type LenFormat } from "../canvas/format";
import { BOTTOM_HAS_LEN } from "../settings";
import { gaugeText, partQty, partView } from "../prices";

export interface SpecRun {
  n: number;
  id: string;
  /** along the wall (the back), inches to 1/16″ */
  backIn: number;
  /** along the face — longer at an outside corner, shorter at an inside one */
  frontIn: number;
  story: Story;
  profile: string;
  size: string;
  color?: string;
  /** #3557: read off a photo — written with «≈» */
  byPhoto?: true;
}
export interface SpecCorner {
  id: string;
  kind: FoundCorner["kind"];
  angleDeg: number;
  runs: { n: number; backIn: number; frontIn: number }[];
}
export interface SpecDs {
  n: number;
  id: string;
  story: Story;
  shape: string;
  size: string;
  /** elbows by style, the engine's way: unset — its default by kind (#1747, #1776, «Расход v2»: a plain rectangular one bent on site
   *  3 × A, a corrugated one 3 × A «AAA», a round one 1 × 75°) */
  elbows: { style: string; qty: number }[];
  /** offsets by length, inches (unset — the engine's default: a round one 1 × 2″) */
  offsets: { lengthIn: number; qty: number }[];
  /** the elbows (and the offsets) are bent on site (`bendOf`): the view says «гиб по месту», not «Elbows» */
  bent?: true;
  /** plain / corrugated; unset — plain */
  dsStyle?: string;
  /** #535: the outlet's size when it is not the pipe's own (a round 2-3/8 under a 2×3) — the crew cuts that hole */
  outlet?: string;
  material?: string;
  color?: string;
  /** what is at its foot: extension, splash block… ("none" — nothing) */
  bottom: string;
  /** #4218: the bottom's length — Extension / Flex extension / Drain only, whole inches > 0 (the crew cuts and lays it) */
  bottomIn?: number;
  /** the downspout's length the engine counts for it (#1766: the fact, not only the drawing's numbers), inches */
  lengthIn: number;
  /** #5149: the downspout of the estimate (`downspoutOrderIn`, 10 ft a storey), inches; by the rule of an older estimate (`dsPerStory` off) — the
   *  length, as its papers said it */
  orderIn: number;
  /** the length the person typed, when the estimate takes another (14 ft → 20): said beside it. By the storeys — nothing to say (coordinator 23.12:
   *  «10′ · length 11′ 6″» reads as a pipe too short) */
  typedIn?: number;
}
/** an outlet only (#4160): cut in its gutter, no pipe — the water goes into the gutter below; numbered on its own («O1») */
export interface SpecOutlet {
  n: number;
  id: string;
  /** the gutter it is cut in (its number) */
  run: number;
  story: Story;
  size: string;
  screen?: true;
  /** #4228: a splash guard goes on the gutter below (its number) — exactly when the estimate counts one (`splashGuardOn`, a gutter put up
   *  with a size, the outlet put up), so the crew puts on what the client pays for */
  splashOn?: number;
}
export interface SpecChain { n: number; id: string; story: number; lengthIn: number }

export interface MeasureSpec {
  runs: SpecRun[];
  corners: SpecCorner[];
  /** the downspouts with a pipe; an outlet only is in `outlets` (#4160) */
  ds: SpecDs[];
  outlets: SpecOutlet[];
  /** #495 а PR-2: the rain chains (a downspout's place, its number «D…»), with the length the estimate counts — not in `ds` */
  chains?: SpecChain[];
  /** the materials to bring (labour is the estimate's business), as the engine counted them */
  parts: PartQty[];
  /** more than one storey: only then «эт N» is written (#1275, #1766) */
  manyStories: boolean;
}

/**
 * `rules` — the company's rules (a downspout's length: its storey × the storey height + the extension); `m` — the
 * measurement the parts were counted from (the screen has it; else it is made here the same way).
 */
export function measureSpec(drawn: Drawing, parts: readonly PartQty[], opts: { rules?: GutterRulesOverride; m?: MeasurementInput } = {}): MeasureSpec {
  const d = openForCount(drawn); // #5314: what is not chosen is never said as the working value
  const all = findCorners(d);
  const rules = resolveGutterRules(opts.rules);
  const mm = opts.m ?? (d.runs.length ? toMeasurement(d) : undefined);
  const mRun = new Map((mm?.runs ?? []).map((r) => [r.id, r]));
  const mDs = new Map((mm?.downspouts ?? []).map((x) => [x.id, x]));
  const nos = partNos(d); // #4159: the canvas's and the windows' numbers
  const nOf = nos.run;
  const runs = d.runs.map((r): SpecRun => {
    // a gutter's cut with every corner it has (both ends count) — the same numbers the corner sheet shows
    const cut = cornerCut(d, { runs: [{ id: r.id, end: 0 }, { id: r.id, end: 0 }] }, all).runs[0]!;
    return {
      n: nOf.get(r.id)!,
      id: r.id,
      backIn: cut.backIn,
      frontIn: cut.frontIn,
      story: storyOf(r.attrs.story),
      profile: String(r.attrs.profile),
      size: String(r.attrs.size),
      ...(r.attrs.color ? { color: String(r.attrs.color) } : {}),
      ...(r.byPhoto ? { byPhoto: true as const } : {}),
    };
  });
  const corners = all.map((c): SpecCorner => {
    const cut = cornerCut(d, c, all);
    return { id: c.id, kind: c.kind, angleDeg: Math.round(cut.angleDeg), runs: cut.runs.map((x) => ({ n: nOf.get(x.id) ?? 0, backIn: x.backIn, frontIn: x.frontIn })) };
  });
  // #4159: a downspout whose gutter is gone is not drawn, not counted by the estimate (toMeasurement) and has no number — not listed
  // #495 а PR-2: a rain chain is no pipe — no size, elbows or bottom on the crew's list of downspouts (its mark stays on the drawing, its
  // Rain Chain and adapter are the estimate's lines)
  const ordered = (md: MeasuredDownspout, runStory: number): Pick<SpecDs, "orderIn" | "typedIn"> => {
    // before 10 ft a storey the papers said the length with the bends — they still do
    if (!rules.dsPerStory) return { orderIn: downspoutLengthIn(md, runStory, rules) + fieldBendOf(md, rules).addedIn };
    const orderIn = downspoutOrderIn(md, runStory);
    const typed = typedHeightIn(md);
    return { orderIn, ...(typed !== undefined && typed !== orderIn ? { typedIn: typed } : {}) };
  };
  const ds = d.downspouts.filter((s) => nos.ds.has(s.id) && !s.chain).map((s): SpecDs => {
    const story = storyOf(d.runs.find((r) => r.id === s.runId)?.attrs.story);
    const md = mDs.get(s.id);
    return {
      n: nos.ds.get(s.id)!,
      id: s.id,
      story,
      shape: String(s.shape),
      size: String(s.size),
      elbows: Object.entries(elbowCounts(s, rules)).filter(([, q]) => q > 0).map(([style, qty]) => ({ style, qty })),
      offsets: (s.offsets ?? defaultOffsetsFor({ shape: s.shape === "round" ? "round" : "rect", ...(s.bottom ? { bottom: s.bottom } : {}) }, rules)).filter((o) => Number.isFinite(o.qty) && o.qty > 0).map((o) => ({ lengthIn: o.lengthIn, qty: o.qty })),
      ...(bendOf(s) === "field" ? { bent: true as const } : {}),
      ...(s.dsStyle ? { dsStyle: String(s.dsStyle) } : {}),
      ...(outletOf(s) ? { outlet: outletOf(s)!.size } : {}),
      ...(s.material ? { material: String(s.material) } : {}),
      ...(s.color ? { color: String(s.color) } : {}),
      bottom: String(s.bottom?.kind ?? "none"),
      ...(bottomLenIn(s.bottom) ? { bottomIn: bottomLenIn(s.bottom) } : {}),
      // the downspout the engine counts: the wall's length and what bending on site eats (§2.2), before the estimate rounds it
      lengthIn: (md ? downspoutLengthIn(md, mRun.get(md.runId)?.story ?? story, rules) : story * rules.storyHeightIn + rules.dsExtensionIn) + fieldBendOf(s, rules).addedIn,
      ...(md ? ordered(md, mRun.get(md.runId)?.story ?? story) : { orderIn: 0 }),
    };
  });
  // #4228: the engine's own rule (`outletSplashRun`) — the crew is told exactly what the estimate counts
  const splashOf = (s: (typeof d.downspouts)[number]): { splashOn?: number } => {
    const md = mDs.get(s.id);
    const below = md ? outletSplashRun(md, mRun) : undefined;
    const n = below ? nOf.get(below.id) : undefined;
    return n ? { splashOn: n } : {};
  };
  const outlets = d.downspouts.filter((s) => nos.outlet.has(s.id)).map((s): SpecOutlet => ({
    n: nos.outlet.get(s.id)!,
    id: s.id,
    run: nOf.get(s.runId) ?? 0,
    story: storyOf(d.runs.find((r) => r.id === s.runId)?.attrs.story),
    // #535 (crm-review): the outlet the engine orders — the chosen one, else the pipe's size
    size: String(outletOf(s)?.size ?? s.size),
    ...(s.outletScreen ? { screen: true as const } : {}),
    ...splashOf(s),
  }));
  // #495 а PR-2: as the engine counts a chain (`toMeasurement` → `chains`): its own length, else its storey × the storey height
  const chains = d.downspouts.filter((s) => s.chain && nos.ds.has(s.id) && s.install !== false).map((s): SpecChain => {
    const story = dsStoryOf(s, storyOf(d.runs.find((r) => r.id === s.runId)?.attrs.story));
    return { n: nos.ds.get(s.id)!, id: s.id, story, lengthIn: typedHeightIn(s) ?? story * rules.storyHeightIn };
  });
  return { runs, corners, ds, outlets, ...(chains.length ? { chains } : {}), parts: parts.filter((p) => p.kind === "material" && Number(p.qty) > 0), manyStories: manyStories(d.runs) };
}

/* ---------- the lists as a person reads them (#1766, DS §8.14) ---------- */

type Tr = (key: DictKey, params?: Record<string, string | number>) => string;

/** «D1», «D1–D3», «D1, D4» — the numbers of the downspouts folded into one row */
export function dsNumbers(t: Tr, ns: readonly number[]): string {
  const name = (n: number) => t("mod.gutters.ds", { n });
  const run = ns.length > 1 && ns.every((n, i) => i === 0 || n === ns[i - 1]! + 1);
  return run ? `${name(ns[0]!)}–${name(ns[ns.length - 1]!)}` : ns.map(name).join(", ");
}

/** one kind of downspout on the drawing (#1800, founder 16.11: «водостоки — общее количество»): the total length, how many,
 *  the elbows by style and the offsets by length summed over them, what is at their feet */
export interface DsKindTotal {
  key: string;
  ns: number[];
  shape: string;
  size: string;
  dsStyle?: string;
  material?: string;
  color?: string;
  lengthIn: number;
  /** #5149: them all — the estimate's feet */
  orderIn: number;
  /** the lengths the person typed that the estimate takes as another, and how many of each (`SpecDs.typedIn`) */
  typed: { lengthIn: number; qty: number }[];
  elbows: { style: string; qty: number }[];
  offsets: { lengthIn: number; qty: number }[];
  /** bent on site: a kind of its own (the same pipe with ready elbows is another row) */
  bent?: true;
  /** #535: its outlet's size when not the pipe's own — a kind of its own (the crew cuts another hole) */
  outlet?: string;
  /** what is at the feet, by kind and length (#4218: «Extension 4′ × 2 · Extension 6′ × 1») */
  bottoms: { kind: string; lengthIn?: number; qty: number }[];
}
/** #4218: a bottom's length the crew is told — the kinds with a length (`BOTTOM_HAS_LEN`) and an old drawing's drain that has one typed, whole inches > 0, else none */
export const bottomLenIn = (b: { kind?: string; lengthIn?: number } | undefined): number | undefined => {
  const l = b && (BOTTOM_HAS_LEN.has(b.kind as never) || b.kind === "drain") && typeof b.lengthIn === "number" && Number.isFinite(b.lengthIn) ? Math.round(b.lengthIn) : 0;
  return l > 0 ? l : undefined;
};
/**
 * The bottoms of a kind of downspout as the crew reads them (#4218, the crew's PDF and the review; design-review 11.12 — the name once,
 * DS П7): «Downspout Extension: 4′ × 2 · 6′ × 1», the lengths up; one with no length — «Splash Block × 1» as before. A pair «4′ × 2» never
 * breaks inside (no-break spaces), so a «·» does not hang at a line's end with the name repeated under it.
 */
export function bottomsText(nameOf: (kind: string) => string, bottoms: readonly { kind: string; lengthIn?: number; qty: number }[], fmt: LenFormat): string[] {
  const NB = "\u00a0";
  const out: string[] = [];
  for (const kind of [...new Set(bottoms.map((b) => b.kind))]) {
    const of = bottoms.filter((b) => b.kind === kind);
    const long = of.filter((b) => b.lengthIn).sort((x, y) => x.lengthIn! - y.lengthIn!);
    if (long.length) out.push(`${nameOf(kind)}: ${long.map((b) => `${fmtLen(b.lengthIn!, fmt).replace(/ /g, NB)}${NB}×${NB}${b.qty}`).join(" · ")}`);
    for (const b of of.filter((x) => !x.lengthIn)) out.push(`${nameOf(kind)} × ${b.qty}`);
  }
  return out;
}

export function dsTotals(ds: readonly SpecDs[]): DsKindTotal[] {
  const out = new Map<string, DsKindTotal>();
  const add = <T extends { qty: number }>(list: T[], same: (x: T) => boolean, x: T) => {
    const had = list.find(same);
    if (had) had.qty += x.qty;
    else list.push({ ...x });
  };
  for (const d of ds) {
    const key = [d.shape, d.size, d.dsStyle ?? "", d.material ?? "", d.color ?? "", d.bent ? "bent" : "", d.outlet ?? ""].join("|");
    const g = out.get(key) ?? { key, ns: [], shape: d.shape, size: d.size, ...(d.dsStyle ? { dsStyle: d.dsStyle } : {}), ...(d.outlet ? { outlet: d.outlet } : {}), ...(d.bent ? { bent: true as const } : {}), ...(d.material ? { material: d.material } : {}), ...(d.color ? { color: d.color } : {}), lengthIn: 0, orderIn: 0, typed: [], elbows: [], offsets: [], bottoms: [] };
    out.set(key, g);
    g.ns.push(d.n);
    g.lengthIn += d.lengthIn;
    g.orderIn += d.orderIn;
    if (d.typedIn !== undefined) add(g.typed, (x) => x.lengthIn === d.typedIn, { lengthIn: d.typedIn, qty: 1 });
    for (const e of d.elbows) add(g.elbows, (x) => x.style === e.style, { style: e.style, qty: e.qty });
    for (const o of d.offsets) add(g.offsets, (x) => x.lengthIn === o.lengthIn, { lengthIn: o.lengthIn, qty: o.qty });
    if (d.bottom !== "none") add(g.bottoms, (x) => x.kind === d.bottom && x.lengthIn === d.bottomIn, { kind: d.bottom, ...(d.bottomIn ? { lengthIn: d.bottomIn } : {}), qty: 1 });
  }
  return [...out.values()];
}


export interface PartRow {
  key: string;
  title: string;
  props: string[];
  qty: string;
  /** the supplier's order only, not on the client's estimate: «для заказа» with its «?» */
  buy?: boolean;
}
export interface PartGroup {
  key: "gutter" | "ds" | "fix";
  title: string;
  /** what the group is and how it is counted: the «?» beside its title */
  help: string;
  /** a property every row of the group has, said once under its title — none since #1800 (each row says all) */
  common: string[];
  rows: PartRow[];
}

/** the engine's sections → the three groups a person reads (the gutter, the downspout, the fasteners and supplies) */
export const GROUP_OF: Record<GutterSection, PartGroup["key"] | null> = {
  gutter: "gutter", corners_caps: "gutter", guards: "gutter",
  downspouts: "ds", adapters: "ds", ds_bottom: "ds",
  fasteners: "fix", consumables: "fix",
  // labour is the estimate's, never a part to bring (measureSpec keeps materials only)
  labor: null,
};

/**
 * «Состав замера» (#1766, #1800, DS §8.14): the parts in three groups; each row a name in one line (the supplier's), the
 * properties in the human order, the quantity on its own. A part that is NOT in the client's estimate — the supplier's
 * order only (`use: "purchase"`: the coil, rivets, screws, paint) — says «для заказа». The downspout's sticks to buy are
 * not a second «Downspout» row: they are its «2 × 10′ lengths». The same rows are one (their quantities add up, in the
 * engine's decimals). Each row says all its properties (founder 16.11: the caption of a group repeated them, unclear).
 */
/** #4190: the inches of extension a downspout stick line buys (the engine's reason, `ds_sticks` `extensionIn`), 0 — none */
export const extInOf = (p: Pick<PartQty, "why">): number => {
  const v = p.why?.params.extensionIn;
  return typeof v === "number" && v > 0 ? v : 0;
};
/** «в т.ч. 4 ft под extension» — feet to the half (the length field's step) */
export const stickExtText = (t: Tr, inches: number): string => t("mod.gutters.shop.b.stickExt", { ft: Math.round(inches / 6) / 2 });

/** a downspout kind's key without its stick: the sticks to buy and the pipe they make share it (partGroups; the estimate's line, #4495) */
export const stickKey = (a: Record<string, string>) => JSON.stringify(Object.entries(a).filter(([k]) => k !== "stickIn" && k !== "part").sort());

export function partGroups(t: Tr, parts: readonly PartQty[], fmt: LenFormat = "ftin", /** #3557: this part's feet are off a photo (photoParts.ts) — «≈» */ about?: (p: PartQty) => boolean, /** the namer: the one of before for the papers of an estimate written then */ view: (t: Tr, p: PartQty, fmt: LenFormat, opts?: { side?: boolean }) => { title: string; props: string[]; note?: string } = partView): PartGroup[] {
  // the sticks of each downspout kind: «2 × 10′ lengths» on that kind's row (key — its properties without the stick)
  // #5149: said only when they make exactly the pipe's feet (as the client's line, `lineDescribe`) or the rest is said beside them («под extension»);
  // «4 × 20′ lengths» at 40′ contradict it. An estimate before 10 ft a storey says what it said
  const feet = new Map<string, Dec>();
  const free = new Set<string>();
  for (const p of parts) if (!p.attrs.stickIn && p.section === "downspouts" && !p.attrs.part) {
    const key = stickKey(p.attrs);
    feet.set(key, (feet.get(key) ?? dec(0)).add(p.qty));
    if (p.why?.rule !== "ds_per_story") free.add(key);
  }
  const fits = (key: string, st: { n: Dec; stickIn: string; extIn: number }) => free.has(key) || st.extIn > 0 || st.n.mul(st.stickIn).toString() === (feet.get(key) ?? dec(0)).mul(12).toString();
  const sticks = new Map<string, { n: Dec; stickIn: string; extIn: number }>();
  for (const p of parts) if (p.attrs.stickIn && p.section === "downspouts") {
    const key = stickKey(p.attrs);
    const had = sticks.get(key);
    const extIn = extInOf(p);
    sticks.set(key, { n: had ? had.n.add(dec(p.qty)) : dec(p.qty), stickIn: p.attrs.stickIn, extIn: (had?.extIn ?? 0) + extIn });
  }
  const pipes = new Set(parts.filter((p) => !p.attrs.stickIn && p.section === "downspouts" && !p.attrs.part).map((p) => stickKey(p.attrs)));
  const groups = new Map<PartGroup["key"], { rows: Map<string, PartRow & { n: Dec; unit: PartQty["unit"]; near: boolean; gauge: string }> }>();
  for (const p of parts) {
    // a stick whose downspout row is here: said on that row
    if (p.attrs.stickIn && pipes.has(stickKey(p.attrs))) continue;
    const g = GROUP_OF[p.section] ?? "fix";
    const v = view(t, p, fmt, { side: true });
    const st = !p.attrs.stickIn && p.section === "downspouts" && !p.attrs.part ? sticks.get(stickKey(p.attrs)) : undefined;
    const said = st && fits(stickKey(p.attrs), st);
    const props = [
      ...v.props,
      ...(v.note ? [v.note] : []),
      ...(said ? [t("mod.gutters.view.sticks", { n: st.n.toString(), len: fmtLen(Number(st.stickIn), fmt) })] : []),
      // #4190: the sticks buy the extension's pipe too — said, or the pipe's feet and its sticks would not agree
      ...((st ? st.extIn : p.attrs.stickIn ? extInOf(p) : 0) > 0 ? [stickExtText(t, st ? st.extIn : extInOf(p))] : []),
      ...(p.use === "purchase" ? [t("mod.gutters.view.buy")] : []),
    ];
    const key = [v.title, ...props, p.unit, p.attrs.gauge ?? ""].join("|");
    const bucket = groups.get(g) ?? { rows: new Map() };
    groups.set(g, bucket);
    const had = bucket.rows.get(key);
    // the quantities add up in the engine's decimals (no float sum)
    const n = dec(p.qty);
    const near = !!about?.(p);
    if (had) { had.n = had.n.add(n); had.near ||= near; }
    else bucket.rows.set(key, { near, key: p.key, title: v.title, props, qty: "", n, unit: p.unit, buy: p.use === "purchase", gauge: p.attrs.gauge ?? "" });
  }
  const order: PartGroup["key"][] = ["gutter", "ds", "fix"];
  return order
    .filter((k) => groups.has(k))
    .map((k) => ({
      key: k,
      title: t(`mod.gutters.view.grp.${k}` as DictKey),
      help: t(`mod.gutters.view.grpHelp.${k}` as DictKey),
      common: [],
      rows: [...groups.get(k)!.rows.values()].map(({ n, unit, near, gauge, ...r }, _i, rows0) => ({
        ...r,
        // #5457: the thickness is not in a part's name — two of one name and other properties say it, or the rows read as a mistake
        ...(rows0.some((o) => o.gauge !== gauge && o.title === r.title && o.props.join() === r.props.join()) ? { props: [...r.props, gaugeText(t, gauge)] } : {}),
        qty: (near ? ABOUT : "") + partQty(t, { qty: n.toString(), unit }, fmt),
      })),
    }));
}
