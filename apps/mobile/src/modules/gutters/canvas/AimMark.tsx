/** a point put on the photo (#3557, founder's sample 25.12): an aim — a ring with four ticks, the middle free, the edge of the canvas's ground round every line: seen on any photo */
import Svg, { Circle, Path } from "react-native-svg";
import { drawing } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";

const R = drawing.aim / 2;
/** the whole mark across, px */
export const AIM_BOX = drawing.aim + 2 * (drawing.aimTick + drawing.edgeW);
const M = AIM_BOX / 2;
const TICKS = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => `M${M + x! * (R - drawing.aimTick / 2)} ${M + y! * (R - drawing.aimTick / 2)}L${M + x! * (R + drawing.aimTick)} ${M + y! * (R + drawing.aimTick)}`).join("");

export function AimMark({ x, y, testID }: { x: number; y: number; testID?: string }) {
  const { c } = useTheme();
  return (
    <Svg testID={testID} pointerEvents="none" width={AIM_BOX} height={AIM_BOX} style={{ position: "absolute", left: x - M, top: y - M }}>
      {([[c.bg, drawing.rulerW + 2 * drawing.edgeW], [c.drawing.node, drawing.rulerW]] as const).map(([stroke, w], i) => [
        <Circle key={`c${i}`} cx={M} cy={M} r={R} stroke={stroke} strokeWidth={w} fill="none" />,
        <Path key={`t${i}`} d={TICKS} stroke={stroke} strokeWidth={w} fill="none" />,
      ])}
    </Svg>
  );
}
