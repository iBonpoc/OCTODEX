import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { component, radius, rhythm, space, spaceHalf, statusIcon, type StatusName } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { accEdgeFrame } from "./accEdge";
import { cardBarMainWidth } from "./cardBarLayout";
import { Glass } from "./overlays";
import { Icon, Press, T, type IconKey } from "./primitives";
import { QueueLine } from "./queueLine";

/**
 * The pinned panel of a screen's main action (DS §8.9, Н-64): a glass bar at the bottom with the buttons — «Сохранить», «Сохранить и
 * отправить» — and, above them, a short summary (a collapsed «Итого $…»). `Screen footer={…}` pins it and leaves room under the content; on
 * a wide screen the same buttons stand in the page's own column. The buttons are always active (DS §11 п.3): a press with something missing
 * says what (the required-fields rule), a disabled main button says nothing. Not tied to any object: a form, an estimate, a job.
 * The buttons stand IN ONE ROW (the founder's «внизу делаем в ряд», О14): `second` on the left, `main` on the right, widths 2 : 3,
 * 44 high (`Button size="bar"`); with one button it takes the whole width.
 */
export function ActionBar({ main, second, summary, testID }: { main: ReactNode; second?: ReactNode; summary?: ReactNode; testID?: string }) {
  return (
    <Glass strong testID={testID} style={{ borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card, borderBottomWidth: 0, paddingHorizontal: space[4], paddingTop: space[3], paddingBottom: space[3], gap: space[2] }}>
      <QueueLine />
      {summary}
      <View style={{ flexDirection: "row", alignItems: "stretch", gap: space[2] }}>
        {second ? <View style={{ flex: 2, minWidth: 0 }}>{second}</View> : null}
        <View style={{ flex: 3, minWidth: 0 }}>{main}</View>
      </View>
    </Glass>
  );
}

/** one of Call · Text · Route on the card's bar: an icon alone (the main step needs the room for its words); `label` is the spoken name and the key */
export interface CardBarSide {
  icon: IconKey;
  label: string;
  onPress: () => void;
  /** spoken name when the label alone is not enough («Route to 12 Oak St») */
  accessibilityLabel?: string;
  testID?: string;
}
export interface CardBarMain {
  label: string;
  /** a quiet step (restore from the archive): `surf2` with the ink words, not the yellow — the yellow is for the selling step (DS §6.1а) */
  outline?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  testID?: string;
}

/**
 * The bottom bar of an object card (#4692, SPEC «Вёрстка шаблона» 18.12; the app's tab bar is hidden on cards): one quiet line of
 * hint on top — why the main step is what it is (an icon, the news in the status tone 600, the rest `mut`; screens-1/2) — then Call · Text · Route
 * (`component.cardBar.side` wide × `h` high, `surf2`, the icon alone; 2 more at each side for the finger — Android's 48) and the one yellow main step on the rest of the row
 * (`cardBarMainWidth`). No main step (a lost lead, a paid invoice) — the side buttons alone, from the left. All `radius.field`,
 * at least `component.cardBar.h` high (a large system font grows a button, never cuts its words; the main step is ONE line — its words are short, test/cardMainLabels.test.ts — and takes two only with a large system font); the bar is `surf` with a hairline on top and the home bar's room under it.
 * The words come from the card (`features/card/mainAction` decides which); nothing here knows an object.
 */
export function CardBar({ hint, side, main, testID, hintLines = 1 }: {
  /** #5105: the visit's «address · since when» takes two lines; by default one — a taller bar covers more of the page (the signature pad) */
  hintLines?: 1 | 2;
  /** `strong` — the words that carry the news, in the status tone 600 («Waiting 4 min»); `text` — the rest, `mut` («· first 15 min
   *  decide»); `icon` — what the words are about (a clock for time), else the tone's own icon */
  hint?: { strong?: string; text?: string; tone?: StatusName; icon?: IconKey };
  side: readonly CardBarSide[];
  main?: CardBarMain;
  testID?: string;
}) {
  const { c, highContrast } = useTheme();
  const insets = useSafeAreaInsets();
  const [width, setWidth] = useState(0);
  const cb = component.cardBar;
  const mainW = cardBarMainWidth(width, side.length, !!main);
  const hintIcon = hint?.icon ?? (hint?.tone ? statusIcon[hint.tone] : undefined);
  return (
    <View
      testID={testID}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{
        backgroundColor: c.surf,
        borderTopWidth: component.hairline,
        borderTopColor: c.bd,
        paddingTop: cb.padTop,
        paddingHorizontal: rhythm.screen,
        paddingBottom: Math.max(cb.padBottom, insets.bottom),
        gap: space[2],
      }}
    >
      {/* #5362: a card has no tab bar — the sync line stands in its own bar */}
      <QueueLine card />
      {hint ? (
        <View
          testID={testID ? `${testID}-hint` : undefined}
          accessible
          accessibilityLabel={[hint.strong, hint.text].filter(Boolean).join(" · ")}
          style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space[1] }}
        >
          {hintIcon ? <Icon name={hintIcon as IconKey} s={cb.hintIcon} color={hint.tone ? c.status[hint.tone].text : c.mut} /> : null}
          <T v="caption" tone="mut" numberOfLines={hintLines} style={{ flexShrink: 1, textAlign: "center" }}>
            {hint.strong ? <T v="caption" w="semibold" tone={hint.tone ?? "ink"}>{hint.strong}</T> : null}
            {hint.strong && hint.text ? " · " : null}
            {hint.text}
          </T>
        </View>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "stretch", gap: space[2] }}>
        {side.map((b) => (
          <Press
            key={b.label}
            testID={b.testID}
            onPress={b.onPress}
            // #5305: 44 wide — the finger's zone 2 wider at each side (Android asks 48); 52 high needs nothing above or below
            hitSlop={{ left: spaceHalf.hair, right: spaceHalf.hair }}
            accessibilityRole="button"
            accessibilityLabel={b.accessibilityLabel ?? b.label}
            style={{ width: cb.side, minHeight: cb.h, paddingVertical: spaceHalf.hair, borderRadius: radius.field, backgroundColor: c.surf2, alignItems: "center", justifyContent: "center", gap: spaceHalf.hair }}
          >
            <Icon name={b.icon} s={cb.icon} color={c.ink} />
          </Press>
        ))}
        {main ? (
          <Press
            testID={main.testID}
            onPress={main.onPress}
            visibleHeight={cb.h}
            containerStyle={mainW === undefined ? { flex: 1 } : { width: mainW }}
            accessibilityRole="button"
            accessibilityLabel={main.accessibilityLabel ?? main.label}
            style={{ minHeight: cb.h, borderRadius: radius.field, backgroundColor: main.outline ? c.surf2 : c.acc, ...(main.outline ? { borderWidth: component.hairline, borderColor: c.bd } : {}), alignItems: "center", justifyContent: "center", paddingHorizontal: space[2], ...(main.outline ? {} : accEdgeFrame(c, highContrast)) }}
          >
            <T v="body" w="bold" tone={main.outline ? "ink" : "onAcc"} numberOfLines={2} center style={{ fontSize: cb.mainText }}>{main.label}</T>
          </Press>
        ) : null}
      </View>
    </View>
  );
}
