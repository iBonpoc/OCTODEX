/**
 * The flag of a downspout or an outlet in the hand (#5546, DS §19а п.4): its name and how far it is from both ends of its gutter, on a thin stick from its mark, past
 * the finger. Where it stands — `flagAt.ts`. It is seen from the moment the thing is picked up till the finger lets go; no touch lands on it.
 */
import { useState } from "react";
import { View } from "react-native";
import Svg, { Line } from "react-native-svg";
import { component, drawSign, radius, space } from "@octo/design-tokens";
import { T } from "@/ui/primitives";
import { useTheme } from "@/theme/ThemeProvider";
import { flagAt, type FlagBox, type Pt } from "./flagAt";

export function DsFlag({ at, free, not, name, far }: { /** the mark on the screen */ at: Pt; free: FlagBox; not?: FlagBox | null; /** «D1» — and its new gutter, once it went over a corner */ name: string; /** «← 14′», «22′ →» */ far: readonly [string, string] }) {
  const { c } = useTheme();
  const [box, setBox] = useState({ w: 0, h: 0 });
  const p = flagAt(at, box, free, drawSign.flagPole, drawSign.flagSide, (drawSign.ds[1] + drawSign.ring) / 2, not);
  const ends = { x1: p.from[0], y1: p.from[1], x2: p.to[0], y2: p.to[1] };
  return (
    <View pointerEvents="none" testID="draw-ds-flag" style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, opacity: box.w ? 1 : 0 }}>
      {/* (the flag is not see-through: what it stands over would mix with its figures) a light and a dark line: the stick is seen over any photo, by day and by night */}
      <Svg style={{ position: "absolute", left: 0, top: 0 }} width="100%" height="100%">
        <Line {...ends} stroke={c.bg} strokeWidth={drawSign.flagW * 2 + drawSign.pick} strokeLinecap="round" />
        <Line {...ends} stroke={c.ink} strokeWidth={drawSign.flagW} strokeLinecap="round" />
      </Svg>
      <View
        testID={`draw-ds-flag-${p.way}`}
        onLayout={(e) => {
          const { width: w, height: h } = e.nativeEvent.layout;
          if (w !== box.w || h !== box.h) setBox({ w, h });
        }}
        style={{ position: "absolute", left: p.left, top: p.top, paddingVertical: space[1], paddingHorizontal: space[2], borderRadius: radius.badge, backgroundColor: c.bg, borderWidth: component.hairline, borderColor: c.bd }}
      >
        <T v="caption" tone="mut" w="semibold">{name}</T>
        <View style={{ flexDirection: "row", gap: space[3] }}>
          {far.map((s, i) => <T key={i} v="body" w="semibold">{s}</T>)}
        </View>
      </View>
    </View>
  );
}
