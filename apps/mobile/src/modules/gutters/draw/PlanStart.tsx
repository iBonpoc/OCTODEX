/** «Обвести по фото» on an empty canvas (#3557): the row of «⋯» — the same word, icon and step —, while there is nothing drawn and no plan */
import { View } from "react-native";
import { useI18n } from "@/i18n";
import { Button } from "@/ui/controls";

export function PlanStart({ onPress }: { onPress: () => void }) {
  const { t } = useI18n();
  return (
    <View testID="draw-plan-start" style={{ alignItems: "flex-start" }}>
      <Button label={t("mod.gutters.plan.src.title")} icon="image" variant="secondary" size="phone" onPress={onPress} />
    </View>
  );
}
