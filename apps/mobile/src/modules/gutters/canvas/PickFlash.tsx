/**
 * What was just picked, said by red (#5521, the founder 30.12.2026: «чтобы он… красным морганием подсвечивался, то есть видно было, куда именно я нажал»; then: «слишком долго моргает и
 * красный сильно яркий»; DS §19а, §8.0): a thin muted red outline round the picked part — a downspout, an outlet, an end with its cap or without, a corner, a gutter — comes and goes once in
 * `pickFlashMs`, half seen through, nothing filled; then only the usual frame is left. Reduced motion — the frame at once, no outline. A layer of its own over the drawing: only its opacity is
 * animated, the drawing is not built again; no touch lands on it. `pickShape` — what is round it, pure.
 */
import { useEffect, useState } from "react";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import Svg, { G, Rect } from "react-native-svg";
import { drawing, drawSign as S, radius } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import type { Scene } from "./scene";
import { signWay } from "./signs";

export type PickShape = { kind: "ring"; at: readonly [number, number]; half: number; r: number } | { kind: "line"; a: readonly [number, number]; b: readonly [number, number] };

/** `corner` — the picked corner; a picked end is the scene's own; `selected` — a downspout or a gutter */
export function pickShape(scene: Scene | null, selected: string | null, corner: string | null, /** a sign by itself (#5550), on the gutter that was tapped */ sign?: { what: "old" | "guard"; id: string } | null): PickShape | null {
  if (!scene) return null;
  const s = scene.signs;
  if (sign) { const r = s.runs.find((x) => x.id === sign.id), way = r && signWay(r, sign.what); return way ? { kind: "line", a: way[0], b: way[1] } : null; }
  if (corner) { const k = s.corners.find((x) => x.id === corner); return k ? { kind: "ring", at: k.at, half: S.zone, r: radius.badge } : null; }
  if (s.end) return { kind: "ring", at: s.end.at, half: s.end.half, r: radius.checkbox };
  const d = s.ds.find((x) => x.id === selected && !x.hidden);
  if (d) return { kind: "ring", at: d.at, half: (d.size + S.ring) / 2, r: radius.checkbox };
  const g = s.runs.find((x) => x.id === selected);
  return g ? { kind: "line", a: g.a, b: g.b } : null;
}

/** round a gutter's line, turned with it */
export function lineBox({ a, b }: Extract<PickShape, { kind: "line" }>) {
  const y = drawing.runW / 2 + S.halo / 2 + S.pickFlashOut;
  return { at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const, x: Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 + y, y, r: radius.checkbox, deg: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI };
}

export function PickFlash({ of, w, h, pad, turnDeg, onOver }: { /** it has been seen: not shown again for the same pick */ onOver: () => void; of: PickShape; w: number; h: number; pad: number; turnDeg: number }) {
  const { mark, edge } = useTheme().c.drawing.pickFlash;
  const still = useReducedMotion(), o = useSharedValue(0), [over, setOver] = useState(false);
  useEffect(() => {
    if (still) return;
    o.value = withSequence(withTiming(S.pickFlashOp, { duration: S.pickFlashMs / 3 }), withTiming(0, { duration: (S.pickFlashMs * 2) / 3 }));
    const id = setTimeout(() => { setOver(true); onOver(); }, S.pickFlashMs);
    return () => clearTimeout(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const seen = useAnimatedStyle(() => ({ opacity: o.value }));
  if (over || still) return null;
  const box = of.kind === "ring" ? { at: of.at, x: of.half + S.pickFlashOut, y: of.half + S.pickFlashOut, r: of.r + S.pickFlashOut, deg: 0 } : lineBox(of);
  const inks = [[edge, S.pickFlashW + 2 * S.pickFlashEdge], [mark, S.pickFlashW]] as const;
  return (
    <Animated.View testID="draw-pick-flash" pointerEvents="none" style={[{ position: "absolute", left: -pad, top: -pad }, seen]}>
      <Svg width={w + 2 * pad} height={h + 2 * pad} viewBox={`${-pad} ${-pad} ${w + 2 * pad} ${h + 2 * pad}`}>
        {/* the signs are in the screen's frame: turned back about the centre, as SvgPainter does (#5595: the other way — the outline lit beside the picked part) */}
        <G transform={`rotate(${turnDeg ? -turnDeg : 0} ${w / 2} ${h / 2})`}>
          {inks.map(([color, sw]) => <Rect key={color} x={box.at[0] - box.x} y={box.at[1] - box.y} width={2 * box.x} height={2 * box.y} rx={box.r} stroke={color} strokeWidth={sw} fill="none" transform={`rotate(${box.deg} ${box.at[0]} ${box.at[1]})`} />)}
        </G>
      </Svg>
    </Animated.View>
  );
}
