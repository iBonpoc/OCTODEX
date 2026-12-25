/**
 * The figures of the drawing in the canvas's plate — its legend too (#5149, DS §19а): the icon and the word in the part's own colour. One storey —
 * «gutter 140′», more — each in its colour and word («эт 1 172′», «эт 2 72′»); a guard only when there is one. The numbers are the summary's (`summary.ts`).
 */
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import type { IconKey } from "@/ui/primitives";
import { PlateStat } from "@/ui/summaryPlate";
import { guardFeet } from "../canvas/partKind";
import { storyOf } from "../canvas/scene";
import type { Drawing } from "../geometry";
import { gutterFeet } from "./summary";

export function DrawLegend({ runs, gutterFt, pipeFt, lineIcon, dsIcon }: { runs: Drawing["runs"]; gutterFt: number; /** none — no downspout yet */ pipeFt?: number; lineIcon: IconKey; dsIcon: IconKey }) {
  const { t } = useI18n();
  const { c } = useTheme();
  const levels = [...new Set(runs.map((r) => storyOf(r.attrs.story)))].sort();
  const guardFt = guardFeet(runs);
  const rows: { key: string; icon: IconKey; color: string; text: string }[] = [
    ...(levels.length > 1
      ? levels.map((n) => ({ key: `story${n}`, icon: lineIcon, color: c.drawing.story[n - 1]!, text: t("mod.gutters.legend.story", { s: n, n: gutterFeet({ runs: runs.filter((r) => storyOf(r.attrs.story) === n) }) }) }))
      : [{ key: "gutter", icon: lineIcon, color: c.drawing.story[(levels[0] ?? 1) - 1]!, text: t("mod.gutters.legend.gutter", { n: gutterFt }) }]),
    ...(pipeFt === undefined ? [] : [{ key: "downspout", icon: dsIcon, color: c.drawing.part.ds, text: t("mod.gutters.legend.downspout", { n: pipeFt }) }]),
    ...(guardFt ? [{ key: "guard", icon: "guard" as const, color: c.drawing.part.guard, text: t("mod.gutters.legend.guard", { n: guardFt }) }] : []),
  ];
  return (
    <View testID="draw-legend" style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: rows.length > 2 ? space[1] : space[2], flexShrink: 1, minWidth: 0 }}>
      {rows.map((x) => <PlateStat key={x.key} icon={x.icon} color={x.color} text={x.text} />)}
    </View>
  );
}
