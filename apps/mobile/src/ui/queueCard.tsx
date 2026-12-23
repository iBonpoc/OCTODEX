/**
 * «Очередь дел» (DS §12.12, #5124): the one card of «Требует действия» on the Home — a NowCard per item, one at a time.
 * A finger (`pageStep`) or the arrows 44 go to the next / previous one; under it «‹ 1 из N · дальше <имя> ›». No loop, nothing
 * pages by itself; the card is pinned to its item (`pagerAt`): a newly arrived urgent one never takes its place under the finger.
 * One item — no arrows and no counter. The head «Требует действия · Все N ›» is the group's (`GroupHead`).
 */
import { useCallback, useState } from "react";
import { View } from "react-native";
import { useFocusEffect } from "expo-router";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { component, rhythm, space } from "@octo/design-tokens";
import { pageStep } from "./arcPickerRule";
import { IconButton } from "./controls";
import { GroupHead, type GroupHelp } from "./groupedList";
import { haptics } from "./haptics";
import { NowCard, type NowCardProps } from "./nowCard";
import { T } from "./primitives";
import { pagerAt } from "./queuePagerRules";
import { RowView } from "./surfaces";

export interface QueueItem {
  id: string;
  /** whose turn the next one is («дальше <имя>») */
  name: string;
  card: Omit<NowCardProps, "testID">;
}

export function QueueCard({ title, all, help, items, labels, paged = true, testID }: {
  title: string;
  all?: { label: string; onPress: () => void; testID?: string };
  help?: GroupHelp;
  items: QueueItem[];
  labels: { of: (i: number, n: number) => string; next: (name: string) => string; prevA11y: string; nextA11y: string };
  /** false — the desktop: only the first card, the others stand as a list under it */
  paged?: boolean;
  testID: string;
}) {
  const ids = items.map((x) => x.id);
  // what is pinned, where it stood, and whether the person paged: untouched, the queue re-opens on the most urgent one
  const [pin, setPin] = useState<{ id?: string; at: number; paged: boolean }>({ at: 0, paged: false });
  const at = paged ? pagerAt(ids, pin.id, pin.at) : 0;
  const cur = items[at];
  if (cur && paged && (pin.id !== cur.id || pin.at !== at)) setPin({ id: cur.id, at, paged: pin.paged });
  useFocusEffect(useCallback(() => setPin((p) => (p.paged ? p : { at: 0, paged: false })), []));
  const go = (to: number) => {
    const x = items[to];
    if (!x || to === at) return;
    haptics.selection();
    setPin({ id: x.id, at: to, paged: true });
  };
  const pages = paged && items.length > 1;
  const swipe = usePanGesture({
    runOnJS: true,
    enabled: pages,
    activeOffsetX: [-component.sheetBodySlop, component.sheetBodySlop],
    failOffsetY: [-component.sheetBodySlop, component.sheetBodySlop],
    onDeactivate: (e) => go(pageStep(e.translationX, e.velocityX, at, items.length)),
  });
  if (!cur) return null;
  const after = items[at + 1];
  const arrow = (to: number, icon: "chevronLeft" | "chevronRight", label: string, id: string) =>
    items[to] ? <IconButton icon={icon} size="bar" label={label} onPress={() => go(to)} testID={id} /> : <View style={{ width: component.mainBar }} />;
  return (
    <View testID={testID} style={{ gap: rhythm.headGap }}>
      <GroupHead title={title} all={all} help={help} helpTestID={`${testID}-help`} />
      <GestureDetector gesture={swipe}>
        {/* the web: a horizontal drag is the card's, the page still scrolls up and down */}
        <View style={pages ? ({ touchAction: "pan-y" } as object) : undefined}>
          <NowCard key={cur.id} {...cur.card} testID={`${testID}-card`} />
        </View>
      </GestureDetector>
      {pages ? (
        <RowView gap={space[2]}>
          {arrow(at - 1, "chevronLeft", labels.prevA11y, `${testID}-prev`)}
          <View style={{ flex: 1, minWidth: 0 }} testID={`${testID}-count`}>
            <T v="caption" tone="mut" tabular numberOfLines={1} style={{ textAlign: "center" }}>
              {[labels.of(at + 1, items.length), after ? labels.next(after.name) : ""].filter(Boolean).join(" · ")}
            </T>
          </View>
          {arrow(at + 1, "chevronRight", labels.nextA11y, `${testID}-next`)}
        </RowView>
      ) : null}
    </View>
  );
}
