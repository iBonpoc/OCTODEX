import type { ComponentRef, RefObject } from "react";
import { View } from "react-native";
import { component, radius, size } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { Icon, Press, type IconKey } from "./primitives";

/**
 * A round button-icon that floats over a page, bottom-right (the screen's `float`; the old list «＋» of nav/Fab draws it too).
 * `quiet` — a second step beside the page's filled main one (one accent on a screen): the raised surface with a frame and a shadow.
 * `anchor` — the screen measures it to open its menu there. The words are the screen reader's only (`label`).
 */
export function FloatButton({ icon, label, onPress, tone = "quiet", popup, testID, anchor }: {
  icon: IconKey;
  label: string;
  onPress: () => void;
  tone?: "quiet" | "accent";
  popup?: "menu" | "dialog";
  testID?: string;
  anchor?: RefObject<ComponentRef<typeof View> | null>;
}) {
  const { c } = useTheme();
  const accent = tone === "accent";
  return (
    <View ref={anchor} collapsable={false}>
      <Press
        testID={testID}
        onPress={onPress}
        visibleHeight={component.fab}
        accessibilityRole="button"
        accessibilityLabel={label}
        aria-haspopup={popup}
        style={[
          { width: component.fab, height: component.fab, borderRadius: radius.pill, backgroundColor: accent ? c.acc : c.surf2, alignItems: "center", justifyContent: "center" },
          accent ? null : { borderWidth: component.hairline, borderColor: c.bd, shadowColor: c.shadow.color, shadowOpacity: c.shadow.opacity, shadowRadius: c.shadow.radius, shadowOffset: { width: 0, height: c.shadow.offsetY }, elevation: component.shadowSm.elevation },
        ]}
      >
        <Icon name={icon} s={size.iconMd} color={accent ? c.onAcc : c.ink} />
      </Press>
    </View>
  );
}
