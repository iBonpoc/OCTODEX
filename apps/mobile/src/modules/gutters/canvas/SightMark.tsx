/** the sight in the middle of the loupe at a gutter's point (founder 30.12.2026, #5523: «кружочек с крестиком и с точечкой внутри», «из тонких линий»; DS §19а): a thin ring `drawing.sight`, four
 *  ticks from `sightIn` to `sightOut` of the middle, a dot — red with a hair of a light edge; what is drawn is seen through it, right up to the dot. Level however the canvas is turned */
import Svg, { Circle, Path } from "react-native-svg";
import { component, drawing } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { aimLine } from "./aim";

const M = drawing.sightOut + drawing.sightEdge;
const TICKS = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => `M${M + x! * drawing.sightIn} ${M + y! * drawing.sightIn}L${M + x! * drawing.sightOut} ${M + y! * drawing.sightOut}`).join("");

/** the one red of what is put on a photo, with its edges (documents.md §3.4 п.8) */
const usePhotoRed = () => useTheme().c.drawing.photoAim;

export function SightMark({ x, y, testID = "draw-sight" }: { x: number; y: number; testID?: string }) {
  const { mark, edge } = usePhotoRed();
  return (
    <Svg testID={testID} pointerEvents="none" width={2 * M} height={2 * M} style={{ position: "absolute", left: x - M, top: y - M }}>
      {([[edge, drawing.sightEdge], [mark, 0]] as const).map(([color, e], i) => [
        <Circle key={`c${i}`} cx={M} cy={M} r={drawing.sight / 2} stroke={color} strokeWidth={drawing.sightW + 2 * e} fill="none" />,
        <Path key={`t${i}`} d={TICKS} stroke={color} strokeWidth={drawing.sightW + 2 * e} fill="none" />,
        <Circle key={`d${i}`} cx={M} cy={M} r={drawing.sightDot / 2 + e} fill={color} />,
      ])}
    </Svg>
  );
}

/** what is put on a photo with the sight (founder 26.12 and 30.12.2026, #3557, #5523: «полоску… чуть тоньше»): the same red, a hair of light and one of dark round it — the widest first */
const useRed = () => {
  const { mark, edge, shade } = usePhotoRed();
  return [[shade, 2 * drawing.sightEdge, component.dimOpacity], [edge, drawing.sightEdge, 1], [mark, 0, 1]] as const;
};
/** between two points of the photo's ruler, px, inside an `Svg`; `ra`, `rb` — `aimLine` */
export function AimLine({ a, b, ra, rb }: { a: readonly [number, number]; b: readonly [number, number]; ra?: number; rb?: number }) {
  const red = useRed(), d = aimLine(a, b, ra, rb);
  return d ? <>{red.map(([color, e, o], i) => <Path key={i} d={d} stroke={color} strokeOpacity={o} strokeWidth={drawing.rulerW + 2 * e} fill="none" />)}</> : null;
}
/** a point that has been put: a dot right on it, inside an `Svg` */
export const AIM_DOT = drawing.sightDot;
export function AimDot({ at, testID }: { at: readonly [number, number]; testID?: string }) {
  return <>{useRed().map(([color, e, o], i) => <Circle key={i} testID={i ? undefined : testID} cx={at[0]} cy={at[1]} r={AIM_DOT + e} fill={color} fillOpacity={o} />)}</>;
}
