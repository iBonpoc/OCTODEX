/**
 * «Как рисовать» — how the canvas is used (founder 18.11, #2186: «когда я открываю чертеж, то обязательно на пустом экране
 * должна быть инструкция, как пользоваться чертежом»). Four steps, a picture and a line each: draw a gutter, put a
 * downspout on it, the length, two fingers to zoom and move (the tablet app: a 5th — its trackpad or mouse, #4097). On an empty canvas it stands in the middle and lets every
 * touch through (the first stroke draws at once); gone after the first line; the same steps under «?» in the header.
 * Built of src/ui (RowView, Icon, T) on the canvas's own plate — `ov` with a hairline, as the hints and the summary chip over
 * the drawing (DS §6.4, §19а: the grid must not show through the words — second design review of #2186; `Card`'s `surf` let it).
 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { component, layout, radius, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { useI18n } from "@/i18n";
import { finePointer } from "@/ui/pointer";
import { Icon, T, type IconKey } from "@/ui/primitives";
import { RowView } from "@/ui/surfaces";
import { useNestedRadius } from "@/ui/nestedRadius";
import { helpDevice, k, stepKey, stepsFor, type HelpDevice } from "./helpSteps";

export { HELP_STEPS, helpDevice, helpText, stepKey } from "./helpSteps";

/** the card on the empty canvas: never takes a touch — drawing starts through it; only its `action` («Обвести по фото», #3557) is pressed */
export function EmptyHelp({ lineIcon, dsIcon, device = helpDevice({ os: "web", w: 0, h: 0, fine: finePointer() }), cols = 1, bare = false, hand, action }: { /** the pencil is in hand (the aim needs the sheet free, no card then): nothing is said of the aim */ hand?: boolean; lineIcon: IconKey; dsIcon: IconKey; /** whose words: a phone, the tablet app (one step more — its trackpad or mouse, #4097), a computer's mouse (#2195 п.3) */ device?: HelpDevice; /** a phone on its side: the steps in two columns, the card low enough for the canvas between the header and the toolbar (#2195 п.5) */ cols?: 1 | 2; /** in the side panel (820/1280, #2195 п.4): the panel is its plate — no plate, no frame of its own */ bare?: boolean; /** the other way to begin: a button right under the title (a phone on its side has it beside the toolbar: the card there is as high as fits) */ action?: ReactNode }) {
  const { t } = useI18n();
  const { c } = useTheme();
  const two = cols === 2;
  // the plate lies on the canvas — the screen's ground, its own `radius.card`; inside an outer it rounds by its pair (DS §6.1а, #4098)
  const r = useNestedRadius(radius.card);
  return (
    <View pointerEvents="box-none" testID="draw-empty-help" style={{ width: "100%", maxWidth: two ? layout.formMax : component.modalW }}>
      <View pointerEvents="box-none" style={{ gap: space[3], ...(bare ? null : { padding: space[4], borderRadius: r, backgroundColor: c.ov, borderWidth: component.hairline, borderColor: c.bd }), ...(two ? { flexDirection: "row", flexWrap: "wrap", columnGap: space[4] } : null) }}>
        <View pointerEvents="none" style={two ? { width: "100%" } : undefined}>
          <T v={bare ? "title" : "heading"} w="semibold">{t(k("title"))}</T>
        </View>
        {/* two ways to begin, said as two (#3557): over a photo, or on the empty grid by the steps */}
        {action ? <View pointerEvents="box-none" style={{ gap: space[3], ...(two ? { width: "100%" } : null) }}>{action}<View pointerEvents="none"><T v="body" tone="mut">{t(k("or"))}</T></View></View> : null}
        {stepsFor(device).filter((s) => !hand || s.key !== "aim").map((s) => (
          <View key={s.key} pointerEvents="none" testID={`draw-help-${s.key}`} style={two ? { flexBasis: "40%", flexGrow: 1, minWidth: 0 } : undefined}>
            <RowView style={{ gap: space[3], alignItems: "flex-start" }}>
              <Icon name={s.icon === "tool:ds" ? dsIcon : s.icon} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T v="body">{t(stepKey(s.key, device))}</T>
              </View>
            </RowView>
          </View>
        ))}
        <View pointerEvents="none" style={two ? { width: "100%" } : undefined}>
          <T v="caption" tone="mut">{t(k(bare ? "more" : "moreMenu"))}</T>
        </View>
      </View>
    </View>
  );
}
