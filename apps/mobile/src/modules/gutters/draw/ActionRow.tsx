/**
 * The row over the canvas toolbar (#5523, founder 31.12; DS gutters.md «Экран чертежа»): what can be done NOW with what is picked — and nothing else: with nothing
 * picked there is no row. «Длина» — the picked gutter's length window; the bin — the picked one alone, always at the row's right end. Where the bin does not delete
 * (a corner is taken apart, an End Cap comes off; the gutters stay) it says so in words.
 */
import { View } from "react-native";
import { component, font, size, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { Button, IconButton } from "@/ui/controls";
import { textWidth } from "../canvas/labels";

export function ActionRow({ onLength, onCorner, onGoOn, onDelete, deleteWord, width, tight, phone, room }: { /** the width the row may take, px: two words that do not stand in it — the bin and «End Cap», «Убрать End Cap» read aloud: the word is what tells it from «Удалить» */ room?: number; /** 40 high, lying on its side too (rule 3) */ phone?: boolean; onLength?: () => void; /** «Добавить угол» in the middle of the picked gutter */ onCorner?: () => void; /** the picked free end: on from it with the aim */ onGoOn?: () => void; onDelete: () => void; /** what the bin does, when it is not «Удалить» */ deleteWord?: string; /** as wide as the toolbar under it; none — the row's own place */ width?: number; /** beside the toolbar (at a side, a phone on its side): as wide as its words, not across the screen */ tight?: boolean }) {
  const { t } = useI18n();
  const size1 = phone ? ("phone" as const) : undefined;
  const wide = (x: string, pic = 0) => textWidth(x, font.size.button, 0) + 2 * space[4] + pic;
  const both = !deleteWord || !onGoOn || !room || wide(t("mod.gutters.trace.goOnShort")) + space[2] + wide(deleteWord, size.iconMd + space[2]) <= room;
  // the three of a picked gutter: the corner's word is short where the whole one would push the row over the toolbar
  const all = !room || !onLength || wide(t("mod.gutters.draw.length")) + wide(t("mod.gutters.trace.addCorner")) + component.button.phone + 3 * space[2] <= room;
  const more = onCorner ?? onGoOn; // (a gutter is picked, or its free end: one of the two)
  return (
    <View testID="draw-actions" pointerEvents="box-none" style={{ height: size.hitMin, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: space[2], ...(width ? { width, alignSelf: "center" } : { alignSelf: tight ? undefined : "stretch" }) }}>
      {/* what is done to it, and apart from that — the bin (a row, not a column of buttons: DS §7.5) */}
      <View pointerEvents="box-none" style={{ flexGrow: tight ? 0 : 1, flexShrink: 1, flexDirection: "row", gap: space[2] }}>
      {onLength ? <Button grow={!tight} testID="draw-length" variant="over" size={size1} label={t("mod.gutters.draw.length")} onPress={onLength} /> : null}
      {more ? <Button grow={!tight} testID={onCorner ? "draw-add-corner" : "draw-go-on"} variant="over" size={size1} label={t(onCorner ? (all ? "mod.gutters.trace.addCorner" : "mod.gutters.trace.addCornerShort") : "mod.gutters.trace.goOnShort")} accessibilityLabel={t(onCorner ? "mod.gutters.trace.addCorner" : "mod.gutters.trace.goOn")} onPress={more} /> : null}
      </View>
      <View testID="draw-delete">
        {deleteWord ? <Button variant="over" size={size1} icon="trash" label={both ? deleteWord : t("mod.gutters.trace.capShort")} accessibilityLabel={deleteWord} onPress={onDelete} /> : <IconButton icon="trash" label={t("mod.gutters.draw.delete")} onPress={onDelete} />}
      </View>
    </View>
  );
}

/** the same row while the aim is on and nothing is picked (#5523): the main button puts what is under the aim, and its word says what that is; a line is led — «Закончить линию» beside it */
export function AimRow({ word, widest, off, onPoint, onEnd, back, width, tight, room }: { word: string; /** the word the button mostly has: «Закончить» is short where it would not stand whole */ widest: string; off: boolean; onPoint: () => void; onEnd?: () => void; /** the photo's ruler (вопрос 50): one step back beside the button */ back?: { label: string; onPress: () => void }; width?: number; tight?: boolean; /** the row's width, px */ room?: number }) {
  const { t } = useI18n();
  const w = (x: string) => textWidth(x, font.size.button, 0) + 2 * space[4];
  const long = t("mod.gutters.trace.end"), fits = !room || w(long) + space[2] + w(widest) <= room;
  // one button beside the main one: a step back of the ruler, or the end of the line led
  const second = back ? { ...back, a11y: undefined, testID: "draw-point-back" } : onEnd ? { label: fits ? long : t("mod.gutters.trace.endShort"), a11y: long, onPress: onEnd, testID: "draw-line-end" } : null;
  return (
    <View testID="draw-aim-row" pointerEvents="box-none" style={{ height: size.hitMin, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: space[2], ...(width ? { width, alignSelf: "center" } : { alignSelf: tight ? undefined : "stretch" }) }}>
      {second ? <Button testID={second.testID} variant="over" size="bar" label={second.label} accessibilityLabel={second.a11y} onPress={second.onPress} /> : null}
      <Button grow={!tight} testID="draw-point" variant="primary" size="bar" oneLine label={word} idle={off} onPress={onPoint} />
    </View>
  );
}
