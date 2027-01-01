/**
 * The row over the canvas toolbar (#5523, founder 31.12; DS gutters.md «Экран чертежа»): what can be done NOW with what is picked — and nothing else: with nothing
 * picked there is no row. «Длина» — the picked gutter's length window; the bin — the picked one alone (a corner is taken apart, an End Cap goes, its gutters stay).
 */
import { View } from "react-native";
import { component, radius, size, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { Button, IconButton } from "@/ui/controls";

export function ActionRow({ onLength, onDelete, deleteLabel, width, tight, start }: { onLength?: () => void; onDelete: () => void; /** read aloud: what the bin takes */ deleteLabel: string; /** as wide as the toolbar under it; none — the row's own place */ width?: number; /** beside the toolbar (at a side, a phone on its side): as wide as its words, not across the screen */ tight?: boolean; /** from the left: the round buttons of the view stand at the right end of this line (820) */ start?: boolean }) {
  const { t } = useI18n();
  const { c } = useTheme();
  return (
    <View testID="draw-actions" pointerEvents="box-none" style={{ height: size.hitMin, flexDirection: "row", alignItems: "center", justifyContent: start ? "flex-start" : "flex-end", gap: space[2], ...(width ? { width, alignSelf: "center" } : { alignSelf: tight ? undefined : "stretch" }) }}>
      {onLength ? <Button grow={!tight} testID="draw-length" variant="over" label={t("mod.gutters.draw.length")} onPress={onLength} /> : null}
      <View testID="draw-delete" style={{ borderRadius: radius.iconButton, borderWidth: component.hairline, borderColor: c.bd }}>
        <IconButton icon="trash" label={deleteLabel} onPress={onDelete} />
      </View>
    </View>
  );
}
