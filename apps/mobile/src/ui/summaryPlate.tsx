/**
 * #4750 (founder 19.12, «всё в дизайн-систему»; DS §8.1 / §19а): the summary plate of the canvas — ONE floating row over the drawing:
 * what is drawn (`PlateStat`s: an icon and a bold figure) and, when the drawing has checks, «Проверить N» in the same row.
 * Ground `ov` with the hairline `bd`, radius `button` (a pressable one — one shape, #4694); the two presses have no divider between them. Rule 2: the colour is the
 * status' only — the alert is `status.warn.text` with the icon and the word.
 */
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { component, radius, size as sizes, space } from "@octo/design-tokens";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { Icon, Press, T, type IconKey } from "@/ui/primitives";

/** an icon and its figure — «86′», «3 · 30′» */
export function PlateStat({ icon, text }: { icon: IconKey; text: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space[1] }}>
      <Icon name={icon} s={sizes.iconSm} color={c.ink} />
      <T v="caption" w="semibold">{text}</T>
    </View>
  );
}

/** the quiet dot between two stats */
export function PlateSep() {
  return <T v="caption" tone="mut">·</T>;
}

export function SummaryPlate({
  children,
  onPress,
  label,
  disabled,
  testID,
  then,
  alert,
}: {
  /** the stats: `PlateStat`s with `PlateSep`s, or one line of words */
  children?: ReactNode;
  /** the press on the stats (the measurement's «Просмотр»); none — a plain readout */
  onPress?: () => void;
  /** read aloud instead of the figures */
  label: string;
  disabled?: boolean;
  testID?: string;
  /** #4819: a second zone of its own right after the figures (the «＋ downspout» cell while there is none: a tap puts the tool on, the figures still open
   *  the review) — its own press, its own words for the reader */
  then?: { children: ReactNode; onPress: () => void; label: string; testID?: string };
  /** «Проверить N»: the warn icon and the word, the same size as the figures; none — no segment */
  alert?: { text: string; label?: string; onPress: () => void; testID?: string };
}) {
  const { c } = useTheme();
  const [tip, setTip] = useState(false);
  // the height of a button on this width: 40 on a phone, 36 on a tablet / a computer (DS §7.1, rule 3)
  const { wide } = useDevice();
  const h = wide ? component.button.md : component.button.phone;
  return (
    <View
      testID={testID ? `${testID}-box` : undefined}
      style={{ flexDirection: "row", alignItems: "center", alignSelf: "flex-start", flexShrink: 1, minHeight: h, borderRadius: radius.button, backgroundColor: c.ov, borderWidth: component.hairline, borderColor: c.bd }}
    >
      {children ? (
      <Press
        testID={testID}
        onPress={onPress}
        disabled={disabled || !onPress}
        undimmed={!onPress}
        visibleHeight={h}
        accessibilityRole={onPress ? "button" : "text"}
        accessibilityLabel={label}
        containerStyle={{ flexShrink: 1 }}
        style={{ minHeight: h, flexDirection: "row", alignItems: "center", gap: space[2], paddingHorizontal: space[3] }}
      >
        {children}
        {onPress ? <Icon name="chevronRight" s={sizes.iconSm} color={c.mut} /> : null}
      </Press>
      ) : null}
      {then ? (
        <Press
          testID={then.testID}
          onPress={then.onPress}
          visibleHeight={h}
          accessibilityRole="button"
          accessibilityLabel={then.label}
          // the tooltip (a mouse hovers it, a finger holds it): the zone's words over the cell, as a tool's cell of the toolbar
          onHoverIn={() => setTip(true)}
          onHoverOut={() => setTip(false)}
          onLongPress={() => setTip(true)}
          onPressOut={() => setTip(false)}
          style={{ minHeight: h, flexDirection: "row", alignItems: "center", gap: space[1], paddingHorizontal: space[2] }}
        >
          {then.children}
          {tip ? (
            <View
              testID={then.testID ? `${then.testID}-tip` : undefined}
              pointerEvents="none"
              style={{ position: "absolute", bottom: h + space[1], alignSelf: "center", paddingVertical: space[1], paddingHorizontal: space[2], borderRadius: radius.tip, backgroundColor: c.ov, borderWidth: component.hairline, borderColor: c.bd }}
            >
              <T v="caption" w="semibold" numberOfLines={1}>{then.label}</T>
            </View>
          ) : null}
        </Press>
      ) : null}
      {alert ? (
        <Press
          testID={alert.testID}
          onPress={alert.onPress}
          visibleHeight={h}
          accessibilityRole="button"
          accessibilityLabel={alert.label ?? alert.text}
          style={{ minHeight: h, flexDirection: "row", alignItems: "center", gap: space[1], paddingRight: space[3], paddingLeft: children ? space[1] : space[3] }}
        >
          <Icon name="warn" s={sizes.iconSm} color={c.status.warn.text} />
          <T v="caption" w="semibold" tone="warn">{alert.text}</T>
        </Press>
      ) : null}
    </View>
  );
}
