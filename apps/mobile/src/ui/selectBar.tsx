/**
 * DS Б14: the panel «Выбрано» — on a phone it stands in the place of the tab bar, from 820 at the bottom of the list's column.
 * The look of `ActionBar` (glass, 44); the button `secondary`, as wide as its word and pressed to the right (a red target over the whole
 * width is too easy to hit), its words in `status.bad.text` with the bin. With nothing marked it is pale and says «Сначала выберите карточки».
 */
import { View } from "react-native";
import { component, radius, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { Button } from "./controls";
import { Glass, useToast } from "./overlays";
import type { IconKey } from "./primitives";

export interface SelectAction {
  label: string;
  icon?: IconKey;
  bad?: boolean;
  onPress: () => void;
  testID?: string;
}

/** `picked` — how many are marked; only what the action applies to can be marked, so it is the action's number too */
export function SelectBar({ action: a, picked, testID = "select-bar" }: { action: SelectAction; picked: number; testID?: string }) {
  const { t } = useI18n();
  const toast = useToast();
  return (
    <Glass strong testID={testID} style={{ borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card, borderBottomWidth: 0, paddingHorizontal: space[4], paddingVertical: space[3] }}>
      <View accessibilityRole="toolbar" style={{ flexDirection: "row", justifyContent: "flex-end", opacity: picked ? 1 : component.dimOpacity }}>
        <Button
          testID={a.testID}
          size="bar"
          variant="secondary"
          tone={a.bad ? "bad" : undefined}
          icon={a.icon}
          label={picked ? `${a.label} (${picked})` : a.label}
          onPress={picked ? a.onPress : () => toast.show(t("c5432.sel.first"))}
        />
      </View>
    </Glass>
  );
}
