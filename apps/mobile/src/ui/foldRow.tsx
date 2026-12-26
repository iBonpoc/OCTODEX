/**
 * A line of a document that opens in place (#4495, founder 16.12: «каждая позиция — отдельная карточка… понятно, что на них можно нажимать и
 * они раскрываются»; DS §8.3а). Shut — the line's short look (DS §8.2а «Кратко»): the name (2 lines at most), under it «56′ × $12.50/ft»,
 * the sum on the right and «⌄»; from 820 the details stand under the name in one line and «кол-во × цена» is a column of its own beside the
 * sum. A tap opens it under its head (one open at a time is the owner's: `open` + `onToggle`) — the facts in full, never cut.
 * Stands in `ListGroup separate`: each line its own card (rule 12). `aside` — the line's own control beside it (an add-on's switch), a
 * neighbour of the press, never inside it (no button in a button). VoiceOver: one button, `expanded`.
 */
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import Animated, { FadeIn, FadeOut, ReduceMotion } from "react-native-reanimated";
import { component, layout, motion, size, space } from "@octo/design-tokens";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { GroupRowBody, useFlushRows } from "./groupedList";
import { Icon, Press, T } from "./primitives";
import { RowView } from "./surfaces";

/** one fact of an open line: its word on the left, the value on the right (wraps, never cut) */
export function FoldFact({ label, value, numeric, testID }: { label: string; value: string; /** a figure (quantity, price): tabular digits */ numeric?: boolean; testID?: string }) {
  return (
    <View testID={testID}>
      <RowView gap={space[3]} style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        <T v="caption" tone="mut">
          {label}
        </T>
        <T v="caption" tabular={numeric} style={{ flexShrink: 1, textAlign: "right" }}>
          {value}
        </T>
      </RowView>
    </View>
  );
}

export function FoldRow({
  title,
  qty,
  qtyNote,
  detail,
  figure,
  figureMark,
  figureTestID,
  quiet,
  whole,
  open,
  onToggle,
  onOpen,
  aside,
  hint,
  children,
  testID,
}: {
  title: string;
  /** «56′ × $12.50/ft» — under the name on a phone, its own column from 820 */
  qty?: string;
  /** a word before «кол-во × цена» (an add-on's «Дополнительно»): in the line under the name on a phone, before the details from 820 —
   *  never in the figures' column (design review #4495 №4) */
  qtyNote?: string;
  /** the details in one line under the name from 820 (on a phone — only open) */
  detail?: string;
  /** the sum on the right */
  figure?: string;
  /** the right side is a quiet word («Без цены»), not a sum */
  figureMark?: boolean;
  figureTestID?: string;
  /** a line that counts for nothing now (an add-on not chosen): the name and the sum `mut` */
  quiet?: boolean;
  /** the name read whole, never «…» — the client's own document (#5146 Б1: he signs what he reads) */
  whole?: boolean;
  open: boolean;
  onToggle: () => void;
  /** #5381: the press goes to the line's own screen instead of opening it in place — «›», no «expanded» */
  onOpen?: () => void;
  aside?: ReactNode;
  /** what the tap does, said to VoiceOver («Показать подробности» / «Скрыть подробности») */
  hint?: string;
  /** the open part: `FoldFact`s */
  children?: ReactNode;
  testID?: string;
}) {
  const { c } = useTheme();
  const { wide: wideWindow } = useDevice();
  // #5105: a row at the block's edge (`ListGroup flush`) — no side padding; a row with its own control beside it keeps the name's
  // room and drops «⌄» (the picture est1: «Deep clean after work» stands in one line)
  const flush = useFlushRows();
  const edge = flush ? 0 : space[4];
  const chevron = !(flush && aside);
  // #5105: inside a block the row is laid by the BLOCK's width, not the window's — no wider than the side panel (the list panel on
  // 1280) it stands as on a phone: the name, under it «кол-во × цена», the sum on the right
  const [blockW, setBlockW] = useState(0);
  const wide = wideWindow && !(flush && blockW > 0 && blockW <= layout.sidePanel);
  const said = [title, qtyNote, wide ? detail : undefined, qty, figure].filter(Boolean).join(", ");
  // #5146 Б1: on a phone the note and «кол-во × цена» stand on their own lines — «120 LF × $4.00» is not broken in two
  const under = wide ? [qtyNote, detail].filter(Boolean).join(" · ") || undefined : [qtyNote, qty].filter(Boolean).join("\n") || undefined;
  const sum = figure ? (
    <View testID={figureTestID} style={{ flexShrink: 0, alignItems: "flex-end" }}>
      {figureMark ? (
        <T v="caption" tone="mut" numberOfLines={1}>
          {figure}
        </T>
      ) : (
        <T v="body" w="semibold" tabular tone={quiet ? "mut" : "ink"} numberOfLines={1}>
          {figure}
        </T>
      )}
    </View>
  ) : null;
  return (
    <View testID={testID} onLayout={flush ? (e) => setBlockW(e.nativeEvent.layout.width) : undefined} style={{ backgroundColor: c.surf }}>
      <RowView gap={0} style={{ alignItems: "flex-start" }}>
        <Press
          onPress={onOpen ?? onToggle}
          accessibilityRole="button"
          accessibilityLabel={said}
          accessibilityHint={hint}
          accessibilityState={onOpen ? undefined : { expanded: open }}
          {...((onOpen ? {} : { "aria-expanded": open }) as object)}
          containerStyle={{ flex: 1, minWidth: 0 }}
        >
          <RowView gap={space[3]} style={{ alignItems: "flex-start", paddingRight: aside ? 0 : edge }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              {/* the name over «кол-во × цена» (a phone) or over the details (820+) — the row's own body (DS §8 «имя 2 + подзаголовок 1») */}
              {/* #5146 А11 (founder 23.12: «в свернутом виде… все троеточием заканчивается»), #5105 (est1): an add-on — and every line
                  inside a block — is read whole: its words take the lines they need, never «…» */}
              <GroupRowBody title={title} subtitle={under} whole={whole || flush || !!qtyNote} wrap quiet={quiet} padRight={0} />
            </View>
            {wide && qty ? (
              <View style={{ minWidth: component.figureRow.colW, alignItems: "flex-end", paddingTop: space[3], flexShrink: 0 }}>
                <T v="caption" tone="mut" tabular numberOfLines={1}>
                  {qty}
                </T>
              </View>
            ) : null}
            <View style={{ paddingTop: space[3], flexShrink: 0 }}>{sum}</View>
            {chevron ? (
              <View style={{ paddingTop: space[3], flexShrink: 0 }}>
                <Icon name={onOpen ? "chevronRight" : open ? "chevronUp" : "chevronDown"} s={size.iconSm} color={c.mut} />
              </View>
            ) : null}
          </RowView>
        </Press>
        {/* the control's first line stands with the sum's (design review #4495 №3) */}
        {aside ? <View style={{ paddingTop: space[3], paddingLeft: space[3], paddingRight: edge, flexShrink: 0 }}>{aside}</View> : null}
      </RowView>
      {open && children ? (
        <Animated.View entering={FadeIn.duration(motion.durBase).reduceMotion(ReduceMotion.System)} exiting={FadeOut.duration(motion.durFast).reduceMotion(ReduceMotion.System)}>
          <View testID={testID ? `${testID}-open` : undefined} accessibilityLiveRegion="polite" style={{ paddingHorizontal: edge, paddingBottom: space[3], gap: space[1] }}>
            {children}
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

/** #5027: its «⌄» is a column of the group — a figure row beside it keeps the same place (`ListGroup`) */
FoldRow.chevronColumn = true;
