/** a point put on the photo (#3557, founder 25.12.2026: «в центре еще точку. И кружок ярко красный очень ярко»): an aim — a ring with four ticks and a dot
 *  right on the measured point, free ground between them; very bright red with a light edge and a dark one round it — seen on any photo, a red roof too */
import Svg, { Circle, Path } from "react-native-svg";
import { drawing } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";

const R = drawing.aim / 2;
const EDGES = 2 * drawing.aimEdgeW;
/** the whole mark across, px */
export const AIM_BOX = drawing.aim + 2 * (drawing.aimTick + EDGES);
const M = AIM_BOX / 2;
const TICKS = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => `M${M + x! * (R - drawing.aimTick / 2)} ${M + y! * (R - drawing.aimTick / 2)}L${M + x! * (R + drawing.aimTick)} ${M + y! * (R + drawing.aimTick)}`).join("");

export function AimMark({ x, y, testID }: { x: number; y: number; testID?: string }) {
  const { mark, edge, shade } = useTheme().c.drawing.photoAim;
  return (
    <Svg testID={testID} pointerEvents="none" width={AIM_BOX} height={AIM_BOX} style={{ position: "absolute", left: x - M, top: y - M }}>
      {([[shade, EDGES], [edge, drawing.aimEdgeW], [mark, 0]] as const).map(([color, e], i) => [
        <Circle key={`c${i}`} cx={M} cy={M} r={R} stroke={color} strokeWidth={drawing.aimW + 2 * e} fill="none" />,
        <Path key={`t${i}`} d={TICKS} stroke={color} strokeWidth={drawing.aimW + 2 * e} fill="none" />,
        <Circle key={`d${i}`} cx={M} cy={M} r={drawing.aimDot / 2 + e} fill={color} />,
      ])}
    </Svg>
  );
}
