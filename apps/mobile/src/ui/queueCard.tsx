/**
 * «Очередь дел» (DS §12.12, #5124): «Требует действия» on the Home — a low strip of cards, paged sideways by the finger. The edge of
 * the next card shows that there is more; no arrows, no counter, nothing pages by itself. At most `MAX` cards, the next one is
 * «Все N». One item — a card the whole width; the desktop (`grid`) — three side by side, no paging.
 * A card: the status with its term; under it the name, «адрес или сумма» and ONE verb 44 (yellow only on the first). The card
 * opens the record; under a bigger system text (or a narrow column) the button stands under the name.
 */
import { useState, useRef, type ComponentRef } from "react";
import { Platform, ScrollView, StyleSheet, View } from "react-native";
import { component, rhythm, space, type StatusName } from "@octo/design-tokens";
import { Button } from "./controls";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { useFontScale } from "./fontScale";
import { GroupHead, type GroupHelp } from "./groupedList";
import { NEST_OUTERS } from "./nestedRadiusPairs";
import { Press, T } from "./primitives";
import { StatusPill } from "./statusPill";
import { Card } from "./surfaces";

export interface QueueItem {
  id: string;
  status: { status: StatusName; label: string };
  name: string;
  /** «адрес или сумма» */
  line?: string;
  /** two lines for a line that names the document and why (#5632): cut, it says nothing */
  lineLines?: 2;
  /** the frame: something waits on us and time runs */
  urgent?: "warn" | "bad";
  /** what VoiceOver says before «i из N»: «Лид, Angela Rossi, ждёт 22 мин» */
  a11y: string;
  onPress: () => void;
  main: { label: string; onPress: () => void; a11y?: string; testID?: string };
  /** #5646: a question over the line («Отправили SMS?») — the words stand above the buttons */
  ask?: string;
  /** #5646: the quiet answer beside the main one; it gets where it stands (a menu opens by it) */
  second?: { label: string; onPress: (at: { x: number; y: number; w: number; h: number }) => void; a11y?: string; testID?: string };
}

/** how many records the strip holds before «Все N»; the desktop's grid holds one less */
export const QUEUE_STRIP_MAX = 4;
export const QUEUE_GRID_MAX = 3;
/** from this system text size the verb stands under the name */
const BIG_TEXT = 1.15;
const web = Platform.OS === "web";

function ActionCard({ item, width, primary, of, testID }: { item: QueueItem; width?: number; primary: boolean; of: string; testID: string }) {
  const { c } = useTheme();
  const scale = useFontScale();
  const [measured, setMeasured] = useState<number>();
  const stacked = !!item.ask || !!item.second || scale >= BIG_TEXT || (width ?? measured ?? component.actionStrip.w) < component.actionStrip.w;
  const { urgent, main, second } = item;
  const secondRef = useRef<ComponentRef<typeof View>>(null);
  const verb = <Button size="bar" full={!!second} variant={primary ? "primary" : "secondary"} label={main.label} accessibilityLabel={main.a11y} onPress={main.onPress} testID={main.testID} />;
  return (
    <View testID={testID} style={width ? { width } : { flex: 1, minWidth: 0 }} onLayout={(e) => setMeasured(e.nativeEvent.layout.width)}>
      <Card
        record
        style={[
          { flexGrow: 1 },
          urgent ? { borderWidth: component.urgentFrame, borderTopWidth: component.urgentFrame, borderColor: c.status[urgent].text, borderTopColor: c.status[urgent].text, padding: NEST_OUTERS.record.pad - component.urgentFrame } : null,
        ]}
      >
        {/* the whole card opens the record; the button stands beside it, never inside */}
        <Press testID={`${testID}-open`} onPress={item.onPress} accessibilityRole="button" accessibilityLabel={`${item.a11y}, ${of}`} containerStyle={StyleSheet.absoluteFill} style={{ flex: 1 }}>
          {null}
        </Press>
        <View pointerEvents="box-none" style={{ flexGrow: 1, justifyContent: "space-between", gap: space[1] }}>
          {/* the pill's own side padding off, so its icon stands on the name's line */}
          <View pointerEvents="none" style={{ alignSelf: "flex-start", marginLeft: -component.statusPill.padL }}>
            <StatusPill status={item.status.status} label={item.status.label} />
          </View>
          <View pointerEvents="box-none" style={{ flexDirection: stacked ? "column" : "row", alignItems: stacked ? "stretch" : "center", gap: space[2] }}>
            <View pointerEvents="none" style={stacked ? null : { flex: 1, minWidth: 0 }}>
              <T v="body" w="semibold" numberOfLines={1}>
                {item.name}
              </T>
              {item.ask ? (
                <T v="body" w="semibold" numberOfLines={2}>
                  {item.ask}
                </T>
              ) : null}
              <T v="caption" tone="mut" numberOfLines={item.lineLines ?? 1}>
                {item.line ?? "\u00a0"}
              </T>
            </View>
            {second ? (
              // DS §7.3: the quiet one left, the confirming one right, equal halves
              <View pointerEvents="box-none" style={{ flexDirection: "row", gap: space[2] }}>
                <View ref={secondRef} collapsable={false} style={{ flex: 1 }}>
                  <Button size="bar" full variant="secondary" label={second.label} accessibilityLabel={second.a11y} onPress={() => secondRef.current?.measureInWindow((x: number, y: number, w: number, h: number) => second.onPress({ x, y, w, h }))} testID={second.testID} />
                </View>
                <View style={{ flex: 1 }}>{verb}</View>
              </View>
            ) : (
              verb
            )}
          </View>
        </View>
      </Card>
    </View>
  );
}

export function QueueCard({ title, all, more, help, items, of, grid = false, testID }: {
  title: string;
  /** none — one record: nothing to open «all» of */
  all?: { label: string; onPress: () => void; testID?: string };
  /** the last tile of the strip when the records do not fit: «Все 8» */
  more: string;
  help?: GroupHelp;
  items: QueueItem[];
  /** «1 из 8», said by VoiceOver */
  of: (i: number, n: number) => string;
  /** the desktop: three side by side, no paging */
  grid?: boolean;
  testID: string;
}) {
  const phone = useDevice().device === "phone";
  const [room, setRoom] = useState(0);
  if (!items.length) return null;
  const shown = items.slice(0, grid ? QUEUE_GRID_MAX : QUEUE_STRIP_MAX);
  const card = (x: QueueItem, i: number, width?: number) => (
    <ActionCard key={x.id} item={x} width={width} primary={i === 0} of={of(i + 1, items.length)} testID={`${testID}-card`} />
  );
  const gap = rhythm.cardGap;
  const edge = rhythm.screen;
  // the phone: the token's width; wider — two cards and the edge of the third
  const w = phone
    ? Math.min(component.actionStrip.w, room - 2 * edge)
    : Math.floor((room - edge - 2 * gap - component.actionStrip.peek) / 2);
  const snap = web ? ({ scrollSnapAlign: "start" } as object) : undefined;
  return (
    <View testID={testID} style={{ gap: rhythm.headGap }}>
      <GroupHead title={title} all={all} help={help} helpTestID={`${testID}-help`} />
      {grid || items.length === 1 ? (
        <View style={{ flexDirection: "row", alignItems: "stretch", gap }}>{shown.map((x, i) => card(x, i))}</View>
      ) : (
        // bled to the screen's edges, so the next card peeks out of the right one
        <View style={{ marginHorizontal: -edge }} onLayout={(e) => setRoom(e.nativeEvent.layout.width)}>
          {room ? (
            <ScrollView
              testID={`${testID}-strip`}
              horizontal
              showsHorizontalScrollIndicator={false}
              decelerationRate="fast"
              snapToInterval={w + gap}
              style={web ? ({ scrollSnapType: "x mandatory", scrollPaddingLeft: edge } as object) : undefined}
              contentContainerStyle={{ paddingHorizontal: edge, gap, alignItems: "stretch" }}
            >
              {shown.map((x, i) => (
                <View key={x.id} style={[{ flexDirection: "row" }, snap]}>
                  {card(x, i, w)}
                </View>
              ))}
              {all && items.length > shown.length ? (
                <View style={[{ flexDirection: "row" }, snap]}>
                  <View style={{ width: w / 2 }}>
                    <Card record onPress={all.onPress} accessibilityLabel={all.label} containerStyle={{ flex: 1 }} style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
                      <View testID={`${testID}-more`}>
                        <T v="body" w="semibold">
                          {more} ›
                        </T>
                      </View>
                    </Card>
                  </View>
                </View>
              ) : null}
            </ScrollView>
          ) : null}
        </View>
      )}
    </View>
  );
}
