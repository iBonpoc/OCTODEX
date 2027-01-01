/**
 * The photo's ruler on the canvas (#3557, canvas/planSide.ts): a thin straight line under the gutters, its ends square (founder 25.12: «тоньше…
 * без радиуса»), a tick across each — as the scale bar of a map —, an edge of the canvas's ground round it: seen over any roof.
 * While its points are being put it is drawn by draw/RulerAim.tsx. `red` — the length is asked, a sight stands on each end (draw/RulerEnds.tsx): the line between them
 * is the sights' own red, no ticks: it would run into a map's scale bar in white (founder 26.12). Its length — a label of the scene (`SceneOpts.ruler`).
 */
import { memo } from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { drawing } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { AimLine } from "./SightMark";

export const RulerLine = memo(function RulerLine({ a, b, red, w, h, pad = 0 }: { /** its ends on the layer, px */ a: [number, number]; b: [number, number]; red?: boolean; w: number; h: number; pad?: number }) {
  const { c } = useTheme();
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const n = [(-(b[1] - a[1]) / L) * drawing.runW, ((b[0] - a[0]) / L) * drawing.runW];
  const d = `M${a[0]} ${a[1]}L${b[0]} ${b[1]}` + [a, b].map((p) => `M${p[0] - n[0]!} ${p[1] - n[1]!}L${p[0] + n[0]!} ${p[1] + n[1]!}`).join("");
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: w, height: h }}>
      <Svg testID="draw-ruler" pointerEvents="none" width={w + 2 * pad} height={h + 2 * pad} viewBox={`${-pad} ${-pad} ${w + 2 * pad} ${h + 2 * pad}`} style={{ position: "absolute", left: -pad, top: -pad }}>
        {red ? <AimLine a={a} b={b} /> : (
          <>
            <Path d={d} stroke={c.bg} strokeWidth={drawing.rulerW + 2 * drawing.edgeW} fill="none" />
            <Path d={d} stroke={c.drawing.node} strokeWidth={drawing.rulerW} fill="none" />
          </>
        )}
      </Svg>
    </View>
  );
});
