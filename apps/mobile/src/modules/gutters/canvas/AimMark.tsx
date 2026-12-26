/** a point put on the photo (#3557, founder 25.12.2026: «в центре еще точку. И кружок ярко красный очень ярко»): an aim — a ring with four ticks and a dot
 *  right on the measured point, free ground between them; very bright red with a light edge and a dark one round it — seen on any photo, a red roof too. `AimLine` — the line between two
 *  aims, the same red with the same edges (founder 26.12.2026: «красную линию какую-то между… прицелами»), from ring to ring: the points stay open */
import Svg, { Circle, Path } from "react-native-svg";
import { drawing } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { aimLine } from "./aim";

const R = drawing.aim / 2;
const EDGES = 2 * drawing.aimEdgeW;
/** the whole mark across, px */
export const AIM_BOX = drawing.aim + 2 * (drawing.aimTick + EDGES);
const M = AIM_BOX / 2;
const TICKS = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => `M${M + x! * (R - drawing.aimTick / 2)} ${M + y! * (R - drawing.aimTick / 2)}L${M + x! * (R + drawing.aimTick)} ${M + y! * (R + drawing.aimTick)}`).join("");

/** the red and its two edges, the widest first: a colour and how much wider than the red it is on each side */
function useRed() {
  const { mark, edge, shade } = useTheme().c.drawing.photoAim;
  return [[shade, EDGES], [edge, drawing.aimEdgeW], [mark, 0]] as const;
}

export function AimMark({ x, y, testID }: { x: number; y: number; testID?: string }) {
  const red = useRed();
  return (
    <Svg testID={testID} pointerEvents="none" width={AIM_BOX} height={AIM_BOX} style={{ position: "absolute", left: x - M, top: y - M }}>
      {red.map(([color, e], i) => [
        <Circle key={`c${i}`} cx={M} cy={M} r={R} stroke={color} strokeWidth={drawing.aimW + 2 * e} fill="none" />,
        <Path key={`t${i}`} d={TICKS} stroke={color} strokeWidth={drawing.aimW + 2 * e} fill="none" />,
        <Circle key={`d${i}`} cx={M} cy={M} r={drawing.aimDot / 2 + e} fill={color} />,
      ])}
    </Svg>
  );
}

/** between the aims at `a` and `b`, px, inside an `Svg` of the canvas; the rings touch — none */
export function AimLine({ a, b }: { a: readonly [number, number]; b: readonly [number, number] }) {
  const red = useRed();
  const d = aimLine(a, b);
  return d ? <>{red.map(([color, e], i) => <Path key={i} d={d} stroke={color} strokeWidth={drawing.rulerW + 2 * e} fill="none" />)}</> : null;
}
