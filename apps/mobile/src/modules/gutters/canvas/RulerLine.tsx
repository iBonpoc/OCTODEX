/** the picture's ruler on the canvas (#3557, canvas/planSide.ts): a thin dashed line under the gutters, an edge of the canvas's ground round it — seen over any roof. Its length — a label of the scene (`SceneOpts.ruler`) */
import { memo } from "react";
import Svg, { Path } from "react-native-svg";
import { drawing } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";

export const RulerLine = memo(function RulerLine({ a, b, w, h, pad = 0 }: { /** its ends on the layer, px */ a: [number, number]; b: [number, number]; w: number; h: number; pad?: number }) {
  const { c } = useTheme();
  const line = `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const n = [(-(b[1] - a[1]) / L) * drawing.runW, ((b[0] - a[0]) / L) * drawing.runW];
  // a tick across each end, as a dimension line has
  const ends = [a, b].map((p) => `M${p[0] - n[0]!} ${p[1] - n[1]!}L${p[0] + n[0]!} ${p[1] + n[1]!}`).join("");
  const thin = drawing.runW / 2;
  return (
    <Svg testID="draw-ruler" pointerEvents="none" width={w + 2 * pad} height={h + 2 * pad} viewBox={`${-pad} ${-pad} ${w + 2 * pad} ${h + 2 * pad}`} style={{ position: "absolute", left: -pad, top: -pad }}>
      <Path d={line + ends} stroke={c.bg} strokeWidth={thin + 2 * drawing.edgeW} strokeLinecap="round" fill="none" />
      <Path d={line} stroke={c.ink} strokeWidth={thin} strokeDasharray={`${drawing.runW} ${drawing.runW}`} fill="none" />
      <Path d={ends} stroke={c.ink} strokeWidth={thin} fill="none" />
    </Svg>
  );
});
