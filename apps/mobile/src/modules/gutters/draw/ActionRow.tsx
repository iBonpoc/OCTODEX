/**
 * The row over the canvas toolbar (#5523, founder 31.12; DS gutters.md «Экран чертежа»): what can be done NOW with what is picked — and nothing else: with nothing
 * picked there is no row. «Длина» — the picked gutter's length window; the bin — the picked one alone, always at the row's right end. Where the bin does not delete
 * (a corner is taken apart, an End Cap comes off; the gutters stay) it says so in words.
 */
import { View } from "react-native";
import { size, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { Button, IconButton } from "@/ui/controls";

export function ActionRow({ onLength, onDelete, deleteWord, width, tight }: { onLength?: () => void; onDelete: () => void; /** what the bin does, when it is not «Удалить» */ deleteWord?: string; /** as wide as the toolbar under it; none — the row's own place */ width?: number; /** beside the toolbar (at a side, a phone on its side): as wide as its words, not across the screen */ tight?: boolean }) {
  const { t } = useI18n();
  return (
    <View testID="draw-actions" pointerEvents="box-none" style={{ height: size.hitMin, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: space[2], ...(width ? { width, alignSelf: "center" } : { alignSelf: tight ? undefined : "stretch" }) }}>
      {onLength ? <Button grow={!tight} testID="draw-length" variant="over" label={t("mod.gutters.draw.length")} onPress={onLength} /> : null}
      <View testID="draw-delete">
        {deleteWord ? <Button variant="over" icon="trash" label={deleteWord} onPress={onDelete} /> : <IconButton icon="trash" label={t("mod.gutters.draw.delete")} onPress={onDelete} />}
      </View>
    </View>
  );
}
