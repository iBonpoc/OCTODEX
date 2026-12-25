import { useEffect, useState } from "react";
import { setQueueLineHeight } from "./queueLineHeight";
import { View } from "react-native";
import { component, radius, size, space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useI18n, type DictKey } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { Icon, Press, T } from "./primitives";
import { queueLine, queueLineCardKey, queueLineKey, queueLineRailKey, type QueueLineSay } from "./queueLineRules";
import { openSyncSheet, useSyncStalled } from "./syncState";

/** what the line says now (null — nothing to say) */
export function useQueueLine(): QueueLineSay | null {
  const { online, link, queue, stuckOps, rejectedOps, notSavedOnDevice } = useStore();
  const stalled = useSyncStalled();
  return queueLine({ online, link, queued: queue.filter((q) => !q.afterPay).length, stuck: stuckOps.length, rejected: rejectedOps.length, notSaved: notSavedOnDevice, stalled });
}

/**
 * The sync line (#2214, #5362, DS §15.3б) — the one place of the app that says something has not reached the server: the icon of the
 * state, the words, «›». A tap opens the sheet (features/SyncSheet). `docked` — inside the tab bar (it reports its height to the
 * toasts); `place` — in the side menu: «rail» (the icon over the words) or «row» (the open menu). `say` — a fixed state (the showcase).
 */
export function QueueLine({ say: fixed, docked, place = "line", card }: { say?: QueueLineSay | null; docked?: boolean; place?: "line" | "rail" | "row"; /** in a card's bar: its hint may already say «ждёт» */ card?: boolean }) {
  const live = useQueueLine();
  const say = fixed === undefined ? live : fixed;
  const { c } = useTheme();
  const { t } = useI18n();
  const [h, setH] = useState(0);
  const shown = !!say;
  // the line is low (28): the finger's 44 are added upward only — the tabs, the buttons of a bar stand right under it and cover the rest
  const up = size.hitMin - component.queueLine.h;
  useEffect(() => {
    if (!docked) return;
    setQueueLineHeight(shown ? Math.max(h, component.queueLine.h) : 0);
    return () => setQueueLineHeight(0);
  }, [docked, shown, h]);
  if (!say) return null;
  const label = t((card ? queueLineCardKey(say) : queueLineKey(say)) as DictKey, { n: say.n });
  const rail = place === "rail";
  return (
    <Press
      testID="queue-line"
      onPress={openSyncSheet}
      containerStyle={place === "line" ? { marginTop: -up } : undefined}
      style={place === "line" ? { paddingTop: up } : undefined}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={t("ql.open")}
    >
      <View
        onLayout={(e) => setH(e.nativeEvent.layout.height)}
        style={{
          minHeight: place === "line" ? component.queueLine.h : size.hitMin,
          flexDirection: rail ? "column" : "row",
          alignItems: "center",
          justifyContent: place === "row" ? "flex-start" : "center",
          gap: space[1],
          paddingHorizontal: place === "line" ? space[4] : rail ? 0 : space[1],
          borderRadius: radius.field,
        }}
      >
        <Icon name={say.icon} s={size.iconSm} color={c.status[say.tone].text} />
        {/* two lines at a large system font: the number is never cut */}
        <T v={rail ? "micro" : "caption"} w="semibold" numberOfLines={rail ? 3 : 2} center={place !== "row"} style={{ flexShrink: 1 }}>
          {rail ? t(queueLineRailKey(say) as DictKey, { n: say.n }) : label}
        </T>
        {rail ? null : <Icon name="chevronRight" s={size.iconSm} color={c.mut} />}
      </View>
    </Press>
  );
}
