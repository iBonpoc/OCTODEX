/**
 * «Обвести по фото» — the ruler (#3557, founder 25.12; DS §19а «Снимок сразу на холсте»; the math — canvas/planSide.ts). The canvas's side of
 * it, apart from DrawScreen: does the picture wait for its ruler, its two points under the finger (canvas/aim.ts), the line they made, the window with one question — how long it is
 * (InputWindow + QuickLength over the canvas, the line in sight under it, usePeek) —, the scale put on the picture and the drawing, «Вернуть»
 * on the toast of a correction (rule 5), a scale that came from another phone. A map's scale bar found on the photo (photoBar.ts) is the same line, its two
 * points put by the program: the window opens on it, the number and «Готово» are the person's.
 */
import { useEffect, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { size as sizes, space } from "@octo/design-tokens";
import { localUndo } from "@/data/undo";
import { useStore } from "@/data/store";
import { useI18n, type DictKey } from "@/i18n";
import { useKeyboardCover } from "@/ui/keyboard";
import { useToast } from "@/ui/overlays";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { aimAt, type Aim } from "../canvas/aim";
import { fmtLen, type LenFormat, type LenUnit } from "../canvas/format";
import type { History } from "../canvas/edit";
import { mapHistory, oddWidth, photoPoint, planPer, planWaits, putScale, rescale, rulerOf, rulerUnit, setRuler, settle, tooClose, traced, unitTick } from "../canvas/planSide";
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
  const [last, setLast] = useState(false); // numbers stand all along the bar: the last one is asked
  /** the bar is feet and metres on one line: where each begins, their common end. Null — it has one unit */
  const [from, setFrom] = useState<{ ft: P; m: P; end: P; mPerFt: number } | null>(null);
  /** the points being put: the first one let go, and what is under the finger now */
  const [first, setFirst] = useState<P | null>(null);
  const [aim, setAim] = useState<Aim | null>(null);
  const at = useRef<{ first: P | null; down: P | null }>({ first: null, down: null });
  at.current.first = first;
  /** the units of this window only: a map's bar says «9 m», the drawing's own lengths stay in feet */
  const [unit, setUnit] = useState<LenUnit | null>(null);
  const unitNow: LenUnit = unit ?? rulerUnit(plan) ?? fmt;
  const [fix, setFix] = useState(false); // the ruler was pressed: another length
  const [side, setSide] = useState<{ a: P; b: P } | null>(null); // what the view brings in sight: the line as the window opened (its ends moved — the view stands)
  const [focusN, setFocusN] = useState(0); // an end let go: the number again
  const [bottom, setBottom] = useState(0); // where the window ends
  const waits = canSave && planWaits(plan);
  const has = rulerOf(plan);
  const asked = !canSave ? null : waits ? line : fix ? has && (line ? { ...line, lengthIn: has.lengthIn } : has) : null;
  const pad = space[6];
  // the bar found by the program: its ends clear of the screen's sides and of the home indicator, its number (over or under the line) in sight
  const { bottom: safe } = useSafeAreaInsets();
  const [side0, top, low] = found ? [sizes.hitMin, sizes.hitMin, kb ? 0 : sizes.hitMin + safe] : [pad, 0, 0];
  // the canvas is the whole screen; not the window's height — on the web that one is already without the keyboard
  const { zoom, refit } = usePeek({
    side: asked && side,
    band: bottom ? { x: side0, y: bottom + pad + top, w: canvas.size.w - 2 * side0, h: canvas.size.h - kb - bottom - 2 * pad - top - low } : null,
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
    if (waits) return void (line && set((u) => setRuler(u, lengthIn, line, by)));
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
  const close = () => { setLine(null); setFound(false); setFrom(null); setKnown(null); setFirst(null); setAim(null); setSide(null); setFix(false); setBottom(0); };
  const drew = (a: P, b: P, lengthIn: number | null = null) => { setFix(false); setFound(false); setFrom(null); setFirst(null); setAim(null); setKnown(lengthIn); setLine({ a, b }); setSide({ a, b }); };
  // another picture: its points are not this one's
  const pic = waits ? plan?.photoId : undefined;
  useEffect(() => { setFirst(null); setAim(null); }, [pic]);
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
    void photoBar(uri, wanted).then((bar) => {
      const u = live.current.plan;
      if (!wanted() || !bar || !canShow.current || u?.photoId !== pic) return;
      const a = photoPoint(u, bar.a), b = photoPoint(u, bar.b);
      if (!a || !b || tooClose(u, { a, b })) return;
      settled.add(pic);
      drew(a, b);
      setFound(true);
      const ft = bar.from && photoPoint(u, bar.from.ft), m = bar.from && photoPoint(u, bar.from.m);
      setLast(!!bar.last);
      if (ft && m && bar.from) setFrom({ ft, m, end: b, mPerFt: bar.from.mPerFt });
    });
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once a photo
  }, [pic, seen, uri]);
  /** a finger on a photo that waits: `p` — where it is on the drawing */
  const touch = (phase: "down" | "move" | "up" | "cancel", p: P, held: boolean) => {
    const s = at.current;
    if (phase === "down") { s.down = p; hush(); }
    if (!s.down) return;
    const v = live.current.canvas.view;
    const now = aimAt(s.first, s.down, p, held, 1 / (v?.k || 1));
    if (phase === "down" || phase === "move") return setAim(now);
    s.down = null;
    setAim(null);
    if (phase === "cancel") return;
    if (now.b) drew(now.a, now.b);
    else setFirst(now.a);
  };
  const run = asked && { ...RULER, a: asked.a, b: asked.b };
  const window: ReactNode = (
    <InputWindow visible={!!run} onClose={close} scroll={false} testID="plan-ruler-window" over onBottom={setBottom} under={asked && canvas.view ? <RulerEnds a={asked.a} b={asked.b} view={canvas.view} size={canvas.size} turn={canvas.turn} loupe={loupe} onMove={(a, b) => setLine({ a, b })} onEnd={() => setFocusN((n) => n + 1)} /> : null}>
      {run && found ? (
        <BarNumber last={last} other={other} doubt={doubt} stop={stop} focusN={focusN} onUnit={(u) => { if (from) setLine((l) => l && { ...l, a: unitTick(l.a, from, u) }); }} onLength={enter} onClose={close} />
      ) : run ? (
        <QuickLength
          run={run}
          fmt={unitNow}
          onUnit={setUnit}
          start={waits ? (known ?? undefined) : has?.lengthIn}
          ask={{ title: t("mod.gutters.plan.ruler.ask"), note: t("mod.gutters.plan.ruler.top"), need: t("mod.gutters.plan.ruler.need"), focusN, blank: waits && known === null, doubt, stop }}
          onLength={enter}
          onDone={close}
          onCancel={close}
        />
      ) : null}
    </InputWindow>
  );
  return {
    /** the next line is the ruler: nothing else can be drawn */
    waits,
    /** …and the photo is there to draw it over */
    ready: waits && seen,
    /** the length is asked: the steps are over, their line goes */
    asking: !!run,
    /** the first point stands, the second is asked for */
    second: waits && !!first,
    /** the points under the finger and let go — what the canvas shows while the photo waits */
    aim: waits && !line ? (aim ?? (first ? { a: first, b: null } : null)) : null,
    touch,
    /** the person went for something else on the canvas (its menu): the scale bar is not offered over it, nor after */
    hush,
    /** the ruler on the canvas pressed */
    press: () => { if (canSave && has) { setLine(null); setSide({ a: has.a, b: has.b }); setFix(true); } },
    /** what the canvas shows: the ruler, or the line whose length is asked */
    shown: waits ? line && { ...line, lengthIn: null } : fix && asked ? { ...asked, lengthIn: has!.lengthIn } : has,
    open: !!run,
    window,
  };
}
