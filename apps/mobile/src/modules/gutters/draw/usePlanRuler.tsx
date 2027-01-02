/**
 * «Обвести по фото» — the ruler (#3557, founder 25.12; DS §19а «Снимок сразу на холсте»; the math — canvas/planSide.ts). The canvas's side of
 * it, apart from DrawScreen: does the picture wait for its ruler, its two points put by the aim that stands still over it (#5523, draw/RulerAim.tsx), the line they made, the window with one question — how long it is
 * (InputWindow + QuickLength over the canvas, the line in sight under it, usePeek) —, the scale put on the picture and the drawing, «Вернуть»
 * on the toast of a correction (rule 5), a scale that came from another phone. A map's scale bar found on the photo (photoBar.ts) is the same line, its two
 * points put by the program: both ends are shown large first (draw/RulerCheck.tsx), then the window opens on it, the number and «Готово» are the person's.
 */
import { useEffect, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { motion, size as sizes, space } from "@octo/design-tokens";
import { localUndo } from "@/data/undo";
import { useStore } from "@/data/store";
import { useI18n, type DictKey } from "@/i18n";
import { useKeyboardCover } from "@/ui/keyboard";
import { useToast } from "@/ui/overlays";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fmtLen, type LenFormat, type LenUnit } from "../canvas/format";
import type { History } from "../canvas/edit";
import { mapHistory, oddWidth, photoPoint, planPer, planWaits, putScale, rescale, rulerOf, rulerUnit, setRuler, settle, tooClose, traced, unitTick, markEarth, moreTick } from "../canvas/planSide";
import type { LoupeOf } from "../canvas/Loupe";
import type { View as PlanView } from "../canvas/scene";
import { onTicks, unitDoubt } from "../canvas/scaleBar";
import type { Underlay } from "../canvas/underlay";
import { setUnderlay } from "../data";
import type { Drawing, DrawnDownspout, DrawnRun, P } from "../geometry";
import { BarNumber, type BarUnit } from "./BarNumber";
import { InputWindow } from "./InputWindow";
import { RulerEnds } from "./RulerEnds";
import { QuickLength } from "./LengthBody";
import { photoBar } from "./photoBar";
import type { BarRead } from "../canvas/barNumber";
import { usePeek } from "./usePeek";

/** the canvas as this needs it: what is drawn now, and the one way to put a whole drawing with its history (saved at once) */
export interface RulerCanvas {
  now: () => { drawing: Drawing; hist: History };
  /** `f` — what was done to the drawing and to each step of it: the same for any other kept drawing */
  put: (d: Drawing, h: History, f: (d: Drawing) => Drawing) => void;
  /** the plan the drawing's inches are of (`DrawScreen.planAt`) */
  at: MutableRefObject<Underlay | undefined>;
  /** downspouts by themselves for the chains `prev` has not; null — the company's setting is off */
  withDs: ((d: Drawing, prev: Drawing) => Drawing) | null;
  /** the photo has another scale and nothing is drawn by it: what only waits on the sheet (the first point of a line) has lost its place */
  lost: () => void;
  /** the downspouts kept with the measurement (another phone may have put them) */
  storedDs: () => DrawnDownspout[];
  view: PlanView | null;
  setView: (f: (v: PlanView | null) => PlanView | null) => void;
  size: { w: number; h: number };
  turn: number;
  touched: MutableRefObject<boolean>;
  /** what lies over the canvas: the line looked at is brought into what is left */
  clear: { t: number; b: number } | undefined;
  /** a phone on its side: the question about a bar's ends stands in the right half, the bar is looked at in the left one */
  half: boolean;
  /** a finger is on the photo now: nothing opens under it */
  busy: () => boolean;
}

/** the ruler's length in the unit it was entered in, the unit in the app's language: «9 м» as on the map */
export const rulerLen = (t: (k: DictKey) => string, lengthIn: number, unit: LenUnit) => fmtLen(lengthIn, unit).replace(/ (mm|cm|m)$/, (_x, u: string) => `\u00a0${t(`mod.gutters.attr.unit.${u}` as DictKey)}`);

/** the photos whose scale bar is not to be offered (again) while the app is open: it was, or the person began first — put a point, opened «⋯» */
const settled = new Set<string>();

const RULER: Omit<DrawnRun, "a" | "b"> = { id: "ruler", attrs: {} as DrawnRun["attrs"] };

export function usePlanRuler({ measurementId, plan, seen, canSave, fmt, canvas, loupe }: { measurementId: string | undefined; plan: Underlay | undefined; /** the photo is on this device: nothing is drawn over one not seen */ seen: boolean; canSave: boolean; fmt: LenFormat; canvas: RulerCanvas; /** what the loupe beside the finger shows */ loupe: LoupeOf }) {
  const { t } = useI18n();
  const toast = useToast();
  const store = useStore();
  const kb = useKeyboardCover();
  const live = useRef({ store, plan, canvas });
  live.current = { store, plan, canvas };
  /** a line just drawn, its length not entered yet (or the ruler's ends moved in the window): kept nowhere — «Отмена» and it is gone */
  const [line, setLine] = useState<{ a: P; b: P } | null>(null);
  const [known, setKnown] = useState<number | null>(null); // the line came with its length: the window has it already
  const [found, setFound] = useState(false); // the points stand on a scale bar the program found
  const [earth, setEarth] = useState(false); // …and it is Google Earth's
  const [last, setLast] = useState(false); // numbers stand all along the bar: the last one is asked
  /** the bar is feet and metres on one line: where each begins, their common end. Null — it has one unit */
  const [from, setFrom] = useState<{ ft: P; m: P; end: P; mPerFt: number } | null>(null);
  /** the numbers the program read beside the bar: they stand in the window, the person says «Готово» (#5634) */
  const [read, setRead] = useState<readonly BarRead[]>([]);
  /** the number before the bar is brought in sight with it — read, to be checked; not read, to be written off the map: where it begins */
  const from0 = useRef<P | null>(null);
  /** the points being put: the first one stands */
  const [first, setFirst] = useState<P | null>(null);
  /** the ends of a found bar were looked at: «Да» — its number is asked */
  const [sure, setSure] = useState(false);
  /** …the ends as they were when looked at */
  const whole = useRef<{ a: P; b: P } | null>(null);
  /** the end of the found bar being put right by the aim */
  const [held, setHeld] = useState<0 | 1 | null>(null);
  /** the units of this window only: a map's bar says «9 m», the drawing's own lengths stay in feet */
  const [unit, setUnit] = useState<LenUnit | null>(null);
  const unitNow: LenUnit = unit ?? rulerUnit(plan) ?? fmt;
  const [fix, setFix] = useState(false); // the ruler was pressed: another length
  const [side, setSide] = useState<{ a: P; b: P } | null>(null); // what the view brings in sight: the line as the window opened (its ends moved — the view stands)
  const [focusN, setFocusN] = useState(0); // an end let go: the number again
  const [bottom, setBottom] = useState(0); // where the window ends
  const waits = canSave && planWaits(plan);
  const has = rulerOf(plan);
  const check = waits && found && !sure ? line : null;
  const asked = !canSave || check ? null : waits ? line : fix ? has && (line ? { ...line, lengthIn: has.lengthIn } : has) : null;
  const pad = space[6];
  // the bar found by the program: its ends clear of the screen's sides and of the home indicator, its number (over or under the line) in sight
  const { bottom: safe } = useSafeAreaInsets();
  const [side0, top, low] = found ? [sizes.hitMin, sizes.hitMin, kb ? 0 : sizes.hitMin + safe] : [pad, 0, 0];
  // the canvas is the whole screen; not the window's height — on the web that one is already without the keyboard
  const free = canvas.clear;
  const { zoom, refit } = usePeek({
    side: (asked || check) && side,
    pause: held !== null,
    // (under the bar there is room for the other unit's tick and its number)
    band: check ? (free ? { x: side0, y: free.t + pad, w: (canvas.half ? canvas.size.w / 2 : canvas.size.w) - 2 * side0, h: canvas.size.h - free.t - (canvas.half ? 0 : free.b) - 2 * pad - sizes.hitMin } : null) : bottom ? { x: side0, y: bottom + pad + top, w: canvas.size.w - 2 * side0, h: canvas.size.h - kb - bottom - 2 * pad - top - low } : null,
    view: canvas.view, setView: canvas.setView, size: canvas.size, turn: canvas.turn, touched: canvas.touched, near: found,
  });
  /** the picture and what is traced on it grew `k` times about `at`: the view with them — nothing moves on the screen */
  const zoomBy = (k: number, at: P) => { if (k > 0 && Math.abs(k - 1) > 1e-9) zoom((v) => ({ k: v.k / k, ox: v.ox + (v.k - v.k / k) * at[0], oy: v.oy - (v.k - v.k / k) * at[1] })); };

  /** another length — another number of downspouts: the automatic ones of the photo's gutters afresh, as one entry of this length would give */
  const fresh = (d: Drawing): Drawing => {
    const { withDs } = live.current.canvas;
    const on = new Set(d.runs.filter((r) => r.ph).map((r) => r.id));
    if (!withDs || !on.size) return d;
    const downspouts = d.downspouts.filter((s) => !s.auto || !on.has(s.runId));
    return withDs({ ...d, downspouts }, { ...d, runs: d.runs.filter((r) => !on.has(r.id)), downspouts: downspouts.filter((s) => !on.has(s.runId)) });
  };
  /** the drawing as it is now, and every step of «Назад» by the same change */
  const putAll = (d: Drawing, hist: History, f: (x: Drawing) => Drawing) => live.current.canvas.put(d, mapHistory(hist, f), f);
  const moved = (d: Drawing, was: Underlay | undefined, now: Underlay) => { const n = rescale(d, was, now); return n === d ? d : fresh(n); };

  // the plan changed under the drawing: its scale came from another phone (or an older app's «Масштаб»), another picture lies there — the
  // gutters of the photo follow it, and so does every step of «Назад»
  useEffect(() => {
    const cv = live.current.canvas;
    const was = cv.at.current;
    cv.at.current = plan;
    if (was === plan || !traced(plan) || !plan.scale) return;
    const { drawing: d, hist } = cv.now();
    if (was?.photoId !== plan.photoId) {
      // «Вернуть» of a picture taken off or replaced: what was moved meanwhile stays where it is
      const n = settle(d, plan);
      if (n !== d) putAll(n, hist, (x) => settle(x, plan));
      return;
    }
    const n = rescale(d, was, plan);
    const k = planPer(plan) / (planPer(was) || 1);
    if (n === d) return void (Math.abs(k - 1) > 1e-9 && cv.lost());
    const on = new Set(n.runs.filter((r) => r.ph?.p === plan.photoId).map((r) => r.id));
    const mine = d.downspouts.filter((s) => s.auto && on.has(s.runId));
    const theirs = cv.storedDs().filter((s) => s.auto && on.has(s.runId));
    const same = theirs.length === mine.length && theirs.every((s) => mine.some((x) => x.id === s.id));
    // the other phone has put its downspouts: they are taken, not doubled
    const next = theirs.length && !same ? { ...n, downspouts: [...n.downspouts.filter((s) => !mine.some((x) => x.id === s.id)), ...theirs] } : fresh(n);
    putAll(next, hist, (x) => moved(x, was, plan));
    if (!plan.own) zoomBy(k, plan.at ?? [0, 0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan]);

  /** the plan's new scale, and every gutter of the photo by it. False — it could not be */
  const set = (scaled: (u: Underlay | undefined) => ReturnType<typeof setRuler>): boolean => {
    const { canvas: cv, plan: was, store: s } = live.current;
    const r = scaled(was);
    if (!r || !measurementId) return false;
    const { drawing: d, hist } = cv.now();
    setUnderlay(s, measurementId, r.underlay, "now"); // «Вернуть» of the ruler sets the length back — a change of its own
    cv.at.current = r.underlay;
    const n = moved(d, was, r.underlay);
    if (n !== d) putAll(n, hist, (x) => moved(x, was, r.underlay));
    else cv.lost();
    if (r.underlay.own) refit(); // the lines stood first and stay: the picture changed its size under them — all of it is shown
    else zoomBy(r.k, r.at);
    return true;
  };
  const enter = (lengthIn: number, by: LenUnit = unitNow) => {
    // its points were put by moving the photo: all of it again, for the walls
    if (waits) {
      const l = line && from && (by === "ftin" || by === "m") ? moreTick(line, from, by === "m" ? "m" : "ft", lengthIn) : line; // (two ticks of a Google Maps bar: the one that gives more)
      const scaled = (u: Underlay | undefined) => { const r = l && setRuler(u, lengthIn, l, by); return r && found && earth ? { ...r, underlay: markEarth(r.underlay) } : r; };
      return void (l && set(scaled) && refit());
    }
    const was = plan?.scale, wasUnit = rulerUnit(plan);
    // only the unit: the label says it so, nothing is counted anew
    if (was && plan && measurementId && was.lengthIn === lengthIn && !line && unit && unit !== (wasUnit ?? fmt)) return void setUnderlay(store, measurementId, { ...plan, rulerUnit: unit }, "now");
    if (!was || (was.lengthIn === lengthIn && !line) || !set((u) => setRuler(u, lengthIn, line ?? undefined, unitNow))) return;
    toast.show(t("mod.gutters.plan.ruler.changed", { len: rulerLen(t, lengthIn, unitNow) }), localUndo(() => {
      // another phone has set it since: that one is not taken back
      if (rulerOf(live.current.plan)?.lengthIn === lengthIn) set((u) => putScale(u && { ...u, rulerUnit: wasUnit ?? undefined }, was));
    }));
  };

  /** 1 for 10, inches for feet: what the photo would be then */
  const doubt = (lengthIn: number, by: LenUnit = unitNow) => {
    const w = oddWidth(plan, lengthIn, line ?? undefined);
    return w === null ? null : t("mod.gutters.plan.ruler.doubt", { len: rulerLen(t, lengthIn, by), w: fmtLen(Math.round(w), fmt) });
  };
  /** feet and metres on one line: the number may be the other unit's (10 ft beside 2 m, or 10 m beside 50 ft). The points taken off the ticks — nothing is known */
  const other = (n: number, by: BarUnit) => {
    const d = from && line && onTicks(line, from[by], from.end) ? unitDoubt(from.mPerFt, n, by) : null;
    if (!d) return null;
    const to: BarUnit = by === "ft" ? "m" : "ft";
    return { to, text: t(`mod.gutters.plan.unit.see.${to}`, { n: d.n, mine: `${d.mine}\u00a0${by}` }) };
  };
  /** the points say no scale: said while they stand so, the number and the points stay */
  const stop = asked && tooClose(plan, asked) ? { text: t("mod.gutters.plan.ruler.close"), label: t("mod.gutters.plan.ruler.again") } : null;
  const close = () => { setLine(null); setFound(false); setRead([]); setSure(false); setHeld(null); setFrom(null); setKnown(null); setFirst(null); setSide(null); setFix(false); setBottom(0); };
  const drew = (a: P, b: P, lengthIn: number | null = null) => { setFix(false); setFound(false); setRead([]); setSure(false); setHeld(null); setFrom(null); setFirst(null); setKnown(lengthIn); setLine({ a, b }); setSide({ a, b }); };
  // another picture: its points are not this one's
  const pic = waits ? plan?.photoId : undefined;
  // (nor is anything found on it: its bar's ends on another photo would give that one a false scale — code review of PR 3)
  useEffect(() => close(), [pic]); // eslint-disable-line react-hooks/exhaustive-deps
  // the photo is on the canvas and waits: its scale bar, if it has one. The person began first (`hush`) — the search stops, the
  // window does not come, now or later
  const { uri } = loupe;
  const hush = () => { if (pic) settled.add(pic); };
  const canShow = useRef(false);
  canShow.current = !!canvas.view;
  useEffect(() => {
    if (!pic || !seen || !uri || settled.has(pic)) return;
    let on = true;
    const wanted = () => on && !settled.has(pic);
    const show = (bar: Awaited<ReturnType<typeof photoBar>>) => {
      const u = live.current.plan;
      if (live.current.canvas.busy()) return void (on && setTimeout(() => show(bar), motion.durBase));
      if (!wanted() || !bar || !canShow.current || u?.photoId !== pic) return;
      const a = photoPoint(u, bar.a), b = photoPoint(u, bar.b);
      if (!a || !b || tooClose(u, { a, b })) return;
      settled.add(pic);
      drew(a, b);
      setFound(true);
      const ft = bar.from && photoPoint(u, bar.from.ft), m = bar.from && photoPoint(u, bar.from.m);
      setLast(!!bar.last);
      setEarth(!!bar.earth);
      setRead(bar.read ?? []);
      // (not read: half the bar before it, where a map in a browser writes it; of two units both stand over and under the line)
      const before = bar.side ?? (bar.read || bar.from || bar.last ? null : ([Math.max(0, bar.a[0] - (bar.b[0] - bar.a[0]) * 0.45), bar.a[1]] as const));
      from0.current = (before && photoPoint(u, before)) ?? null;
      if (ft && m && bar.from) setFrom({ ft, m, end: b, mPerFt: bar.from.mPerFt });
    };
    void photoBar(uri, wanted).then(show);
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once a photo
  }, [pic, seen, uri]);
  /** «Поставить точку»: the point of the plan under the aim, `px` — inches in a pixel. «close» — too near the other one: a finger's width of a line measures nothing */
  const put = (p: P, px: number): "first" | "line" | "close" | "off" => {
    if (!onPhoto(p)) return "off";
    const other = check ? (held === 0 ? check.b : check.a) : first;
    if (other && Math.hypot(p[0] - other[0], p[1] - other[1]) < sizes.hitMin * px) return "close";
    if (check) {
      const next = held === 0 ? { ...check, a: p } : { ...check, b: p };
      setLine(next);
      setSide(next);
      setHeld(null);
      return "line";
    }
    hush();
    if (!first) { setFirst(p); return "first"; }
    drew(first, p);
    return "line";
  };
  const onPhoto = (p: P) => {
    const c = ([[0, 0], [1, 0], [1, 1], [0, 1]] as const).map(([x, y]) => photoPoint(live.current.plan, [x, y]));
    const side = c.map((a, i) => { const b = c[(i + 1) % 4]; return a && b ? (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) : 0; });
    return side.every((x) => x >= 0) || side.every((x) => x <= 0);
  };
  /** «Отмена» of the window: the bar's ends are looked at again as they were; of two points put by hand the first stays; a correction is over */
  const cancel = () => {
    if (!waits || !line) return close();
    if (found) { setSure(false); if (whole.current) { setLine(whole.current); setSide(whole.current); } return; }
    const a = line.a;
    close();
    setFirst(a);
  };
  const yes = () => { whole.current = line; if (line) setSide(besideBar(line)); setSure(true); };
  /** the bar with its numbers: the one before it; of two units one stands over the line and one under it */
  const besideBar = (l: { a: P; b: P }): { a: P; b: P } => {
    // (an end put by hand farther out than the number is kept in sight too)
    const n = from0.current, out = !!n && (n[0] - l.a[0]) * (l.b[0] - l.a[0]) + (n[1] - l.a[1]) * (l.b[1] - l.a[1]) < 0, a = out ? n : l.a, h = from ? 0.2 : 0, [dx, dy] = [(l.b[0] - l.a[0]) * h, (l.b[1] - l.a[1]) * h];
    return { a: [a[0] - dy, a[1] + dx], b: [l.b[0] + dy, l.b[1] - dx] };
  };
  /** one step back: an end stays where it was; the first point is taken off — told where it stood */
  const back = (): P | null => {
    if (held !== null) { setHeld(null); return null; }
    setFirst(null);
    return first;
  };
  const run = asked && { ...RULER, a: asked.a, b: asked.b };
  const window: ReactNode = (
    <InputWindow visible={!!run} onClose={cancel} scroll={false} testID="plan-ruler-window" over onBottom={setBottom} under={asked && canvas.view ? <RulerEnds a={asked.a} b={asked.b} view={canvas.view} size={canvas.size} turn={canvas.turn} loupe={loupe} onMove={(a, b) => setLine({ a, b })} onEnd={() => setFocusN((n) => n + 1)} /> : null}>
      {run && found ? (
        <BarNumber last={last} read={read} first={fmt === "ftin" || fmt === "in" ? "ft" : "m"} other={other} doubt={doubt} stop={stop} focusN={focusN} onUnit={(u) => { if (from) setLine((l) => l && { ...l, a: unitTick(l.a, from, u) }); }} onLength={enter} onDone={close} onCancel={cancel} onAgain={close} />
      ) : run ? (
        <QuickLength
          run={run}
          fmt={unitNow}
          onUnit={setUnit}
          start={waits ? (known ?? undefined) : has?.lengthIn}
          ask={{ title: t("mod.gutters.plan.ruler.ask"), note: t("mod.gutters.plan.ruler.top"), need: t("mod.gutters.plan.ruler.need"), focusN, blank: waits && known === null, doubt, stop, again: close }}
          onLength={enter}
          onDone={close}
          onCancel={cancel}
        />
      ) : null}
    </InputWindow>
  );
  return {
    /** the next line is the ruler: nothing else can be drawn */
    waits,
    /** …and the photo is there to draw it over */
    ready: waits && seen,
    /** the photo is under the aim: its points are put, or looked at — no window over it */
    aiming: waits && seen && !asked,
    /** the point that stands while the other is put by the aim */
    stands: check ? (held === null ? null : held ? check.a : check.b) : first,
    /** the program found a scale bar: its ends are to be looked at */
    check,
    held,
    put, back, hold: setHeld, yes, self: close,
    /** the first point is taken up again */
    lift: () => setFirst(null),
    /** the length is asked: the steps are over, their line goes */
    asking: !!run,
    /** the first point stands, the second is asked for */
    second: waits && !!first,
    /** the person went for something else on the canvas (its menu): the scale bar is not offered over it, nor after */
    hush,
    /** the ruler on the canvas pressed */
    press: () => { if (canSave && has) { setLine(null); setFound(false); setSide({ a: has.a, b: has.b }); setFix(true); } },
    /** what the canvas shows: the ruler, or the line whose length is asked */
    shown: waits ? asked && { ...asked, lengthIn: null } : fix && asked ? { ...asked, lengthIn: has!.lengthIn } : has,
    open: !!run,
    window,
  };
}
