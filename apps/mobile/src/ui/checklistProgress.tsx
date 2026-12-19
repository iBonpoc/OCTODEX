import { useEffect } from "react";
import { View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { component, motion, radius, size, space, spaceHalf } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { useI18n } from "@/i18n";
import { Icon, T } from "./primitives";
import { checklistProgress } from "./checklistProgressRule";

/**
 * The header of a checklist with progress (DS §9 А4 «Прогресс чек-листа»; sample S41 Task Progress Card, founder 02.12 #3480:
 * «Сделано 3 из 7. Полоса прогресса.»; designer #3260): what the list is of (`caption` 12/600 `mut`) on the left, «Сделано 3 из 7» 15/700
 * on the right; under them a bar `checkList.bar` 4 — the track `off`, the fill `ink` (progress is not a status, rule 2); all done —
 * «Всё сделано» with `check`, the fill `status.ok` (the colour with the word). Nothing done yet — `idle` («4 пункта», #2363 F38) and an
 * empty bar. No percent (designer: «43 %» of 7 items says nothing). The fill grows by `scaleX` in `motion.durBase` `easeOut`; reduced
 * motion — at once. The screen reader hears one `progressbar`: the caption, the value in words. The only bar in the app (DS А4).
 */
export function ChecklistProgress({ caption, done, total, idle, testID }: { caption: string; done: number; total: number; idle?: string; testID?: string }) {
  const { c } = useTheme();
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const p = checklistProgress(done, total);
  const share = useSharedValue(p.ratio);
  useEffect(() => {
    share.value = reduce ? p.ratio : withTiming(p.ratio, { duration: motion.durBase, easing: Easing.bezier(...motion.easeOut) });
  }, [p.ratio, reduce, share]);
  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: share.value }] }));
  if (p.state === "empty") return null;
  const all = p.state === "all";
  const words = all ? t("ui.chkProgress.all") : p.state === "idle" && idle ? idle : t("ui.chkProgress.some", { n: String(p.done), m: String(p.total) });
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={caption}
      accessibilityValue={{ min: 0, max: p.total, now: p.done, text: words }}
      style={{ gap: space[2] }}
    >
      <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: space[2] + spaceHalf.hair }}>
        <T v="micro" w="semibold" tone="mut" numberOfLines={1} style={{ flexShrink: 1 }}>
          {caption}
        </T>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space[1] }}>
          {all ? <Icon name="check" s={size.iconSm} color={c.status.ok.text} /> : null}
          <T v="body" w="bold" tone={all ? "ok" : "ink"} numberOfLines={1} tabular>
            {words}
          </T>
        </View>
      </View>
      <View testID={testID ? `${testID}-bar` : undefined} style={{ height: component.checkList.bar, borderRadius: radius.checkbox, backgroundColor: c.off, overflow: "hidden" }}>
        <Animated.View style={[{ height: component.checkList.bar, width: "100%", borderRadius: radius.checkbox, backgroundColor: all ? c.status.ok.fill : c.ink, transformOrigin: "left" }, fill]} />
      </View>
    </View>
  );
}
