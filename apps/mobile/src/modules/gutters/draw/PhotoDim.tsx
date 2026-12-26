/**
 * «Прозрачность фото» (#3557, founder 25.12: «когда я рисую, у меня должна быть возможность… менять прозрачность рисунка»; DS §19а): a plate over the
 * toolbar with one slider, 0–100 %, opened from «⋯». It stands in the place of the plate of what is picked,
 * solid. Not a window: the canvas is seen over it and drawn on while it is open. The photo follows the
 * finger (`onLive`), the measurement keeps the value on the lift.
 */
import { View } from "react-native";
import { component, radius, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { IconButton } from "@/ui/controls";
import { useNestedRadius } from "@/ui/nestedRadius";
import { T } from "@/ui/primitives";
import { Slider } from "@/ui/slider";
import { RowView } from "@/ui/surfaces";

export function PhotoDim({ opacity, onLive, onKeep, onClose }: { /** how strong the photo is, 0..1 */ opacity: number; onLive: (opacity: number) => void; onKeep: (opacity: number) => void; onClose: () => void }) {
  const { t } = useI18n();
  const { c } = useTheme();
  const r = useNestedRadius(radius.card);
  const v = Math.round((1 - opacity) * 100);
  return (
    <View testID="draw-photo-dim" style={{ alignSelf: "center", width: "100%", maxWidth: component.modalW, paddingLeft: space[4], paddingRight: space[2], paddingVertical: space[2], borderRadius: r, backgroundColor: c.surf, borderWidth: component.hairline, borderColor: c.bd }}>
      <RowView style={{ alignItems: "center", gap: space[2] }}>
        <T v="body" w="semibold" style={{ flex: 1 }}>{t("mod.gutters.plan.dim")}</T>
        <View testID="draw-photo-dim-value"><T v="body" tone="mut">{`${v} %`}</T></View>
        <View testID="draw-photo-dim-close"><IconButton icon="close" label={t("common.close")} onPress={onClose} /></View>
      </RowView>
      <View style={{ paddingRight: space[2] }}>
        <Slider testID="draw-photo-dim-slider" label={t("mod.gutters.plan.dim")} valueText={`${v} %`} value={v} onChange={(n) => onLive(1 - n / 100)} onEnd={(n) => onKeep(1 - n / 100)} />
      </View>
    </View>
  );
}
