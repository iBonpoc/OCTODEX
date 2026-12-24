/**
 * The drawing in volume (the 3D trial, the founder 24.12: «Чертёж сделай пробную копию с 3д»): the same gutters and downspouts, seen from any side.
 * One finger turns it — the side facing us goes with the finger; two — zoom and move; a mouse — drag and the wheel. Only a look: nothing here
 * changes the drawing. Faces are drawn far to near (view3.ts), by the SVG the canvas already uses — no new library.
 */
import { useMemo, useRef, type ComponentRef } from "react";
import { Platform, View } from "react-native";
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures } from "react-native-gesture-handler";
import Svg, { Path } from "react-native-svg";
import { component, drawing as dt, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { useJsGestureConfig } from "../canvas/jsGestureConfig";
import { useWebCanvasMouse, type CanvasMouse } from "../canvas/webMouse";
import { WHEEL_ZOOM_RATE } from "../canvas/wheel";
import type { Drawing } from "../geometry";
import { houseOf } from "./house";
import { farToNear, lensFor, mix, moved, project, shadeOf, toEye, treeOf, turned, zoomed, type Look } from "./view3";

/** how much of the ink a face takes, from the lit side to the dark one */
const SHADE = 0.4;

export function House3D({ drawing, look, onLook, size, label }: { drawing: Drawing; look: Look; onLook: (f: (l: Look) => Look) => void; size: { w: number; h: number }; label: string }) {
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
  const both = useSimultaneousGestures(pan, pinch);
  const mouse = useMemo<CanvasMouse>(() => ({
    // the wheel zooms, as in every 3D view: there is no page to scroll
    wheel: (step, x, y) => set((l) => zoomed(l, step.kind === "zoom" ? step.s : Math.exp(step.dy * WHEEL_ZOOM_RATE), x - now.current.size.w / 2, y - now.current.size.h / 2)),
    drag: (dx, dy) => set((l) => moved(l, dx, dy)),
    dragEnd: () => {},
  }), []);
  const host = useRef<ComponentRef<typeof View>>(null);
  useWebCanvasMouse(host, mouse, size);

  const eye = toEye(look);
  const path = (pts: readonly (readonly [number, number, number])[], close: boolean) => pts.map((p, i) => { const [x, y] = project([p[0], p[1], p[2]], look, lens); return `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`; }).join("") + (close ? "Z" : "");
  return (
    <View ref={host} style={{ width: size.w, height: size.h }}>
      <GestureDetector gesture={both}>
        <View style={{ width: size.w, height: size.h }} testID="draw-3d-surface" accessible accessibilityRole="image" accessibilityLabel={label} {...(Platform.OS === "web" ? ({ dataSet: { turn: look.turn.toFixed(3), tilt: look.tilt.toFixed(3), zoom: look.zoom.toFixed(3) } } as object) : {})}>
          <Svg width={size.w} height={size.h}>
            {farToNear(tree, eye).map((p, i) => {
              if (!("id" in p)) {
                if (p.kind === "edge") return <Path key={i} d={path(p.pts, false)} stroke={c.bdField} strokeWidth={component.hairline} strokeLinecap="round" fill="none" />;
                const dark = shadeOf(p.pts, eye);
                // the ink is light in the dark theme: there it goes to the lit side
                const fill = mix(p.kind === "wall" ? c.surfSolid : c.surf3, c.ink, SHADE * (name === "dark" ? 1 - dark : dark));
                return <Path key={i} d={path(p.pts, true)} fill={fill} stroke={fill} strokeWidth={1} strokeLinejoin="round" />;
              }
              return <Path key={i} id={`three-${p.kind}:${p.id}`} d={path(p.pts, false)} stroke={c.drawing.story[Math.min(p.story, 4) - 1]} strokeWidth={dt.runW} strokeLinecap="round" fill="none" {...(p.off ? { strokeDasharray: `${dt.removeDash} ${dt.removeGap}` } : {})} />;
            })}
          </Svg>
        </View>
      </GestureDetector>
    </View>
  );
}
