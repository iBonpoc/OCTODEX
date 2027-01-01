/**
 * «Фото под чертежом» (#5523, founder 31.12: «Убрать фото и другое фото… кнопки дублирующиеся»; #3557, 25.12: «когда я рисую, у меня должна быть возможность…
 * менять прозрачность рисунка»; DS §19а): one plate over the toolbar for all about the photo — how strong it is (0–100 %), «Заменить», «Убрать» —, opened from
 * «⋯». Solid. Not a window: the canvas is seen over it and drawn on while it is open. The photo follows the finger (`onLive`), the measurement keeps the
 * value on the lift. No slider while the photo is not seen on the canvas (hidden by its layer, or waiting for its ruler).
 */
import { Image, View } from "react-native";
import { component, radius, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { Button, IconButton } from "@/ui/controls";
import { useNestedRadius } from "@/ui/nestedRadius";
import { T } from "@/ui/primitives";
import { Slider } from "@/ui/slider";
import { RowView } from "@/ui/surfaces";

export function PhotoDim({ opacity, uri, seen, onLive, onKeep, onReplace, onRemove, onClose }: {
  /** how strong the photo is, 0..1 */ opacity: number; /** the photo itself; none — it is not on this device */ uri?: string | null; /** it lies on the canvas now */ seen: boolean;
  onLive: (opacity: number) => void; onKeep: (opacity: number) => void; onReplace: () => void; onRemove: () => void; onClose: () => void;
}) {
  const { t } = useI18n();
  const { c } = useTheme();
  const r = useNestedRadius(radius.card);
  const v = Math.round((1 - opacity) * 100);
  return (
    <View testID="draw-photo-dim" style={{ alignSelf: "center", width: "100%", maxWidth: component.modalW, paddingLeft: space[4], paddingRight: space[2], paddingVertical: space[2], gap: space[2], borderRadius: r, backgroundColor: c.surf, borderWidth: component.hairline, borderColor: c.bd }}>
      <RowView style={{ alignItems: "center", gap: space[2] }}>
        <T v="body" w="semibold" style={{ flex: 1 }}>{t("mod.gutters.plan.under")}</T>
        <View testID="draw-photo-dim-close"><IconButton icon="close" label={t("common.close")} onPress={onClose} /></View>
      </RowView>
      {seen ? (
        <RowView style={{ alignItems: "center", gap: space[3], paddingRight: space[2] }}>
          {uri ? <Image source={{ uri }} accessibilityLabel={t("mod.gutters.plan.under")} style={{ width: component.rowOption, height: component.rowOption, borderRadius: radius.badge }} /> : null}
          <View style={{ flex: 1 }}>
            <RowView style={{ gap: space[2] }}>
              <T v="caption" tone="mut" style={{ flex: 1 }}>{t("mod.gutters.plan.dimShort")}</T>
              <View testID="draw-photo-dim-value"><T v="caption" tone="mut">{`${v} %`}</T></View>
            </RowView>
            <Slider testID="draw-photo-dim-slider" label={t("mod.gutters.plan.dim")} valueText={`${v} %`} value={v} onChange={(n) => onLive(1 - n / 100)} onEnd={(n) => onKeep(1 - n / 100)} />
          </View>
        </RowView>
      ) : null}
      <RowView style={{ gap: space[2], paddingRight: space[2] }}>
        <Button grow testID="draw-plan-other" variant="secondary" icon="image" label={t("mod.gutters.plan.replace")} onPress={onReplace} />
        <Button grow testID="draw-who-plan-off" variant="secondary" tone="bad" icon="imageOff" label={t("mod.gutters.plan.off")} onPress={onRemove} />
      </RowView>
    </View>
  );
}
