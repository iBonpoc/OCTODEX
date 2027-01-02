/**
 * Tracing with the aim (#5523; DS gutters.md «Обводка прицелом»): the thin red sight stands still at `at`, the sheet moves under it. Over the canvas, in the screen's own frame:
 * the side from the line's last point to what the aim is held by, its length and the corner, the lines that hold it. What a press would do — `canvas/trace.ts`; this layer
 * follows the live view by itself, so the drawing is not built again at every step of the finger. No touch lands on it but on the length: pressed, the length is typed.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { useAnimatedReaction } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { component, drawing as dt, drawSign, radius, size as sizes, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { Button } from "@/ui/controls";
import { haptics } from "@/ui/haptics";
import type { Live } from "../canvas/CanvasView";
import { SightMark } from "../canvas/SightMark";
import { toInner, toOuter } from "../canvas/outerTurn";
import { toPlan, toScreen, type Story, type View as PlanView } from "../canvas/scene";
import { aimLen, aimTarget, penLine, type Aim, type Pen } from "../canvas/trace";
import type { Drawing, P } from "../geometry";

type Pt = [number, number];
export interface Aimed {
  aim: Aim | null;
  /** inches in one pixel now */
  px: number;
  /** where a point of the plan stands on the screen now */
  on: (p: P) => Pt;
}

const path = (...p: Pt[]) => p.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join("");
const unit = (a: Pt, b: Pt): Pt => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; };
const go = (a: Pt, u: Pt, n: number): Pt => [a[0] + u[0] * n, a[1] + u[1] * n];

/** the view as it is on the screen NOW, under the finger too: only the layer of the aim is drawn again at every step, not the drawing */
export function useLiveView(live: Live) {
  const read = () => ({ k: live.vk.value, ox: live.vox.value, oy: live.voy.value, S: live.s.value, Tx: live.tx.value, Ty: live.ty.value, r: live.r.value });
  const [v, setV] = useState(read);
  useAnimatedReaction(
    () => [live.vk.value, live.vox.value, live.voy.value, live.s.value, live.tx.value, live.ty.value, live.r.value] as const,
    ([k, ox, oy, S, Tx, Ty, r], was) => {
      if (was && was[0] === k && was[1] === ox && was[2] === oy && was[3] === S && was[4] === Tx && was[5] === Ty && was[6] === r) return;
      scheduleOnRN(setV, { k, ox, oy, S, Tx, Ty, r });
    },
  );
  return v;
}
/** what of the plan is under the aim `at`, the inches of one pixel, and where a point of the plan stands on the screen */
export function underAim(v: ReturnType<typeof useLiveView>, size: { w: number; h: number }, at: Pt): { p: P; px: number; on: (p: P) => Pt } | null {
  if (!(v.k > 0)) return null;
  const view: PlanView = { k: v.k, ox: v.ox, oy: v.oy }, cx = size.w / 2, cy = size.h / 2;
  const on = (p: P): Pt => { const s = toScreen(view, p), o = toOuter(v.r, cx, cy, s[0] * v.S + v.Tx, s[1] * v.S + v.Ty); return [o.x, o.y]; };
  const q = toInner(v.r, cx, cy, at[0], at[1]);
  return { p: toPlan(view, [(q.x - v.Tx) / v.S, (q.y - v.Ty) / v.S]), px: 1 / (v.k * v.S), on };
}

export function AimLayer({ live, size, at, drawing, tool, pen, story, photo, rest, fmt, onAim, onType, down }: {
  live: Live;
  size: { w: number; h: number };
  at: Pt;
  drawing: Drawing;
  tool: "line" | "ds";
  pen: Pen | null;
  story: Story;
  photo: boolean;
  /** the end of the line just finished (`AimIn.rest`) */
  rest: { current: P | null };
  fmt: (lengthIn: number) => string;
  onAim: (a: Aimed) => void;
  /** the length was pressed; none — it is not typed here */
  onType?: () => void;
  /** a finger is on the canvas: only then a magnet is felt */
  down: { current: boolean };
}) {
  const { c } = useTheme();
  const v = useLiveView(live);
  const [ax, ay] = at, cx = size.w / 2, cy = size.h / 2;
  const seen = useMemo(() => {
    const u = underAim(v, { w: 2 * cx, h: 2 * cy }, [ax, ay]);
    if (!u) return null;
    const { p, px, on } = u;
    if (rest.current) { const r = on(rest.current); if (Math.hypot(r[0] - ax, r[1] - ay) > sizes.hitMin / 2) rest.current = null; }
    return { aim: aimTarget(drawing, p, { tool, pen, story, px, photo, rest: rest.current }), px, on };
  }, [v, ax, ay, cx, cy, drawing, tool, pen, story, photo, rest]);
  const told = useRef(onAim);
  told.current = onAim;
  useEffect(() => { if (seen) told.current(seen); }, [seen]);
  const a = seen?.aim ?? null;
  const key = a && a.kind !== "free" && a.kind !== "ft" ? `${a.kind}${a.deg ?? ""}${a.lined ? "l" : ""}${a.on ? "o" : ""}` : "";
  const felt = useRef(key);
  useEffect(() => {
    if (key === felt.current) return;
    felt.current = key;
    if (key && down.current) haptics.selection(); // a magnet took it (DS §15.6)
  }, [key, down]);

  const f = seen && pen && tool === "line" ? seen.on(pen.at) : null;
  const to: Pt = a && seen ? seen.on(a.p) : at;
  const ink = c.drawing.node, edge = c.bg, color = c.drawing.story[(pen?.story ?? story) - 1]!;
  const line = f && Math.hypot(to[0] - f[0], to[1] - f[1]) > 2 * dt.nodeR ? ([f, to] as const) : null;
  const before = pen ? penLine(drawing, pen).points[1] : undefined;
  const thin = (d: string, k: string) => [
    <Path key={`${k}e`} d={d} stroke={edge} strokeWidth={dt.rulerW + 2 * dt.edgeW} strokeOpacity={component.dimOpacity} fill="none" />,
    <Path key={k} d={d} stroke={ink} strokeWidth={dt.rulerW} strokeDasharray={`${dt.removeDash} ${dt.removeGap}`} fill="none" />,
  ];
  const sq = (p: Pt, q: Pt, r: Pt) => { const m = unit(p, q), n = unit(p, r), x = go(p, m, space[3]), z = go(p, n, space[3]); return path(x, go(x, n, space[3]), z); };
  const word = f && a && pen && line && Math.hypot(at[0] - f[0], at[1] - f[1]) > dt.sightOut
    ? `${fmt(aimLen(pen, a))}${a.deg !== undefined && a.deg !== 180 ? ` · ${a.deg}°` : ""}`
    : null;
  // on the other side of the aim than the line comes from
  const under = !f || f[1] <= at[1] + space[2];
  // level with the aim: as wide as the nearer side edge lets it stand in the middle
  const half = Math.min(at[0], size.w - at[0]), off = dt.sightOut + space[2];
  const place = { left: at[0] - half, width: half + half, ...(under ? { top: at[1] + off } : { bottom: size.h - at[1] + off }) };
  const held = a && (a.on || a.kind === "close" || a.kind === "join" || a.kind === "cont" || a.kind === "vert");
  const box = drawSign.zone;
  return (
    <View testID="draw-aim" pointerEvents="box-none" style={{ position: "absolute", left: 0, top: 0, width: size.w, height: size.h }}>
      <Svg width={size.w} height={size.h} pointerEvents="none" style={{ position: "absolute", left: 0, top: 0 }}>
        {line && a?.kind === "ang" ? thin(path(go(line[0], unit(line[0], line[1]), a.deg === undefined ? -box * 2 : 0), go(line[1], unit(line[0], line[1]), box * 8)), "way") : null}
        {line && a?.lined && seen ? thin(path(line[1], seen.on(a.lined)), "lined") : null}
        {line ? <Path testID="draw-aim-side" d={path(...line)} stroke={edge} strokeWidth={dt.penW + 2 * dt.edgeW} strokeLinecap="round" fill="none" /> : null}
        {line ? <Path d={path(...line)} stroke={color} strokeWidth={dt.penW} strokeLinecap="round" fill="none" /> : null}
        {line && a?.deg === 90 && before && seen ? [[edge, dt.rulerW + 2 * dt.edgeW], [ink, dt.rulerW]].map(([s, w]) => <Path key={String(w)} d={sq(line[0], seen.on(before), line[1])} stroke={String(s)} strokeWidth={Number(w)} fill="none" />) : null}
        {f ? <Circle testID="draw-aim-last" cx={f[0]} cy={f[1]} r={dt.nodeR} fill={color} stroke={edge} strokeWidth={dt.edgeW} /> : null}
        {held ? <Circle testID="draw-aim-held" cx={to[0]} cy={to[1]} r={dt.nodeR + dt.edgeW} fill={ink} stroke={edge} strokeWidth={dt.edgeW} /> : null}
        {a?.kind === "ds" && !a.there ? <Rect x={to[0] - dt.dsR} y={to[1] - dt.dsR} width={2 * dt.dsR} height={2 * dt.dsR} rx={radius.checkbox / 2} fill={c.drawing.part.ds} stroke={edge} strokeWidth={dt.edgeW} /> : null}
      </Svg>
      <SightMark x={at[0]} y={at[1]} />
      {word ? (
        <View pointerEvents="box-none" style={{ position: "absolute", ...place, alignItems: "center" }}>
          <Button testID="draw-aim-len" variant="over" size="sm" label={word} onPress={onType ?? (() => {})} idle={!onType} />
        </View>
      ) : null}
    </View>
  );
}
