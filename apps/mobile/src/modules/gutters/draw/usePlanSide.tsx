/**
 * «Чертёж по фото» — the length of the first side traced sets the scale (#3557, founder 25.12; DS §19а «Снимок сразу на холсте»; the math —
 * canvas/planSide.ts). The canvas's side of it, apart from DrawScreen: is the drawing waiting for a length, whose length sets the scale, the
 * window «Какая длина этой стороны?» — the gutter's own length window (InputWindow + QuickLength) —, the scale put on the drawing, its
 * «Назад» and the plan together, and «Вернуть» on the toast (rule 5).
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { localUndo } from "@/data/undo";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { Button } from "@/ui/controls";
import { useToast } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { fmtLen, type LenFormat, type LenUnit } from "../canvas/format";
import type { History } from "../canvas/edit";
import { noScale, ontoSheet, planWaits, rescaleHistory, scaleSide, setSide } from "../canvas/planSide";
import type { View as PlanView } from "../canvas/scene";
import type { Underlay } from "../canvas/underlay";
import { setUnderlay } from "../data";
import { runLengthIn, type Drawing, type P } from "../geometry";
import { InputWindow } from "./InputWindow";
import { QuickLength } from "./LengthBody";

/** the canvas as this needs it: what is drawn now, and the one way to put a whole drawing with its history (saved at once) */
export interface SideCanvas {
  now: () => { drawing: Drawing; hist: History };
  put: (d: Drawing, h: History) => void;
  /** the plan and the lines grew `k` times about `at`: the view takes it back, nothing moves under the hand */
  zoom: (k: number, at: P) => void;
  /** downspouts by themselves, held while there is no scale */
  withDs: (d: Drawing, prev: Drawing) => Drawing;
}

export function usePlanSide({ measurementId, plan, drawing, canSave, fmt, unit, onUnit, canvas }: { measurementId: string | undefined; plan: Underlay | undefined; drawing: Drawing; canSave: boolean; fmt: LenFormat; unit: LenUnit | null; onUnit: (u: LenUnit) => void; canvas: SideCanvas }) {
  const { t } = useI18n();
  const toast = useToast();
  const store = useStore();
  const live = useRef({ store, plan, canvas });
  live.current = { store, plan, canvas };
  const [asked, setAsked] = useState<string | null>(null);
  const waits = noScale(drawing) || planWaits(plan);
  const by = scaleSide(plan);
  const putPlanNow = (u: Underlay) => { if (measurementId) setUnderlay(live.current.store, measurementId, u); };

  // the plan set anew («Изменить углы и масштаб») under lines that wait: they stay on the picture
  useEffect(() => {
    if (!canSave || !measurementId) return;
    const r = ontoSheet(plan);
    if (!r) return;
    putPlanNow(r.underlay);
    const { drawing: d, hist } = live.current.canvas.now();
    if (d.runs.length) live.current.canvas.put(plan?.scale ? live.current.canvas.withDs(r.map(d), { runs: [], downspouts: [] }) : r.map(d), rescaleHistory(hist, r.map));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, canSave, measurementId]);

  const set = (id: string, lengthIn: number) => {
    const was = { ...live.current.canvas.now(), plan: live.current.plan };
    const first = noScale(was.drawing);
    const r = setSide(was.drawing, was.plan, id, lengthIn);
    if (!r) return;
    const side = was.drawing.runs.find((x) => x.id === id)!;
    const long = Math.hypot(side.b[0] - side.a[0], side.b[1] - side.a[1]);
    const at: P = was.plan ? (was.plan.at ?? [0, 0]) : side.a;
    // before the scale the program put no downspout: every line is new to it
    const next = live.current.canvas.withDs(r.drawing, first ? { runs: [], downspouts: [] } : was.drawing);
    if (r.underlay) putPlanNow(r.underlay);
    live.current.canvas.put(next, rescaleHistory(was.hist, r.map));
    live.current.canvas.zoom(lengthIn / long, at);
    const shown = live.current.canvas.now().drawing;
    toast.show(t(was.drawing.runs.length > 1 ? "mod.gutters.plan.side.doneAll" : "mod.gutters.plan.side.done", { len: fmtLen(lengthIn, fmt) }), localUndo(() => {
      const cur = live.current.canvas.now();
      if (was.plan) putPlanNow(was.plan);
      if (cur.drawing === shown) live.current.canvas.put(was.drawing, was.hist);
      else live.current.canvas.put(r.back(cur.drawing), rescaleHistory(cur.hist, r.back)); // drawn on meanwhile: that stays, at the old scale
      live.current.canvas.zoom(long / lengthIn, at);
    }));
  };

  const run = asked ? drawing.runs.find((r) => r.id === asked) : undefined;
  const ask = (id: string | undefined) => { if (canSave && id) setAsked(id); };
  const close = () => setAsked(null);
  const again = !!run && !run.noScale;
  const window: ReactNode = (
    <InputWindow visible={canSave && !!run} onClose={close} scroll={false} testID="plan-side-window">
      {run ? (
        <QuickLength
          key={run.id}
          run={run}
          fmt={unit ?? fmt}
          onUnit={onUnit}
          start={again ? runLengthIn(run) : undefined}
          ask={{
            title: t("mod.gutters.plan.side.ask"),
            note: t(again ? "mod.gutters.plan.side.noteAgain" : "mod.gutters.plan.side.note"),
            cancel: again ? undefined : t("mod.gutters.plan.side.later"),
            blank: !again,
          }}
          onLength={(n) => set(run.id, n)}
          onDone={close}
          onCancel={close}
        />
      ) : null}
    </InputWindow>
  );
  /** in the gutter's window instead of its length: the word and the way to the question */
  const field = (id: string, open: () => void): ReactNode =>
    waits || id === by ? (
      <View testID="attr-side-length" style={{ gap: space[2], alignItems: "flex-start" }}>
        <T v="caption" tone="mut">{t(waits ? "mod.gutters.plan.side.none" : "mod.gutters.plan.side.noteAgain")}</T>
        <Button label={t(waits ? "mod.gutters.plan.scale.next" : "mod.gutters.plan.side.change")} icon="measure" variant="secondary" size="phone" onPress={open} />
      </View>
    ) : null;
  return {
    /** no length is a length yet: the canvas says the word, counts nothing */
    waits,
    word: waits ? t("mod.gutters.plan.side.word") : undefined,
    /** this side's length sets the scale */
    takes: (id: string) => waits || id === by,
    ask,
    open: !!run,
    window,
    field,
  };
}
