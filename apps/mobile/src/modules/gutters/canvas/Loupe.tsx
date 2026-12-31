/**
 * The loupe of the photo's ruler beside the finger (#3557, founder 25.12: «я не вижу, что под пальцем и куда я ставлю точку… увеличительное стекло сбоку пальца»;
 * DS §19а): while a finger is on the photo — a circle `drawing.loupe`, what is under the finger `loupeZoom` times larger, the aim in its middle;
 * up and to the left of the finger, at the screen's edge on the other side (`aim.loupeAt`). A mouse has none: it covers nothing.
 * `LoupeView` — one place of the canvas; `Loupe` — the same, moved from the gesture by its ref: the canvas is not drawn again at every step.
 */
import { forwardRef, useImperativeHandle, useMemo, useState } from "react";
import { Image, Platform, View } from "react-native";
import Svg, { Line } from "react-native-svg";
import { drawing, radius, size as sizes } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import type { P } from "../geometry";
import { AimMark } from "./AimMark";
import { loupeAt } from "./aim";
import { SightMark } from "./SightMark";
import { labelTurnDeg, toOuter } from "./outerTurn";
import { toScreen, type View as PlanView } from "./scene";
import { calibrate, straighten, type Underlay } from "./underlay";
import { boxCorners, matrix4, photoToScreen, UNDERLAY_BOX } from "./underlayPlace";

export interface LoupeOf {
  view: PlanView | null;
  /** the canvas on the screen; `top` — what the header covers */
  size: { w: number; h: number; top?: number };
  turn: number;
  uri: string | undefined;
  underlay: Underlay | undefined;
  opacity: number;
  /** what is drawn: the walls (a colour each) and the ruler */
  lines: readonly { a: P; b: P; color: string; w: number }[];
}
const S = drawing.loupe;
const R = S / 2;

/** `at` — the point of the unturned canvas it shows, px; `by` — a gutter's point is put (#5546): the loupe's middle on the screen, with the thin sight — none: the ruler's, beside the finger */
export function LoupeView({ at, by, view, size, turn, uri, underlay, opacity, lines, testID = "draw-loupe" }: LoupeOf & { at: P; by?: readonly [number, number]; testID?: string }) {
  const { c } = useTheme();
  const h = useMemo(() => underlay && straighten(boxCorners(underlay.corners), underlay.paper, underlay.landscape)?.h, [underlay]);
  const scale = (underlay?.scale && calibrate(underlay.scale.a, underlay.scale.b, underlay.scale.lengthIn)) || 0;
  if (!view || !uri || !h || !(scale > 0)) return null;
  const z = drawing.loupeZoom;
  const v: PlanView = { k: view.k * z, ox: (view.ox - at[0]) * z + R, oy: (view.oy - at[1]) * z + R };
  const m = matrix4(photoToScreen(h, scale, underlay?.at ?? [0, 0], v));
  const o = toOuter(turn, size.w / 2, size.h / 2, at[0], at[1]);
  const [x, y] = by ?? loupeAt([o.x, o.y], size, sizes.hitMin, drawing.loupeGap, R);
  return (
    <View testID={testID} pointerEvents="none" style={{ position: "absolute", left: x - R, top: y - R, width: S, height: S, borderRadius: radius.chip, overflow: "hidden", backgroundColor: c.bg, borderWidth: drawing.edgeW, borderColor: c.bg }}>
      <View style={{ position: "absolute", left: -drawing.edgeW, top: -drawing.edgeW, width: S, height: S, transform: [{ rotate: `${-labelTurnDeg(turn)}deg` }] }}>
        <View style={{ position: "absolute", left: 0, top: 0, width: UNDERLAY_BOX, height: UNDERLAY_BOX, opacity, transformOrigin: "0px 0px", transform: [Platform.OS === "web" ? { matrix3d: m } : { matrix: m }] } as never}>
          <Image source={{ uri }} style={{ width: UNDERLAY_BOX, height: UNDERLAY_BOX }} resizeMode="stretch" accessibilityIgnoresInvertColors />
        </View>
        <Svg width={S} height={S} style={{ position: "absolute", left: 0, top: 0 }}>
          {lines.flatMap((l, i) => {
            const p = toScreen(v, l.a), q = toScreen(v, l.b);
            return [[c.bg, l.w + 2 * drawing.edgeW], [l.color, l.w]].map(([stroke, w], n) => <Line key={`${i}.${n}`} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} stroke={stroke as string} strokeWidth={w as number} />);
          })}
        </Svg>
        {by ? null : <AimMark x={R} y={R} />}
      </View>
      {by ? <SightMark x={R - drawing.edgeW} y={R - drawing.edgeW} /> : null}
      {/* the glass's own rim, over what is under it */}
      <View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, borderRadius: radius.chip, borderWidth: drawing.edgeW, borderColor: c.drawing.node }} />
    </View>
  );
}

export interface LoupeRef { show: (at: P | null) => void }
export const Loupe = forwardRef<LoupeRef, LoupeOf>(function Loupe(p, ref) {
  const [at, setAt] = useState<P | null>(null);
  useImperativeHandle(ref, () => ({ show: setAt }), []);
  return at ? <LoupeView at={at} {...p} /> : null;
});
