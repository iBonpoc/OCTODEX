/**
 * The drawing in volume (the 3D trial, the founder 24.12: «Чертёж сделай пробную копию с 3д»): the same gutters and downspouts, seen from any side.
 * One finger turns it — the side facing us goes with the finger; two — zoom and move; a mouse — drag and the wheel. Only a look: nothing here
 * changes the drawing. Faces are drawn far to near (view3.ts), by the SVG the canvas already uses — no new library.
 */
import { useMemo, useRef, type ComponentRef } from "react";
import { Platform, View } from "react-native";
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from "react-native-gesture-handler";
import Svg, { G, Path, Rect, Text as SvgText } from "react-native-svg";
import { drawing as dt, font, radius, size as sizes, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { useJsGestureConfig } from "../canvas/jsGestureConfig";
import { useWebCanvasMouse, type CanvasMouse } from "../canvas/webMouse";
import { WHEEL_ZOOM_RATE } from "../canvas/wheel";
import { LABEL_FONT } from "../canvas/SvgPainter";
import { textWidth } from "../canvas/labels";
import type { Drawing } from "../geometry";
import { houseOf } from "./house";
import { faceColor, farToNear, lensFor, moved, pickAt, project, shadeOf, toEye, treeOf, turned, zoomed, type Look, type Picked } from "./view3";

export function House3D({ drawing, look, onLook, size, label, picked, onPick, textOf }: { drawing: Drawing; look: Look; onLook: (f: (l: Look) => Look) => void; size: { w: number; h: number }; label: string; picked: Picked | null; onPick: (p: Picked | null) => void; /** «D3 · 10′», a gutter — «40′» */ textOf: (p: Picked) => string }) {
  const { c, name } = useTheme();
  const house = useMemo(() => houseOf(drawing), [drawing]);
  const tree = useMemo(() => treeOf(house.parts), [house]);
  const lens = useMemo(() => lensFor(house.parts, size.w, size.h, space[6]), [house, size.w, size.h]);
  const now = useRef({ onLook, size });
  now.current = { onLook, size };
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
  hit.current = (x, y) => onPick(pickAt(order, look, lens, x, y, sizes.hitMin / 2));
  const mark = picked ? house.parts.find((p) => "id" in p && p.kind === picked.kind && p.id === picked.id) : undefined;
  const word = picked && mark ? textOf(picked) : "";
  const at = mark && word ? (() => {
    const [a, b] = mark.pts.map((p) => project(p, look, lens)) as [[number, number], [number, number]];
    const w = textWidth(word, LABEL_FONT, space[2]), h = LABEL_FONT + space[2];
    // beside a pipe, over a gutter; never off the picture
    const x = (a[0] + b[0]) / 2 + (picked!.kind === "ds" ? w / 2 + dt.labelGap * 2 : 0), y = (a[1] + b[1]) / 2 - (picked!.kind === "ds" ? 0 : h / 2 + dt.labelGap * 2);
    const keep = (v: number, half: number, all: number) => Math.min(all - half, Math.max(half, v));
    return { x: keep(x, w / 2, size.w), y: keep(y, h / 2, size.h), w, h };
  })() : null;
  const path = (pts: readonly (readonly [number, number, number])[], close: boolean) => pts.map((p, i) => { const [x, y] = project([p[0], p[1], p[2]], look, lens); return `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`; }).join("") + (close ? "Z" : "");
  return (
    <View ref={host} style={{ width: size.w, height: size.h }}>
      <GestureDetector gesture={both}>
        <View style={{ width: size.w, height: size.h }} testID="draw-3d-surface" accessible accessibilityRole="image" accessibilityLabel={word ? `${label}. ${word}` : label} {...(Platform.OS === "web" ? ({ dataSet: { turn: look.turn.toFixed(3), tilt: look.tilt.toFixed(3), zoom: look.zoom.toFixed(3), picked: picked ? `${picked.kind}:${picked.id}` : "" } } as object) : {})}>
          <Svg width={size.w} height={size.h}>
            {order.map((p, i) => {
              if (!("id" in p)) {
                if (p.kind === "edge") return <Path key={i} d={path(p.pts, false)} stroke={c.mut} strokeWidth={dt.edgeW} strokeLinecap="round" fill="none" />;
                const fill = faceColor(name, p.kind, c.bg, c.ink, shadeOf(p.pts, eye));
                return <Path key={i} d={path(p.pts, true)} fill={fill} stroke={fill} strokeWidth={1} strokeLinejoin="round" />;
              }
              const on = picked?.kind === p.kind && picked.id === p.id;
              const line = <Path key={i} id={`three-${p.kind}:${p.id}`} d={path(p.pts, false)} stroke={c.drawing.story[Math.min(p.story, 4) - 1]} strokeWidth={on ? dt.runWSel : dt.runW} strokeLinecap="round" fill="none" {...(p.off ? { strokeDasharray: `${dt.removeDash} ${dt.removeGap}` } : {})} />;
              // picked: the ring of the canvas's picked line; no round ends — a line cut for the order would show them in its middle
              return on ? <G key={i}><Path d={path(p.pts, false)} stroke={c.drawing.node} strokeWidth={dt.runWSel + dt.labelGap} fill="none" />{line}</G> : line;
            })}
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
