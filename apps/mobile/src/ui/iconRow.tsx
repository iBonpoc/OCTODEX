import { View } from "react-native";
import { component, font, radius, size } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { Icon, Press, T } from "./primitives";
import { ICON_ROW_LABEL_LINES, iconRowCell, iconRowItems, iconRowStart, type IconRowVariant } from "./iconRowRules";
import { useFontScale } from "./fontScale";
import type { IconAction } from "./templates/types";

/** an IconRow action: the shared `IconAction` + its visible caption («Позвонить») and, when it cannot be done, why */
export type IconRowItem = IconAction & { label?: string; disabled?: boolean; reason?: string; /** #4822 п.Б: a cell that opens a panel under the row («Связано») — pressed look while it is open, VoiceOver «развёрнуто» */ expanded?: boolean };

/**
 * QuickActions — the icon AND its word (BUILD-SPEC §1: a bare icon is not recognised in the sun), a replacement of `features/ActionTile`.
 * `row`: 3…5 circles `roundButton.quick` 44 on `surf` with the top highlight (DS §12.12), icon 20 `ink`, the caption 12 medium `mut` under it, across the width; the fifth
 * is «Ещё» (the screen gives it); a caption takes up to two lines (`ICON_ROW_LABEL_LINES`), never cut to «…». `inline`: 2 circles `quickAction.inline` 36 with the 44 touch zone (the header's address line), the
 * word is the VoiceOver label. Pressed — `pressScale` (Press); unavailable — `dimOpacity`, the reason is the VoiceOver hint. No accent
 * in either theme. More than the limit is cut and told in development (`iconRowItems`).
 * testIDs: each action's own `testID`; the row `testID`.
 */
export function IconRow({ actions, variant = "row", testID }: { actions: IconRowItem[]; variant?: IconRowVariant; testID?: string }) {
  const { c } = useTheme();
  const { shown, problem } = iconRowItems(actions, variant);
  if (problem && __DEV__) console.warn(problem);
  const inline = variant === "inline";
  const d = inline ? component.quickAction.inline : component.roundButton.quick;
  // bigger system text: a cell as wide as its word, so a long one is not broken by syllables (#2761, `iconRowCell`)
  const cell = iconRowCell(useFontScale(), component.quickAction.labelW, font.labelMaxScale);
  // #4435 (DS §12.2а п.8): 1–2 cells start at the left edge, each its own 64 — they never move when a third one comes
  const start = iconRowStart(shown.length, variant);
  const cellStyle = start
    ? { width: cell.maxWidth, alignItems: "center" as const }
    : cell.equal
      ? { flex: 1, maxWidth: cell.maxWidth, alignItems: "center" as const }
      : { flexGrow: 1, flexShrink: 1, flexBasis: "auto" as const, maxWidth: cell.maxWidth, alignItems: "center" as const };
  return (
    <View testID={testID} style={{ flexDirection: "row", alignItems: "flex-start", gap: component.iconRow.gap, ...(inline ? null : { alignSelf: "stretch", justifyContent: start ? "flex-start" : "space-around" }) }}>
      {shown.map((a) => (
        <Press
          key={a.testID}
          testID={a.testID}
          onPress={a.onPress}
          disabled={a.disabled}
          visibleHeight={d}
          accessibilityRole="button"
          accessibilityLabel={a.a11y}
          accessibilityHint={a.disabled ? a.reason : undefined}
          accessibilityState={{ disabled: !!a.disabled, ...(a.expanded !== undefined ? { expanded: a.expanded } : null) }}
          containerStyle={inline ? undefined : cellStyle}
          style={{ alignItems: "center", gap: component.iconRow.gap }}
        >
          {/* the square (`radius.iconButton`) is the look this component defines (BUILD-SPEC §1 QuickActions); the touch is the whole column */}
          {/* DS §12.12 «Круглые кнопки»: the quick row's 44 is a card on the screen (`surf` + the top highlight); inline — the cell */}
          <View style={{ width: d, height: d, borderRadius: radius.iconButton, backgroundColor: inline ? c.surf2 : a.expanded ? c.surf3 : c.surf, borderTopWidth: inline ? 0 : component.hairline, borderTopColor: c.hl, alignItems: "center", justifyContent: "center" }}>
            <Icon name={a.icon} s={size.iconMd} color={c.ink} />
          </View>
          {!inline && a.label ? (
            // up to two lines, never «…»: «Напомнить» / «Записать в план» do not fit the 64 cell at 12 (wave 3); the circles stay on one line
            <T v="micro" w="medium" tone="mut" numberOfLines={ICON_ROW_LABEL_LINES} center capped style={{ maxWidth: cell.maxWidth }}>
              {a.label}
            </T>
          ) : null}
        </Press>
      ))}
    </View>
  );
}
