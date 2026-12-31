/**
 * #4750 (founder 19.12, «всё в дизайн-систему»; DS §8.1 / §19а): the summary plate of the canvas — ONE floating row over the drawing:
 * what is drawn (`PlateStat`s: an icon and a bold figure) and, when the drawing has checks, «Проверить N» in the same row.
 * Ground `ov` with the hairline `bd`, radius `button` (a pressable one — one shape, #4694); the two presses have no divider between them. Rule 2: the colour is the
 * status' only — the alert is `status.warn.text` with the icon and the word.
 */
import { useState, type ReactNode } from "react";
import { Platform, View } from "react-native";
import { component, drawing, font, radius, size as sizes, space } from "@octo/design-tokens";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { Icon, Press, T, type IconKey } from "@/ui/primitives";
import { linesOf } from "@/ui/toolbarFold";

/** an icon and its figure — «86′», «3 · 30′». `color` — a drawing's part (`drawing.part`): the plate is then the drawing's legend, the icon and the word in
 *  the colour of what they name (#5149) */
export function PlateStat({ icon, text, color }: { /** none — a piece of the drawing's line in `color` (the storeys, #5149) */ icon?: IconKey; text: string; color?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space[1] }}>
      {icon ? <Icon name={icon} s={sizes.iconSm} color={color ?? c.ink} /> : <View style={{ width: sizes.iconSm, height: drawing.runW, backgroundColor: color ?? c.ink }} />}
      <T v="caption" w="semibold" {...(color ? { style: { color } } : {})}>{text}</T>
    </View>
  );
}

export function SummaryPlate({
  children,
  onPress,
  label,
  disabled,
  testID,
  then,
  alert,
  say,
  sayShort,
  stretch,
}: {
  /** the stats: `PlateStat`s, or one line of words */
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
  /** #5559: words in place of the figures for a while (what a row of the toolbar chooses): the plate keeps its size, its presses wait; no figures — the words alone */
  say?: string;
  /** said instead when `say` does not stand in two lines of a narrow plate; none — the words take the plate for the while they are shown, never cut */
  sayShort?: string;
  /** as wide as what it stands in (the toolbar under it, on a wide screen): one pair of edges, «Проверить N» at the right one */
  stretch?: boolean;
}) {
  const { c } = useTheme();
  // the height of a button on this width: 40 on a phone, 36 on a tablet / a computer (DS §7.1, rule 3)
  const { wide } = useDevice();
  const h = wide ? component.button.md : component.button.phone;
  const [w, setW] = useState(0);
  const has = !!children || !!alert;
  const fits = (words: string) => w === 0 || linesOf(words, w - 2 * (space[3] + component.hairline), font.size.caption) <= 2;
  const words = say && has && !fits(say) && sayShort ? sayShort : say;
  /** the figures are in the plate (it keeps their size) */
  const filled = has && !(words && !fits(words));
  const hidden = words && filled ? { opacity: 0 } : null;
  const off = words && filled ? ({ pointerEvents: "none", accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants", "aria-hidden": true, ...(Platform.OS === "web" ? { inert: true } : {}) } as object) : undefined;
  return (
    <View
      testID={testID ? `${testID}-box` : undefined}
      onLayout={(e) => { const x = e.nativeEvent.layout.width; if (filled) setW(x); }}
      style={{ flexDirection: "row", alignItems: "center", alignSelf: stretch ? "stretch" : "flex-start", flexShrink: 1, maxWidth: "100%", minHeight: h, ...({ userSelect: "none" } as object), borderRadius: radius.button, backgroundColor: c.ov, borderWidth: component.hairline, borderColor: c.bd }}
    >
      {filled || !words ? <View {...off} style={[{ flexDirection: "row", alignItems: "center", flexShrink: 1, minWidth: 0 }, stretch ? { flex: 1, justifyContent: "space-between" } : null, hidden]}>
      {children ? (
      <Press
        testID={testID}
        onPress={onPress}
        disabled={disabled || !onPress}
        undimmed={!onPress}
        visibleHeight={h}
        accessibilityRole={onPress ? "button" : "text"}
        accessibilityLabel={label}
        containerStyle={{ flexShrink: 1, minWidth: 0 }}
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
          style={{ minHeight: h, flexDirection: "row", alignItems: "center", gap: space[1], paddingHorizontal: space[2] }}
        >
          {then.children}
        </Press>
      ) : null}
      {alert ? (
        <Press
          testID={alert.testID}
          onPress={alert.onPress}
          visibleHeight={h}
          accessibilityRole="button"
          accessibilityLabel={alert.label ?? alert.text}
          // always whole (#5149): the words before it give way, not «Проверить N»
          containerStyle={{ flexShrink: 0 }}
          style={{ minHeight: h, flexDirection: "row", alignItems: "center", gap: space[1], paddingRight: space[3], paddingLeft: children ? space[1] : space[3] }}
        >
          <Icon name="warn" s={sizes.iconSm} color={c.status.warn.text} />
          <T v="caption" w="semibold" tone="warn" numberOfLines={1}>{alert.text}</T>
        </Press>
      ) : null}
      </View> : null}
      {words ? (
        <View testID="plate-say" pointerEvents="none" accessibilityLiveRegion="polite" style={[{ justifyContent: "center", paddingHorizontal: space[3] }, filled ? { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 } : null]}>
          <T v="caption" w="semibold" numberOfLines={2} style={{ lineHeight: Math.round(font.size.caption * font.lineHeight.tight) }}>{words}</T>
        </View>
      ) : null}
    </View>
  );
}
