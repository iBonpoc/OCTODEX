// ПРОТОТИП #5562 — не вливать. Один знак выбора на всё приложение: несколько — квадрат, один — радио.
import { View } from "react-native";
import { component, radius, size } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { Icon } from "./primitives";

export function ChoiceMark({ multiple, selected, testID }: { multiple?: boolean; selected: boolean; testID?: string }) {
  const { c } = useTheme();
  const s = component.checkbox.size;
  return (
    <View testID={testID} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
      style={{ width: s, height: s, flexShrink: 0, alignItems: "center", justifyContent: "center", borderWidth: component.checkbox.border, borderRadius: multiple ? component.checkbox.radius : radius.round.avatar, borderColor: selected ? c.ink : c.bdField, backgroundColor: multiple && selected ? c.ink : "transparent" }}>
      {selected ? multiple ? <Icon name="check" s={size.iconSm} color={c.bg} /> : <View style={{ width: s / 2, height: s / 2, borderRadius: radius.round.avatar, backgroundColor: c.ink }} /> : null}
    </View>
  );
}
