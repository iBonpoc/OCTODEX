/**
 * DS Б14: the panel «Выбрано» — on a phone it stands in the place of the tab bar, from 820 at the bottom of the list's column.
 * The look of `ActionBar` (glass, 44); the buttons `secondary`, as wide as their words, pressed to the right, the dangerous one
 * last with its words in `status.bad.text` and the bin. With nothing marked they are pale and say «Сначала выберите карточки».
 */
import { View } from "react-native";
import { component, radius, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { Button } from "./controls";
import { Glass, useToast } from "./overlays";
import type { IconKey } from "./primitives";

export interface SelectAction {
  key: string;
  label: string;
  icon?: IconKey;
  bad?: boolean;
  /** to how many of the marked it applies */
  n: number;
  onPress: () => void;
  testID?: string;
}

export function SelectBar({ actions, picked, testID = "select-bar" }: { actions: SelectAction[]; picked: number; testID?: string }) {
  const { t } = useI18n();
  const toast = useToast();
  return (
    <Glass strong testID={testID} style={{ borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card, borderBottomWidth: 0, paddingHorizontal: space[4], paddingVertical: space[3] }}>
      <View accessibilityRole="toolbar" style={{ flexDirection: "row", justifyContent: "flex-end", gap: space[2] }}>
        {actions
          .filter((a) => !picked || a.n > 0)
          .map((a) => (
            <View key={a.key} style={{ opacity: picked ? 1 : component.dimOpacity }}>
              <Button
                testID={a.testID}
                size="bar"
                variant="secondary"
                tone={a.bad ? "bad" : undefined}
                icon={a.icon}
                label={picked ? `${a.label} (${a.n})` : a.label}
                onPress={picked ? a.onPress : () => toast.show(t("c5432.sel.first"))}
              />
            </View>
          ))}
      </View>
    </Glass>
  );
}
