import { space } from "@octo/design-tokens";
import { useState } from "react";
import { View } from "react-native";
import { useI18n } from "@/i18n";
import { ArcColorPicker } from "@/ui/arcColorPicker";
import { T } from "@/ui/primitives";
import { Card, SectionTitle } from "@/ui/surfaces";
import { SECTIONS } from "./registry";

/** a demo palette — data, not tokens (a company's own colours; rule 2, 3rd exception: always with the name) */
const PALETTE: { key: string; label: string; hex?: string; none?: boolean; top?: boolean }[] = [
  { key: "none", label: "Unpainted", none: true, top: true },
  { key: "white", label: "High Gloss White", hex: "#F7F7F4" },
  { key: "almond", label: "Almond", hex: "#E9DCC3" },
  { key: "clay", label: "Natural Clay", hex: "#B5A488" },
  { key: "musket", label: "Musket Brown", hex: "#6E5A45" },
  { key: "royal", label: "Royal Brown", hex: "#4A3226" },
  { key: "green", label: "Hunter Green", hex: "#1F5A3A" },
  { key: "red", label: "Barn Red", hex: "#8E1F1B" },
  { key: "blue", label: "Colonial Blue", hex: "#1D4E89" },
  { key: "gray", label: "Dark Gray", hex: "#55585C" },
  { key: "black", label: "Black", hex: "#1B1B1B" },
  { key: "own", label: "Copper (own)" },
];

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
