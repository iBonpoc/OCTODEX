/**
 * «Обвести по фото» — the ruler (#3557, founder 25.12; DS §19а «Снимок сразу на холсте»; the math — canvas/planSide.ts). The canvas's side of
 * it, apart from DrawScreen: does the picture wait for its ruler, the line just drawn, the window with one question — how long it is
 * (InputWindow + QuickLength over the canvas, the line in sight under it, usePeek) —, the scale put on the picture and the drawing, «Вернуть»
 * on the toast of a correction (rule 5), a scale that came from another phone.
 */
import { useEffect, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { space } from "@octo/design-tokens";
import { localUndo } from "@/data/undo";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { useKeyboardHeight } from "@/ui/keyboard";
import { useToast } from "@/ui/overlays";
import { fmtLen, type LenFormat, type LenUnit } from "../canvas/format";
import type { History } from "../canvas/edit";
import { mapHistory, oddWidth, planPer, planWaits, putScale, rescale, rulerOf, setRuler, settle, traced } from "../canvas/planSide";
import type { View as PlanView } from "../canvas/scene";
import type { Underlay } from "../canvas/underlay";
import { setUnderlay } from "../data";
import type { Drawing, DrawnDownspout, DrawnRun, P } from "../geometry";
import { InputWindow } from "./InputWindow";
import { RulerEnds } from "./RulerEnds";
import { QuickLength } from "./LengthBody";
import { usePeek } from "./usePeek";

/** the canvas as this needs it: what is drawn now, and the one way to put a whole drawing with its history (saved at once) */
export interface RulerCanvas {
  now: () => { drawing: Drawing; hist: History };
  put: (d: Drawing, h: History) => void;
  /** the plan the drawing's inches are of (`DrawScreen.planAt`) */
  at: MutableRefObject<Underlay | undefined>;
  /** downspouts by themselves for the chains `prev` has not; null — the company's setting is off */
  withDs: ((d: Drawing, prev: Drawing) => Drawing) | null;
  /** the downspouts kept with the measurement (another phone may have put them) */
  storedDs: () => DrawnDownspout[];
  view: PlanView | null;
  setView: (f: (v: PlanView | null) => PlanView | null) => void;
  size: { w: number; h: number };
  turn: number;
  touched: MutableRefObject<boolean>;
}

const RULER: Omit<DrawnRun, "a" | "b"> = { id: "ruler", attrs: {} as DrawnRun["attrs"] };

export function usePlanRuler({ measurementId, plan, seen, canSave, fmt, unit, onUnit, canvas }: { measurementId: string | undefined; plan: Underlay | undefined; /** the photo is on this device: nothing is drawn over one not seen */ seen: boolean; canSave: boolean; fmt: LenFormat; unit: LenUnit | null; onUnit: (u: LenUnit) => void; canvas: RulerCanvas }) {
  const { t } = useI18n();
  const toast = useToast();
  const store = useStore();
  const kb = useKeyboardHeight();
  const live = useRef({ store, plan, canvas });
  live.current = { store, plan, canvas };
  /** a line just drawn, its length not entered yet (or the ruler's ends moved in the window): kept nowhere — «Отмена» and it is gone */
  const [line, setLine] = useState<{ a: P; b: P } | null>(null);
  const [fix, setFix] = useState(false); // the ruler was pressed: another length
  const [side, setSide] = useState<{ a: P; b: P } | null>(null); // what the view brings in sight: the line as the window opened (its ends moved — the view stands)
  const [focusN, setFocusN] = useState(0); // an end let go: the number again
  const [bottom, setBottom] = useState(0); // where the window ends
  const waits = canSave && planWaits(plan);
  const has = rulerOf(plan);
  const asked = !canSave ? null : waits ? line : fix ? has && (line ? { ...line, lengthIn: has.lengthIn } : has) : null;
  const pad = space[6];
  // the canvas is the whole screen; not the window's height — on the web that one is already without the keyboard
  const { zoom, refit } = usePeek({
    side: asked && side,
    band: bottom ? { x: pad, y: bottom + pad, w: canvas.size.w - 2 * pad, h: canvas.size.h - kb - bottom - 2 * pad } : null,
    view: canvas.view, setView: canvas.setView, size: canvas.size, turn: canvas.turn, touched: canvas.touched,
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
      if (n !== d) cv.put(n, mapHistory(hist, (x) => settle(x, plan)));
      return;
    }
    const n = rescale(d, was, plan);
    const k = planPer(plan) / (planPer(was) || 1);
    if (n === d) return;
    const on = new Set(n.runs.filter((r) => r.ph?.p === plan.photoId).map((r) => r.id));
    const mine = d.downspouts.filter((s) => s.auto && on.has(s.runId));
    const theirs = cv.storedDs().filter((s) => s.auto && on.has(s.runId));
    const same = theirs.length === mine.length && theirs.every((s) => mine.some((x) => x.id === s.id));
    // the other phone has put its downspouts: they are taken, not doubled
    const next = theirs.length && !same ? { ...n, downspouts: [...n.downspouts.filter((s) => !mine.some((x) => x.id === s.id)), ...theirs] } : fresh(n);
    cv.put(next, mapHistory(hist, (x) => moved(x, was, plan)));
    if (!plan.own) zoomBy(k, plan.at ?? [0, 0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan]);

  /** the plan's new scale, and every gutter of the photo by it. False — it could not be */
  const set = (scaled: (u: Underlay | undefined) => ReturnType<typeof setRuler>): boolean => {
    const { canvas: cv, plan: was, store: s } = live.current;
    const r = scaled(was);
    if (!r || !measurementId) return false;
    const { drawing: d, hist } = cv.now();
    setUnderlay(s, measurementId, r.underlay);
    cv.at.current = r.underlay;
    const n = moved(d, was, r.underlay);
    if (n !== d) cv.put(n, mapHistory(hist, (x) => moved(x, was, r.underlay)));
    if (r.underlay.own) refit(); // the lines stood first and stay: the picture changed its size under them — all of it is shown
    else zoomBy(r.k, r.at);
    return true;
  };
  const enter = (lengthIn: number) => {
    if (waits) return void (line && set((u) => setRuler(u, lengthIn, line)));
    const was = plan?.scale;
    if (!was || (was.lengthIn === lengthIn && !line) || !set((u) => setRuler(u, lengthIn, line ?? undefined))) return;
    toast.show(t("mod.gutters.plan.ruler.changed", { len: fmtLen(lengthIn, fmt) }), localUndo(() => {
      // another phone has set it since: that one is not taken back
      if (rulerOf(live.current.plan)?.lengthIn === lengthIn) set((u) => putScale(u, was));
    }));
  };

  /** 1 for 10, inches for feet: what the photo would be then */
  const doubt = (lengthIn: number) => {
    const w = oddWidth(plan, lengthIn, line ?? undefined);
    return w === null ? null : t("mod.gutters.plan.ruler.doubt", { len: fmtLen(lengthIn, fmt), w: fmtLen(Math.round(w), fmt) });
  };
  const close = () => { setLine(null); setSide(null); setFix(false); setBottom(0); };
  const run = asked && { ...RULER, a: asked.a, b: asked.b };
  const window: ReactNode = (
    <InputWindow visible={!!run} onClose={close} scroll={false} testID="plan-ruler-window" over onBottom={setBottom} under={asked && canvas.view ? <RulerEnds a={asked.a} b={asked.b} view={canvas.view} size={canvas.size} turn={canvas.turn} onMove={(a, b) => setLine({ a, b })} onEnd={() => setFocusN((n) => n + 1)} /> : null}>
      {run ? (
        <QuickLength
          run={run}
          fmt={unit ?? fmt}
          onUnit={onUnit}
          start={waits ? undefined : has?.lengthIn}
          ask={{ title: t("mod.gutters.plan.ruler.ask"), note: t("mod.gutters.plan.ruler.top"), need: t("mod.gutters.plan.ruler.need"), focusN, blank: waits, doubt }}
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
    /** a line drawn while the picture waits */
    drew: (a: P, b: P) => { setFix(false); setLine({ a, b }); setSide({ a, b }); },
    /** the ruler on the canvas pressed */
    press: () => { if (canSave && has) { setLine(null); setSide({ a: has.a, b: has.b }); setFix(true); } },
    /** what the canvas shows: the ruler, or the line whose length is asked */
    shown: waits ? line && { ...line, lengthIn: null } : fix && asked ? { ...asked, lengthIn: has!.lengthIn } : has,
    open: !!run,
    window,
  };
}
