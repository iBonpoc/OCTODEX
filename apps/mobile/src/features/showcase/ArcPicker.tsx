import { space } from "@octo/design-tokens";
import { useState } from "react";
import { View } from "react-native";
import { useI18n } from "@/i18n";
import { colorHex } from "@/modules/gutters/colorHex";
import { ArcColorPicker } from "@/ui/arcColorPicker";
import { T } from "@/ui/primitives";
import { Card, SectionTitle } from "@/ui/surfaces";
import { SECTIONS } from "./registry";

/** a demo palette: names only — the samples come from the module's own list (colorHex), never typed here */
const NAMES: { key: string; label: string; none?: boolean; top?: boolean }[] = [
  { key: "none", label: "Unpainted", none: true, top: true },
  { key: "white", label: "High Gloss White" },
  { key: "almond", label: "Almond" },
  { key: "clay", label: "Natural Clay" },
  { key: "musket", label: "Musket Brown" },
  { key: "royal", label: "Royal Brown" },
  { key: "green", label: "Grecian Green" },
  { key: "red", label: "Red" },
  { key: "blue", label: "Blue" },
  { key: "gray", label: "Dark Grey" },
  { key: "black", label: "Black" },
  { key: "own", label: "Copper (own)" },
];
const PALETTE = NAMES.map((n) => ({ ...n, hex: colorHex(n.label) }));

/** the arc colour picker (DS §9б.6а, sample S20, #3218): swipe the row, tap a side card, «All colours» — the list with samples */
export function ArcPickerSection() {
  const { t } = useI18n();
  const s = SECTIONS.find((x) => x.id === "arc-picker")!;
  const [color, setColor] = useState<string>("musket");
  const name = PALETTE.find((x) => x.key === color)?.label ?? "";
  return (
    <View testID="showcase-arc-picker" style={{ gap: space[3] }}>
      <SectionTitle title={`${t(s.title)} · ${s.ds}`} />
      <Card>
        <T v="caption" tone="mut">{t("ds.arc.hint")}</T>
        <ArcColorPicker testID="showcase-arc" title={t("ds.pick.color")} colors={PALETTE} value={color} onChange={setColor} />
        <View testID="showcase-arc-value">
          <T v="caption" tone="mut">{t("ds.arc.chosen", { name })}</T>
        </View>
      </Card>
    </View>
  );
}
