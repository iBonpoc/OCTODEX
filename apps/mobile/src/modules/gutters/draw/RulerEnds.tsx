/**
 * The ends of the picture's ruler while its length is asked (#3557, DS §19а): the sheet's handle (PlanHandle) on each, over the canvas and under
 * the window — a line drawn past the corner of the roof is put right without drawing it again. The points are the plan's; the canvas may be turned.
 */
import { useRef } from "react";
import { size as sizes, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { toInner, toOuter } from "../canvas/outerTurn";
import { toPlan, toScreen, type View } from "../canvas/scene";
import type { P } from "../geometry";
import { PlanHandle } from "./PlanHandle";

export function RulerEnds({ a, b, view, size, turn, onMove, onEnd }: { a: P; b: P; view: View; size: { w: number; h: number }; turn: number; onMove: (a: P, b: P) => void; /** the finger let go */ onEnd: () => void }) {
  const { t } = useI18n();
  const cx = size.w / 2, cy = size.h / 2;
  const px = (p: P) => { const s = toScreen(view, p); return toOuter(turn, cx, cy, s[0], s[1]); };
  const from = useRef({ x: 0, y: 0 });
  const ends = [px(a), px(b)] as const;
  const put = (i: 0 | 1, x: number, y: number) => {
    const o = ends[i === 0 ? 1 : 0];
    if (Math.hypot(x - o.x, y - o.y) < sizes.hitMin) return; // two ends in one place measure nothing
    const q = toInner(turn, cx, cy, x, y);
    const p = toPlan(view, [q.x, q.y]);
    if (i === 0) onMove(p, b);
    else onMove(a, p);
  };
  return (
    <>
      {([0, 1] as const).map((i) => (
        <PlanHandle
          key={i}
          x={ends[i].x}
          y={ends[i].y}
          label={t(i === 0 ? "mod.gutters.plan.point.a" : "mod.gutters.plan.point.b")}
          onDrag={(dx, dy, phase) => {
            if (phase === "start") return void (from.current = ends[i]);
            put(i, from.current.x + dx, from.current.y + dy);
            if (phase === "end") onEnd();
          }}
          onNudge={(dx, dy, big) => { const n = space[big ? 3 : 1]; put(i, ends[i].x + dx * n, ends[i].y + dy * n); }}
          testID={`plan-ruler-end-${i === 0 ? "a" : "b"}`}
        />
      ))}
    </>
  );
}
