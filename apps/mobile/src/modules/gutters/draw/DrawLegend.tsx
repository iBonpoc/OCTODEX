/**
 * The figures of the drawing in the canvas's plate — its legend too (#5149, DS §19а): the icon and the word in the part's own colour. One storey —
 * «gutter 140′»; more — the total first, then each storey by a piece of its line: «всего 244′ · эт 1 · 172′ · эт 2 · 72′»; what only comes off — «снять 30′»; the old gutters under new ones — «демонтаж 156′» (#5550);
 * a gutter measured on the photo in the sum — «≈ 140′» (#3557).
 */
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import type { IconKey } from "@/ui/primitives";
import { PlateStat } from "@/ui/summaryPlate";
import { ABOUT } from "../canvas/format";
import type { Drawing } from "../geometry";
import { legendRows } from "./legendRows";

export function DrawLegend({ runs, pipeFt, lineIcon, dsIcon }: { runs: Drawing["runs"]; /** none — no downspout yet */ pipeFt?: number; lineIcon: IconKey; dsIcon: IconKey }) {
  const { t } = useI18n();
  const { c } = useTheme();
  const { story, part } = c.drawing;
  const rows = legendRows(runs, pipeFt);
  const icon = { total: lineIcon, gutter: lineIcon, story: undefined, remove: "detach", downspout: dsIcon, guard: "guard", old: "detach" } as const;
  return (
    <View testID="draw-legend" style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: rows.length > 2 ? space[1] : space[2], flexShrink: 1, minWidth: 0 }}>
      {rows.map((x) => (
        <PlateStat key={x.key + (x.story ?? "")} icon={icon[x.key]} color={x.key === "total" ? undefined : x.key === "remove" || x.key === "old" ? part.remove : x.key === "downspout" ? part.ds : x.key === "guard" ? part.guard : story[x.story! - 1]!} text={t(`mod.gutters.legend.${x.key}`, { n: `${x.about ? ABOUT : ""}${x.ft}`, s: x.story ?? 1 })} />
      ))}
    </View>
  );
}
