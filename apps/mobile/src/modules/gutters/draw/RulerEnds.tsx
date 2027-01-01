/**
 * The ends of the photo's ruler while its length is asked (#3557, DS §19а): a sight on each, over the canvas and under the window — a point put
 * past the edge is put right without starting again, the loupe beside the finger. The touch zone is 44, the end goes by the finger's travel from
 * where it was taken (no jump, rule 27a). On the web the arrows move it. The points are the photo's; the canvas may be turned.
 */
import { useRef, useState } from "react";
import { Platform, View } from "react-native";
import { GestureDetector, PointerType, usePanGesture } from "react-native-gesture-handler";
import { size as sizes, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { SightMark } from "../canvas/SightMark";
import { LoupeView, type LoupeOf } from "../canvas/Loupe";
import { toInner, toOuter } from "../canvas/outerTurn";
import { toPlan, toScreen, type View as PlanView } from "../canvas/scene";
import type { P } from "../geometry";

const Z = sizes.hitMin;
type Phase = "start" | "move" | "end";

function End({ x, y, label, onDrag, onNudge, testID }: { x: number; y: number; label: string; onDrag: (dx: number, dy: number, phase: Phase, touch: boolean) => void; onNudge: (dx: number, dy: number) => void; testID: string }) {
  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    onActivate: (e) => onDrag(0, 0, "start", e.pointerType !== PointerType.MOUSE),
    onUpdate: (e) => onDrag(e.translationX, e.translationY, "move", e.pointerType !== PointerType.MOUSE),
    onDeactivate: (e) => onDrag(e.canceled ? 0 : e.translationX, e.canceled ? 0 : e.translationY, "end", false),
  });
  const key = (e: { key: string; shiftKey?: boolean; preventDefault: () => void }) => {
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (!d) return;
    e.preventDefault();
    const n = space[e.shiftKey ? 3 : 1];
    onNudge(d[0] * n, d[1] * n);
  };
  return (
    <GestureDetector gesture={pan}>
      <View
        testID={testID}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        {...(Platform.OS === "web" ? ({ tabIndex: 0, onKeyDown: key } as object) : {})}
        style={{ position: "absolute", left: x - Z / 2, top: y - Z / 2, width: Z, height: Z }}
      >
        <SightMark testID="plan-ruler-sight" x={Z / 2} y={Z / 2} />
      </View>
    </GestureDetector>
  );
}

export function RulerEnds({ a, b, view, size, turn, loupe, onMove, onEnd }: { a: P; b: P; view: PlanView; size: { w: number; h: number }; turn: number; loupe: LoupeOf; onMove: (a: P, b: P) => void; /** the finger let go */ onEnd: () => void }) {
  const { t } = useI18n();
  const cx = size.w / 2, cy = size.h / 2;
  const px = (p: P) => { const s = toScreen(view, p); return toOuter(turn, cx, cy, s[0], s[1]); };
  const from = useRef({ x: 0, y: 0 });
  const [held, setHeld] = useState<0 | 1 | null>(null);
  const ends = [px(a), px(b)] as const;
  const put = (i: 0 | 1, x: number, y: number) => {
    const o = ends[i === 0 ? 1 : 0];
    if (Math.hypot(x - o.x, y - o.y) < Z / 2) return; // two ends in one place measure nothing
    const q = toInner(turn, cx, cy, x, y);
    const p = toPlan(view, [q.x, q.y]);
    if (i === 0) onMove(p, b);
    else onMove(a, p);
  };
  return (
    <>
      {([0, 1] as const).map((i) => (
        <End
          key={i}
          x={ends[i].x}
          y={ends[i].y}
          label={t(i === 0 ? "mod.gutters.plan.point.a" : "mod.gutters.plan.point.b")}
          onDrag={(dx, dy, phase, touch) => {
            if (phase === "start") { from.current = ends[i]; return setHeld(touch ? i : null); }
            put(i, from.current.x + dx, from.current.y + dy);
            if (phase === "end") { setHeld(null); onEnd(); }
          }}
          onNudge={(dx, dy) => put(i, ends[i].x + dx, ends[i].y + dy)}
          testID={`plan-ruler-end-${i === 0 ? "a" : "b"}`}
        />
      ))}
      {held === null ? null : <LoupeView {...loupe} view={view} at={toScreen(view, held === 0 ? a : b)} />}
    </>
  );
}
