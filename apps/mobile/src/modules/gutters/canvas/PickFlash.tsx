/**
 * What was just picked, said by red (#5521, the founder 30.12.2026: «чтобы он… красным морганием подсвечивался, то есть видно было, куда именно я нажал, то есть что именно выбралось»;
 * DS §19а, §8.0): round the picked part — a downspout, an outlet, an end with its cap or without, a corner, a gutter along its line — a red ring with a light edge flashes
 * `pickFlashTimes` times in `pickFlashMs`; then only the usual frame is left. Reduced motion — it stands for the same time, still. A layer of its own over the drawing: only its
 * opacity is animated, the drawing is not built again; no touch lands on it. `pickShape` — what is round it, pure.
 */
import { useEffect, useState } from "react";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withTiming } from "react-native-reanimated";
import Svg, { G, Line, Rect } from "react-native-svg";
import { drawing, drawSign as S, radius } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import type { Scene } from "./scene";

export type PickShape = { kind: "ring"; at: readonly [number, number]; half: number; r: number } | { kind: "line"; a: readonly [number, number]; b: readonly [number, number] };

/** `corner` — the picked corner; a picked end is the scene's own; `selected` — a downspout or a gutter */
export function pickShape(scene: Scene | null, selected: string | null, corner: string | null): PickShape | null {
  if (!scene) return null;
  const s = scene.signs;
  if (corner) { const k = s.corners.find((x) => x.id === corner); return k ? { kind: "ring", at: k.at, half: S.zone, r: radius.badge } : null; }
  if (s.end) return { kind: "ring", at: s.end.at, half: s.end.half, r: radius.checkbox };
  const d = s.ds.find((x) => x.id === selected && !x.hidden);
  if (d) return { kind: "ring", at: d.at, half: (d.size + S.ring) / 2, r: radius.checkbox };
  const g = s.runs.find((x) => x.id === selected);
  return g ? { kind: "line", a: g.a, b: g.b } : null;
}

/** the marks of one flash, ms: seen for half of it, away for the other half */
export const flashHalfMs = S.pickFlashMs / S.pickFlashTimes / 2;

export function PickFlash({ of, w, h, pad, turnDeg }: { of: PickShape; w: number; h: number; pad: number; turnDeg: number }) {
  const { mark, edge } = useTheme().c.drawing.pickFlash;
  const still = useReducedMotion(), o = useSharedValue(1), [over, setOver] = useState(false);
  useEffect(() => {
    if (!still) o.value = withSequence(...Array.from({ length: S.pickFlashTimes }, () => [withTiming(1, { duration: 0 }), withDelay(flashHalfMs, withTiming(0, { duration: 0 })), withDelay(flashHalfMs, withTiming(0, { duration: 0 }))]).flat());
    const id = setTimeout(() => setOver(true), S.pickFlashMs);
    return () => clearTimeout(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const seen = useAnimatedStyle(() => ({ opacity: o.value }));
  if (over) return null;
  const inks = [[edge, S.pickFlashW + 2 * S.pickFlashEdge], [mark, S.pickFlashW]] as const;
  return (
    <Animated.View testID="draw-pick-flash" pointerEvents="none" style={[{ position: "absolute", left: -pad, top: -pad }, seen]}>
      <Svg width={w + 2 * pad} height={h + 2 * pad} viewBox={`${-pad} ${-pad} ${w + 2 * pad} ${h + 2 * pad}`}>
        <G transform={`rotate(${turnDeg} ${w / 2} ${h / 2})`}>
          {inks.map(([color, sw]) => of.kind === "line"
            ? <Line key={color} x1={of.a[0]} y1={of.a[1]} x2={of.b[0]} y2={of.b[1]} stroke={color} strokeWidth={sw + drawing.runW} strokeLinecap="round" />
            : <Rect key={color} x={of.at[0] - of.half} y={of.at[1] - of.half} width={2 * of.half} height={2 * of.half} rx={of.r} stroke={color} strokeWidth={sw} fill="none" />)}
        </G>
      </Svg>
    </Animated.View>
  );
}
