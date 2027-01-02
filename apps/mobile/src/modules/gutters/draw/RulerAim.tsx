/**
 * The photo's ruler by the aim (#5523, вопрос 50, founder 30.12.2026: «точка у меня стоит всегда на месте… а я двигаю картинку и ставлю точки»; DS gutters.md §19а): the thin sight
 * stands still, the photo is moved under it. Over the canvas, in the screen's own frame: the point already put, the red line from it to the sight — or the two ends of a scale bar
 * the program found, while the person looks at them (no sight: nothing is put). No touch lands on it.
 */
import { useEffect, useMemo, useRef } from "react";
import { View } from "react-native";
import Svg from "react-native-svg";
import { drawing as dt } from "@octo/design-tokens";
import type { Live } from "../canvas/CanvasView";
import { AIM_DOT, AimDot, AimLine, SightMark } from "../canvas/SightMark";
import type { P } from "../geometry";
import { underAim, useLiveView, type Aimed } from "./AimLayer";

export function RulerAim({ live, size, at, from, ends, onAim }: { live: Live; size: { w: number; h: number }; at: [number, number]; /** the point that stands while the other is put */ from: P | null; /** both stand */ ends?: { a: P; b: P } | null; onAim: (x: Aimed & { p: P }) => void }) {
  const v = useLiveView(live);
  const [ax, ay] = at, { w, h } = size;
  const u = useMemo(() => underAim(v, { w, h }, [ax, ay]), [v, w, h, ax, ay]);
  const told = useRef(onAim);
  told.current = onAim;
  useEffect(() => { if (u) told.current({ aim: null, px: u.px, on: u.on, p: u.p }); }, [u]);
  const a = u && ends ? u.on(ends.a) : u && from ? u.on(from) : null, b = u && ends ? u.on(ends.b) : null;
  return (
    <View testID="draw-ruler-aim" pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: w, height: h }}>
      <Svg width={w} height={h} style={{ position: "absolute", left: 0, top: 0 }}>
        {a ? <AimLine a={a} b={b ?? at} ra={AIM_DOT} rb={b ? AIM_DOT : dt.sight / 2} /> : null}
        {a ? <AimDot testID="draw-aim-a" at={a} /> : null}
        {b ? <AimDot testID="draw-aim-b" at={b} /> : null}
      </Svg>
      {ends ? null : <SightMark x={ax} y={ay} />}
    </View>
  );
}
