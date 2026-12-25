/**
 * The drawing in volume (#5149, DS §19а, the founder 24.12: «С цветами, да, мне нравится, подходит. Меня все устраивает»): the same gutters and downspouts, seen from any side.
 * One finger turns it — the side facing us goes with the finger; two — zoom and move; a mouse — drag and the wheel. Only a look: nothing here
 * changes the drawing. Faces are drawn far to near (view3.ts), by the SVG the canvas already uses — no new library.
 */
import { useMemo, useRef, type ComponentRef } from "react";
import { Platform, View } from "react-native";
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from "react-native-gesture-handler";
import Svg, { G, Path, Rect, Text as SvgText } from "react-native-svg";
import { component, drawing as dt, font, radius, size as sizes, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { useJsGestureConfig } from "../canvas/jsGestureConfig";
import { useWebCanvasMouse, type CanvasMouse } from "../canvas/webMouse";
import { WHEEL_ZOOM_RATE } from "../canvas/wheel";
import { guardTicks } from "../canvas/dsMark";
import { LABEL_FONT, REMOVE_DASH } from "../canvas/SvgPainter";
import { textWidth } from "../canvas/labels";
import type { House, Part } from "./house";
import { behindOf, byStorey, faceColor, farToNear, mix, moved, pickAt, project, seenAt, shadeOf, shadowOf, toEye, treeOf, turned, zoomed, type Lens, type Look, type Picked } from "./view3";

const BEHIND_DASH = `${dt.behindDash} ${dt.behindGap}`;
const long = (p: Part) => Math.hypot(...[0, 1, 2].map((i) => p.pts[1]![i]! - p.pts[0]![i]!));

/** the two stripes along a pipe of `w`, on the screen */
const stripes = (a: readonly number[], b: readonly number[], w: number) => {
  const dx = b[0]! - a[0]!, dy = b[1]! - a[1]!, L = Math.hypot(dx, dy) || 1, o = w / 2 + dt.dsStripeGap + dt.dsStripeW / 2;
  return [-1, 1].map((s) => { const x = (-dy / L) * o * s, y = (dx / L) * o * s; return `M${(a[0]! + x).toFixed(1)} ${(a[1]! + y).toFixed(1)}L${(b[0]! + x).toFixed(1)} ${(b[1]! + y).toFixed(1)}`; }).join("");
};

export function House3D({ house, lens, look, onLook, size, label, picked, onPick, textOf, storyText, offText }: { house: House; /** the free part of the screen, the house in its middle; the picture (`size`) goes on under the plate */ lens: Lens; look: Look; onLook: (f: (l: Look) => Look) => void; size: { w: number; h: number }; label: string; picked: Picked | null; onPick: (p: Picked | null) => void; /** «D3 · 10′», a gutter — «№ 6 · 36′ · эт 2» */ textOf: (p: Picked) => string; /** «эт 2» at an upper volume */ storyText: (n: number) => string; /** «снять» — over a gutter that only comes off */ offText: string }) {
  const { c, name } = useTheme();
  const tree = useMemo(() => treeOf(byStorey(house.parts)), [house]);
  const now = useRef({ onLook, size: lens });
  now.current = { onLook, size: lens };
  const set = (f: (l: Look) => Look) => now.current.onLook(f);
  const pinch = usePinchGesture(useJsGestureConfig<NonNullable<Parameters<typeof usePinchGesture>[0]>>({
    runOnJS: true,
    onUpdate: (e) => {
      const { scaleChange, focalX, focalY } = e;
      set((l) => zoomed(l, scaleChange, focalX - now.current.size.w / 2, focalY - now.current.size.h / 2));
    },
  }, []));
  const pan = usePanGesture(useJsGestureConfig<NonNullable<Parameters<typeof usePanGesture>[0]>>({
    runOnJS: true,
    onUpdate: (e) => {
      const { changeX, changeY, numberOfPointers } = e;
      set((l) => (numberOfPointers > 1 ? moved(l, changeX, changeY) : turned(l, changeX, changeY)));
    },
  }, []));
  const hit = useRef<(x: number, y: number) => void>(() => {});
  // a short turn is not a tap
  const tap = useTapGesture(useJsGestureConfig<NonNullable<Parameters<typeof useTapGesture>[0]>>({ runOnJS: true, maxDistance: space[2], onActivate: (e) => hit.current(e.x, e.y) }, []));
  const both = useSimultaneousGestures(pan, pinch, tap);
  const mouse = useMemo<CanvasMouse>(() => ({
    // the wheel zooms, as in every 3D view: there is no page to scroll
    wheel: (step, x, y) => set((l) => zoomed(l, step.kind === "zoom" ? step.s : Math.exp(step.dy * WHEEL_ZOOM_RATE), x - now.current.size.w / 2, y - now.current.size.h / 2)),
    drag: (dx, dy) => set((l) => moved(l, dx, dy)),
    dragEnd: () => {},
  }), []);
  const host = useRef<ComponentRef<typeof View>>(null);
  useWebCanvasMouse(host, mouse, size);

  const eye = toEye(look);
  const order = useMemo(() => farToNear(tree, toEye(look)), [tree, look]);
  const behind = useMemo(() => behindOf(order, look, lens, space[2]), [order, look, lens]);
  const shadow = useMemo(() => shadowOf(house.parts), [house]);
  hit.current = (x, y) => onPick(pickAt(order, look, lens, x, y, sizes.hitMin / 2));
  // the longest piece of what is picked: a pipe is drawn between its elbows
  const mark = picked ? house.parts.filter((p) => ("id" in p && p.kind === picked.kind && p.id === picked.id) || (p.kind === "outlet" && p.of === picked.id)).sort((p, q) => long(q) - long(p))[0] : undefined;
  const word = picked && mark ? textOf(picked) : "";
  const at = mark && word ? (() => {
    const [a, b] = mark.pts.map((p) => project(p, look, lens)) as [[number, number], [number, number]];
    const w = textWidth(word, LABEL_FONT, space[2]), h = LABEL_FONT + space[2];
    // beside a pipe — on its left when the right has no room, over a gutter; never off the picture
    const mid = (a[0] + b[0]) / 2, aside = w / 2 + dt.labelGap * 2;
    const x = mid + (picked!.kind !== "ds" ? 0 : mid + aside + w / 2 > size.w ? -aside : aside), y = (a[1] + b[1]) / 2 - (picked!.kind === "ds" ? 0 : h / 2 + dt.labelGap * 2);
    const keep = (v: number, half: number, all: number) => Math.min(all - half, Math.max(half, v));
    return { x: keep(x, w / 2, size.w), y: keep(y, h / 2, size.h), w, h };
  })() : null;
  const path = (pts: readonly (readonly [number, number, number])[], close: boolean) => pts.map((p, i) => { const [x, y] = project([p[0], p[1], p[2]], look, lens); return `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`; }).join("") + (close ? "Z" : "");
  const px = (p: readonly [number, number, number]) => project([p[0], p[1], p[2]], look, lens);
  const part = c.drawing.part;
  const storeys = new Map(order.flatMap((p) => (p.kind === "gutter" || p.kind === "ds" ? [[p.id, p.story] as const] : [])));
  /** a gutter, its end caps, the stripes of a downspout: the colour of their storey */
  const line = (id: string) => c.drawing.story[(storeys.get(id) ?? 1) - 1] ?? c.drawing.story[0];
  const dimmed = (own: string, color: string) => (picked && picked.id !== own ? mix(c.bg, color, component.dimOpacity) : color);
  /** the few words of the volume: «L» / «R» of the end caps of the gutter that is picked, «снять» over what only comes off, «эт 2» once for each storey above the first — over its longest gutter in sight */
  const signs = (() => {
    const seen = seenAt(order, look, lens), out: { id: string; own: string; text: string; x: number; y: number }[] = [];
    for (const p of order) if (p.kind === "cap" && p.side && p.of === picked?.id) {
      const [x, y] = px(p.pts[0]!), q = px(p.to), L = Math.hypot(x - q[0], y - q[1]) || 1, r = LABEL_FONT * 0.9;
      out.push({ id: `cap:${p.of}:${p.side}`, own: p.of, text: p.side, x: x + ((x - q[0]) / L) * r, y: y + ((y - q[1]) / L) * r });
    }
    const top = new Map<number, { p: Part & { id: string }; n: number }>();
    for (const p of order) if (p.kind === "gutter" && p.story > 1 && !p.off && seen(p)) {
      const [a, b] = p.pts.map(px) as [[number, number], [number, number]], n = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (n > (top.get(p.story)?.n ?? 0)) top.set(p.story, { p, n });
    }
    const over = (id: string, p: Part & { id: string }, text: string) => {
      const [a, b] = p.pts.map(px) as [[number, number], [number, number]], w = textWidth(text, LABEL_FONT, 0) / 2, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      // clear of the line and of the guard on it, however steep it goes
      out.push({ id, own: p.id, text, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 - (w * Math.abs(b[1] - a[1]) + LABEL_FONT * 0.6 * Math.abs(b[0] - a[0])) / Math.max(Math.abs(b[0] - a[0]), L / 3) - dt.labelGap - dt.guardTickLen / 2 });
    };
    const off = new Map<string, Part & { id: string }>();
    for (const p of order) if (p.kind === "gutter" && p.off && (seen(p) || p.id === picked?.id) && long(p) > (off.has(p.id) ? long(off.get(p.id)!) : 0)) off.set(p.id, p);
    for (const [id, p] of off) if (picked?.id !== id) over(`off:${id}`, p, offText);
    // (a storey picked says itself in the word of the gutter)
    for (const [n, { p }] of top) if (picked?.id !== p.id) over(`story:${n}`, p, storyText(n));
    // two words never lie on each other: a storey's stays, then the nearest letters
    const put: typeof out = [];
    for (const s of [...out].reverse()) if (!put.some((q) => Math.abs(q.x - s.x) < (textWidth(q.text, LABEL_FONT, 0) + textWidth(s.text, LABEL_FONT, 0)) / 2 && Math.abs(q.y - s.y) < LABEL_FONT)) put.push(s);
    return put;
  })();
  /** neighbours in the order that look the same — the thin lines, the elbows of one downspout — are one path: a third fewer nodes to turn (h14) */
  const drawn: { p: Part; d: string }[] = [];
  for (const p of order) {
    const line = p.kind === "edge" || p.kind === "elbow", last = drawn[drawn.length - 1];
    if (line && last && last.p.kind === p.kind && (p.kind !== "elbow" || (last.p as typeof p).of === p.of)) last.d += path(p.pts, false);
    else drawn.push({ p, d: line || p.kind === "outlet" ? path(p.pts, false) : "" });
  }
  return (
    <View ref={host} style={{ width: size.w, height: size.h }}>
      <GestureDetector gesture={both}>
        <View style={{ width: size.w, height: size.h }} testID="draw-3d-surface" accessible accessibilityRole="image" accessibilityLabel={word ? `${label}. ${word}` : label} {...(Platform.OS === "web" ? ({ dataSet: { turn: look.turn.toFixed(3), tilt: look.tilt.toFixed(3), zoom: look.zoom.toFixed(3), picked: picked ? `${picked.kind}:${picked.id}` : "" } } as object) : {})}>
          <Svg width={size.w} height={size.h}>
            {/* the house's shadow on the ground: it stands, not floats */}
            <G id="three-shadow">{shadow.map((pts, i) => <Path key={i} d={path(pts, true)} fill={c.page} stroke={c.page} strokeWidth={1} />)}</G>
            {drawn.map(({ p, d }, i) => {
              if (p.kind === "edge") return <Path key={i} d={d} stroke={c.mut} strokeWidth={dt.edgeW} strokeLinecap="round" fill="none" />;
              if (p.kind === "wall" || p.kind === "roof") {
                const fill = faceColor(name, p.kind === "wall" && p.upper ? "upper" : p.kind, c.bg, c.ink, shadeOf(p.pts, eye));
                return <Path key={i} d={path(p.pts, true)} fill={fill} stroke={fill} strokeWidth={1} strokeLinejoin="round" />;
              }
              // something picked: it alone is bright (with its elbows, its guard), the other parts step back
              const own = "id" in p ? p.id : p.of;
              const ink = (color: string) => dimmed(own, color);
              if (p.kind === "guard") return <Path key={i} id={`three-guard:${own}`} d={guardTicks(px(p.pts[0]!), px(p.pts[1]!))} stroke={ink(part.guard)} strokeWidth={dt.guardTickW} fill="none" />;
              if (p.kind === "corner" || p.kind === "cap") {
                const [x, y] = px(p.pts[0]!), q = px(p.to), L = Math.hypot(q[0] - x, q[1] - y) || 1, r = p.kind === "cap" ? dt.endCapLen / 2 : dt.nodeR;
                const n = [-((q[1] - y) / L) * r, ((q[0] - x) / L) * r] as const;
                return p.kind === "cap"
                  ? <Path key={i} id={`three-cap:${own}`} d={`M${x - n[0]} ${y - n[1]}L${x + n[0]} ${y + n[1]}`} stroke={ink(line(own))} strokeWidth={dt.endCapW} strokeLinecap="round" fill="none" />
                  : <Path key={i} id={`three-corner:${own}`} d={`M${x} ${y - r}L${x + r} ${y}L${x} ${y + r}L${x - r} ${y}Z`} fill={p.inside ? ink(part.fitting) : c.bg} stroke={ink(part.fitting)} strokeWidth={dt.runW / 2} />;
              }
              if (!("id" in p)) return <Path key={i} id={`three-${p.kind}:${own}`} d={d} stroke={ink(part.fitting)} strokeWidth={dt.runWSel} strokeLinecap="round" fill="none" />;
              if (p.kind === "ds" && p.story > 1 && !p.off) return (
                <G key={i}>
                  <Path id={`three-stripe:${p.id}`} d={stripes(px(p.pts[0]!), px(p.pts[1]!), dt.runW)} stroke={ink(line(own))} strokeWidth={dt.dsStripeW} fill="none" />
                  <Path id={`three-ds:${p.id}`} d={path(p.pts, false)} stroke={ink(part.ds)} strokeWidth={dt.runW} strokeLinecap="butt" fill="none" />
                </G>
              );
              return <Path key={i} id={`three-${p.kind}:${p.id}`} d={path(p.pts, false)} stroke={ink(p.off ? part.remove : p.kind === "ds" ? part.ds : line(p.id))} strokeWidth={p.kind === "gutter" ? dt.runWSel : dt.runW} strokeLinecap={p.off ? "butt" : "round"} fill="none" {...(p.off ? { strokeDasharray: REMOVE_DASH } : {})} />;
            })}
            {/* what a house stands before is seen through it: its own colour by a thin fine dash; what a wall alone does — as it is before it */}
            {[false, true].map((thin) => (
              <G key={String(thin)} id={thin ? "three-through" : "three-behind"}>
                {behind.filter((b) => !!b.thin === thin).map((b, i) => (
                  <G key={i}>
                    {b.kind === "ds" && !b.off && (storeys.get(b.id) ?? 1) > 1 ? <Path d={stripes(b.a, b.b, thin ? dt.runW : dt.behindW)} stroke={dimmed(b.id, line(b.id))} strokeWidth={thin ? dt.dsStripeW : dt.edgeW} fill="none" {...(thin ? {} : { strokeDasharray: BEHIND_DASH })} /> : null}
                    <Path id={`behind-${b.kind}:${b.id}`} d={`M${b.a[0].toFixed(1)} ${b.a[1].toFixed(1)}L${b.b[0].toFixed(1)} ${b.b[1].toFixed(1)}`} stroke={dimmed(b.id, b.off ? part.remove : b.kind === "elbow" || b.kind === "outlet" ? part.fitting : b.kind === "ds" ? part.ds : line(b.id))} strokeWidth={!thin ? dt.behindW : b.kind === "ds" ? dt.runW : dt.runWSel} fill="none" {...(!thin ? { strokeDasharray: BEHIND_DASH } : b.off ? { strokeDasharray: REMOVE_DASH } : {})} />
                  </G>
                ))}
              </G>
            ))}
            {signs.map((s) => <SvgText key={s.id} id={`three-sign-${s.id}`} x={s.x} y={s.y + LABEL_FONT * 0.35} fontSize={LABEL_FONT} fontFamily={font.families.semibold} fill={dimmed(s.own, s.id.startsWith("off:") ? part.remove : line(s.own))} textAnchor="middle">{s.text}</SvgText>)}
            {at ? (
              <G id="three-word">
                <Rect x={at.x - at.w / 2} y={at.y - at.h / 2} width={at.w} height={at.h} rx={radius.canvasLabel} fill={c.ov} />
                <SvgText x={at.x} y={at.y + LABEL_FONT * 0.35} fontSize={LABEL_FONT} fontFamily={font.families.semibold} fill={c.ink} textAnchor="middle">{word}</SvgText>
              </G>
            ) : null}
          </Svg>
        </View>
      </GestureDetector>
    </View>
  );
}
