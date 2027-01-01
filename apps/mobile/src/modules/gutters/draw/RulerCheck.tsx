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

/** this much of the bar is seen in one place: its end and the number beside it, however small the bar is on the photo */
const SEEN = 1 / 2;

export function RulerCheck({ a, b, half, of, onEnd, onSelf, onYes }: { a: P; b: P; /** a phone on its side: lower, in the right half */ half: boolean; of: LoupeOf; onEnd: (i: 0 | 1) => void; onSelf: () => void; onYes: () => void }) {
  const { t } = useI18n();
  const { c } = useTheme();
  const r = useNestedRadius(radius.card);
  const [w, setW] = useState(0);
  const h = half ? component.statTile.h : component.mediaH, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return (
    <View testID="plan-ruler-check" style={{ alignSelf: half ? "flex-end" : "center", width: half ? "50%" : "100%", maxWidth: component.modalW, padding: space[3], gap: space[3], borderRadius: r, backgroundColor: c.surf, borderWidth: component.hairline, borderColor: c.bd }}>
      <View style={{ gap: space[1] }}>
        <T v="body" w="semibold">{t("mod.gutters.plan.check.title")}</T>
        <T v="caption" tone="mut">{t("mod.gutters.plan.check.how")}</T>
      </View>
      <RowView style={{ gap: space[2] }}>
        {([a, b] as const).map((p, i) => (
          <Press key={i} testID={`plan-ruler-check-${i ? "b" : "a"}`} accessibilityRole="button" accessibilityLabel={t(i ? "mod.gutters.plan.check.fixB" : "mod.gutters.plan.check.fixA")} onPress={() => onEnd(i as 0 | 1)} containerStyle={{ flex: 1 }}>
            <View onLayout={i ? undefined : (e) => setW(Math.round(e.nativeEvent.layout.width))} style={{ height: h, borderRadius: radius.inner, overflow: "hidden", backgroundColor: c.page }}>
              {w && L > 0 ? <PhotoSpot {...of} opacity={1} lines={[]} at={p} k={w / (L * SEEN)} w={w} h={h} /> : null}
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
