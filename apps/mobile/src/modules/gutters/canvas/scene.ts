/**
 * The drawing as the painter sees it (docs/specs/33-gutters-canvas.md П20.1): plain data in screen pixels, no React.
 * The painter (SvgPainter today; Skia only if the device check fails — rule 17) draws exactly this, nothing else,
 * so swapping it changes one file. Plan coordinates are integer inches, x east, y north (geometry.ts).
 */
import { drawing as DT, font, size as sizes, space } from "@octo/design-tokens";
import { dsCode, dsFittings, type DsFitting, type ElbowRules } from "./attrs";
import { dsMarkKind, NOTCH_DEPTH, SQUARE, isSquare, type DsMarkKind } from "./dsMark";
import { capSide, cornerCut, findCorners, houseSides, isOpenEnd, runEnds, splashOff, runLengthIn, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "../geometry";
import { ABOUT, fmtLen, type LenFormat } from "./format";
import { dsWork, fittingsOf, guardShare, runWork, type PartWork } from "./partKind";
import { labelWidth, layoutLabels, segmentHitsBox, textWidth, type LabelLine, type LabelMark, type LabelWant, type PlacedLabel } from "./labels";
import { partNos } from "./partNo";
import { toInner, toOuter, turned } from "./outerTurn";

/** the view: screen = (x·k + ox, −y·k + oy) — north up */
export interface View { k: number; ox: number; oy: number }
export type Story = 1 | 2 | 3 | 4;
export const storyOf = (n: unknown): Story => (n === 2 || n === 3 ? n : typeof n === "number" && n >= 4 ? 4 : 1);
/** more than one storey on the drawing: only then «эт N» is written — at a length on the canvas (#1275) and in the
 *  bottom summary of the picked thing (#1666); with one storey the word tells nothing */
export const manyStories = (runs: readonly { attrs: { story?: unknown } }[]): boolean => new Set(runs.map((r) => storyOf(r.attrs.story))).size > 1;
/** the story button: 1 → 2 → 3 → 4 → 1, for the next gutter only (#1608) */
export const nextStoryOf = (s: Story): Story => ((s % 4) + 1) as Story;

export const toScreen = (v: View, p: P): [number, number] => [p[0] * v.k + v.ox, -p[1] * v.k + v.oy];
export const toPlan = (v: View, s: [number, number]): P => [(s[0] - v.ox) / v.k, -(s[1] - v.oy) / v.k];

/** margins from each edge of the viewport, px: what lies over the canvas there (the header, the toolbar, the summary chips — #1667) */
export interface Insets { t: number; r: number; b: number; l: number }

/**
 * The view that fits plan points into a viewport with a margin (an empty drawing: 40 ft across, centred). A number — the
 * same on every side; `Insets` — each side its own (#1667: the header on top, the toolbar and the chips at the bottom),
 * the drawing centred in the space left free. A free space under 1 px each way counts as 1 (never 0 or less).
 */
export function fitView(pts: readonly P[], vp: { w: number; h: number }, margin: number | Insets): View {
  const m = typeof margin === "number" ? { t: margin, r: margin, b: margin, l: margin } : margin;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x0, x1] = pts.length ? [Math.min(...xs), Math.max(...xs)] : [0, 480];
  const [y0, y1] = pts.length ? [Math.min(...ys), Math.max(...ys)] : [0, 480];
  const fw = Math.max(vp.w - m.l - m.r, 1), fh = Math.max(vp.h - m.t - m.b, 1);
  const k = Math.min(fw / Math.max(x1 - x0, 1), fh / Math.max(y1 - y0, 1));
  return { k, ox: m.l + fw / 2 - ((x0 + x1) / 2) * k, oy: m.t + fh / 2 + ((y0 + y1) / 2) * k };
}

/**
 * The view while the drawing fits itself (#1667): until a finger first touches the screen the view follows the fit of
 * the moment (the summary chips, the toolbar's place and the header come after the first frame — the fit follows them);
 * from the first touch it is the person's and never moves by itself (rule 27: no jump under the finger).
 */
export function autoFitView(touched: boolean, view: View | null, fitted: View | null): View | null {
  if (!fitted) return view;
  if (!view) return fitted; // no view yet: the first one is always the fit
  if (touched) return view;
  if (view && Math.abs(view.k - fitted.k) < 1e-9 && Math.abs(view.ox - fitted.ox) < 0.01 && Math.abs(view.oy - fitted.oy) < 0.01) return view;
  return fitted;
}

/**
 * The limits of the scale (founder 12.11, #1281): the farthest — the drawing a QUARTER of the screen each way (#1403, founder 14.11:
 * was half; ZOOM_OUT times the view that fits it), the nearest — 1″ as big as a finger's target (`hitPx`, twice the old nearest). Without limits a long pinch
 * went far away and the grid had millions of lines: the app hung. `pts` — all that lies there: the gutters AND the photo under them (#5515).
 */
export interface ZoomLimits { kMin: number; kMax: number }
/** how far past «fits the screen» the pinch may go out (#1403, founder 14.11: «уменьшать ещё меньше»): the drawing takes a quarter of the screen each way */
export const ZOOM_OUT = 4;
export function zoomLimits(pts: readonly P[], vp: { w: number; h: number }, margin: number, hitPx: number): ZoomLimits {
  const kMax = hitPx;
  // never nearer than the empty sheet (40 ft): one short line on it let nobody look at more than 4 of its lengths (#5515)
  const kFit = Math.min(fitView(pts, vp, margin).k, fitView([], vp, margin).k);
  return { kMin: Math.min(Math.max(kFit / ZOOM_OUT, Number.EPSILON), kMax), kMax };
}

/**
 * the view with its scale inside the limits, the centre of the viewport staying where it is (a defence at the commit; the pinch stops softly before).
 * `was` — the scale before the gesture (#1290 п.5): a view already past a limit (the fitted view of a tiny drawing is nearer than kMax)
 * stays as it was under a pan, and a pinch only never goes further past it — the commit never zooms out on its own.
 * A broken view (#1290 п.4: NaN, Infinity, a scale ≤ 0) comes back whole: the scale at the farthest limit, a broken shift at the centre.
 */
export function clampView(v: View, lim: ZoomLimits, vp: { w: number; h: number }, was?: number): View {
  const cx = vp.w / 2, cy = vp.h / 2;
  const ok = (n: number) => Number.isFinite(n);
  if (!(v.k > 0) || !ok(v.k) || !ok(v.ox) || !ok(v.oy)) return { k: v.k > 0 && ok(v.k) ? Math.min(lim.kMax, Math.max(lim.kMin, v.k)) : lim.kMin, ox: ok(v.ox) ? v.ox : cx, oy: ok(v.oy) ? v.oy : cy };
  const sure = was !== undefined && was > 0 && ok(was);
  const hi = sure && was > lim.kMax ? was : lim.kMax;
  const lo = sure && was < lim.kMin ? was : lim.kMin;
  const k = Math.min(hi, Math.max(lo, v.k));
  if (k === v.k) return v;
  const r = k / v.k;
  return { k, ox: cx - (cx - v.ox) * r, oy: cy - (cy - v.oy) * r };
}

/** zoom by `s` about a screen point (pinch focal point) */
export const zoomAt = (v: View, s: number, fx: number, fy: number): View => ({ k: v.k * s, ox: fx - (fx - v.ox) * s, oy: fy - (fy - v.oy) * s });
export const panBy = (v: View, dx: number, dy: number): View => ({ k: v.k, ox: v.ox + dx, oy: v.oy + dy });

export interface SceneRun {
  id: string; a: [number, number]; b: [number, number]; story: Story; selected: boolean;
  /** the gutter's face (founder 08.11): a thin line beside the run on the side away from the house */
  face: [[number, number], [number, number]];
  /** the side of the face just flipped (#3830 п.4): its face line is drawn in the ring's colour for a moment */
  flash?: boolean;
  /** what is done to it: goes up, replaces the old one, only comes off */
  work: PartWork;
  /** the share of it under a gutter guard, 0…1 from its start; none — no guard */
  guard?: number;
  /** picked up by a long press on its middle (#4099): taken whole */
  lifted?: boolean;
}
/** an end cap (founder 08.11): left or right, looking at the face; a tap swaps both caps of the line */
export interface SceneCap { id: string; runId: string; end: 0 | 1; at: [number, number]; /** the unit vector (screen) along the gutter, out of its end (#3443): the cap is a bar across it, «L/R» beyond the bar */ dir: [number, number]; side: "L" | "R"; story: Story; work: PartWork; /** the gutter is picked: its free ends are handles to pull (#504) */ selected: boolean; /** picked up by a hold or being dragged (#1272): the point itself is bigger */ lifted?: boolean; /** something is lifted and this free end of ANOTHER gutter is where it can stick (#1272) */ target?: boolean }
/** a corner: outside / inside (a tap swaps); an inside one gets a splash guard by itself */
/** where an end cap's «L/R» stands (#3443): beyond the bar across the end, along the gutter — next to the bar; when the end has a ring
 *  (a picked gutter's handle #504, lifted #1272, a place to stick: `dsR + nodeR`) beyond the ring, so it never covers the letter
 *  (design-review #3443: far from an unpicked end it read as a label of its own). `scale` — a lifted cap is bigger */
export function capLabelAt(at: readonly [number, number], dir: readonly [number, number], fs: number, scale = 1, ringed = false): [number, number] {
  const out = (ringed ? (DT.dsR + DT.nodeR) * scale : (DT.endCapW * scale) / 2) + DT.labelGap / 2 + fs * 0.5;
  return [at[0] + dir[0] * out, at[1] + dir[1] * out];
}
/** the cap mark's unseen square round its end: at least the finger's `hitMin` 44, and the letter inside it — the mark's box stays centred
 *  on the end (e2e and the eye find the end by it) */
export function capZoneHalf(fs: number, scale = 1, hitMin = 44): number {
  return Math.max(hitMin / 2, (DT.dsR + DT.nodeR) * scale + DT.labelGap / 2 + fs * 1.1);
}
export interface SceneCorner { id: string; runId: string; at: [number, number]; kind: "out" | "in" | "bay"; /** one of its gutters only comes off: no new corner is made */ work: PartWork; splash: boolean; /** the angle between the walls, whole degrees (#933): said on the chip */ angleDeg: number; /** the unit vector (screen) along the bisector of the angle between the two gutters, into the angle: where its degrees are written (#1275) */ bis: [number, number]; /** the dash-dot arc across the angle between the two gutters, as an angle is marked in a drawing (founder 12.11); none when a side is too short on the screen or they are one line */ arc: { from: [number, number]; to: [number, number]; r: number; sweep: 0 | 1 } | null; /** its degrees and arc are not said (`brief`, #5149) */ quiet?: true; /** a gutter of this corner is picked: the joint is a handle to drag — the ring (#818) */ handle: boolean; /** the corner itself is picked (#3066): the same ring, its gutters are not */ picked?: boolean; /** picked up by a hold or being dragged (#1272) */ lifted?: boolean }
export interface SceneDs {
  id: string; at: [number, number]; story: Story; selected: boolean;
  /** «D1» inside the mark (founder 08.11); an outlet only — none: its «O1» is a label beside the small mark (#4160) */
  text: string;
  /** an outlet only (#4160, `outletOnly`): the small mark (`OUTLET` of the radius) */
  outlet?: true;
  /** the mark's shape by the downspout's kind (#4157): a square or a disc, ribbed or plain */
  kind: DsMarkKind;
  /** its gutter runs more across the screen than up it: a ribbed square's notches go where the gutter's line does not cover them */
  alongX: boolean;
  work: PartWork;
  /** the elbows and offsets that go up with it: a knee from the mark away from the house (`out`, a unit vector on the layer: the water goes from the wall, founder 24.12); their places are not in the data */
  elbows: number; offsets: number; out: [number, number]; /** along its gutter to the longer side: the knee turns there, off the corner */ along: [number, number];
  /** drawn off its own point (a corner stands there): the finger takes it where it is seen */
  aside?: true;
  /** no side of the mark is free of words: no knee (how many elbows — by the picked one) */
  noKnee?: true;
  /** just put: the mark blinks (founder 08.11) — the painter hides it on the off beat */
  dim?: boolean;
  /** picked up by a hold or being dragged (#1272) */
  lifted?: boolean;
  /** #5149: its length inside the mark («D9 · 20′»): the mark is wider by `more` px to the left and to the right, level on the screen; none — no room
   *  for it (said when zoomed in or picked) or nothing to say */
  pill?: { text: string; more: [number, number] };
  /** #5149: no length in it, and the notches of a ribbed square are on its left and right: so many px wider on each side, level on the screen — «D6» stands between them */
  bare?: number;
}
/** the pencil of a label and the gap before it */
export const LABEL_ICON = sizes.iconXs + space[1];
/** `rows` — the words one under the other (a picked downspout's fittings, #5149); none — `text` in one line */
export interface SceneLabel extends PlacedLabel { text: string; rows?: readonly string[]; kind: "len" | "ds" | "story" | "corner" | "ruler"; /** a pencil after the words: a press changes it (#3557) */ edit?: true; /** a gutter's length with its «эт 2» (#5149) */ storey?: true }
/** #5149: a drawing of more gutters keeps the short words all alike: one layout for each would cost a frame */
const FULLER_MAX = 16;
/** how many gutters of a group are tried for its «эт 2» after the longest */
const CARRY_TRIES = 4;
export interface Scene { runs: SceneRun[]; ds: SceneDs[]; caps: SceneCap[]; corners: SceneCorner[]; labels: SceneLabel[]; /** `brief`: how many words each gutter's label gave up (`SceneOpts.cuts`) */ cuts?: WordCuts }
/** by a label's id: how many of its words are given up before the layout */
export type WordCuts = ReadonlyMap<string, number>;
/** in `WordCuts`, before a label's id: this one says its group's «эт 2» */
const CARRY = "st:";
/** one way to say a gutter's length */
interface Rung { text: string; rows?: readonly string[]; w: number; h: number; storey?: true }
/** in `WordCuts`: the lengths of the downspouts left no room by the walls' */
const LATE = "ds";
/** the grid is not part of the scene (#1434): it is a screen-sized layer of its own that follows the live view — canvas/grid.ts, GridLayer */

export interface SceneOpts {
  view: View;
  viewport: { w: number; h: number };
  /** what lies over the canvas on each side (the header, the plate, the tools): `brief` puts no word under them (#5149) */
  clear?: Insets;
  /** #4248: px between labels of different kinds (a length, a downspout's word, a corner's degrees); none — 0 (the bench) */
  apart?: number;
  /** the turn of the canvas layer, radians (#2988): the labels are laid out in the screen's frame — the part of the layer the screen
   *  shows, with the words level as they are drawn (#4246: in the layer's own frame the top of a turned screen lay outside, labels hid) */
  turn?: number;
  fontSize: number;
  padX: number;
  gap: number;
  selected?: string | null;
  /** a corner picked on its own (#3066): its mark gets the ring, no gutter is picked */
  pickedCorner?: string | null;
  /** what is picked up by a hold or dragged (#1272): the point is drawn bigger, and the free ends it can stick to are marked */
  lift?: import("./edit").Lift | null;
  /** the radius of a downspout's mark: its label stays off it (П20.8) */
  dsPad?: number;
  /** #1974, #2664: the company's defaults of the fittings — the word over a mark («AA») counts its bends, as the estimate does */
  elbowRules?: ElbowRules;
  /** text of a downspout label and a storey label (i18n: «DS 3», «эт 2») */
  dsText: (n: number) => string;
  /** #5149 (the founder 24.12: «сделать, чтобы в процессе чертёж не был бы захламлён цифрами, названиями»): the drawing being drawn says the least —
   *  a downspout its length inside its mark («D9 · 20′») where there is room, its fittings only while picked; a corner its degrees and arc only when it is not
   *  90°, or while it, its gutter or its point is in the hand. Only what is SHOWN: the windows, the review and the paper say it all. None — every word (tests, the bench) */
  brief?: boolean;
  /** `brief`, while a finger moves the drawing: the words given up as the last scene at rest had them (`Scene.cuts`) — ONE layout a frame, and no word
   *  changes under the finger; none — the best words are looked for (several layouts) */
  cuts?: WordCuts;
  /** `brief`, for the fit: which lengths have a place, not the fullest words for each — fewer layouts */
  rough?: boolean;
  /** `brief`: a downspout's length, the estimate's feet (`dsLabelFt`), «20′»; none — not said (a chain, an estimate of the rule before 10 ft a storey) */
  dsLenText?: (ds: DrawnDownspout, run: DrawnRun["attrs"]) => string | undefined;
  /** `brief`: a fitting of the picked downspout in words («3 elbow A», «1 offset 4″»); none — the code («AAA») */
  fittingText?: (f: DsFitting) => string;
  /** «O1» beside an outlet's small mark (#4160): its own count (canvas/partNo.ts) */
  outletText?: (n: number) => string;
  storyText: (n: Story) => string;
  /** #4159: a gutter's length label with its number («№ 2 · 23′ 11″», canvas/partNo.ts); none — the length alone (the bench) */
  runText?: (n: number, len: string) => string;
  /** a corner's chip (i18n: «наруж.», «внутр. · брызги»); none — no chip (the speed bench) */
  cornerText?: (kind: SceneCorner["kind"], splash: boolean, angleDeg: number) => string;
  /** the company's format of lengths (#1092): every label is in it */
  fmt?: LenFormat;
  /** the picture's ruler (#3557): its length in words, placed as any label; none — no ruler, or the plan is hidden */
  ruler?: { a: P; b: P; text: string; edit?: boolean };
  /** «≈» before a length read off the photo (`run.byPhoto`): a document writes it too, with one line in its own language */
  approx?: boolean;
  /** how far the face line stands off the run, px */
  faceOff?: number;
  /** the gutters whose face was just flipped (#3830 п.4): their face line is lit for a moment */
  flashFace?: readonly string[] | null;
  /** extra labels (the bench: up to 150 in all) — anchored at a plan point */
  extra?: { id: string; at: P; text: string; kind: SceneLabel["kind"] }[];
  /** the canvas: a run's label is «12′ · эт 2» (founder О3: colour + word); the bench marks storeys apart */
  lenWithStory?: boolean;
  /** a downspout just put, on its off beat: drawn dim (the blink) */
  dimDs?: string | null;
  /** the speed bench: draw every label even where it would overlap (the worst load) */
  keepAll?: boolean;
  /** what is shown (#930): the labels (lengths, corner words), the downspouts; hidden ones are only not drawn (the grid layer — GridLayer, #1434) */
  layers?: SceneLayers;
}

/** the angle's arc (#818): its radius is `ARC_R_TIMES` × the mark's radius (a token), at most `ARC_SIDE_SHARE` of the shorter side on the screen; sides this close to one line (|sin|) have no arc. Scene constants derived from `drawing.dsR`, not tokens of their own */
const ARC_R_TIMES = 3;
const ARC_SIDE_SHARE = 0.45;
const ARC_PARALLEL_EPS = 0.02;

/** the layers of the view (#930): a layer is hidden, never deleted — the drawing itself is as it was; all on when not said */
export interface SceneLayers { grid?: boolean; labels?: boolean; ds?: boolean }

/** the bisector of the angle between two unit directions out of a joint, a unit vector pointing INTO the angle (straight line: the normal of the first) */
export function bisector(u: readonly [number, number], v: readonly [number, number]): [number, number] {
  const x = u[0] + v[0], y = u[1] + v[1];
  const L = Math.hypot(x, y);
  return L > 1e-6 ? [x / L, y / L] : [-u[1], u[0]];
}

export function buildScene(d: Drawing, o: SceneOpts): Scene {
  const L = o.layers;
  if (!L || (L.labels !== false && L.ds !== false)) return buildSceneAll(d, o);
  // the downspouts layer off: the scene of the drawing without them (and nothing of theirs picked)
  const hideDs = L.ds === false && d.downspouts.length > 0;
  const s = buildSceneAll(hideDs ? { ...d, downspouts: [] } : d, hideDs && d.downspouts.some((x) => x.id === o.selected) ? { ...o, selected: null } : o);
  return { ...s, ...(L.labels === false ? { labels: [], ds: s.ds.map(({ pill: _, ...x }) => x) } : {}) }; // (a length inside a mark is a label too: «D1» stays)
}

function buildSceneAll(d: Drawing, o: SceneOpts): Scene {
  const byId = new Map(d.runs.map((r) => [r.id, r]));
  const sideOf = houseSides(d);
  const off = (o.faceOff ?? 0) / (o.view.k || 1);
  const runs: SceneRun[] = d.runs.map((r) => {
    const vx = r.b[0] - r.a[0], vy = r.b[1] - r.a[1];
    const L = Math.hypot(vx, vy) || 1;
    // right of a→b in plan (north up) is (vy, −vx); the face is the side away from the house
    const sgn = sideOf(r) === "L" ? 1 : -1;
    const n: P = [(vy / L) * off * sgn, (-vx / L) * off * sgn];
    const fa: P = [r.a[0] + n[0], r.a[1] + n[1]], fb: P = [r.b[0] + n[0], r.b[1] + n[1]];
    const guard = guardShare(r);
    return { id: r.id, a: toScreen(o.view, r.a), b: toScreen(o.view, r.b), story: storyOf(r.attrs.story), work: runWork(r), ...(guard ? { guard } : {}), selected: r.id === o.selected, face: [toScreen(o.view, fa), toScreen(o.view, fb)], ...(o.flashFace?.includes(r.id) ? { flash: true } : {}), ...(o.lift?.kind === "run" && o.lift.id === r.id ? { lifted: true } : {}) };
  });
  const found = findCorners(d);
  const ends = runEnds(d, found);
  // the face stops short of an end cap's bar: the dash and the bar never join into a «Г» (design-review #3830 п.7)
  for (const sr of runs) {
    const k = ends[sr.id];
    sr.face = trimFace(sr.face, k?.[0]?.kind === "cap", k?.[1]?.kind === "cap", FACE_CAP_GAP);
  }
  const caps: SceneCap[] = [];
  for (const r of d.runs) {
    const side = sideOf(r);
    ([0, 1] as const).forEach((e) => {
      if (ends[r.id]?.[e]?.kind !== "cap") return;
      let at = toScreen(o.view, e ? r.b : r.a);
      // a split corner (#933): two caps stand at one point — each is drawn a little along its own gutter, so both are seen (the drawing only, not the data)
      // only while another gutter's end still stands at that point (#1282: a freed end that was set back lies at its own point — drawn where it is, so
      // the finger that takes the cap takes the end)
      const point = e ? r.b : r.a;
      const shared = d.runs.some((x) => x.id !== r.id && [x.a, x.b].some((q) => Math.hypot(q[0] - point[0], q[1] - point[1]) <= 1.5));
      if (isOpenEnd(r, e) && o.dsPad && shared) {
        const to = toScreen(o.view, e ? r.a : r.b);
        const n = Math.hypot(to[0] - at[0], to[1] - at[1]) || 1;
        const k = Math.min(o.dsPad * 2, n / 2) / n;
        at = [at[0] + (to[0] - at[0]) * k, at[1] + (to[1] - at[1]) * k];
      }
      const from = toScreen(o.view, e ? r.a : r.b);
      const end = toScreen(o.view, point);
      const len = Math.hypot(end[0] - from[0], end[1] - from[1]);
      const dir: [number, number] = len > 0 ? [(end[0] - from[0]) / len, (end[1] - from[1]) / len] : [1, 0];
      caps.push({ id: `cap:${r.id}:${e}`, runId: r.id, end: e, at, dir, side: capSide(e, side), story: storyOf(r.attrs.story), work: runWork(r), selected: r.id === o.selected, ...((o.lift?.kind === "end" && o.lift.id === r.id && o.lift.end === e) || (o.lift?.kind === "run" && o.lift.id === r.id) ? { lifted: true } : o.lift && !(o.lift.kind === "end" && o.lift.id === r.id) && o.lift.kind !== "ds" && o.lift.kind !== "joint" && o.lift.kind !== "run" ? { target: true } : {}) });
    });
  }
  const corners: SceneCorner[] = found.map((f) => {
    const at = toScreen(o.view, f.at);
    // the arc of the angle: from one gutter's direction to the other's, the short way, at a radius that fits the shorter side
    const far = f.runs.map((x) => {
      const r = runs[d.runs.findIndex((q) => q.id === x.id)]!;
      return x.end === 0 ? r.b : r.a;
    });
    const us = far.map((q) => {
      const L = Math.hypot(q[0] - at[0], q[1] - at[1]);
      return { L, u: [(q[0] - at[0]) / (L || 1), (q[1] - at[1]) / (L || 1)] as [number, number] };
    });
    const R = Math.min(DT.dsR * ARC_R_TIMES, us[0]!.L * ARC_SIDE_SHARE, us[1]!.L * ARC_SIDE_SHARE);
    const cross = us[0]!.u[0] * us[1]!.u[1] - us[0]!.u[1] * us[1]!.u[0];
    const arc = R >= DT.dsR && Math.abs(cross) > ARC_PARALLEL_EPS ? { from: [at[0] + us[0]!.u[0] * R, at[1] + us[0]!.u[1] * R] as [number, number], to: [at[0] + us[1]!.u[0] * R, at[1] + us[1]!.u[1] * R] as [number, number], r: R, sweep: (cross > 0 ? 1 : 0) as 0 | 1 } : null;
    const angleDeg = Math.round(cornerCut(d, f, found).angleDeg);
    const handle = f.runs.some((x) => x.id === o.selected);
    const picked = o.pickedCorner === f.id;
    // a joint (#4096): every corner at its point; a gutter taken whole (#4099): its own corners — seen on both sides of the finger
    // (a whole gutter is put nowhere: no «place to put» rings on the others' ends, design-reviewer #4099)
    const lifted = (o.lift?.kind === "corner" && o.lift.cornerId === f.id) || (o.lift?.kind === "joint" && Math.hypot(f.at[0] - o.lift.at[0], f.at[1] - o.lift.at[1]) <= 1.5) || (o.lift?.kind === "run" && f.runs.some((x) => x.id === (o.lift as { id: string }).id));
    // #5149: a square corner nobody holds needs no degrees — an unmarked right angle IS 90° in any drawing; its arc goes with them
    const quiet = !!o.brief && angleDeg === 90 && !handle && !picked && !lifted;
    return {
      id: f.id, runId: f.runs[0].id, at, kind: f.kind,
      work: f.runs.some((x) => runWork(byId.get(x.id)!) === "remove") ? "remove" : "new",
      splash: d.corners?.[f.id]?.splashGuard ?? (f.kind === "in" && !splashOff(d, f)),
      angleDeg,
      bis: bisector(us[0]!.u, us[1]!.u),
      arc: quiet ? null : arc,
      handle,
      ...(quiet ? { quiet: true } : {}),
      ...(picked ? { picked: true } : {}),
      ...(lifted ? { lifted: true } : {}),
    };
  });
  // #4246: the layout is in the SCREEN's frame — the layer turned by θ about the canvas's centre shows the screen rectangle (not the
  // layer's own), and a word is drawn level on the screen: points go out by `toOuter`, directions by R(θ), placed centres come back by `toInner`
  const th = o.turn ?? 0, isTurned = turned(th);
  const tc = Math.cos(th), tn = Math.sin(th), cx = o.viewport.w / 2, cy = o.viewport.h / 2;
  const outP = (q: [number, number]): [number, number] => { if (!isTurned) return q; const r = toOuter(th, cx, cy, q[0], q[1]); return [r.x, r.y]; };
  const outV = (v: [number, number]): [number, number] => (isTurned ? [tc * v[0] - tn * v[1], tn * v[0] + tc * v[1]] : v);
  /** a gutter runs more across the screen than up it (the view may turn the plan) */
  const alongScreenX = (v: View, a: P, b: P) => { const [p, q] = [toScreen(v, a), toScreen(v, b)]; return Math.abs(q[0] - p[0]) >= Math.abs(q[1] - p[1]); };
  /** #5149: a downspout 2 ft from a corner is under the corner's diamond on a phone: its mark is drawn along the gutter, just off it (`brief`; the drawing
   *  only — its place in the data, on paper and zoomed in is its own; in the hand it is where the finger is) */
  const offCorner = (r: DrawnRun, p: [number, number]): [number, number] => {
    const pad = o.dsPad ?? DT.dsR, i = found.findIndex((f, n) => f.runs.some((x) => x.id === r.id) && Math.max(Math.abs(corners[n]!.at[0] - p[0]), Math.abs(corners[n]!.at[1] - p[1])) < pad + DT.dsR);
    if (i < 0) return p;
    const k = corners[i]!.at, end = found[i]!.runs.find((x) => x.id === r.id)!.end, far = toScreen(o.view, end ? r.a : r.b), L = Math.hypot(far[0] - k[0], far[1] - k[1]);
    if (!(L > 0)) return p;
    const u: [number, number] = [(far[0] - k[0]) / L, (far[1] - k[1]) / L], v = outV(u), now = Math.hypot(p[0] - k[0], p[1] - k[1]);
    // two of them on the two walls of a corner stand apart too: each its own width away
    const need = Math.min(Math.max(pad + DT.dsR + o.gap, 2 * pad) / Math.max(Math.abs(v[0]), Math.abs(v[1])), L / 2);
    return need > now ? [k[0] + u[0] * need, k[1] + u[1] * need] : p;
  };
  const ds: SceneDs[] = [];
  const nos = partNos(d); // #4159: the same numbers as the windows and the PDF
  for (const s of d.downspouts) {
    const r = byId.get(s.runId);
    if (!r) continue;
    // atIn is along the run's length (typed wins over drawn, geometry.ts)
    const t = Math.min(1, Math.max(0, s.atIn / (runLengthIn(r) || 1)));
    const at: P = [r.a[0] + (r.b[0] - r.a[0]) * t, r.a[1] + (r.b[1] - r.a[1]) * t], lifted = o.lift?.kind === "ds" && o.lift.id === s.id;
    const outlet = !!s.outletOnly;
    const L = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]) || 1, in1 = sideOf(r) === "L" ? 1 : -1;
    const { elbows, offsets } = fittingsOf(s, r, o.elbowRules);
    const own = toScreen(o.view, at), seenAt = o.brief && !lifted ? offCorner(r, own) : own;
    ds.push({ id: s.id, at: seenAt, ...(seenAt === own ? {} : { aside: true as const }), story: storyOf(r.attrs.story), work: dsWork(s, r), elbows, offsets, along: [((r.b[0] - r.a[0]) / L) * (t < 0.5 ? 1 : -1) || 0, (-(r.b[1] - r.a[1]) / L) * (t < 0.5 ? 1 : -1) || 0], out: [((r.b[1] - r.a[1]) / L) * in1 || 0, ((r.b[0] - r.a[0]) / L) * in1 || 0], selected: s.id === o.selected, text: outlet ? "" : o.dsText(nos.ds.get(s.id) ?? ds.length + 1), ...(outlet ? { outlet: true as const } : {}), kind: dsMarkKind(s.shape, s.dsStyle, s.chain), alongX: alongScreenX(o.view, r.a, r.b), ...(o.dimDs === s.id ? { dim: true } : {}), ...(lifted ? { lifted: true } : {}) });
  }
  const h = Math.ceil(o.fontSize * 1.4);
  /** #5149: in the drawing being drawn a word stands close to its own thing or hides till the zoom (canvas/labels.ts, `close`) */
  const width = o.brief ? textWidth : labelWidth;
  const texts = new Map<string, { text: string; rows?: readonly string[]; kind: SceneLabel["kind"]; storey?: true; edit?: true }>();
  /** `brief`: what a gutter's label may say, the fullest first. One gutter of a connected group above the 1st storey (`carry`) says «эт 2»: it gives up its
   *  number, then puts the storey under the length, and only last says the length alone; the others (`plain`) — the number, then the length */
  const ladders = new Map<string, { carry: Rung[]; plain: Rung[] }>();
  const want: LabelWant[] = [];
  const add = (id: string, a0: [number, number], b0: [number, number], text: string, kind: SceneLabel["kind"], priority: number, pad?: number, must?: boolean, side0?: [number, number], first?: (w: number) => [number, number][], sidePad?: number, rows?: readonly string[], others?: readonly [number, number][], close?: readonly string[]) => {
    const a = outP(a0), b = a0 === b0 ? a : outP(b0), side = side0 && outV(side0);
    const edit = kind === "ruler" && !!o.ruler?.edit;
    texts.set(id, { text, kind, ...(rows ? { rows } : {}), ...(edit ? { edit: true as const } : {}) });
    // a corner's degrees are written small (`font.size.micro`, SvgPainter): its box is as small as its text (#1352 review)
    const small = kind === "corner";
    const w = Math.max(...(rows ?? [text]).map((q) => width(q, small ? font.size.micro : o.fontSize, o.padX))) + (edit ? LABEL_ICON : 0);
    const hh = small ? Math.ceil(font.size.micro * 1.4) : h * (rows?.length ?? 1);
    want.push({ id, a, b, w, h: hh, priority, pad, kind, ...(kind === "ruler" ? { clear: true } : {}), ...(must ? { must } : {}), ...(side ? { side } : {}), ...(sidePad ? { sidePad } : {}), ...(first ? { first: first(w) } : {}), ...(others ? { others } : {}), ...(o.brief && close ? { close } : {}) });
  };
  // #4159: the gutters whose label carries the number — and their length alone, if the numbers crowd another gutter's length off
  const numbered = new Map<string, string>();
  const pickedDs = d.downspouts.find((x) => x.id === o.selected);
  d.runs.forEach((r, i) => {
    const s = runs[i]!;
    const len0 = `${o.approx && r.byPhoto ? ABOUT : ""}${fmtLen(runLengthIn(r), o.fmt)}`;
    // «· эт N» only when the drawing has more than one storey (founder 12.11: with one it is noise, #1275)
    // the 1st storey is never written (the founder 24.12): «эт N» marks what is above it (#5149)
    const withStory = (x: string) => (o.lenWithStory && s.story > 1 ? `${x} · ${o.storyText(s.story)}` : x);
    const bare = withStory(len0);
    const full = o.runText ? withStory(o.runText(nos.run.get(r.id) ?? i + 1, len0)) : bare;
    // a gutter long enough on the screen (or the picked one) keeps its length even over a line; a tiny one next to others
    // is hidden when no clear place is left (#1185: zoomed out, the small ones lay on each other and on the lines)
    const onScreen = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    // #4159: the number («№ 2 · …») only where it fits — a short gutter keeps its length rather than lose both (the length is the
    // measurement, the number is said again in the windows and on paper); the picked one always says it all
    // what the words take ALONG the gutter: a wall going down the screen needs their height, not their width (#3557: «≈ 14′» at the screen's edge had
    // no number while the same wall beside it had one); with no room outside they stand inside the house
    const [oa, ob] = [outP(s.a), outP(s.b)];
    const need = (x: string) => (onScreen > 0 ? (Math.abs(ob[0] - oa[0]) * width(x, o.fontSize, o.padX) + Math.abs(ob[1] - oa[1]) * Math.ceil(o.fontSize * 1.4)) / onScreen : Infinity);
    const text = s.selected || onScreen >= need(full) ? full : bare;
    // (`brief`: only the picked one, or the wall of the picked downspout, stands over a line — any other hides till the zoom, #5149)
    const must = s.selected || (o.brief && pickedDs?.runId === r.id) || (!o.brief && onScreen >= labelWidth(bare, o.fontSize, o.padX));
    if (text !== bare) numbered.set(`len:${r.id}`, bare);
    if (o.brief && !s.selected) {
      const rung = (q: string, storey = false, rows?: readonly string[]): Rung => ({ text: q, ...(rows ? { rows } : {}), ...(storey ? { storey: true } : {}), w: Math.max(...(rows ?? [q]).map((x) => width(x, o.fontSize, o.padX))), h: h * (rows?.length ?? 1) });
      const numberedLen = o.runText?.(nos.run.get(r.id) ?? i + 1, len0), plain = [...(numberedLen && text !== bare ? [rung(numberedLen)] : []), rung(len0)];
      ladders.set(`len:${r.id}`, { plain, carry: bare === len0 ? plain : [...(text !== bare ? [rung(full, true)] : []), rung(bare, true), rung(bare, true, [len0, o.storyText(s.story)]), rung(len0)] });
    }
    // the length stands OUTSIDE from the house: on the side of the face line (founder 12.11, #1275)
    const fx = s.face[0][0] - s.a[0], fy = s.face[0][1] - s.a[1], fl = Math.hypot(fx, fy);
    add(`len:${r.id}`, s.a, s.b, text, "len", runLengthIn(r) + ((must && o.brief) || s.selected ? 1e6 : 0), undefined, must, fl > 0 ? [fx / fl, fy / fl] : undefined, undefined, fl, undefined, undefined, [r.id]);
    if (o.brief && !must) want[want.length - 1]!.least = 1;
  });
  // over the mark: its fittings in one word («AABO⁴», founder 08.11); the number is inside the mark
  const dsById = new Map(d.downspouts.map((x) => [x.id, x]));
  /** `brief`: the words that go inside the marks («D9 · 20′»), by their id */
  const inside = new Map<string, string>();
  ds.forEach((s) => {
    // an outlet only (#4160): no pipe — no fittings word; its number «O1» beside the small mark, always shown (the mark has no words inside)
    if (s.outlet) {
      const n = nos.outlet.get(s.id) ?? 1;
      add(`out:${s.id}`, s.at, s.at, o.outletText ? o.outletText(n) : o.dsText(n), "ds", o.brief && !s.selected ? 0 : 1e6, o.dsPad, true, undefined, undefined, undefined, undefined, undefined, dsById.has(s.id) ? [dsById.get(s.id)!.runId] : []);
      return;
    }
    const x = dsById.get(s.id)!;
    const code = dsCode(dsById.get(s.id)!, o.elbowRules);
    // #4248: the word stands beside its mark ACROSS the gutter — outside from the house first (as a length), then the house side — not
    // past the gutter's end, where it read as the end's word («AAA» under the «L» of a cap, design-review #4246); then the old places
    const rn = runs.find((q) => q.id === x.runId);
    // #5149: in the drawing being drawn the length stands INSIDE the mark («D9 · 20′»), after the walls' lengths and only by a wall that says its own;
    // the picked one's fittings — beside it, in words («3 elbow A»)
    const run = byId.get(x.runId);
    const len = o.brief && run ? o.dsLenText?.(x, run.attrs) : undefined;
    if (len) {
      const id = `in:${s.id}`, words = `${s.text} · ${len}`, r = o.dsPad ?? DT.dsR, at = outP(s.at);
      inside.set(id, words);
      // (a round one needs more room by its ends)
      const w = textWidth(words, o.fontSize, isSquare(s.kind) ? o.gap : r / 2);
      want.push({ id, a: at, b: at, w: Math.max(w, r * 2), h: r * 2, priority: s.selected ? 2e6 : -1, kind: "ds", inMark: { r }, close: [x.runId], needs: `len:${x.runId}`, ...(s.selected ? { must: true } : {}) });
    }
    const said = !o.brief ? (code ? [code] : []) : !s.selected ? [] : o.fittingText ? dsFittings(x, o.elbowRules).map(o.fittingText) : code ? [code] : [];
    if (!said.length) return;
    const taller = ((said.length - 1) * h) / 2;
    const across = rn ? (w: number): [number, number][] => {
      const [a, b, at] = [outP(rn.a), outP(rn.b), outP(s.at)];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!(L > 0)) return [];
      let n: [number, number] = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
      const f = outV([rn.face[0][0] - rn.a[0], rn.face[0][1] - rn.a[1]]);
      if (n[0] * f[0] + n[1] * f[1] < 0) n = [-n[0], -n[1]];
      const reach = Math.abs(n[0]) * (w / 2) + Math.abs(n[1]) * (h / 2 + taller) + o.gap + (o.dsPad ?? 0);
      return [[at[0] + n[0] * reach, at[1] + n[1] * reach], [at[0] - n[0] * reach, at[1] - n[1] * reach]];
    } : undefined;
    // no clear place — hidden, never put over a line (#1185); the picked one's word stays, as its length does
    add(`ds:${s.id}`, s.at, s.at, said.join(" · "), "ds", s.selected ? 1e6 : -1, o.dsPad, s.selected, undefined, across, undefined, said.length > 1 ? said : undefined, undefined, [x.runId]);
  });
  // #5149: the walls' lengths come first, then the downspouts', then the degrees (`brief`); a picked corner says its own at once
  const cornerRuns = new Map(found.map((f) => [f.id, f.runs.map((x) => x.id)]));
  if (o.cornerText) for (const k of corners) if (!k.quiet) {
    // the degrees sit on the bisector of the angle, just outside its arc (founder 12.11: «градус возле дуги, с той стороны, где угол», #1275)
    // a picked corner's round ring (#3071) is the degrees' inner edge too: they never touch it (#3078, design review №19)
    const rr = Math.max(k.arc ? k.arc.r : o.dsPad ?? 0, k.picked ? DT.dsR * 2 + DT.labelGap * 2 : 0);
    // the degrees are placed BEFORE the lengths (a length slides along its gutter; the angle has one place) and have many places to try: on the
    // bisector, then turned off it, then farther — a sharp wedge still finds one free of the lines (#1352 review: the angle is not lost)
    const hc = Math.ceil(font.size.micro * 1.4);
    const kAt = outP(k.at), kBis = outV(k.bis); // (the screen's frame, #4246: the box is level there)
    add(`corner:${k.id}`, k.at, k.at, o.cornerText(k.kind, k.splash, k.angleDeg), "corner", !o.brief ? 1e5 : k.picked ? 1e6 : -2, o.dsPad, o.brief && k.picked, undefined, (w) => {
      const reach = Math.abs(kBis[0]) * (w / 2) + Math.abs(kBis[1]) * (hc / 2) + o.gap;
      const out: [number, number][] = [];
      for (const far of o.brief ? [1] : [1, 1.7]) for (const deg of [0, 20, -20, 40, -40, 65, -65]) {
        const a = (deg * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a);
        const bx = kBis[0] * c - kBis[1] * sn, by = kBis[0] * sn + kBis[1] * c;
        out.push([kAt[0] + bx * (rr + reach) * far, kAt[1] + by * (rr + reach) * far]);
      }
      return out;
    }, undefined, undefined, undefined, cornerRuns.get(k.id) ?? [k.runId]);
  }
  if (o.ruler) { const a = toScreen(o.view, o.ruler.a), b = toScreen(o.view, o.ruler.b); add("ruler", a, b, o.ruler.text, "ruler", -3); }
  for (const x of o.extra ?? []) {
    const p = toScreen(o.view, x.at);
    add(`x:${x.id}`, p, p, x.text, x.kind, -2);
  }
  const marks0 = o.dsPad ? [...ds.map((x): LabelMark => ({ at: x.at, r: o.dsPad!, ds: true })), ...caps.map((x): LabelMark => ({ at: x.at, r: o.dsPad!, sign: DT.endCapW })), ...corners.map((x) => ({ at: x.at, r: o.dsPad!, drawn: x.splash ? DT.dsR * 2 : DT.dsR, sign: DT.dsR }))] : [];
  // the gutters and their faces are lines no word lies on (#1185)
  const lines0: LabelLine[] = [...runs.flatMap((r) => [{ a: r.a, b: r.b, id: r.id }, { a: r.face[0], b: r.face[1], id: r.id }]), ...corners.flatMap((k): LabelLine[] => (k.arc ? [{ a: k.arc.from, b: k.arc.to }] : []))];
  // the knee of a downspout's elbows is a line too: the wall's length moves along rather than lie on it (#5149)
  if (o.brief) for (const x of ds) if (x.elbows + x.offsets) {
    const v = outV(x.out), r = o.dsPad ?? DT.dsR, half = Math.max(r, (want.find((w) => w.id === `in:${x.id}`)?.w ?? 0) / 2);
    const reach = Math.min(half / (Math.abs(v[0]) || 1e-6), r / (Math.abs(v[1]) || 1e-6)), k = DT.dsR, at = (g: number, al: number): [number, number] => [x.at[0] + x.out[0] * g + x.along[0] * al, x.at[1] + x.out[1] * g + x.along[1] * al];
    lines0.push({ soft: true, a: at(reach, 0), b: at(reach + k * 0.5, 0) }, { soft: true, a: at(reach + k * 0.5, 0), b: at(reach + k * (x.offsets ? 2.1 : 1.1), k + (corners.some((q) => Math.hypot(q.at[0] - x.at[0], q.at[1] - x.at[1]) < 2 * r) ? r : 0)) });
  }
  // (in the screen's frame too, #4246)
  const marks = isTurned ? marks0.map((m) => ({ ...m, at: outP(m.at) })) : marks0;
  const lines = isTurned ? lines0.map((l) => ({ ...l, a: outP(l.a), b: outP(l.b) })) : lines0;
  // back into the layer's frame: the painter draws a label at its centre there, turned back about it — level on the screen where it was placed
  const back = (p: PlacedLabel): PlacedLabel => { if (!isTurned) return p; const r = toInner(th, cx, cy, p.x, p.y); return { ...p, x: r.x, y: r.y }; };
  if (o.brief) {
    const { all, cuts } = briefLabels();
    for (const s of ds) {
      const p = all.find((l) => l.id === `in:${s.id}`);
      if (!p) {
        const g = runs.find((q) => q.id === dsById.get(s.id)!.runId)!, a = outP(g.a), b = outP(g.b);
        if (s.kind !== "rectRibbed" || s.outlet || Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1])) continue;
        const R = (o.dsPad ?? DT.dsR) * SQUARE, wide = textWidth(s.text, s.text.length > 2 ? font.size.micro : o.fontSize, 0) + 2 * (R * NOTCH_DEPTH + 1);
        if (wide > 2 * R) { s.bare = (wide - 2 * R) / 2; s.alongX = false; }
        continue;
      }
      const r = o.dsPad ?? DT.dsR, off = p.x - outP(s.at)[0];
      s.pill = { text: inside.get(p.id)!, more: [p.w / 2 - r - off, p.w / 2 - r + off] };
      // the wider mark is level on the screen: a ribbed one's notches go by the gutter's way there
      if (isTurned) { const g = runs.find((q) => q.id === dsById.get(s.id)!.runId)!, a = outP(g.a), b = outP(g.b); s.alongX = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]); }
    }
    const words = all.filter((l) => !inside.has(l.id));
    freeKnees(words);
    return { runs, ds, caps, corners, cuts, labels: words.map((l) => ({ ...back(l), ...texts.get(l.id)!, ...l.said })) };
  }
  let placed = layoutLabels(want, o.viewport, o.gap, o.keepAll, marks, lines, o.apart ?? 0);
  // #4159: a number never costs another gutter its length — when lengths are left out, the numbers give way (the length is the
  // measurement; the number is in the windows and on paper, and comes back when zoomed in)
  const lens = (ps: readonly PlacedLabel[]) => ps.filter((p) => p.id.startsWith("len:")).length;
  if (numbered.size && lens(placed) < want.filter((w) => w.id.startsWith("len:")).length) {
    const bare = layoutLabels(want.map((w) => (numbered.has(w.id) ? { ...w, w: labelWidth(numbered.get(w.id)!, o.fontSize, o.padX) } : w)), o.viewport, o.gap, o.keepAll, marks, lines, o.apart ?? 0);
    if (lens(bare) > lens(placed)) {
      placed = bare;
      for (const [id, text] of numbered) texts.set(id, { ...texts.get(id)!, text });
    }
  }
  return { runs, ds, caps, corners, labels: placed.map((p) => ({ ...back(p), ...texts.get(p.id)! })) };

  /** `brief`: no word lies on a knee: one that is covered turns the other way along its gutter, else goes from the other side of the mark; no side is free — no knee */
  function freeKnees(words: readonly PlacedLabel[]) {
    const r = o.dsPad ?? DT.dsR, boxes = words.map((l) => ({ x0: l.x - l.w / 2 - 1, x1: l.x + l.w / 2 + 1, y0: l.y - l.h / 2 - 1, y1: l.y + l.h / 2 + 1 }));
    const mark = (x: SceneDs) => { const q = outP(x.at), [a, b] = x.pill?.more ?? [0, 0]; return { x0: q[0] - r - a, x1: q[0] + r + b, y0: q[1] - r, y1: q[1] + r }; };
    for (const x of ds) if (x.elbows + x.offsets) {
      const others = [...boxes, ...ds.filter((q) => q !== x).map(mark)], { out, along } = x;
      const way = ([[1, 1], [1, -1], [-1, 1], [-1, -1]] as const).map(([i, j]) => ({ out: [out[0] * i, out[1] * i] as [number, number], along: [along[0] * j, along[1] * j] as [number, number] })).find((w) => {
        const pts = kneePoints({ ...x, ...w }, r, th).map(outP), from = pts.slice(1);
        return !others.some((b) => from.some((q, i) => segmentHitsBox(i ? from[i - 1]! : q, q, b)));
      });
      if (way) Object.assign(x, way);
      else x.noKnee = true;
    }
  }
  /** `brief`: a gutter gives a word up only where another gutter's LENGTH would be lost for it; a downspout's length never costs a gutter a word */
  function briefLabels(): { all: (PlacedLabel & { said?: Pick<Rung, "text" | "rows" | "storey"> })[]; cuts: WordCuts } {
    const lensOf = (ps: readonly PlacedLabel[]) => ps.filter((p) => p.id.startsWith("len:")).length;
    const wanted = want.filter((w) => w.id.startsWith("len:")).length, held = o.cuts;
    // who says «эт 2»: the longest gutter of each connected group (a picked one says it anyway)
    const groups = (o.lenWithStory ? storeyGroups(d) : []).filter((g) => !g.includes(o.selected ?? "")).map((g) => g.map((id) => `len:${id}`));
    type Try = { cut: (id: string) => number; late: boolean; carry: ReadonlySet<string> };
    const ladder = (id: string, x: Try) => { const l = ladders.get(id); return l && (x.carry.has(id) ? l.carry : l.plain); };
    // the words given up before the layout: the length alone is left to the layout itself (it takes it when «эт 2» has no place)
    const given = (id: string, x: Try) => { const l = ladder(id, x); return l ? Math.min(x.cut(id), Math.max(0, l.length - (x.carry.has(id) ? 2 : 1))) : 0; };
    // `late` — the walls' lengths leave no room for the downspouts' («D9 · 20′»), which come after them
    const layout = (x: Try) => layoutLabels(want.map((w) => {
      if (w.inMark) return x.late ? { ...w, inMark: { ...w.inMark, late: true } } : w;
      const l = ladder(w.id, x);
      if (!l) return w;
      const at = given(w.id, x);
      return { ...w, w: l[at]!.w, h: l[at]!.h, narrower: l.slice(at + 1), ...(w.least && x.carry.has(w.id) && l[l.length - 2]?.rows ? { least: 2 } : {}) };
    }), { ...o.viewport, clear: o.clear }, o.gap, o.keepAll, marks, lines, o.apart ?? 0);
    /** what a placed label says */
    const rung = (p: PlacedLabel, x: Try): Rung | undefined => ladder(p.id, x)?.[given(p.id, x) + (p.short ?? 0)];
    const storeys = (ps: readonly PlacedLabel[], x: Try) => ps.filter((p) => rung(p, x)?.storey).length;
    const first: Try = held ? { cut: (id) => held.get(id) ?? 0, late: !!held.get(LATE), carry: new Set([...ladders.keys()].filter((id) => held.has(CARRY + id))) } : { cut: () => 0, late: false, carry: new Set(groups.map((g) => g[0]!)) };
    let best = { ps: layout(first), x: first };
    const better = (x: Try) => {
      const ps = layout(x), more = lensOf(ps) - lensOf(best.ps);
      if (more > 0 || (more === 0 && storeys(ps, x) > storeys(best.ps, best.x))) best = { ps, x };
    };
    const whole = () => lensOf(best.ps) === wanted && storeys(best.ps, best.x) === groups.length;
    if (!held) {
      for (const [all, late] of (o.rough ? [[2, true]] : [[0, true], [1, true], [2, true]]) as [number, boolean][]) if (!whole()) better({ ...first, cut: () => all, late });
      // a group whose longest gutter found no place for «эт 2»: another of it says it
      for (const g of groups) if (g.length > 1 && !whole()) for (const id of g.slice(1, 1 + CARRY_TRIES)) {
        if (best.ps.some((p) => g.includes(p.id) && rung(p, best.x)?.storey)) break;
        better({ ...best.x, carry: new Set([...best.x.carry].filter((q) => !g.includes(q)).concat(id)) });
      }
      // what one wall had to give up the others need not: each takes its fuller word back where no length is lost and no word shorter for it (h04: «36′ · эт 2»)
      if (!o.rough && best.x.cut("") && d.runs.length <= FULLER_MAX) {
        const said = (ps: readonly PlacedLabel[], x: Try) => new Map(ps.filter((p) => ladders.has(p.id)).map((p) => [p.id, given(p.id, x) + (p.short ?? 0)]));
        for (const id of ladders.keys()) {
          const { ps, x } = best, now = said(ps, x);
          for (let to = 0; to < given(id, x); to++) {
            const next: Try = { ...x, cut: (q) => (q === id ? to : x.cut(q)) }, qs = layout(next), then = said(qs, next);
            if ([...now].every(([k, n]) => then.has(k) && then.get(k)! <= n) && then.get(id)! < (now.get(id) ?? 9)) { best = { ps: qs, x: next }; break; }
          }
        }
      }
    }
    const { x } = best;
    return {
      cuts: new Map([[LATE, +x.late], ...[...ladders.keys()].map((id) => [id, x.cut(id)] as const), ...[...x.carry].map((id) => [CARRY + id, 1] as const)]),
      all: best.ps.map((p) => { const q = rung(p, x); return q ? { ...p, said: { text: q.text, ...(q.rows ? { rows: q.rows } : {}), ...(q.storey ? { storey: true as const } : {}) } } : p; }),
    };
  }
}

/** the gutters above the 1st storey by connected groups (ends that meet, one storey), the longest first in each: «эт 2» is said once for a group (#5149) */
export function storeyGroups(d: Pick<Drawing, "runs">): string[][] {
  const left = new Set(d.runs.filter((r) => storyOf(r.attrs.story) > 1)), out: string[][] = [];
  const meet = (p: P, q: P) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= 1.5;
  for (const r of left) {
    const group = [r];
    left.delete(r);
    for (const g of group) for (const x of left) if (storyOf(x.attrs.story) === storyOf(g.attrs.story) && [x.a, x.b].some((p) => meet(p, g.a) || meet(p, g.b))) { left.delete(x); group.push(x); }
    out.push(group.sort((p, q) => runLengthIn(q) - runLengthIn(p)).map((x) => x.id));
  }
  return out;
}

/** the knee of a downspout's elbows (the layer's px): out of the mark away from the house and round along the gutter; an offset — one step more. A wide mark
 *  («D9 · 20′», level on the screen) is left by its own edge. `r` — half of the mark, `turn` — the layer's turn, radians */
export function kneePoints(d: Pick<SceneDs, "at" | "out" | "along" | "pill" | "offsets">, r: number, turn = 0): [number, number][] {
  const [x0, y0] = d.at, [ix, iy] = d.out, [ax, ay] = d.along;
  const sx = ix * Math.cos(turn) - iy * Math.sin(turn), sy = ix * Math.sin(turn) + iy * Math.cos(turn);
  // a mark that stands aside of its point (a corner is there): the knee goes from the mark, not from the corner
  const [mL, mR] = d.pill?.more ?? [0, 0], aside = Math.abs(sy) > Math.abs(sx) ? (mL < 0 ? -mL : mR < 0 ? mR : 0) : 0;
  const x = x0 + aside * Math.cos(turn), y = y0 - aside * Math.sin(turn);
  const half = r + Math.max(0, sx < 0 ? mL : mR);
  const reach = Math.min(half / (Math.abs(sx) || 1e-6), r / (Math.abs(sy) || 1e-6)), k = DT.dsR;
  const pts: [number, number][] = [[x, y], [x + ix * (reach + k / 2), y + iy * (reach + k / 2)]];
  const step = (i: number, g: number) => { const p = pts[pts.length - 1]!; pts.push([p[0] + ix * k * i + ax * k * g, p[1] + iy * k * i + ay * k * g]); };
  step(0.6, 1);
  if (d.offsets) step(1, 0);
  return pts;
}

/** #5149: the downspout whose wide mark («D9 · 20′»), or one drawn off its point, is under the finger; (x, y) and the marks — the layer's px, `turn` — the layer's turn (the mark is
 *  level on the screen) */
export function pillAt(ds: readonly SceneDs[], x: number, y: number, r: number, turn = 0): string | undefined {
  return ds.find((s) => {
    if (!s.pill && !s.aside) return false;
    const [l, rt] = s.pill?.more ?? [0, 0];
    const q = turned(turn) ? toOuter(turn, s.at[0], s.at[1], x, y) : { x, y };
    return Math.abs(q.y - s.at[1]) <= r && q.x >= s.at[0] - r - l && q.x <= s.at[0] + r + rt;
  })?.id;
}

/** how far (screen px) the face line stops before an end with a cap: the bar's thickness and the label gap (#3830 п.7) */
export const FACE_CAP_GAP = DT.endCapW + DT.labelGap;
/** the face line (screen) shortened by `gap` px at the ends that carry a cap; never turned round on a short run (at most half each way) */
export function trimFace(face: [[number, number], [number, number]], capA: boolean, capB: boolean, gap: number): [[number, number], [number, number]] {
  const [a, b] = face;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!L || (!capA && !capB)) return face;
  const g = Math.min(gap, L / 2);
  const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
  return [capA ? [a[0] + ux * g, a[1] + uy * g] : a, capB ? [b[0] - ux * g, b[1] - uy * g] : b];
}

/**
 * #4162 (founder 10.12: «должно подсветить мне гаттерс… Мне ж чертёж весь придется искать?»): the view that shows a place of the
 * drawing — a hint of «Проверка чертежа». The place already in the free space (the viewport less what lies over it) — the view as it
 * is (nothing jumps); else the place centred at the person's scale; a place bigger than the free space at that scale — the fit of it.
 */
export function showPlace(view: View, pts: readonly P[], vp: { w: number; h: number }, m: Insets): View {
  if (!pts.length) return view;
  const s = pts.map((p) => toScreen(view, p));
  const l = m.l, r = vp.w - m.r, t = m.t, b = vp.h - m.b;
  const xs = s.map((q) => q[0]), ys = s.map((q) => q[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  if (x0 >= l && x1 <= r && y0 >= t && y1 <= b) return view;
  if (x1 - x0 > r - l || y1 - y0 > b - t) return fitView(pts, vp, m);
  return { k: view.k, ox: view.ox + (l + r) / 2 - (x0 + x1) / 2, oy: view.oy + (t + b) / 2 - (y0 + y1) / 2 };
}
