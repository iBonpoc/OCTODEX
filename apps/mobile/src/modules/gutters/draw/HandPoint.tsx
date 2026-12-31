/**
 * By the point in the hand (#5546, DS §19а п.4–5; pointInHand.ts): `HandLoupe` — the photo right where the point will stand, larger, and a thin line from the point to the
 * loupe; `MagnetWord` — what holds the point: the angle, or another gutter's end. No touch lands on either.
 */
import { useState } from "react";
import { View } from "react-native";
import Svg, { Line } from "react-native-svg";
import { component, drawing, drawSign, radius, size, space } from "@octo/design-tokens";
import { StatusChip } from "@/ui/controls";
import { useTheme } from "@/theme/ThemeProvider";
import { LoupeView, type LoupeOf } from "../canvas/Loupe";
import type { P } from "../geometry";
import type { FlagBox, Pt } from "./flagAt";
import { wordBy } from "./pointInHand";

export function HandLoupe({ at, on, by, of }: { /** the point on the unturned canvas, px */ at: P; /** …where the screen shows it */ on: Pt; /** the loupe's middle (`loupeBy`) */ by: Pt; of: LoupeOf }) {
  const { c } = useTheme();
  const L = Math.hypot(by[0] - on[0], by[1] - on[1]) || 1, u = [(by[0] - on[0]) / L, (by[1] - on[1]) / L] as const, r0 = size.hitMin / 2, r1 = L - drawing.loupe / 2;
  const line = { x1: on[0] + u[0] * r0, y1: on[1] + u[1] * r0, x2: on[0] + u[0] * r1, y2: on[1] + u[1] * r1 };
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}>
      {r1 > r0 ? (
        <Svg testID="draw-loupe-line" style={{ position: "absolute", left: 0, top: 0 }} width="100%" height="100%">
          <Line {...line} stroke={c.bg} strokeWidth={drawSign.flagW * 2 + drawSign.pick} />
          <Line {...line} stroke={c.ink} strokeWidth={drawSign.flagW} />
        </Svg>
      ) : null}
      <LoupeView {...of} at={at} by={by} />
    </View>
  );
}

export function MagnetWord({ from, at, word, held, free, taken }: { from: Pt; at: Pt; word: string; /** a magnet holds it: said by the colour and its icon too */ held: boolean; free: FlagBox; taken: readonly FlagBox[] }) {
  const { c } = useTheme();
  const [box, setBox] = useState({ w: 0, h: 0 });
  const q = wordBy(from, at, box, space[4], free, taken);
  return (
    <View
      pointerEvents="none"
      testID="draw-swing-chip"
      onLayout={(e) => {
        const { width: w, height: h } = e.nativeEvent.layout;
        if (w !== box.w || h !== box.h) setBox({ w, h });
      }}
      style={{ position: "absolute", opacity: box.w ? 1 : 0, left: q[0] - box.w / 2, top: q[1] - box.h / 2, borderRadius: radius.badge, backgroundColor: c.bg, borderWidth: component.hairline, borderColor: c.bd }}
    >
      <StatusChip status={held ? "ok" : "neutral"} label={word} />
    </View>
  );
}
