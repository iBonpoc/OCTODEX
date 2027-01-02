/**
 * The loupe of the photo's ruler beside the finger (#3557, founder 25.12: «я не вижу, что под пальцем и куда я ставлю точку… увеличительное стекло сбоку пальца»;
 * DS §19а): while a finger is on the photo — a circle `drawing.loupe`, what is under the finger `loupeZoom` times larger, the thin sight in its middle;
 * up and to the left of the finger, at the screen's edge on the other side (`aim.loupeAt`). A mouse has none: it covers nothing.
 */
import { useMemo } from "react";
import { Image, Platform, View } from "react-native";
import Svg, { Line } from "react-native-svg";
import { drawing, radius, size as sizes } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import type { P } from "../geometry";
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

/** the photo with what is drawn over it, in a box `w` × `h` of its own view `v`, turned as the canvas is; nothing — the photo is not here */
function Spot({ v, w, h, turn, uri, underlay, opacity, lines }: Pick<LoupeOf, "turn" | "uri" | "underlay" | "opacity" | "lines"> & { v: PlanView; w: number; h: number }) {
  const { c } = useTheme();
  const H = useMemo(() => underlay && straighten(boxCorners(underlay.corners), underlay.paper, underlay.landscape)?.h, [underlay]);
  const scale = (underlay?.scale && calibrate(underlay.scale.a, underlay.scale.b, underlay.scale.lengthIn)) || 0;
  if (!uri || !H || !(scale > 0)) return null;
  const m = matrix4(photoToScreen(H, scale, underlay?.at ?? [0, 0], v));
  return (
    <View style={{ width: w, height: h, transform: [{ rotate: `${-labelTurnDeg(turn)}deg` }] }}>
      <View style={{ position: "absolute", left: 0, top: 0, width: UNDERLAY_BOX, height: UNDERLAY_BOX, opacity, transformOrigin: "0px 0px", transform: [Platform.OS === "web" ? { matrix3d: m } : { matrix: m }] } as never}>
        <Image source={{ uri }} style={{ width: UNDERLAY_BOX, height: UNDERLAY_BOX }} resizeMode="stretch" accessibilityIgnoresInvertColors />
      </View>
      <Svg width={w} height={h} style={{ position: "absolute", left: 0, top: 0 }}>
        {lines.flatMap((l, i) => {
          const p = toScreen(v, l.a), q = toScreen(v, l.b);
          return [[c.bg, l.w + 2 * drawing.edgeW], [l.color, l.w]].map(([stroke, sw], n) => <Line key={`${i}.${n}`} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} stroke={stroke as string} strokeWidth={sw as number} />);
        })}
      </Svg>
    </View>
  );
}

/** a place of the photo `at`, `k` px to an inch, in the middle of a box, the thin sight right on it: an end of a scale bar to be looked at (#5523, вопрос 50) */
export function PhotoSpot({ at, k, w, h, ...of }: LoupeOf & { at: P; k: number; w: number; h: number }) {
  return (
    <View pointerEvents="none" style={{ width: w, height: h }}>
      <Spot {...of} w={w} h={h} v={{ k, ox: w / 2 - at[0] * k, oy: h / 2 + at[1] * k }} />
      <SightMark testID="plan-ruler-sight" x={w / 2} y={h / 2} />
    </View>
  );
}

/** `at` — the point of the unturned canvas it shows, px; `by` — a gutter's point is put (#5546): the loupe's middle on the screen; none: the ruler's end, beside the finger */
export function LoupeView({ at, by, view, size, turn, testID = "draw-loupe", ...of }: LoupeOf & { at: P; by?: readonly [number, number]; testID?: string }) {
  const { c } = useTheme();
  if (!view || !of.uri) return null;
  const z = drawing.loupeZoom;
  const o = toOuter(turn, size.w / 2, size.h / 2, at[0], at[1]);
  const [x, y] = by ?? loupeAt([o.x, o.y], size, sizes.hitMin, drawing.loupeGap, R);
  return (
    <View testID={testID} pointerEvents="none" style={{ position: "absolute", left: x - R, top: y - R, width: S, height: S, borderRadius: radius.chip, overflow: "hidden", backgroundColor: c.bg, borderWidth: drawing.edgeW, borderColor: c.bg }}>
      <View style={{ position: "absolute", left: -drawing.edgeW, top: -drawing.edgeW }}>
        <Spot {...of} turn={turn} w={S} h={S} v={{ k: view.k * z, ox: (view.ox - at[0]) * z + R, oy: (view.oy - at[1]) * z + R }} />
      </View>
      <SightMark x={R - drawing.edgeW} y={R - drawing.edgeW} />
      {/* the glass's own rim, over what is under it */}
      <View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, borderRadius: radius.chip, borderWidth: drawing.edgeW, borderColor: c.drawing.node }} />
    </View>
  );
}
