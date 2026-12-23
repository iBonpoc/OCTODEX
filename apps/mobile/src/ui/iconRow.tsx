import { View } from "react-native";
import { component, radius, size, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { Icon, Press } from "./primitives";
import { Button } from "./controls";
import { iconRowItems, type IconRowVariant } from "./iconRowRules";
import type { IconAction } from "./templates/types";

/** an IconRow action: the shared `IconAction` + its visible word («Изменить») and, when it cannot be done, why */
export type IconRowItem = IconAction & { label?: string; disabled?: boolean; reason?: string; /** #4822 п.Б: a cell that opens a panel under the row («Связано») — pressed look while it is open, VoiceOver «развёрнуто» */ expanded?: boolean };

/**
 * The row of actions. `row` — an object's permanent actions under its name (DS §12.2а п.8, founder 23.12, #5105): buttons with the
 * icon AND the word side by side (`Button plain`: 40 on a phone, 32/36 wide, the touch 44), from the left edge, each as wide as its
 * word, `space[2]` between them; the ones that do not fit go to the next line, a word is never cut. At most 5, the fifth is «Ещё»
 * (the screen gives it). `inline`: 2 squares `quickAction.inline` 36 with the 44 touch zone (the header's address line), the word is
 * the VoiceOver label; pressed — `pressScale`, unavailable — `dimOpacity`, the reason is the VoiceOver hint. No accent in either
 * theme. More than the limit is cut and told in development (`iconRowItems`). testIDs: each action's own `testID`; the row `testID`.
 */
export function IconRow({ actions, variant = "row", testID }: { actions: IconRowItem[]; variant?: IconRowVariant; testID?: string }) {
  const { c } = useTheme();
  const { shown, problem } = iconRowItems(actions, variant);
  if (problem && __DEV__) console.warn(problem);
  if (variant === "row") {
    return (
      <View testID={testID} style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space[2] }}>
        {shown.map((a) => (
          <Button
            key={a.testID}
            testID={a.testID}
            variant="plain"
            icon={a.icon}
            label={a.label ?? a.a11y}
            accessibilityLabel={a.a11y}
            accessibilityHint={a.disabled ? a.reason : undefined}
            expanded={a.expanded}
            disabled={a.disabled}
            onPress={a.onPress}
          />
        ))}
      </View>
    );
  }
  const d = component.quickAction.inline;
  return (
    <View testID={testID} style={{ flexDirection: "row", alignItems: "flex-start", gap: component.iconRow.gap }}>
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
        >
          {/* the square (`radius.iconButton`) on `surf2` — the header's address line (DS §12.12) */}
          <View style={{ width: d, height: d, borderRadius: radius.iconButton, backgroundColor: c.surf2, alignItems: "center", justifyContent: "center" }}>
            <Icon name={a.icon} s={size.iconMd} color={c.ink} />
          </View>
        </Press>
      ))}
    </View>
  );
}
