/**
 * The end cap's window (#1273; spec 72 §4.4, #3300 — founder 01.12: «селектор вот этот мне не нравится… список какой-то некрасивый»): the
 * same make as every part's window — its title in the sheet's head («End Cap · L»), the main value on top, «Закрыть | Сохранить» below
 * (the owner's, a draft: DS §7.3). The cap is there / none — two tiles with a picture (OptionTiles, DS §9 А2б, as the corner's kind;
 * `noCap` — the crew butts the gutter to a wall or a post, the cap is neither drawn nor counted); «End Cap на сторону L/R» — an action row that
 * flips the line's face (the whole line). «С выпуском» (an overhang) waits for the object of it (#1247): it is not shown, not broken.
 */
import { View } from "react-native";
import { useI18n } from "@/i18n";
import { size as sizes, space } from "@octo/design-tokens";
import { OptionTiles } from "@/ui/optionTile";
import { Icon, T } from "@/ui/primitives";
import { ListRow } from "@/ui/surfaces";
import { useTheme } from "@/theme/ThemeProvider";

export function EndSheet({ capOff, side, onCap, onFlip }: { capOff: boolean; side: "L" | "R"; onCap: (off: boolean) => void; onFlip: () => void }) {
  const { t } = useI18n();
  const { c } = useTheme();
  return (
    <View testID="end-sheet" style={{ gap: space[3] }}>
      <OptionTiles
        testID="end-cap"
        label={t("mod.gutters.end.title")}
        items={[
          { key: "on" as const, label: t("mod.gutters.end.capOn"), icon: "endCap" as const },
          { key: "off" as const, label: t("mod.gutters.end.capOff"), icon: "endOpen" as const },
        ]}
        value={capOff ? "off" : "on"}
        onChange={(k) => onCap(k === "off")}
      />
      <T v="caption" tone="mut">{t("mod.gutters.end.note")}</T>
      {/* an action, not a way further: no chevron (design-review #3300); «the whole line» under it, not cut off at 390 */}
      <View testID="end-flip"><ListRow title={t("mod.gutters.end.flip", { s: side === "L" ? "R" : "L" })} subtitle={t("mod.gutters.end.flipSub")} left={<Icon name="repeat" s={sizes.iconMd} color={c.ink} />} chevron={false} onPress={onFlip} /></View>
    </View>
  );
}
