/** the sight in the middle of the loupe at a gutter's point (founder 30.12.2026, #5523: «кружочек с крестиком и с точечкой внутри», «из тонких линий»; DS §19а): a thin ring `drawing.sight`, four
 *  ticks from `sightIn` to `sightOut` of the middle, a dot — red with a hair of a light edge; what is drawn is seen through it, right up to the dot. Level however the canvas is turned */
import Svg, { Circle, Path } from "react-native-svg";
import { drawing } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";

const M = drawing.sightOut + drawing.sightEdge;
const TICKS = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => `M${M + x! * drawing.sightIn} ${M + y! * drawing.sightIn}L${M + x! * drawing.sightOut} ${M + y! * drawing.sightOut}`).join("");

export function SightMark({ x, y }: { x: number; y: number }) {
  const { mark, edge } = useTheme().c.drawing.photoAim;
  return (
    <Svg testID="draw-sight" pointerEvents="none" width={2 * M} height={2 * M} style={{ position: "absolute", left: x - M, top: y - M }}>
      {([[edge, drawing.sightEdge], [mark, 0]] as const).map(([color, e], i) => [
        <Circle key={`c${i}`} cx={M} cy={M} r={drawing.sight / 2} stroke={color} strokeWidth={drawing.sightW + 2 * e} fill="none" />,
        <Path key={`t${i}`} d={TICKS} stroke={color} strokeWidth={drawing.sightW + 2 * e} fill="none" />,
        <Circle key={`d${i}`} cx={M} cy={M} r={drawing.sightDot / 2 + e} fill={color} />,
      ])}
    </Svg>
  );
}
