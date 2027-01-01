import { View } from "react-native";
import { component, radius, size, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { Icon, T } from "./primitives";

/**
 * A dashed frame laid over a row that is left out of what the client sees (DS §8.3: a hidden estimate line; founder 23.11 — audit
 * MAP §12 п.6: «пунктирная рамка вокруг всей позиции + глаз перечёркнут + „Скрыто от клиента“, текст бледнее»; #5146 А12, founder 23.12
 * variant «Б»: a light frame and a mark — the grey one was hard to see). Not a status colour:
 * `ink` dashes, `selectedBorder` wide, on the card's own corners `radius.inner` (#5571: each line is a card, the frame is its edge — not a second one inside it).
 * It never takes a press. Always with the row's own word «Скрыто от клиента» and the crossed eye — the frame alone says
 * nothing to a screen reader.
 */
export function DashedFrame({ testID }: { testID?: string }) {
  const { c } = useTheme();
  return (
    <View
      testID={testID}
      pointerEvents="none"
      style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, borderRadius: radius.inner, borderWidth: component.selectedBorder, borderStyle: "dashed", borderColor: c.ink }}
    />
  );
}

/** the open line's frame (DS §8.3, #5571 — the founder's prototype): `focus` (yellow; on the light ground the dark yellow, ≥ 3:1), `hairline` wide, on the card's own corners — the one line being edited;
 *  over the row, so nothing moves when it opens. It never takes a press; the screen reader has `expanded` */
export function OpenFrame({ testID }: { testID?: string }) {
  const { c } = useTheme();
  return <View testID={testID} pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, borderRadius: radius.inner, borderWidth: component.hairline, borderColor: c.focus }} />;
}

/** the mark of a hidden line: the crossed eye and «Скрыто от клиента» on their own ground (#5146 А12, DS §8.3) */
export function HiddenMark({ label, testID, wrap }: { label: string; testID?: string; /** a narrow row with a sum beside it: the words go on under themselves, never over the sum */ wrap?: boolean }) {
  const { c } = useTheme();
  return (
    <View testID={testID} style={{ flexDirection: "row", alignItems: "center", alignSelf: "flex-start", ...(wrap ? { maxWidth: "100%" as const } : {}), gap: space[1], paddingHorizontal: space[2], paddingVertical: space[1], borderRadius: radius.filter, backgroundColor: c.surf3 }}>
      <View style={{ flexShrink: 0 }}>
        <Icon name="eyeOff" s={size.iconSm} color={c.ink} />
      </View>
      <View style={{ flexShrink: wrap ? 1 : 0 }}>
        <T v="caption">{label}</T>
      </View>
    </View>
  );
}
