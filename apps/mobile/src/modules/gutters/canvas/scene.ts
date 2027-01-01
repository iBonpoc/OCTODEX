/**
 * The drawing as the painter sees it (docs/specs/33-gutters-canvas.md П20.1): plain data in screen pixels, no React.
 * The painter (SvgPainter today; Skia only if the device check fails — rule 17) draws exactly this, nothing else,
 * so swapping it changes one file. Plan coordinates are integer inches, x east, y north (geometry.ts).
 */
import { drawing as DT, font, size as sizes, space } from "@octo/design-tokens";
import { dsFittings, type DsFitting, type ElbowRules } from "./attrs";
import { dsMarkKind, type DsMarkKind } from "./dsMark";
import { capSide, cornerCut, findCorners, houseSides, isOpenEnd, runEnds, splashOff, guardInches, runLengthIn, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "../geometry";
import { ABOUT, fmtLen, type LenFormat } from "./format";
import { dsWork, guardShare, runWork, type PartWork } from "./partKind";
import { placeWords, type Kept, type PlacedWord, type Word, type WordForm } from "./signLabels";
import { buildSigns, HANDLE, HANDLE_END, ONE, type Signs } from "./signs";
import { boxAt, boxesMeet, boxOf, unit, type Pt } from "./signShapes";
import { partNos } from "./partNo";
import { toInner, toOuter, turned } from "./outerTurn";

/** the view: screen = (x·k + ox, −y·k + oy) — north up */
export interface View { k: number; ox: number; oy: number }
export type Story = 1 | 2 | 3 | 4;
export const storyOf = (n: unknown): Story => (n === 2 || n === 3 ? n : typeof n === "number" && n >= 4 ? 4 : 1);
/** more than one storey on the drawing: only then «эт N» is written — at a length on the canvas (#1275) and in the
 *  bottom summary of the picked thing (#1666); with one storey the word tells nothing */
export const manyStories = (runs: readonly { attrs: { story?: unknown } }[]): boolean => new Set(runs.map((r) => storyOf(r.attrs.story))).size > 1;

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
  /** the gutter's face (founder 08.11): where it looks — away from the house; the signs stand by it (signs.ts) */
  face: [[number, number], [number, number]];
  /** the side of the face just flipped (#3830 п.4): the house's band is lit in the ring's colour for a moment */
  flash?: boolean;
  /** what is done to it: goes up, replaces the old one, only comes off */
  work: PartWork;
  /** the share of it under a gutter guard, 0…1 from its start; none — no guard */
  guard?: number;
  /** its sign is picked, not the gutter (#5550): the old one's removal or the guard */
  sign?: "old" | "guard";
  /** a sign is picked somewhere: the ones that are not are pale */
  signPale?: true;
  /** picked up by a long press on its middle (#4099): taken whole */
  lifted?: boolean;
}
/** an end cap (founder 08.11): left or right, looking at the face; a tap swaps both caps of the line */
export interface SceneCap { id: string; runId: string; end: 0 | 1; at: [number, number]; /** the unit vector (screen) along the gutter, out of its end (#3443): the cap is a bar across it, «L/R» beyond the bar */ dir: [number, number]; side: "L" | "R"; story: Story; work: PartWork; /** the gutter is picked: its free ends are handles to pull (#504) */ selected: boolean; /** picked up by a hold or being dragged (#1272): the point itself is bigger */ lifted?: boolean; /** something is lifted and this free end of ANOTHER gutter is where it can stick (#1272) */ target?: boolean }
/** a corner: outside / inside (a tap swaps); an inside one gets a splash guard by itself */
/** the finger's square round an end, unseen: at least `hitMin` 44 — the mark's box stays centred on the end (e2e and the eye find the end by it) */
export const capZoneHalf = (scale = 1, hitMin = 44): number => Math.max(hitMin / 2, (DT.dsR + DT.nodeR) * scale + DT.labelGap);
export interface SceneCorner { id: string; runId: string; at: [number, number]; kind: "out" | "in" | "bay"; /** one of its gutters only comes off: no new corner is made */ work: PartWork; splash: boolean; /** the angle between the walls, whole degrees (#933): said on the chip */ angleDeg: number; /** a gutter of this corner is picked: the joint is a handle to drag (#818) */ handle: boolean; /** the corner itself is picked (#3066): the same ring, its gutters are not */ picked?: boolean; /** picked up by a hold or being dragged (#1272) */ lifted?: boolean }
export interface SceneDs {
  id: string; at: [number, number]; story: Story; selected: boolean;
  /** «D1», «O1» — its number, said beside the mark (#5521) */
  text: string;
  /** an outlet only (#4160, `outletOnly`): a smaller, hollow mark */
  outlet?: true;
  /** the mark's shape by the downspout's kind (#4157): a square or a disc, ribbed or plain */
  kind: DsMarkKind;
  work: PartWork;
  /** just put: the mark blinks (founder 08.11) — the painter hides it on the off beat */
  dim?: boolean;
  /** picked up by a hold or being dragged (#1272) */
  lifted?: boolean;
}
/** the pencil of a label and the gap before it */
export const LABEL_ICON = sizes.iconXs + space[1];
/** `rows` — the words one under the other (a picked downspout's fittings, #5149); none — `text` in one line */
/** `ink` — whose colour the words are; `plate` — on a plate of their own: in the hand, or off their sign with the leader `lead` (the screen's frame) */
export interface SceneLabel { id: string; x: number; y: number; w: number; h: number; fs: number; ink: "ink" | "ds" | "story"; story?: Story; plate?: true; lead?: PlacedWord["lead"]; text: string; /** its rows start or end together (`WordForm.align`) */ align?: WordForm["align"]; own?: WordForm["own"]; rows?: readonly string[]; kind: "len" | "ds" | "story" | "corner" | "ruler" | "cap" | "splash"; /** a pencil after the words: a press changes it (#3557) */ edit?: true; /** a gutter's length with its «эт 2» (#5149) */ storey?: true }
export interface Scene { runs: SceneRun[]; ds: SceneDs[]; caps: SceneCap[]; corners: SceneCorner[]; labels: SceneLabel[]; /** what is drawn (signs.ts), in the screen's frame */ signs: Signs; /** where each word stands (`SceneOpts.kept`) */ kept: ReadonlyMap<string, Kept> }
/** the grid is not part of the scene (#1434): it is a screen-sized layer of its own that follows the live view — canvas/grid.ts, GridLayer */

export interface SceneOpts {
  /** the gutters of the line still led by the aim (#5523): its downspouts are not drawn yet, so nothing is said to lack on it */
  led?: ReadonlySet<string>;
  view: View;
  viewport: { w: number; h: number };
  /** what lies over the canvas on each side (the header, the plate, the tools): no word is put under them (#5149) */
  clear?: Insets;
  /** the turn of the canvas layer, radians (#2988): the labels are laid out in the screen's frame — the part of the layer the screen
   *  shows, with the words level as they are drawn (#4246: in the layer's own frame the top of a turned screen lay outside, labels hid) */
  turn?: number;
  fontSize: number;
  padX: number;
  selected?: string | null;
  /** a free end picked by itself (#5521): the ring is round the end, its gutter stays as it is */
  pickedEnd?: { id: string; end: 0 | 1 } | null;
  /** a corner picked on its own (#3066): its mark gets the ring, no gutter is picked */
  pickedCorner?: string | null;
  /** a sign picked by itself (#5550): on every gutter it was put on as one */
  pickedSign?: { what: "old" | "guard"; ids: readonly string[] } | null;
  /** what is picked up by a hold or dragged (#1272): the point is drawn bigger, and the free ends it can stick to are marked */
  lift?: import("./edit").Lift | null;
  /** the room of a split corner's two caps: each is drawn this much along its own gutter */
  dsPad?: number;
  /** #1974, #2664: the company's defaults of the fittings — the words of a picked one count its bends, as the estimate does */
  elbowRules?: ElbowRules;
  /** text of a downspout label and a storey label (i18n: «DS 3», «эт 2») */
  dsText: (n: number) => string;
  /** where the words of the last scene stood (`Scene.kept`): a word stays in its place while the place is clean, under a moving finger too */
  kept?: ReadonlyMap<string, Kept>;
  /** a downspout's length, the estimate's feet (`dsLabelFt`), «20′»; none — not said (a chain, an estimate of the rule before 10 ft a storey) */
  dsLenText?: (ds: DrawnDownspout, run: DrawnRun["attrs"]) => string | undefined;
  /** a fitting of the picked downspout in words («3 elbow A»); none — not said */
  fittingText?: (f: DsFitting) => string;
  /** the signs in words (i18n), near enough to read them (#5521): what is not told by the shape alone */
  signText?: { guard: string; /** on a part of the gutter (#5550): how much of it — where along it is not known */ guardPart: (part: string, len: string) => string; splash: string; old: string; remove: string; drain: string; ext: (len: string) => string; group: (n: number) => string };
  /** «O1» beside an outlet's mark (#4160): its own count (canvas/partNo.ts) */
  outletText?: (n: number) => string;
  storyText: (n: Story) => string;
  /** #4159: a gutter's length label with its number («№ 2 · 23′ 11″», canvas/partNo.ts); none — the length alone (the bench) */
  runText?: (n: number, len: string) => string;
  /** a corner's degrees (i18n), when it is not 90° — or is in the hand; none — not said (the speed bench) */
  cornerText?: (kind: SceneCorner["kind"], splash: boolean, angleDeg: number) => string;
  /** the company's format of lengths (#1092): every label is in it */
  fmt?: LenFormat;
  /** the picture's ruler (#3557): its length in words, placed as any label; none — no ruler, or the plan is hidden */
  ruler?: { a: P; b: P; text: string; edit?: boolean };
  /** «≈» before a length read off the photo (`run.byPhoto`): a document writes it too, with one line in its own language */
  approx?: boolean;
  /** how far off the run its face's line is taken, px (`SceneRun.face`) */
  faceOff?: number;
  /** the gutters whose face was just flipped (#3830 п.4): the house's band is lit for a moment */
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

/** the layers of the view (#930): a layer is hidden, never deleted — the drawing itself is as it was; all on when not said */
export interface SceneLayers { grid?: boolean; labels?: boolean; ds?: boolean }

export function buildScene(d: Drawing, o: SceneOpts): Scene {
  const L = o.layers;
  if (!L || (L.labels !== false && L.ds !== false)) return buildSceneAll(d, o);
  // the downspouts layer off: the scene of the drawing without them (and nothing of theirs picked)
  const hideDs = L.ds === false && d.downspouts.length > 0;
  const s = buildSceneAll(hideDs ? { ...d, downspouts: [] } : d, hideDs && d.downspouts.some((x) => x.id === o.selected) ? { ...o, selected: null } : o, hideDs);
  return L.labels === false ? { ...s, labels: [], kept: new Map() } : s;
}

/** from how near (px to a foot) a word is worth its room: what is done to a gutter and its guard, a splash guard, where a downspout's water goes, its length, degrees */
const SAY_WORK = 11, SAY_SPLASH = 18, SAY_BOTTOM = 6, SAY_LEN = 13, SAY_DEG = 7;

function buildSceneAll(d: Drawing, o: SceneOpts, noDs = false): Scene {
  const byId = new Map(d.runs.map((r) => [r.id, r]));
  const sideOf = houseSides(d);
  const off = (o.faceOff ?? DT.runW * 2) / (o.view.k || 1);
  const runs: SceneRun[] = d.runs.map((r) => {
    const vx = r.b[0] - r.a[0], vy = r.b[1] - r.a[1];
    const L = Math.hypot(vx, vy) || 1;
    // right of a→b in plan (north up) is (vy, −vx); the face is the side away from the house
    const sgn = sideOf(r) === "L" ? 1 : -1;
    const n: P = [(vy / L) * off * sgn, (-vx / L) * off * sgn];
    const fa: P = [r.a[0] + n[0], r.a[1] + n[1]], fb: P = [r.b[0] + n[0], r.b[1] + n[1]];
    const guard = guardShare(r);
    return { id: r.id, a: toScreen(o.view, r.a), b: toScreen(o.view, r.b), story: storyOf(r.attrs.story), work: runWork(r), ...(guard ? { guard } : {}), selected: r.id === o.selected, ...(o.pickedSign?.ids.includes(r.id) ? { sign: o.pickedSign.what } : {}), ...(o.pickedSign ? { signPale: true as const } : {}), face: [toScreen(o.view, fa), toScreen(o.view, fb)], ...(o.flashFace?.includes(r.id) ? { flash: true } : {}), ...(o.lift?.kind === "run" && o.lift.id === r.id ? { lifted: true } : {}) };
  });
  const found = findCorners(d);
  const ends = runEnds(d, found);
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
    const angleDeg = Math.round(cornerCut(d, f, found).angleDeg);
    const handle = f.runs.some((x) => x.id === o.selected);
    const picked = o.pickedCorner === f.id;
    // a joint (#4096): every corner at its point; a gutter taken whole (#4099): its own corners — seen on both sides of the finger
    // (a whole gutter is put nowhere: no «place to put» rings on the others' ends, design-reviewer #4099)
    const lifted = (o.lift?.kind === "corner" && o.lift.cornerId === f.id) || (o.lift?.kind === "joint" && Math.hypot(f.at[0] - o.lift.at[0], f.at[1] - o.lift.at[1]) <= 1.5) || (o.lift?.kind === "run" && f.runs.some((x) => x.id === (o.lift as { id: string }).id));
    return {
      id: f.id, runId: f.runs[0].id, at, kind: f.kind,
      work: f.runs.some((x) => runWork(byId.get(x.id)!) === "remove") ? "remove" : "new",
      splash: d.corners?.[f.id]?.splashGuard ?? (f.kind === "in" && !splashOff(d, f)),
      angleDeg,
      handle,
      ...(picked ? { picked: true } : {}),
      ...(lifted ? { lifted: true } : {}),
    };
  });
  // #4246: the signs and the words are laid out in the SCREEN's frame — the layer turned by θ about the canvas's centre shows the screen rectangle (not the
  // layer's own), and a word is drawn level on the screen: points go out by `toOuter`, placed centres come back by `toInner`
  const th = o.turn ?? 0, isTurned = turned(th), cx = o.viewport.w / 2, cy = o.viewport.h / 2;
  const outP = (q: [number, number]): [number, number] => { if (!isTurned) return q; const r = toOuter(th, cx, cy, q[0], q[1]); return [r.x, r.y]; };
  const outV = (v: [number, number]): [number, number] => (isTurned ? [Math.cos(th) * v[0] - Math.sin(th) * v[1], Math.sin(th) * v[0] + Math.cos(th) * v[1]] : v);
  const ds: SceneDs[] = [];
  const nos = partNos(d); // #4159: the same numbers as the windows and the PDF
  for (const s of d.downspouts) {
    const r = byId.get(s.runId);
    if (!r) continue;
    // atIn is along the run's length (typed wins over drawn, geometry.ts)
    const t = Math.min(1, Math.max(0, s.atIn / (runLengthIn(r) || 1))), outlet = !!s.outletOnly;
    const at: P = [r.a[0] + (r.b[0] - r.a[0]) * t, r.a[1] + (r.b[1] - r.a[1]) * t];
    ds.push({
      id: s.id, at: toScreen(o.view, at), story: storyOf(r.attrs.story), work: dsWork(s, r), selected: s.id === o.selected, kind: dsMarkKind(s.shape, s.dsStyle, s.chain),
      text: outlet ? (o.outletText ?? o.dsText)(nos.outlet.get(s.id) ?? 1) : o.dsText(nos.ds.get(s.id) ?? ds.length + 1),
      ...(outlet ? { outlet: true as const } : {}), ...(o.dimDs === s.id ? { dim: true } : {}), ...(o.lift?.kind === "ds" && o.lift.id === s.id ? { lifted: true } : {}),
    });
  }
  const looks = new Map<string, Pick<SceneLabel, "kind" | "ink"> & Partial<Pick<SceneLabel, "story" | "plate" | "edit">>>();
  const signs = buildSigns({ d, runs, corners, caps, ds, ...(o.pickedEnd ? { pickedEnd: o.pickedEnd } : {}), k: o.view.k, outP, joints: new Map(found.map((f) => [f.id, f.runs])), seen: { x0: -o.viewport.w, y0: -o.viewport.h, x1: 2 * o.viewport.w, y1: 2 * o.viewport.h }, ...(noDs ? { noDs } : {}), ...(o.led ? { led: o.led } : {}) });
  const placed = placeWords({ signs, words: words(), viewport: o.viewport, padX: o.padX, ...(o.clear ? { clear: o.clear } : {}), ...(o.kept ? { kept: o.kept } : {}), ...(o.lift ? { moving: true } : {}), ...(o.keepAll ? { all: true } : {}) });
  // back into the layer's frame: the painter draws a word at its centre there, turned back about it — level on the screen where it was placed
  const labels = placed.map((p): SceneLabel => {
    const c = isTurned ? toInner(th, cx, cy, p.x, p.y) : p, { rows, storey } = p.form, look = looks.get(p.id) ?? looks.get(p.id.replace(/^fit:/, "ds:"))!;
    return { id: p.id, x: c.x, y: c.y, w: p.w, h: p.h, fs: p.fs, text: rows.join(" · "), ...(rows.length > 1 ? { rows } : {}), ...(storey ? { storey } : {}), ...(p.form.align ? { align: p.form.align, own: p.form.own } : {}), ...look, ...(p.lead ? { lead: p.lead } : {}), ...(p.lead || look.plate ? { plate: true as const } : {}) };
  });
  // the water's arrows of a picked gutter stand between the words, not the words between them
  const flow = signs.flow.filter((f) => { const b = boxOf(f, 1); return !placed.some((p) => boxesMeet(b, boxAt([p.x, p.y], p.w, p.h))); });
  return { runs, ds, caps, corners, labels, signs: { ...signs, flow }, kept: new Map(placed.map((p) => [p.id, p.by ?? p.at])) };

  /** what each part says, the fullest first; the zoom says how much of it is worth reading (px to a foot) */
  function words(): Word[] {
    const z = o.view.k * 12, near = signs.near > 0.5, fs = o.fontSize, small = font.size.micro, x = o.signText, out: Word[] = [];
    const say = (w: Word, look: Pick<SceneLabel, "kind" | "ink"> & Partial<Pick<SceneLabel, "story" | "plate" | "edit">>) => { looks.set(w.id, look); out.push(w); };
    const forms = (...rows: (string | readonly string[])[]): WordForm[] => [...new Map(rows.map((r) => (typeof r === "string" ? [r] : r)).filter((r) => r.every(Boolean)).map((r) => [r.join("\n"), { rows: r }])).values()];
    // who says «эт 2»: the longest gutter of each connected group that has room for it (#5149); a picked one says it anyway
    const group = new Map(o.lenWithStory ? storeyGroups(d).flatMap((g, i) => g.map((id) => [id, i] as const)) : []);
    for (const g of signs.runs) {
      const r = byId.get(g.id)!, held = g.src.selected, story = g.src.story;
      const len0 = `${o.approx && r.byPhoto ? ABOUT : ""}${fmtLen(runLengthIn(r), o.fmt)}`;
      const named = o.runText ? o.runText(nos.run.get(r.id) ?? 1, len0) : len0, t = near ? named : len0;
      const far = z <= SAY_WORK, part = g.src.guard && g.src.guard < 1; // a part says its feet from any distance: its mesh from the end is no exact place (#5550)
      const what = x ? [far ? "" : g.src.work === "remove" ? x.remove : g.src.work === "replace" ? x.old : "", part ? x.guardPart(fmtLen(guardInches(r)!, o.fmt), fmtLen(runLengthIn(r), o.fmt)) : g.src.guard && !far ? x.guard : ""].filter(Boolean).map((w) => ` · ${w}`).join("") : "";
      const own = group.get(g.id), st = own === undefined ? "" : ` · ${o.storyText(story)}`;
      const plain = forms(t + what, t, len0 + what, len0), full: WordForm[] = st ? [t + what + st, t + st, len0 + st].filter((w, i, a) => a.indexOf(w) === i).map((w) => ({ rows: [w], storey: true })) : [];
      if (st) full.push({ rows: [len0, o.storyText(story)], storey: true });
      // (picking moves no word: the picked one keeps its place and its turn, only says its number about the same middle, #5521)
      say({ id: `len:${g.id}`, forms: [...full, ...plain], fs, rank: 1000 + g.L + (st ? 500 : 0) + (what ? 300 : 0), line: { a: g.a, b: g.b }, run: g, ...(held ? { held, swell: (f: WordForm) => f.rows.map((x, i) => (i || near ? x : x.replace(len0, named))) } : {}), ...(st ? { storeyOf: own! } : {}) }, { kind: "len", ink: "ink", ...(held ? { plate: true } : {}) });
    }
    if (x && z > SAY_SPLASH) for (const c of signs.corners) if (c.shield) say({ id: `splash:${c.id}`, forms: forms(x.splash), fs, rank: 15e3, at: c.shield.c, r: 9, out: unit([c.shield.c[0] - c.at[0], c.shield.c[1] - c.at[1]]), own: `splash:${c.id}`, gid: c.src.runId, way: "ring" }, { kind: "splash", ink: "ink" });
    const dsById = new Map(d.downspouts.map((s) => [s.id, s]));
    for (const s of signs.ds) {
      if (s.group || s.src.lifted) continue; // (in the hand: its flag says its name and its place, draw/DsFlag.tsx)
      const raw = dsById.get(s.id)!, run = byId.get(raw.runId)!, held = s.src.selected, b = raw.bottom, no = s.src.text;
      const to = !x || z <= SAY_BOTTOM || s.src.outlet ? "" : b?.kind === "drain" ? ` · ${x.drain}` : b?.kind === "extension" ? ` · ${x.ext(b.lengthIn ? fmtLen(b.lengthIn, o.fmt) : "")}`.trimEnd() : "";
      const len0 = s.src.outlet ? undefined : o.dsLenText?.(raw, run.attrs), len = len0 && z > SAY_LEN ? ` · ${len0}` : "";
      const more = held && o.fittingText && !s.src.outlet ? dsFittings(raw, o.elbowRules).map(o.fittingText) : [];
      say({ id: `${s.src.outlet ? "out" : "ds"}:${s.id}`, forms: forms(no + len + to, no + to, no), fs, /* by a short gutter there is one place for two words: the downspout's goes first (its own length is then said from aside, or nearer) */ rank: s.run.L < 60 ? 1001 + s.run.L : 600, at: s.at, r: s.size / 2, out: s.run.n, own: s.id, gid: s.run.id, way: "ring", ...(held ? { held, swell: (f: WordForm) => [...f.rows, ...(len0 && !f.rows[0]!.includes(len0) ? [len0] : []), ...more] } : {}) }, { kind: "ds", ink: s.src.outlet ? "ink" : "ds", ...(held ? { plate: true } : {}) });
    }
    for (const g of signs.groups) say({ id: g.id, forms: forms(x ? x.group(g.of.length) : `${g.of.length}`), fs, rank: 1150, at: g.at, r: g.one ? ONE : Math.min(g.box.x1 - g.box.x0, g.box.y1 - g.box.y0) / 2, out: g.of[0]!.run.n, own: g.id, gid: g.of[0]!.run.id, way: "lead" }, { kind: "ds", ink: "ds" });
    if (near) for (const c of signs.caps) say({ id: c.id, forms: forms(c.src.side), fs: small, rank: 100, at: c.at, r: 3 + (c.src.selected ? HANDLE_END + HANDLE : 0), out: outV(c.src.dir), own: c.id, way: "tight" }, { kind: "cap", ink: "story", story: c.src.story });
    if (o.cornerText) for (const c of signs.corners) {
      const { src } = c, held = !!src.picked || !!src.lifted;
      // an unmarked right angle IS 90° in any drawing (ASME Y14.5): it is said while somebody holds it (#5149)
      if (src.angleDeg === 90 ? !held && !src.handle : z <= SAY_DEG && !held) continue;
      const g = c.mark && src.kind !== "in" ? c.mark[1]! : undefined, out = g ? unit([c.at[0] - g[0], c.at[1] - g[1]]) : c.shield ? unit([c.shield.c[0] - c.at[0], c.shield.c[1] - c.at[1]]) : inward(c.id);
      say({ id: `corner:${c.id}`, forms: forms(o.cornerText(src.kind, src.splash, src.angleDeg)), fs: small, rank: held ? 1.5e5 : 90, at: c.at, r: held ? 16 : 6, out, own: c.id, gid: src.runId, way: held || src.handle ? "ring" : "near", ...(held ? { held: true } : {}) }, { kind: "corner", ink: "ink", ...(held ? { plate: true } : {}) });
    }
    if (o.ruler) say({ id: "ruler", forms: forms(o.ruler.text), fs, rank: 50, line: { a: outP(toScreen(o.view, o.ruler.a)), b: outP(toScreen(o.view, o.ruler.b)) }, ...(o.ruler.edit ? { icon: LABEL_ICON } : {}) }, { kind: "ruler", ink: "ink", plate: true, ...(o.ruler.edit ? { edit: true } : {}) });
    for (const e of o.extra ?? []) say({ id: `x:${e.id}`, forms: forms(e.text), fs, rank: 0, at: outP(toScreen(o.view, e.at)), r: 0, out: [0, -1], own: "", way: "ring" }, { kind: e.kind, ink: "ink" });
    return out;
  }
  /** into the angle of a corner */
  function inward(id: string): Pt {
    const ways = (found.find((f) => f.id === id)?.runs ?? []).map((q): Pt => { const g = signs.runs.find((r) => r.id === q.id)!; return q.end ? [-g.u[0], -g.u[1]] : g.u; });
    return unit([ways.reduce((s, w) => s + w[0], 0), ways.reduce((s, w) => s + w[1], 0)]);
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
