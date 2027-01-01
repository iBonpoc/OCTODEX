/**
 * «Точки на концах шкалы?» (#5523, вопрос 50; DS gutters.md §19а «Шкала карты на снимке»): the program found a map's scale bar — both its ends are shown large before a number is
 * asked. An end taken for another makes every wall longer or shorter, and that is money (founder 30.12.2026: 36 ft in place of 20). A place pressed — its point is put right by the aim.
 */
import { useState } from "react";
import { View } from "react-native";
import { component, radius, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { Button } from "@/ui/controls";
import { useNestedRadius } from "@/ui/nestedRadius";
import { Press, T } from "@/ui/primitives";
import { RowView } from "@/ui/surfaces";
import { PhotoSpot, type LoupeOf } from "../canvas/Loupe";
import type { P } from "../geometry";

/** this much of the photo's width is seen in one place: the end of the bar and its number beside it */
const SEEN = 1 / 6;

export function RulerCheck({ a, b, photoW, of, onEnd, onSelf, onYes }: { a: P; b: P; /** the photo's width, inches of the plan */ photoW: number; of: LoupeOf; onEnd: (i: 0 | 1) => void; onSelf: () => void; onYes: () => void }) {
  const { t } = useI18n();
  const { c } = useTheme();
  const r = useNestedRadius(radius.card);
  const [w, setW] = useState(0);
  const h = component.mediaH;
  return (
    <View testID="plan-ruler-check" style={{ alignSelf: "center", width: "100%", maxWidth: component.modalW, padding: space[3], gap: space[3], borderRadius: r, backgroundColor: c.surf, borderWidth: component.hairline, borderColor: c.bd }}>
      <View style={{ gap: space[1] }}>
        <T v="body" w="semibold">{t("mod.gutters.plan.check.title")}</T>
        <T v="caption" tone="mut">{t("mod.gutters.plan.check.how")}</T>
      </View>
      <RowView style={{ gap: space[2] }}>
        {([a, b] as const).map((p, i) => (
          <Press key={i} testID={`plan-ruler-check-${i ? "b" : "a"}`} accessibilityRole="button" accessibilityLabel={t(i ? "mod.gutters.plan.check.fixB" : "mod.gutters.plan.check.fixA")} onPress={() => onEnd(i as 0 | 1)} containerStyle={{ flex: 1 }}>
            <View onLayout={i ? undefined : (e) => setW(Math.round(e.nativeEvent.layout.width))} style={{ height: h, borderRadius: radius.inner, overflow: "hidden", backgroundColor: c.page }}>
              {w && photoW > 0 ? <PhotoSpot {...of} opacity={1} lines={[]} at={p} k={w / (photoW * SEEN)} w={w} h={h} /> : null}
              <View style={{ position: "absolute", left: space[2], bottom: space[2], paddingHorizontal: space[2], paddingVertical: space[1], borderRadius: radius.badge, backgroundColor: c.ov }}>
                <T v="caption" w="semibold">{t(i ? "mod.gutters.plan.check.b" : "mod.gutters.plan.check.a")}</T>
              </View>
            </View>
          </Press>
        ))}
      </RowView>
      <RowView style={{ gap: space[2] }}>
        <Button grow testID="plan-ruler-check-self" variant="secondary" size="bar" label={t("mod.gutters.plan.check.self")} onPress={onSelf} />
        <Button grow testID="plan-ruler-check-yes" variant="primary" size="bar" label={t("mod.gutters.plan.check.yes")} onPress={onYes} />
      </RowView>
    </View>
  );
}
