import { cloneElement, createContext, useContext, useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { FieldHint, useFieldGroup, useFieldScroll, type FieldBinding } from "./requiredForm";
import { CaptionedCtx } from "./requiredCtx";
import { RequiredMark, useRequiredName } from "./requiredMark";
import { ActivityIndicator, Image, Platform, ScrollView, TextInput, View, type LayoutChangeEvent, type PressableProps, type ScrollViewInstance, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
  Easing,
} from "react-native-reanimated";
import { component, spaceHalf, font, motion, radius, space, statusGlyph, statusIcon, type StatusName, size as sizes } from "@octo/design-tokens";
import { segmentMove } from "./segmentMove";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { fillStyle, selectedFrame } from "./fill";
import { accEdgeFrame } from "./accEdge";
import { useI18nOrNull } from "@/i18n";
import { buttonPhase, buttonPressable, buttonSlow, buttonSpinner, isPending } from "./buttonBusy";
import { Icon, Press, T, type IconKey } from "./primitives";
import { SelectField } from "./selectField";
import { FIELD, type FieldType } from "./fieldTypes";
import { autoFocusLost, focusPlan, lateSelectOk } from "./fieldFocus";
import { useFontScale } from "./fontScale";
import { useInRow } from "./inRow";
import { floatsInside, framePath, labelOverhang, labelPose, labelUp, notch, restTop, showExample } from "./floatLabelRule";
import Svg, { Path as SvgPath } from "react-native-svg";
import { offsetToShow } from "./segmentedScroll";

/**
 * «Только просмотр» (spec 26 §3, 07.11: the office sees the company settings but only the director changes them).
 * Inside <ReadOnly value> fields do not take text and choice controls do not change (shown dimmed, a11y disabled).
 * Off by default — every existing screen behaves as before. Buttons that save are hidden by the screen itself.
 */
export { ReadOnly, useReadOnly } from "./readOnly";
import { toggleShape } from "./toggleShape";
import { useReadOnly } from "./readOnly";
export { fieldSpec, type FieldType } from "./fieldTypes";

/** brand marks (#1822, DS §8.0): the brand's own colours, in files — never recoloured, never a set icon */
const BRAND_MARKS = { google: require("../../assets/brand/google-g.png") } as const;

/* ---------- Button (DS: visible ≤ 36, hit 44) ---------- */
/** `outline` (review 27.11, #2935 п.3): no fill, a `hairline` edge in `dash` (≥ 3:1 on the bar's cell `surf2` and on the screen, contrast.test.ts),
 *  `ink` words — the second step beside the yellow one where the ground is itself `surf2` (the estimate bar's «Готово» by «Отправить»):
 *  a `secondary` there is the bar's own colour and reads as a bare word */
type BtnVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";
export function Button({
  label,
  onPress,
  variant = "primary",
  size,
  icon,
  disabled,
  idle,
  full,
  style,
  accessibilityLabel,
  selected,
  testID,
  grow,
  shrink,
  mark,
  oneLine,
  loading,
  waits,
  tone,
}: {
  /** #4661 PR-3 (DS Б1): «bad» — a `secondary` whose words are `status.bad.text` (the cell stays `surf2`): work goes, but nothing is
   *  deleted — «Не сохранять» of the one question; no red fill (that is `danger`, a delete). #5105: «acc» — a `ghost` whose words are
   *  `accText` («＋ Смета» at a section's title) */
  tone?: "bad" | "acc";
  /** #4661 PR-3 (DS §7.4 «Загрузка»): the screen says its work is going — the same look as a press that returns a Promise */
  loading?: boolean;
  /** a brand's own mark in place of the icon, as the brand draws it (DS §8.0: only the sign-in screen — «Продолжить с Google», #1822) */
  mark?: "google";
  /** the words on one line even in the bar size (44 high): the sign-in buttons stay one height with a large font (#1822, DS §8.0) */
  oneLine?: boolean;
  /** #4750: a button that gives way in a tight row (the canvas header's name): shrinks to nothing wide. First its side room gives way (from `space[3]`
   *  down to `space[1]`, #5149: «Привязать» is whole at 375), only then the words are cut with «…» */
  shrink?: boolean;
  /** takes the rest of its row (`flex: 1` of the touch target): the main one of a two-line editor bar (round 2 М1) */
  grow?: boolean;
  label: string;
  onPress?: () => unknown;
  /** #4661 PR-3 (DS §7.4): the press returns a Promise of work that needs the server (a payment, a send) and the button follows it —
   *  a spinner after 0.3 s, no second press until it ends; a refusal — the screen's toast. Off by default: a Promise that waits for the
   *  person (a share sheet) is not work; a local save never waits (rule 6) */
  waits?: boolean;
  variant?: BtnVariant;
  /** a quick choice that is the chosen one (DateField's «Завтра»): read as pressed / selected */
  selected?: boolean;
  /** "bar": a button of the pinned action bar (DS §8.9) — 44 high, a label in two lines grows it instead of being cut */
  size?: "sm" | "md" | "phone" | "bar";
  icon?: IconKey;
  disabled?: boolean;
  /** nothing to do yet (DS §7.4, #4120): not pressable and grey (`surf2`, `mut`) — not the yellow dimmed; e.g. «Сохранить» before an edit */
  idle?: boolean;
  full?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const { c, highContrast } = useTheme();
  const { wide } = useDevice();
  // the boot layer and the crash screen draw a Button above I18nProvider (#4696): its waiting words are read softly — they show only while it waits
  const i18n = useI18nOrNull();
  const t = (key: "btn.busy" | "btn.slow") => i18n?.t(key) ?? "";
  const busy = useButtonBusy(onPress, !!loading, !!waits);
  const slow = buttonSlow(busy.phase);
  // the spinner in the words' place; after 10 s with no answer — beside the words «Ждём ответа сервера» (DS §7.4)
  const spinner = buttonSpinner(busy.phase) && !slow;
  const bar = size === "bar";
  if (LOOK && variant === "primary" && (bar || full)) icon = undefined;
  const h = bar ? (LOOK ? PROTO.mainH : component.mainBar) : component.button[size ?? (wide ? "md" : "phone")];
  // DS §12.12 («Кнопки»): a capsule 40, 15/700, the icon 18; the pair — the filled yellow + the dark cell `surf2` with yellow words
  // (`accText`, ≥ 4.5:1 in both themes, contrast.test.ts) + a round icon 40; no frames
  // DS §7.4 (#4120): the main one with nothing to do yet (`idle`, «Сохранить» before an edit) is the cell `surf2` with `mut` words in
  // both themes — the yellow under `dimOpacity` read as off in the light theme and as on (a dull gold) in the dark one. A main one
  // switched off while busy (sending) keeps its yellow — only `idle` greys it
  const off = !!idle && variant === "primary";
  const bg = off
    ? c.surf2
    : variant === "primary" ? c.acc : variant === "secondary" ? c.surf2 : variant === "danger" ? c.status.bad.fill : "transparent";
  const fg = off ? c.mut : variant === "primary" ? c.onAcc : variant === "secondary" ? (tone === "bad" ? c.status.bad.text : c.accText) : variant === "danger" ? c.status.bad.on : tone === "acc" ? c.accText : c.ink;
  return (
    <Press
      testID={testID}
      onPress={busy.press}
      // while the press goes: not pressable, but not dimmed — it is working, not off (DS §7.4)
      disabled={disabled || idle || !buttonPressable(busy.phase)}
      undimmed={off || !buttonPressable(busy.phase)}
      visibleHeight={h}
      containerStyle={grow ? { flex: 1 } : shrink ? { flexShrink: 1, minWidth: 0 } : undefined}
      accessibilityRole="button"
      accessibilityLabel={spinner ? `${accessibilityLabel ?? label}, ${t("btn.busy")}` : slow ? `${accessibilityLabel ?? label}, ${t("btn.slow")}` : (accessibilityLabel ?? label)}
      {...(busy.phase !== "idle" ? ({ accessibilityState: { busy: true }, "aria-busy": true } as object) : null)}
      {...(selected !== undefined ? ({ accessibilityState: { selected, disabled: !!disabled }, "aria-pressed": selected } as object) : null)}
      style={[
        {
          minHeight: h,
          paddingHorizontal: space[4],
          borderRadius: radius.button,
          ...(bar ? { paddingVertical: space[1] } : null),
          backgroundColor: bg,
          // DS: no frame on any button — the words identify it (WCAG 1.4.11 asks no edge of a control told by its label); the one
          // exception is `outline` (no fill of its own on a `surf2` ground — its edge is what shows it, Д-кнопка-7);
          // #4661 (founder 18.12, «Дизайн-аудит GoRix» п.5): the yellow fill has its dark `accEdge` 1 in both themes, 2 under the
          // system's «Повышение контраста» (#2935 п.2); was #2363 F36 — no edge but under that setting
          ...(variant === "primary" && !off
            ? accEdgeFrame(c, highContrast)
            : variant === "outline"
              ? { borderWidth: component.hairline, borderColor: c.dash }
              : { borderWidth: 0, borderColor: "transparent" }),
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: space[2],
          alignSelf: full || grow || shrink ? "stretch" : "flex-start",
          ...(shrink ? { flexShrink: 1, minWidth: 0, overflow: "hidden" as const, paddingHorizontal: space[1], gap: 0 } : null),
        },
        style,
      ]}
    >
      {shrink ? <View style={GIVES_WAY} /> : null}
      {/* the icon keeps its size: in a narrow button (the left one of a pinned bar) the words wrap, the icon never shrinks to a dot (#1474) */}
      {slow ? <ActivityIndicator testID={testID ? `${testID}-slow` : undefined} color={fg} size="small" /> : icon ? (
        <View style={{ flexShrink: 0, opacity: spinner ? 0 : 1 }}>
          <Icon name={icon} s={component.button.glyph} color={fg} />
        </View>
      ) : mark ? (
        <Image source={BRAND_MARKS[mark]} style={{ width: sizes.iconSm, height: sizes.iconSm, flexShrink: 0, opacity: spinner ? 0 : 1 }} accessibilityIgnoresInvertColors />
      ) : null}
      {/* the words stay laid out under the spinner (unseen): the button keeps its width while it works (DS §7.4) */}
      <T v="button" style={[bar ? { color: fg, flexShrink: 1, textAlign: "center" } : shrink ? { color: fg, flexShrink: 1, minWidth: 0 } : { color: fg }, spinner ? { opacity: 0 } : null]} numberOfLines={bar && !oneLine ? 2 : 1}>
        {slow ? t("btn.slow") : label}
      </T>
      {shrink ? <View style={GIVES_WAY} /> : null}
      {spinner ? (
        <View testID={testID ? `${testID}-busy` : undefined} pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={fg} size="small" />
        </View>
      ) : null}
    </Press>
  );
}

/** `shrink`: the side room beyond `space[1]` — it gives way long before the words do */
const GIVES_WAY = { width: space[3] - space[1], flexShrink: 1_000_000 };

/** #4661 PR-3: the press's own clock — a `waits` press's Promise is followed until it ends; `loading` from the screen the same way */
function useButtonBusy(onPress: (() => unknown) | undefined, loading: boolean, waits: boolean) {
  // when the press's work (or the screen's `loading`) began; null — nothing goes
  const [since, setSince] = useState<number | null>(null);
  const [loadSince, setLoadSince] = useState<number | null>(null);
  const [, tick] = useState(0);
  const live = useRef(true);
  useEffect(() => () => { live.current = false; }, []);
  useEffect(() => setLoadSince(loading ? Date.now() : null), [loading]);
  const from = since ?? loadSince;
  useEffect(() => {
    if (from === null) return;
    const a = setTimeout(() => tick((n) => n + 1), motion.spinnerDelayMs);
    const b = setTimeout(() => tick((n) => n + 1), motion.actionTimeoutMs);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [from]);
  const phase = buttonPhase({ busy: from !== null, elapsedMs: from === null ? 0 : Date.now() - from });
  const press = () => {
    const r = onPress?.();
    if (!waits || !isPending(r)) return;
    setSince(Date.now());
    // done or refused — the words are back; a refusal is the screen's to tell (a toast 12.4, DS §15.2)
    const end = () => { if (live.current) setSince(null); };
    r.then(end, end);
  };
  return { phase, press: onPress ? press : undefined };
}

export function IconButton({
  icon,
  onPress,
  label,
  active,
  tone,
  bare,
  size,
  testID,
  iconTurn,
  glyph,
  onLongPress,
  accessibilityValue,
  accessibilityHint,
  accessibilityActions,
  onAccessibilityAction,
  badge,
}: {
  /** #4792: a round count on the corner (the photos of a measurement): `ink` with its number in `bg` by default (a `tone` — that status's fill and `on`);
   *  none at 0, «99+» past 99; testID `<testID>-badge`. The count is read in the label by the screen. Default colour — `ink` with the number in `bg` */
  badge?: { n: number; tone?: StatusName };
  icon: IconKey;
  /** #4093 п.б (founder 11.12: «кнопка PDF… я не могу её найти»): a short word in the circle instead of the icon — «PDF», the
   *  document the circle opens (DS §9 «IconButton»: ≤ 3 letters, `micro` bold); the icon stays its key for the rules of one icon */
  glyph?: string;
  onPress?: () => void;
  label: string;
  active?: boolean;
  /** «bad»: a dangerous small action (the «⊖» of a repeated value, DS §9 А14а) — the icon `status.bad.text` */
  tone?: "acc" | "plain" | "bad";
  /** no plate: the icon alone, visible `valueIcon` 22, the box 44 × 44 (iOS Contacts' «⊖», DS §9 А14а) */
  bare?: boolean;
  /** DS §12.12 «Круглые кнопки»: `card` — 32 inside a card (the timer's «⌃», a row's call); `bar` — 44, beside a main button of 44 (one height in a row, #4804); default 40 (the zone is 44 either way) */
  size?: "card" | "bar";
  testID?: string;
  /** the icon turned by this angle (radians, clockwise on the screen), live on the UI thread — a compass on a turnable drawing: its
   *  needle points to the drawing's north while the view turns (#4101, DS §9 «IconButton»). None — the icon stands upright, as always */
  iconTurn?: SharedValue<number>;
  /** #4210, DS §9 «IconButton»: an optional long press — a quicker way to what presses reach too (the compass: north up at once), never
   *  the only way; the press is not fired after it. None — the button has no long press, as always */
  onLongPress?: () => void;
  /** what the button stands at, read after its label (the compass: «Сверху: восток») — the label stays the action */
  accessibilityValue?: PressableProps["accessibilityValue"];
  accessibilityHint?: string;
  /** a named action for VoiceOver's rotor / TalkBack's actions (a long press's action has its own name — «longpress» is not in the rotor) */
  accessibilityActions?: PressableProps["accessibilityActions"];
  onAccessibilityAction?: PressableProps["onAccessibilityAction"];
}) {
  const { c, highContrast } = useTheme();
  // the web: RN Web's Pressable drops `accessibilityValue` — the same text as `aria-valuetext` (as `arcColorPicker`), read by screen readers there
  const a11y = { onLongPress, accessibilityValue, "aria-valuetext": accessibilityValue?.text, accessibilityHint, accessibilityActions, onAccessibilityAction };
  const s = size === "card" ? component.roundButton.card : size === "bar" ? component.mainBar : component.roundButton.header;
  if (bare)
    return (
      <Press
        testID={testID}
        onPress={onPress}
        {...a11y}
        visibleHeight={s}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={{ width: sizes.hitMin, minHeight: sizes.hitMin, alignItems: "center", justifyContent: "center" }}
      >
        <Icon name={icon} s={component.valueIcon} color={tone === "bad" ? c.status.bad.text : c.ink} />
      </Press>
    );
  // yellow is the main action only (tone «acc»); a switched-on button (a pinned note) is «Заливка», like every chosen thing (DS §9,
  // «Выделение выбранного», #1416)
  const filled = tone === "acc";
  const btn = (
    <Press
      testID={testID}
      onPress={onPress}
      {...a11y}
      visibleHeight={s}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={active !== undefined ? { selected: active } : undefined}
      style={{
        width: s,
        height: s,
        borderRadius: radius.iconButton,
        alignItems: "center",
        justifyContent: "center",
        // DS: a round button is a cell on its card, no frame
        backgroundColor: filled ? c.acc : c.surf2,
        ...(filled ? accEdgeFrame(c, highContrast) : { borderWidth: 0 }),
        // a toggle: off — no plate, `mut` icon; on — «Заливка» (the same as a chosen chip or tab)
        ...(active === false ? { backgroundColor: "transparent", borderWidth: 0 } : null),
        ...(active && !filled ? fillStyle(c) : null),
      }}
    >
      {glyph ? (
        <T v="micro" w="bold" style={{ color: filled ? c.onAcc : c.ink }} numberOfLines={1}>
          {glyph}
        </T>
      ) : iconTurn ? (
        <TurnedIcon turn={iconTurn}>
          <Icon name={icon} s={size === "card" ? component.button.glyph : sizes.iconMd} color={filled ? c.onAcc : tone === "bad" ? c.status.bad.text : active === false ? c.mut : c.ink} />
        </TurnedIcon>
      ) : (
        <Icon name={icon} s={size === "card" ? component.button.glyph : sizes.iconMd} color={filled ? c.onAcc : tone === "bad" ? c.status.bad.text : active === false ? c.mut : c.ink} />
      )}
    </Press>
  );
  const count = badge ? (!(badge.n > 0) ? null : badge.n > 99 ? "99+" : String(Math.floor(badge.n))) : null;
  if (!count) return btn;
  // a count must be seen on the plate in both themes: the neutral status fill is as quiet as the plate — default is the ink (inverted, as a chosen tool);
  // a tone is the status's own fill
  const fillOf = badge?.tone ? c.status[badge.tone].fill : c.ink;
  const onOf = badge?.tone ? c.status[badge.tone].on : c.bg;
  return (
    <View>
      {btn}
      <View
        testID={testID ? `${testID}-badge` : undefined}
        pointerEvents="none"
        style={{ position: "absolute", top: -space[1], right: -space[1], minWidth: component.chip.h, height: component.chip.h, paddingHorizontal: space[1], borderRadius: radius.round.count, backgroundColor: fillOf, alignItems: "center", justifyContent: "center" }}
      >
        <T v="micro" w="semibold" tabular capped style={{ color: onOf }}>
          {count}
        </T>
      </View>
    </View>
  );
}

/** `IconButton iconTurn`: the icon turned live (a shared value — no re-render while the fingers turn the view) */
function TurnedIcon({ turn, children }: { turn: SharedValue<number>; children: ReactNode }) {
  const st = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}rad` }] }));
  return <Animated.View style={st}>{children}</Animated.View>;
}

/* ---------- StatusChip (DS §3.1 п.10: color = status, always icon + word, no plate) ---------- */
/**
 * A status in a row or a total: the icon of its own shape and the coloured word, no plate and no frame (founder 17.12, #4586,
 * #4589). `soft` is the old name of this look — every chip is it now; the prop stays so the old calls in the modules need no edit.
 */
export function StatusChip({ status, label, draft }: { status: StatusName; label: string; /** @deprecated every chip is quiet now (#4589) */ soft?: boolean; draft?: boolean }) {
  const { c } = useTheme();
  const fg = c.status[status].text;
  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={label}
      style={{
        minHeight: component.chip.h,
        paddingHorizontal: component.chip.px,
        borderRadius: radius.badge,
        flexDirection: "row",
        alignItems: "center",
        gap: space[1],
        alignSelf: "flex-start",
        // a long word (RU / ES, a bigger system font) wraps inside the chip, it is never cut (#1303)
        maxWidth: "100%",
        paddingVertical: spaceHalf.hair,
      }}
    >
      <Icon name={statusGlyph(status, draft)} s={sizes.iconSm} color={fg} />
      <T v="caption" w="semibold" style={{ color: fg, flexShrink: 1 }}>
        {label}
      </T>
    </View>
  );
}

/* ---------- Toggle (spring knob) ---------- */
/**
 * The switch (DS §9 А5): 42 × 24, knob 18 (`component.switch`), on — the yellow track and the dark knob `onAcc` (≈ 18:1; white on
 * yellow ≈ 1.08:1 — never). Only inside `ToggleRow` (spec 56 wave 1а, guard choiceControls.test.ts): the row is the one element
 * a finger and the screen reader meet; there the switch is `part` — drawn, not pressed. The old places alone keep the pressable one.
 */
export function Toggle({ on, onChange, label, disabled, part }: { on: boolean; onChange?: (v: boolean) => void; label: string; /** the switch is there but does not answer (a client without tax): pale, skipped by Tab, read as «disabled» */ disabled?: boolean; /** drawn inside `ToggleRow`: the row presses and speaks, the switch is a picture */ part?: boolean }) {
  const { c } = useTheme();
  const ro = useReadOnly();
  const reduce = useReducedMotion();
  const { w, h, knob } = component.switch;
  const shape = toggleShape(component.switch);
  // inside the 1-px edge: (24 − 18) / 2 − 1 = 2 on each side; the knob travels the rest of the width
  const pad = (h - knob) / 2 - 1;
  const travel = w - knob - pad * 2 - 2;
  const x = useSharedValue(on ? travel : 0);
  useEffect(() => {
    const to = on ? travel : 0;
    x.value = reduce ? to : withSpring(to, motion.spring);
  }, [on, reduce, travel, x]);
  const a = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const track: ViewStyle = {
    width: w,
    height: h,
    borderRadius: shape.track,
    borderWidth: 1,
    borderColor: c.bd,
    // #4661 (founder 18.12, «Дизайн-аудит GoRix» п.5): off — the light knob `knobOff` on the opaque `trackOff`; on — `onAcc` on `acc`.
    // Was: off — the knob `ink` on the translucent `track` (in the light theme a dark knob, like the «on» one)
    backgroundColor: on ? c.acc : c.trackOff,
    padding: pad,
    justifyContent: "center",
  };
  const knobView = <Animated.View style={[{ width: knob, height: knob, borderRadius: shape.knob, backgroundColor: on ? c.onAcc : c.knobOff }, a]} />;
  if (part)
    return (
      <View testID="toggle-part" pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={track}>
        {knobView}
      </View>
    );
  return (
    <Press
      onPress={() => onChange?.(!on)}
      disabled={ro || disabled}
      visibleHeight={h}
      accessibilityRole="switch"
      accessibilityState={{ checked: on, disabled: ro || !!disabled }}
      // web: a switch is read by aria-checked (as the radio below); without it the state is silent there (P4c)
      {...({ "aria-checked": on, "aria-disabled": ro || !!disabled || undefined } as object)}
      accessibilityLabel={label}
      style={[track, { opacity: disabled ? component.dimOpacity : 1 }]}
    >
      {knobView}
    </Press>
  );
}

/**
 * The switch between the views of one screen («Переписка · Звонки», «Заказы · Поставщики»; DS §9 А1) — for `Screen views`, right
 * under the title. Not a filter: it changes what the screen is about, a filter narrows one list (that is FilterBar). Two or three
 * views; across the phone (the founder's picture, #5230), by its words from 820.
 */
export function ViewSwitch<K extends string>({ items, value, onChange, testID }: {
  items: [{ key: K; label: string }, { key: K; label: string }] | [{ key: K; label: string }, { key: K; label: string }, { key: K; label: string }];
  value: K;
  onChange: (k: K) => void;
  testID: string;
}) {
  const { wide } = useDevice();
  return <Segmented full={!wide} items={items} value={value} onChange={onChange} testID={testID} />;
}

/* ---------- Segmented: "liquid" fill stretches to the new item (160ms) then settles with a spring (420ms) ---------- */
export function Segmented<K extends string>({
  items,
  value,
  onChange,
  full,
  scroll,
  testID,
  radio,
  label,
  equal,
  accent,
  onCard,
}: {
  items: { key: K; label: string }[];
  value: K;
  onChange: (k: K) => void;
  full?: boolean;
  /** each tab gets `<testID>-<key>` (tests find a tab by it, not by its words — CHECKS §9 п.2) */
  testID?: string;
  /** many tabs: one line that scrolls sideways on a narrow phone (the page itself never scrolls sideways) */
  scroll?: boolean;
  /** a choice of a value in a form (not tabs of a screen): read as a radio group (#1095: ChoiceChips with a few options) */
  radio?: boolean;
  /** what the group is a choice of — read with the group (the caption above it is not tied to it) */
  label?: string;
  /** with `full`: every segment the same width — a column under each lines up with it (the totals of the options, DS §8.10) */
  equal?: boolean;
  /** DS §12.12: the chosen segment is the screen's ONE yellow fill (the Plan's «День»); without it the chosen is the neutral cell
   *  `surf3` — a screen has one yellow fill (oneAccent.test.ts counts it) */
  accent?: boolean;
  /** inside a card (a totals row, DS §8.7а): the track is `track` (the card's `surf` would hide it) and no segment is narrower than
   *  `size.hitMin` (a one-sign «%» / «$» next to «Выкл.» — a miss must not switch a value off) */
  onCard?: boolean;
}) {
  const ro = useReadOnly();
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const [layouts, setLayouts] = useState<Record<string, { x: number; w: number }>>({});
  const left = useSharedValue(0);
  const width = useSharedValue(0);
  const ready = Object.keys(layouts).length === items.length;
  const placed = useRef<K | undefined>(undefined);
  // scroll: the line follows the selected tab (a remembered tab past the edge is brought into view)
  const strip = useRef<ScrollViewInstance>(null);
  const view = useRef({ w: 0, offset: 0 });
  const [viewW, setViewW] = useState(0);
  useEffect(() => {
    const l = layouts[value];
    if (!scroll || !l || !viewW) return;
    // the line's width from the tabs themselves (not a separate content-size event that may come later)
    const content = Math.max(...Object.values(layouts).map((x) => x.x + x.w)) + component.segmented.pad;
    const to = offsetToShow(l, { ...view.current, content }, space[3]);
    if (to !== null) strip.current?.scrollTo({ x: to, animated: !reduce });
  }, [scroll, value, layouts, viewW, reduce]);

  useEffect(() => {
    const l = layouts[value];
    // #5065: no segment is the value (a sum of one's own among the quick ones) — the frame goes, it does not stay on the last chosen
    if (!l) {
      if (ready) width.value = 0;
      return;
    }
    const how = segmentMove({ was: placed.current, value, reduce, hasFrame: width.value !== 0 });
    placed.current = value;
    if (how === "snap") {
      left.value = l.x;
      width.value = l.w;
      return;
    }
    const fromL = left.value;
    const fromR = left.value + width.value;
    const spanL = Math.min(fromL, l.x);
    const spanR = Math.max(fromR, l.x + l.w);
    const stretch = { duration: motion.liquidStretch, easing: Easing.bezier(...motion.easeOut) };
    const settle = { duration: motion.liquidSettle, easing: Easing.bezier(...motion.easeLiquid) };
    left.value = withSequence(withTiming(spanL, stretch), withTiming(l.x, settle));
    width.value = withSequence(withTiming(spanR - spanL, stretch), withTiming(l.w, settle));
  }, [value, layouts, ready, reduce, left, width]);

  const pill = useAnimatedStyle(() => ({ left: left.value, width: width.value }));
  const { h, pad } = component.segmented;
  // on a card's `track` the neutral chosen is the card's own `surf` framed by `bdField` (≥ 3:1, WCAG 1.4.11) — `surf3` on `track`
  // read about 1:1 in the dark (design review of #2454)
  const chosenBg = "transparent"; // #4890 «Е»: the chosen is framed, not filled
  // DS §12.12: a segment across the width shares it equally (a form's radio keeps its labels' widths, they give way instead)
  const same = equal || (full && !scroll && !radio);
  const chosenFg = c.ink;
  const bar = (
    <View
      accessibilityRole={radio ? "radiogroup" : "tablist"}
      accessibilityLabel={label}
      style={{
        minHeight: h,
        padding: pad,
        borderRadius: radius.segment,
        // DS §12.12 «Сегмент»: the track is a card (`surf` + the top highlight), 3 inside
        backgroundColor: onCard ? c.track : c.surf,
        borderTopWidth: onCard ? 0 : component.hairline,
        borderTopColor: c.hl,
        flexDirection: "row",
        alignSelf: full ? "stretch" : "flex-start",
      }}
    >
      {ready && layouts[value] ? (
        <Animated.View
          testID={testID ? `${testID}-frame` : undefined}
          // the chosen: a framed cell, no fill (#4890 «Е»); `accent` is a no-op now
          style={[{ position: "absolute", top: pad, bottom: pad, borderRadius: radius.segment, backgroundColor: chosenBg, ...selectedFrame(c) }, pill]}
        />
      ) : null}
      {items.map((it) => {
        const sel = it.key === value;
        return (
          <Press
            key={it.key}
            testID={testID ? `${testID}-${it.key}` : undefined}
            onPress={() => onChange(it.key)}
            disabled={ro}
            // the zone is counted from the segment itself (the track less its inset): from the track it came to 38, not 44
            visibleHeight={h - pad * 2}
            containerStyle={same ? { flex: 1 } : onCard ? { minWidth: sizes.hitMin } : undefined}
            accessibilityRole={radio ? "radio" : "tab"}
            accessibilityState={radio ? { selected: sel, checked: sel } : { selected: sel }}
            // react-native-web does not read accessibilityState: the reader is told in its own words
            {...((radio ? { "aria-checked": sel } : { "aria-selected": sel }) as object)}
            onLayout={(e: LayoutChangeEvent) => {
              const { x, width: w } = e.nativeEvent.layout;
              setLayouts((p) => (p[it.key]?.x === x && p[it.key]?.w === w ? p : { ...p, [it.key]: { x, w } }));
            }}
            style={{
              minHeight: h - pad * 2,
              paddingHorizontal: space[3],
              justifyContent: "center",
              ...(same || onCard ? { alignItems: "center" } : null),
              // a choice in a form never grows past its card: the labels give way, they do not push the segment out (a totals row's
              // three short labels never need it — shrunk, the track ended before «$», CRM review of #2454)
              ...(radio && !onCard ? { flexShrink: 1 } : null),
              borderRadius: radius.segment,
              backgroundColor: !ready && sel ? chosenBg : "transparent",
            }}
          >
            <T v="caption" w="semibold" style={{ color: sel ? chosenFg : c.mut }} numberOfLines={1}>
              {it.label}
            </T>
          </Press>
        );
      })}
    </View>
  );
  // scroll: a fixed track (`radius.segment`) the width of the screen; the tabs slide inside it, its rounded ends never get cut
  return scroll ? (
    <View style={{ alignSelf: "stretch", borderRadius: radius.segment, overflow: "hidden", backgroundColor: c.surf }}>
      <ScrollView
        ref={strip}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        scrollEventThrottle={16}
        onScroll={(e) => {
          view.current.offset = e.nativeEvent.contentOffset.x;
        }}
        onLayout={(e) => {
          view.current.w = e.nativeEvent.layout.width;
          setViewW(e.nativeEvent.layout.width);
        }}
      >
        {bar}
      </ScrollView>
    </View>
  ) : (
    bar
  );
}

/* ---------- Tag: neutral label on a client (never coloured: colour is only for statuses) ---------- */
export function TagChip({ label, onPress }: { label: string; onPress?: () => void }) {
  const { c } = useTheme();
  const body = (
    <View
      style={{
        minHeight: component.button.sm,
        paddingHorizontal: space[3],
        borderRadius: radius.filter,
        borderWidth: 1,
        borderColor: c.bd,
        backgroundColor: c.surf2,
        justifyContent: "center",
      }}
    >
      <T v="caption" numberOfLines={1}>
        {label}
      </T>
    </View>
  );
  if (!onPress) return body;
  return (
    <Press onPress={onPress} visibleHeight={component.button.sm} accessibilityRole="button" accessibilityLabel={label}>
      {body}
    </Press>
  );
}

/* ---------- Avatar (initials) ---------- */
export function Avatar({ initials, s = component.avatar.md, sub }: { initials: string; s?: number; sub?: boolean }) {
  const { c } = useTheme();
  return (
    <View
      style={{
        width: s,
        height: s,
        borderRadius: radius.round.avatar,
        backgroundColor: c.surf2,
        borderWidth: 1,
        borderColor: c.bd,
        borderStyle: sub ? "dashed" : "solid",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <T v={s < 32 ? "micro" : "caption"} w="semibold">
        {initials}
      </T>
    </View>
  );
}

/* ---------- MetaTag: a neutral count or fact (not a status — rule 2); its own icon (spec 06 §0a) ---------- */
/** `field` (#5105, DS §12.13.0): the tag of a record's head — the field's frame `bdField`, so it reads as a thing and not as a word of
 *  the line; `menu` — «⌄»: a tap on it (the screen's `Press`) opens the tags */
export function MetaTag({ label, icon, field, menu }: { label: string; icon?: IconKey; field?: boolean; menu?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space[1], minHeight: component.chip.h, paddingHorizontal: component.chip.px, borderRadius: radius.badge, borderWidth: component.hairline, borderColor: field ? c.bdField : c.bd }}>
      {icon ? <Icon name={icon} s={sizes.iconXs} color={c.mut} /> : null}
      <T v="caption" w="medium" numberOfLines={1} style={{ color: icon ? c.ink : c.mut }}>
        {label}
      </T>
      {menu ? <Icon name="chevronDown" s={sizes.iconXs} color={c.mut} /> : null}
    </View>
  );
}

/* ---------- ProgressBar: progress in words and a number, never a bar (founder 21.11: «полосу прогресса убрать вообще») ---------- */
export function progressText(value: number, max: number, label?: string): string {
  const pct = max ? Math.round(Math.min(100, (value / max) * 100)) : 0;
  // #2363 F38: nothing done yet — no «· 0 %» (the caller says «4 пункта»); the number and «%» never part (U+202F narrow no-break
  // space), «·» stays with its neighbours (U+00A0)
  if (value === 0 && label) return label;
  return `${label ?? `${value} / ${max}`}\u00A0· ${pct}\u202F%`;
}
/** DS §12.12 «Прогресс»: only words and a number — «3 из 5 · 62 %» 15/700 on the right, what it is of («Работа», `caption`) 12/600 `mut` on the left */
export function ProgressBar({ value, max, label, caption }: { value: number; max: number; label?: string; caption?: string }) {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={caption} accessibilityValue={{ min: 0, max, now: value }} style={{ flexDirection: "row", alignItems: "baseline", justifyContent: caption ? "space-between" : "flex-start", gap: space[3] }}>
      {caption ? (
        <T v="micro" tone="mut" numberOfLines={1} style={{ flexShrink: 1 }}>
          {caption}
        </T>
      ) : null}
      <T v="body" w="bold" numberOfLines={1}>
        {progressText(value, max, label)}
      </T>
    </View>
  );
}

/* ---------- Stepper (visit steps): a line of words, done ones with a check — no bars ---------- */
export function Steps({ labels, current }: { labels: string[]; current: number }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space[1] }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: labels.length, now: current }}>
      {labels.map((l, i) => {
        const done = i < current;
        const now = i === current;
        return (
          <View key={l} style={{ flexDirection: "row", alignItems: "center", gap: spaceHalf.hair }}>
            {i > 0 ? <Icon name="chevronRight" s={sizes.iconXs} color={c.mut} /> : null}
            {done ? <Icon name="check" s={sizes.iconXs} color={c.status.ok.text} /> : null}
            <T v="caption" tone={now ? "ink" : "mut"} w={now ? "semibold" : "medium"} numberOfLines={1}>
              {l}
            </T>
          </View>
        );
      })}
    </View>
  );
}


/* ---------- TextField (phone 44, wide 34) ---------- */

/**
 * an icon inside a field on the right (DS §11 п.18): a helper («Вставить», «Очистить») or, in a composer, the field's own
 * «Отправить» (`strong` — `ink`, the rest `mut`; `disabled` — nothing typed yet) and a menu button (`menu`: «Кто видит»)
 */
export interface FieldAction {
  icon: IconKey;
  label: string;
  onPress: () => void;
  testID?: string;
  disabled?: boolean;
  strong?: boolean;
  menu?: boolean;
}

import { LOOK, PROTO, useInGroup } from "./formLook";

export function TextField({
  value,
  onChangeText,
  type,
  placeholder,
  label,
  icon,
  multiline,
  rows,
  wrap,
  onSubmit,
  autoFocus,
  selectOnFocus,
  focusNow,
  chain,
  onFocus,
  field,
  error,
  testID,
  prefix,
  suffix,
  accessoryID,
  onBlurText,
  a11yLabel,
  action,
  big,
  float = true,
  invalid,
  attention,
  required: requiredProp,
  hint,
  headline,
}: {
  /** прототип #5562, вид A: главное поле окна крупно и без рамки */
  headline?: boolean;
  value: string;
  onChangeText: (s: string) => void;
  /** what the field holds: keyboard, autofill and formatting follow from it */
  type: FieldType;
  placeholder?: string;
  /** screen-reader name when the placeholder is an example ("(555) 555-0100") */
  label?: string;
  icon?: IconKey;
  multiline?: boolean;
  /** a multi-line field: how many lines it shows empty (2 by default); it grows with the text either way */
  rows?: 1 | 2;
  /** #5481: one value that may be long (a line's name): empty one line, it grows by words; no line breaks in it — Enter does what it
   *  does in a one-line field (`onSubmit`, the keyboard goes), pasted breaks become a space */
  wrap?: boolean;
  /** return key on the keyboard */
  onSubmit?: () => void;
  /** focus (and the keyboard) as soon as the field appears — a sheet opened for one value */
  autoFocus?: boolean;
  /** the text is selected when the field gets the focus: a typed digit replaces a prefilled value */
  selectOnFocus?: boolean;
  /** a counter: each time it grows the field takes the focus AT ONCE (no sheet-opening wait) and selects its text — the next field of a chain; the keyboard stays up (#1316) */
  focusNow?: number;
  /** a field of a chain (feet → inches): the keyboard's key says «next» and keeps the focus on submit — no close-and-open of the keyboard (Android, #1316) */
  chain?: boolean;
  /** the field took the focus (a tap, or `focusNow`) */
  onFocus?: () => void;
  /** a required field of a form (`useRequiredForm().field(id)`): its error, its place for the scroll, its focus */
  field?: FieldBinding;
  /** «что вписать» under the field: alert + text, the frame `status.bad.text` (≥ 3:1, #3760; DS §11 п.2; the form gives it through `field`) */
  error?: string;
  testID?: string;
  /** the unit sign inside the field: «$» before the number, «%» / «ft» / «ea» after it (`mut`, DS А6.2) */
  prefix?: string;
  suffix?: string;
  /** iOS: the bar above the keyboard (`nativeID` of an InputAccessoryView), the number keyboard has no «Готово» */
  accessoryID?: string;
  /** the person leaves the field */
  onBlurText?: () => void;
  /** screen-reader name with the unit («Цена, долларов») */
  a11yLabel?: string;
  /**
   * the field's helper action («Вставить», «Очистить», «Показать»): an icon inside the field on the right, no words, no plate;
   * a real 44 × 44 touch box (the web has no hitSlop), `label` for the screen reader and the web's hover hint (DS §11 п.18, #1411)
   */
  action?: FieldAction | FieldAction[];
  /** DS §12.12 «Шторка» (the sum of «Принять оплату», #2217): the one value of a sheet typed large — 22/700 tabular, the frame as tall
   *  as a pinned button (`button.hit` 44 on every width) */
  big?: boolean;
  /** ON by default (#5481, founder 26.12: «должно быть так везде»); `false` — only a field inside a row that names it (DS §11 п.5).
   *  #3430 (founder 02.12, #3478): `label` is drawn inside the field and goes up on focus / value (DS §11 п.5); the example
   *  (`placeholder`) shows only in a focused empty field, once the label has left; the focus frame `ink` 2; the field 44 phone / 40 wide */
  float?: boolean;
  /** #3760: the frame says «wrong» with no words under the field — the words are the group's (`Anchored frame={false}`: «Нужен
   *  телефон или email» under the phones); the frame is on the field itself, not around its row */
  invalid?: boolean;
  /** #5146 (founder 23.12: «окошко подсвечивалось оранжевым, что туда нужно что-то ввести»): the field waits for a value — the frame
   *  `status.warn.text` and the warn triangle inside, at the right end; the height does not change (DS §11 п.2а). The words are only for
   *  the screen reader, after the field's name («Просто значок оставить, надпись убрать»). Not an error: nothing is refused; an error
   *  wins. The caller gives it only while the field is empty, so it goes with the first digit */
  attention?: string;
  /** #5229: empty is not taken — a red «*» after the label (or at the right end of a field without one); a form gives it through `field` */
  required?: boolean;
  /** #5229: a quiet line under the field (a «one of» group: «Нужно одно из двух…»); a form gives it through `field`; an error replaces it */
  hint?: string;
}) {
  const ro = useReadOnly();
  const { c } = useTheme();
  const { wide } = useDevice();
  const f = FIELD[type];
  const multi = wrap || (multiline ?? f.multiline ?? false);
  // #3430 / #5481: the floating label is every field's own — never on a search, on the one big value of a sheet, or where `float={false}`
  const group = useInGroup();
  const head = LOOK === "A" && (!!headline || !!big);
  const inB = LOOK === "B" && type !== "search" && !group && float && !!label;
  const isFloat = !head && !group && float && !!label && (!big || inB) && type !== "search";
  const [focused, setFocused] = useState(false);
  // a multi-line field grows with its text (the browser's textarea does not by itself)
  const [textH, setTextH] = useState(0);
  // one line empty: the text's own line height, the frame padded to the field's height (44 phone / 36 wide)
  // the phone's bigger text (Dynamic Type): the frame and the label's places grow with the line; the text styles keep the unscaled
  // line height — the system scales it by itself
  const textLine = Math.round(font.size.input * font.lineHeight.body);
  const inRow = useInRow();
  const line = Math.round(textLine * Math.max(1, useFontScale()));
  const h = (inB ? PROTO.fieldH : big ? component.button.hit : wide ? component.field.h : component.field.phone) + line - textLine;
  const one = multi && (wrap || rows === 1);
  // the frame is `h` with its border, so the input inside is 2 less: a field stands as tall as the selector beside it (#5481)
  const minH = inB ? line : one ? line : multi ? h * (rows ?? 2) : h - component.hairline * 2;
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const len = useRef(value.length);
  len.current = value.length;
  // a field that opens in a sheet: on a phone focus once the sheet is up and select by hand (#691, ./fieldFocus)
  const plan = focusPlan(Platform.OS, { autoFocus, selectOnFocus, readOnly: ro });
  const selectAll = () => input.current?.setSelection?.(0, len.current);
  // #2469: a key typed since the field took the focus — a late select (below) never takes what was typed
  const typed = useRef(false);
  const isFocused = () => !!input.current?.isFocused?.();
  const selectNow = () => {
    selectAll();
    (input.current as unknown as { select?: () => void } | null)?.select?.();
  };
  const shownError = error ?? field?.error;
  const required = !!(requiredProp || field?.required);
  const captioned = useContext(CaptionedCtx);
  const requiredName = useRequiredName();
  const badFrame = !!shownError || !!invalid;
  const asks = badFrame || ro ? undefined : attention;
  const toned = badFrame ? c.status.bad.text : asks ? c.status.warn.text : undefined;
  const tid = testID ?? field?.testID;
  useEffect(() => {
    if (!focusNow) return;
    input.current?.focus();
    // all of the text selected AT ONCE (a digit typed right after replaces it): by hand on a phone, `select()` on the web's field
    input.current?.setSelection?.(0, len.current);
    (input.current as unknown as { select?: () => void } | null)?.select?.();
  }, [focusNow]);
  useEffect(() => {
    if (plan.focusAfterMs === null) return;
    const id = setTimeout(() => input.current?.focus(), plan.focusAfterMs);
    return () => clearTimeout(id);
  }, [plan.focusAfterMs]);
  // #3928 web: the field in a window that fades in was hidden at its autoFocus — the focus went to the backdrop; take it once the window is up
  useEffect(() => {
    if (plan.retryAfterMs === null || typeof document === "undefined") return;
    const id = setTimeout(() => {
      const a = document.activeElement as HTMLElement | null;
      const r = a?.getBoundingClientRect?.();
      const seen = a ? { tag: a.tagName, role: a.getAttribute("role") ?? (a.tagName === "BUTTON" ? "button" : null), text: (a.textContent ?? "").trim(), coversWindow: !!r && r.width >= window.innerWidth - 1 && r.height >= window.innerHeight - 1 } : null;
      if (isFocused() || !autoFocusLost(seen)) return;
      input.current?.focus();
      if (selectOnFocus) selectNow();
    }, plan.retryAfterMs);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, at the mount
  }, [plan.retryAfterMs]);
  useFieldScroll(field);
  useFieldGroup(field);
  // #3430: where the floating label stands; it moves by a transform (no layout jump), `durFast` easeOut, at once with reduced motion
  const fState = { focused, hasValue: value.length > 0, hasAffix: !!prefix || !!suffix };
  const up = labelUp(fState);
  const reduce = useReducedMotion();
  const padTop = one ? Math.max(0, (h - line) / 2 - component.hairline) : multi ? space[2] : 0;
  const rest = inB ? (PROTO.fieldH - line) / 2 : restTop(h, line, multi, padTop);
  const lift = useSharedValue(up ? 1 : 0);
  useEffect(() => {
    lift.value = reduce ? (up ? 1 : 0) : withTiming(up ? 1 : 0, { duration: motion.durFast, easing: Easing.bezier(...motion.easeOut) });
  }, [up, reduce, lift]);
  // founder 02.12: «делаем 44», «смещение должно уходить за поле» — up, the label sits on the frame's top line, the frame cut under it
  const iconShift = icon && !inB ? sizes.iconSm + space[2] : 0;
  const upPose = labelPose(true, rest, line, iconShift);
  const labelStyle = useAnimatedStyle(() => ({
    transform: inB ? [
      { translateX: 0 },
      { translateY: (space[2] - spaceHalf.hair - rest) * lift.value },
      { scale: 1 + (PROTO.labelSize / font.size.input - 1) * lift.value },
    ] : [
      { translateX: upPose.x * lift.value },
      { translateY: upPose.y * lift.value },
      { scale: 1 + (upPose.scale - 1) * lift.value },
    ],
  }));
  // the example comes after the label has left its place, never over it (at once where nothing moves: «$» / «%», reduced motion)
  const [exampleOn, setExampleOn] = useState(false);
  const still = reduce || !!prefix || !!suffix;
  useEffect(() => {
    if (!focused) return setExampleOn(false);
    const id = setTimeout(() => setExampleOn(true), still ? 0 : motion.durFast);
    return () => clearTimeout(id);
  }, [focused, still]);
  const focusFrame = isFloat && focused && !toned;
  const cut = isFloat && !inB;
  const restB = (PROTO.fieldH - textLine) / 2 - component.hairline;
  const fw = focusFrame ? component.floatField.focusW : 1;
  const [frameBox, setFrameBox] = useState({ w: 0, h: 0 });
  const [labelW, setLabelW] = useState(0);
  const frameColor = toned ? toned : focusFrame ? c.ink : c.bdField;
  if (head || group) {
    const input2 = (
      <TextInput
        ref={(n) => { input.current = n; field?.inputRef(n); }}
        value={value}
        editable={!ro}
        onChangeText={(v) => { const nv = f.fmt ? f.fmt(v) : v; field?.edit(nv); onChangeText(nv); }}
        placeholder={head ? "" : multi ? label ?? placeholder : type === "money" ? "не указана" : "0"}
        placeholderTextColor={c.ph}
        multiline={multi}
        onContentSizeChange={multi && Platform.OS === "web" ? (e) => setTextH(Math.ceil(e.nativeEvent.contentSize.height)) : undefined}
        keyboardType={f.kb ?? "default"}
        inputMode={f.kb === "decimal-pad" ? "decimal" : "text"}
        accessibilityLabel={requiredName(a11yLabel ?? label ?? placeholder, required, "input")}
        style={{
          flex: 1, minWidth: 0, color: c.ink, outlineStyle: "none",
          textAlign: group && !multi && !head ? "right" : "left",
          fontFamily: head ? font.families.bold : font.families.regular,
          fontSize: big ? font.size.display : head ? (String(label ?? "").length > 16 ? font.size.title : font.size.figure) : font.size.input,
          height: multi ? Math.max(textLine, textH) : big ? PROTO.fieldH : sizes.hitMin,
        } as object}
      />
    );
    return (
      <View ref={field?.anchorRef} testID={tid} collapsable={false}>
        <View style={head
          ? { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: PROTO.fieldH, borderBottomWidth: component.hairline, borderBottomColor: badFrame ? c.status.bad.text : c.bd }
          : { flexDirection: "row", alignItems: multi ? "flex-start" : "center", gap: space[3], minHeight: PROTO.rowH, paddingHorizontal: space[3], paddingVertical: multi ? space[4] : 0 }}>
          {!head && !multi ? <><Icon name={icon ?? (type === "money" ? "dollar" : "pencil")} s={sizes.iconMd} color={c.mut} /><T v="body" style={{ flexShrink: 0 }}>{type === "money" ? label?.replace(/, \$$/, "") : label}{required && !value ? <T tone="bad"> *</T> : null}</T></> : null}
          {!head && multi ? <Icon name="note" s={sizes.iconMd} color={c.mut} /> : null}
          {prefix && value && !head ? <T tone="mut">{prefix}</T> : null}
          {head && value && label ? (
            <View style={{ flex: 1, minWidth: 0, paddingTop: space[1] }}>
              <T v="caption" tone="mut">{label}</T>
              <View style={{ flexDirection: "row", alignItems: "center", gap: space[1] }}>{prefix ? <T v="title" tone="mut">{prefix}</T> : null}{input2}</View>
            </View>
          ) : head ? (
            <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center" }}>
              {!value ? (
                <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, flexDirection: "row", alignItems: "flex-start", gap: spaceHalf.hair }}>
                  <T v="title" tone="ph" numberOfLines={1} style={{ flexShrink: 1 }}>{label ?? placeholder}</T>
                  {required ? <T v="body" tone="bad">*</T> : null}
                </View>
              ) : null}
              {input2}
            </View>
          ) : input2}
          
          
          {suffix ? <T tone="mut">{suffix}</T> : null}
        </View>
        {shownError ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: space[1], paddingHorizontal: head ? 0 : space[3], paddingVertical: space[1] }} testID={tid ? `${tid}-error` : undefined}>
            <Icon name="alert" s={sizes.iconSm} color={c.status.bad.text} />
            <T v="caption" tone="bad">{shownError}</T>
          </View>
        ) : null}
      </View>
    );
  }
  return (
    // #3760: a raised label stands half above the frame — the field keeps that room above itself (`labelOverhang`), so a sheet's
    // scroll or a card does not cut it when the field is the first one (the box measured by tests stays the frame's)
    <View ref={field?.anchorRef} testID={tid} collapsable={false} style={{ gap: space[1], marginTop: isFloat && !inB ? labelOverhang(line) : 0, marginBottom: isFloat && inRow && !inB ? labelOverhang(line) : 0, paddingTop: 0 }}>
    <View
      style={{
        minHeight: h,
        borderRadius: radius.field,
        borderWidth: 1,
        // #3430: a floating-label field draws its frame itself (with the cut under the raised label) — the box keeps its 1 so nothing moves
        borderColor: cut ? "transparent" : toned ? toned : focusFrame ? c.ink : c.bdField,
        borderTopColor: cut ? "transparent" : toned ? toned : focusFrame ? c.ink : c.bdField,
        backgroundColor: c.in,
        flexDirection: "row",
        alignItems: multi ? "flex-start" : "center",
        paddingHorizontal: space[3],
        // the same frame as a one-line field of this height (e2e 343 compares them)
        paddingVertical: padTop,
        ...(inB ? { alignItems: "flex-start" as const, paddingTop: isFloat && label ? space[5] + spaceHalf.hair : restB, paddingBottom: space[1] } : null),
        gap: space[2],
      }}
      onLayout={isFloat ? (e: LayoutChangeEvent) => setFrameBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }) : undefined}
      // #5146 п.3: the unit and the frame's padding are the field too — in a narrow totals field (80) the input itself is ~31, a press
      // beside the number did nothing. The input and the field's buttons take their own presses first (the deepest responder)
      onStartShouldSetResponder={prefix || suffix ? () => !ro : undefined}
      onResponderRelease={prefix || suffix ? () => input.current?.focus() : undefined}
    >
      {cut && frameBox.w > 0 ? (
        <Svg
          pointerEvents="none"
          width={frameBox.w}
          height={frameBox.h}
          style={{ position: "absolute", left: -1, top: -1 }}
          testID={tid ? `${tid}-frame` : undefined}
        >
          <SvgPath
            d={framePath(frameBox.w, frameBox.h, radius.field, fw, up && labelW > 0 ? notch(1 + space[3], labelW) : undefined)}
            stroke={frameColor}
            strokeWidth={fw}
            fill="none"
          />
        </Svg>
      ) : null}
      {isFloat ? (
        <Animated.Text
          testID={tid ? `${tid}-label` : undefined}
          aria-hidden
          numberOfLines={1}
          pointerEvents="none"
          onLayout={(e: LayoutChangeEvent) => setLabelW(e.nativeEvent.layout.width)}
          style={[
            {
              position: "absolute",
              left: space[3] + iconShift,
              // up it is drawn smaller: its box before the scale may be that much wider — a long label in a narrow field is not cut
              maxWidth: Math.max(0, up ? (frameBox.w - space[3] - component.floatField.notchPad) / component.floatField.labelScale : frameBox.w - 2 * space[3] - iconShift),
              top: rest - 1,
              color: c.mut,
              fontFamily: font.families.regular,
              fontSize: font.size.input,
              lineHeight: textLine,
              transformOrigin: "left top",
            },
            labelStyle,
          ]}
        >
          {label}
          <RequiredMark on={required && !(LOOK && value)} />
        </Animated.Text>
      ) : null}
      {icon && !(inB && isFloat) ? <Icon name={icon} s={sizes.iconSm} color={c.mut} /> : null}
      {prefix ? <T v={big ? "title" : undefined} tone="mut">{prefix}</T> : null}
      <TextInput
        ref={(n) => {
          input.current = n;
          field?.inputRef(n);
        }}
        value={value}
        editable={!ro}
        onFocus={selectOnFocus || onFocus || isFloat ? () => {
          if (isFloat) setFocused(true);
          onFocus?.();
          if (!selectOnFocus || ro) return;
          // all selected AT the focus (a digit typed at once replaces it), again a moment later (Safari's click, iOS) — but only while
          // nothing has been typed since (#2469: a late select took the first digit on a slow device, «150» → «50»)
          typed.current = false;
          selectNow();
          // the late one: the web (Safari's click puts the caret back) and a phone that selects by hand (iOS does not select a number)
          if (Platform.OS !== "web" && !plan.selectByHand) return;
          setTimeout(() => {
            if (lateSelectOk(typed.current, isFocused())) selectNow();
          }, 0);
        } : undefined}
        onBlur={field || onBlurText || isFloat ? () => { if (isFloat) setFocused(false); field?.blur(value); onBlurText?.(); } : undefined}
        inputAccessoryViewID={accessoryID}
        aria-disabled={ro || undefined}
        // a key counts as typed even when it leaves the same text («1» over «1»: React sends no change then — code review of #2469)
        onKeyPress={() => {
          typed.current = true;
        }}
        onChangeText={(v) => {
          typed.current = true;
          const typedText = wrap ? v.replace(/\s*[\r\n]+\s*/g, " ") : v;
          const nv = f.fmt ? f.fmt(typedText) : typedText;
          // text taken away: measure again from the smallest height (a textarea's scrollHeight never drops below its height)
          if (multi && nv.length < len.current) setTextH(0);
          field?.edit(nv);
          onChangeText(nv);
        }}
        placeholder={placeholder}
        // #5481: with a floating label the example is seen only in a focused empty field (`showExample`); the attribute stays, so the
        // field is still found by it
        placeholderTextColor={isFloat && !(exampleOn && showExample(fState, placeholder, label)) ? "transparent" : c.ph}
        multiline={multi}
        onContentSizeChange={multi && Platform.OS === "web" ? (e) => setTextH(Math.ceil(e.nativeEvent.contentSize.height)) : undefined}
        keyboardType={f.kb ?? "default"}
        inputMode={f.kb === "decimal-pad" ? "decimal" : f.kb === "number-pad" ? "numeric" : f.kb === "phone-pad" ? "tel" : f.kb === "email-address" ? "email" : f.kb === "url" ? "url" : type === "search" ? "search" : "text"}
        autoComplete={f.ac}
        textContentType={f.tc ?? "none"}
        autoCapitalize={f.cap}
        autoCorrect={f.correct ?? true}
        spellCheck={f.correct ?? true}
        secureTextEntry={f.secure}
        maxLength={f.max}
        returnKeyType={multi && !wrap ? "default" : chain ? "next" : f.ret ?? (onSubmit ? "done" : "next")}
        // a wrapping field always has a handler: without one the web's textarea would put the line break in before it blurs
        onSubmitEditing={wrap ? onSubmit ?? (() => {}) : onSubmit}
        {...((wrap ? { blurOnSubmit: true } : null) as object)}
        autoFocus={plan.autoFocus}
        // the phone's own select-on-focus (no round trip to the app); not the web's: it selects only a moment later, and then over a
        // digit already typed (#2469)
        selectTextOnFocus={Platform.OS !== "web" && selectOnFocus}
        submitBehavior={multi && !wrap ? "newline" : chain ? "submit" : "blurAndSubmit"}
        accessibilityLabel={[requiredName(a11yLabel ?? label ?? placeholder, required, "input"), asks].filter(Boolean).join(". ")}
        {...((required ? { "aria-required": true } : null) as object)}
        aria-invalid={badFrame ? true : undefined}
        style={{
          flex: 1,
          // the browser's <input> keeps its own width (~20 characters) and pushed the unit out of a narrow frame (#1990);
          // a phone's TextInput already shrinks — 0 changes nothing there
          minWidth: 0,
          minHeight: minH,
          // the browser's textarea does not grow by itself; a phone's multi-line field does (minHeight is enough there)
          height: multi && Platform.OS === "web" ? Math.max(minH, textH) : undefined,
          color: c.ink,
          fontFamily: big ? font.families.bold : font.families.regular,
          fontSize: big ? font.size.title : font.size.input,
          lineHeight: one ? textLine : undefined,
          textAlignVertical: multi ? "top" : "center",
          fontVariant: type === "money" || type === "number" || type === "integer" || type === "percent" ? ["tabular-nums"] : undefined,
          outlineStyle: "none",
        } as object}
      />
      {suffix ? <T tone="mut">{suffix}</T> : null}
      {/* #5229: no label inside and no caption over the field — the «*» stands inside it, at the right end */}
      {required && !isFloat && !captioned ? (
        <View testID={tid ? `${tid}-required` : undefined} aria-hidden style={{ alignSelf: multi ? "flex-start" : "center" }}>
          <T tone="bad">*</T>
        </View>
      ) : null}
      {/* its own place in the row: the input ends before it, a long number never runs under it */}
      {asks ? (
        <View testID={tid ? `${tid}-attention` : undefined} aria-hidden style={{ alignSelf: multi ? "flex-start" : "center" }}>
          <Icon name={statusIcon.warn} s={sizes.iconSm} color={c.status.warn.text} />
        </View>
      ) : null}
      {(action ? (Array.isArray(action) ? action : [action]) : []).map((a, i, all) => (
        <Press
          key={a.testID ?? a.label}
          onPress={a.onPress}
          disabled={ro || a.disabled}
          // #5381: «Отправить» with nothing typed stays seen — `mut`, not faded into the field
          undimmed={!ro && a.strong}
          visibleHeight={sizes.hitMin}
          accessibilityRole="button"
          accessibilityLabel={a.label}
          accessibilityState={a.disabled ? { disabled: true } : undefined}
          testID={a.testID}
          {...({ title: a.label, ...(a.menu ? { "aria-haspopup": "menu" } : null) } as object)}
          // the touch box is 44 × 44 even in a 34 field (it overhangs the frame), the icon sits `space[3]` from the frame's edge;
          // two icons (a composer: who sees it · send) touch each other's boxes, no gap between them
          containerStyle={{
            // the frame's border counts: the button must not stretch the field past `h`
            marginVertical: (Math.min(h - component.hairline * 2, sizes.hitMin) - sizes.hitMin) / 2,
            // B: поле с подписью внутри — значок не растит рамку
            ...(inB ? { marginTop: -(isFloat && label ? space[5] : restB), marginBottom: -space[1] } : null),
            marginRight: i === all.length - 1 ? -space[3] : 0,
            marginLeft: i > 0 ? -space[2] : 0,
            alignSelf: multi ? "flex-start" : "center",
          }}
          style={{ width: sizes.hitMin, height: sizes.hitMin, alignItems: "center", justifyContent: "center" }}
        >
          <Icon name={a.icon} s={sizes.iconMd} color={a.disabled ? (a.strong ? c.mut : c.bd) : a.strong ? c.ink : c.mut} />
        </Press>
      ))}
    </View>
    {shownError ? (
      <View style={{ flexDirection: "row", alignItems: "center", gap: space[1] }} accessibilityLiveRegion="polite" testID={tid ? `${tid}-error` : undefined}>
        <View>
          <Icon name="alert" s={sizes.iconSm} color={c.status.bad.text} />
        </View>
        <T v="caption" tone="bad" style={{ flexShrink: 1, minWidth: 0 }}>
          {shownError}
        </T>
      </View>
    ) : null}
    <FieldHint text={shownError ? undefined : (hint ?? field?.hint)} testID={tid ? `${tid}-hint` : undefined} />
    </View>
  );
}

/** #3760: the field components whose caption goes inside them (DS §11 п.5) — `TextField` and the fields built on it */
const FLOAT_FIELDS = new Set<unknown>([TextField]);
/** a field made of one `TextField` that takes `float` + `label` (`MoneyField`, `PctField` in features/fields) */
export function registerFloatField(...fields: unknown[]) {
  for (const f of fields) FLOAT_FIELDS.add(f);
}

/**
 * #3760 wave 1 (founder decisions #3760 / #3761; DS §11 п.5): a form's caption over ONE text field goes into the field — the
 * floating label (`float`). Returns the field with its label inside, or null: the caller then draws the caption above as before
 * (chips, a select, a date, a stepper, a row, a field in a `View`, several children; `floatsInside`).
 */
export function labelInside(label: string, children: ReactNode, required?: boolean): ReactElement | null {
  if (!floatsInside(children, FLOAT_FIELDS)) return null;
  return cloneElement(children as ReactElement<{ float?: boolean; label?: string; required?: boolean }>, { float: true, label, ...(required ? { required } : null) });
}

/* ---------- Stepper: − value + (buttons 36, hit 44) ---------- */
export function Stepper({
  value,
  onChange,
  step = 1,
  min = 0,
  max = 9999,
  label,
  unit,
  hideLabel,
  compact,
}: {
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  label: string;
  unit?: string;
  /** a row names the count by itself (a part's count row «Elbow A · 75° ⌄ · − n +», DS §9б.2): the word is not drawn here, but still read aloud
   *  («Колено A +1») */
  hideLabel?: boolean;
  /** a narrower number and gap: the stepper shares a row with a field (a part's count row, DS §9б.2) */
  compact?: boolean;
}) {
  const ro = useReadOnly();
  const { c } = useTheme();
  const b = component.dockBtn;
  const btn = (icon: IconKey, delta: number, a11y: string) => (
    <Press
      onPress={() => onChange(Math.min(max, Math.max(min, value + delta)))}
      disabled={ro || (delta < 0 ? value <= min : value >= max)}
      visibleHeight={b}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={{ width: b, height: b, borderRadius: radius.field, backgroundColor: c.surf2, borderWidth: 1, borderColor: LOOK ? c.bdField : c.bd, alignItems: "center", justifyContent: "center" }}
    >
      <Icon name={icon} s={sizes.iconSm} />
    </Press>
  );
  const group = useInGroup();
  if (LOOK && !hideLabel)
    return (
      <View style={[{ flexDirection: "row", alignItems: "center", gap: group ? space[3] : space[2], minHeight: group ? PROTO.rowH : PROTO.fieldH, paddingLeft: space[3], paddingRight: group ? space[3] : space[2] }, group ? null : { borderWidth: component.hairline, borderColor: c.bdField, borderRadius: radius.field, backgroundColor: c.in }]} accessibilityLabel={label} accessibilityValue={{ now: value }}>
        {group ? <><Icon name="hourglass" s={sizes.iconMd} color={c.mut} /><T v="body" style={{ flex: 1 }}>{label}</T></> : null}
        {group ? null : (
          <View style={{ flex: 1 }}>
            <T v="caption" tone="mut" numberOfLines={1}>{label}</T>
            <T v="body" tabular numberOfLines={1}>{`${value} ${unit ?? ""}`}</T>
          </View>
        )}
        {btn("minus", -step, `${label} −${step}`)}
        {group ? <T v="body" tabular style={{ minWidth: component.stepperValueW, textAlign: "center" }}>{`${value} ${unit ?? ""}`}</T> : null}
        {btn("plus", step, `${label} +${step}`)}
      </View>
    );
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: compact ? space[2] : space[3], minHeight: sizes.hitMin }} accessibilityLabel={label} accessibilityValue={{ now: value }}>
      {hideLabel ? null : (
        <T v="body" style={{ flex: 1 }}>
          {label}
        </T>
      )}
      {btn("minus", -step, `${label} −${step}`)}
      <T v="heading" tabular style={{ minWidth: compact ? component.stepperValueCompactW : component.stepperValueW, textAlign: "center" }}>
        {value}
        {unit ? <T v="caption" tone="mut">{` ${unit}`}</T> : null}
      </T>
      {btn("plus", step, `${label} +${step}`)}
    </View>
  );
}

/* ---------- ChoiceChips: wrapping single choice (when a segmented control would overflow) ---------- */
export { fitsSegment } from "./segmentFit";
import { fitsSegment } from "./segmentFit";

export function ChoiceChips<K extends string>({
  items,
  value,
  onChange,
  nowrap,
  label,
  testID,
  layout = "wrap",
}: {
  items: { key: K; label: string }[];
  value: K;
  onChange: (k: K) => void;
  /** one line (put inside a horizontal ScrollView) */
  nowrap?: boolean;
  /** «strip» (BUILD-SPEC §1, the chips of a list): one row of chips that scrolls sideways — its own horizontal ScrollView,
   *  never a segment or a field; «wrap» (default) — as before */
  layout?: "wrap" | "strip";
  /** a segment gives each option `<testID>-<key>`; a field — `<testID>` (the row), `<testID>-button`, `<testID>-<key>` (menu items) */
  testID?: string;
  /** the field's name: the row of a `SelectField` when the options do not fit one line */
  label?: string;
}) {
  // never a second line of chips (#1095): a few short options — a segment in one line, otherwise a field with a menu.
  // Screens move over one by one, each naming its field with `label` (test/chipsLabel.test.ts keeps the list of the
  // others from growing); without `label` — and in a horizontal scroll (`nowrap`) — the chips are as they were.
  if (layout === "strip") return <ChipStrip testID={testID}><ChipsRow items={items} value={value} onChange={onChange} nowrap /></ChipStrip>;
  if (nowrap || !label) return <ChipsRow items={items} value={value} onChange={onChange} nowrap={nowrap} />;
  if (fitsSegment(items.map((i) => i.label))) {
    const seg = <Segmented radio full label={label} testID={testID} items={items} value={value} onChange={onChange} />;
    // with a `label` the field names itself: a caption over the segment, the row's label in a field
    return label ? (
      <View style={{ gap: space[1] }}>
        <T v="caption" tone="mut" w="semibold">
          {label}
        </T>
        {seg}
      </View>
    ) : (
      seg
    );
  }
  return <SelectField label={label} testID={testID} value={value} items={items} onChange={onChange} />;
}

/** one row of chips that scrolls sideways (`layout="strip"`): no scroll bar, the row keeps its height */
function ChipStrip({ children, testID }: { children: ReactNode; testID?: string }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" testID={testID} style={{ flexGrow: 0 }} contentContainerStyle={{ alignItems: "center" }}>
      {children}
    </ScrollView>
  );
}

/** the chips of one line, inside a horizontal scroll (filters) */
function ChipsRow<K extends string>({ items, value, onChange, nowrap }: { items: { key: K; label: string }[]; value: K; onChange: (k: K) => void; nowrap?: boolean }) {
  const ro = useReadOnly();
  const { c } = useTheme();
  const h = component.button.sm;
  return (
    <View style={{ flexDirection: "row", flexWrap: nowrap ? "nowrap" : "wrap", gap: space[2] }} accessibilityRole="radiogroup">
      {items.map((it) => {
        const sel = it.key === value;
        return (
          <Press
            key={it.key}
            onPress={() => onChange(it.key)}
            disabled={ro}
            visibleHeight={h}
            accessibilityRole="radio"
            // web: a radio is read by aria-checked, not aria-selected (BOARD debt «Работы» №3)
            accessibilityState={{ selected: sel, checked: sel }}
            {...({ "aria-checked": sel } as object)}
            accessibilityLabel={it.label}
            style={{
              minHeight: h,
              paddingHorizontal: space[3],
              borderRadius: radius.filter,
              justifyContent: "center",
              // chosen: «Заливка» (DS «Выделение выбранного»); the unchosen keeps a hairline, no fill; yellow is the main action's alone (rule 2)
              ...(sel ? fillStyle(c) : { backgroundColor: "transparent" }),
              ...(sel ? null : { borderWidth: component.hairline, borderColor: c.bd }),
            }}
          >
            <T v="button" w={sel ? "semibold" : undefined} style={{ color: sel ? c.ink : c.mut }}>
              {it.label}
            </T>
          </Press>
        );
      })}
    </View>
  );
}

/* ---------- MultiChips: wrapping multi choice (same look as ChoiceChips) ---------- */
export function MultiChips<K extends string>({
  items,
  value,
  onChange,
  layout = "wrap",
  testID,
}: {
  items: { key: K; label: string }[];
  value: K[];
  onChange: (v: K[]) => void;
  /** «strip»: one row that scrolls sideways (as `ChoiceChips`); «wrap» (default) — as before */
  layout?: "wrap" | "strip";
  testID?: string;
}) {
  const ro = useReadOnly();
  const { c } = useTheme();
  const h = component.button.sm;
  const strip = layout === "strip";
  const row = (
    <View style={{ flexDirection: "row", flexWrap: strip ? "nowrap" : "wrap", gap: space[2] }} testID={strip ? undefined : testID}>
      {items.map((it) => {
        const sel = value.includes(it.key);
        return (
          <Press
            key={it.key}
            onPress={() => onChange(sel ? value.filter((x) => x !== it.key) : [...value, it.key])}
            disabled={ro}
            visibleHeight={h}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: sel }}
            accessibilityLabel={it.label}
            style={{
              minHeight: h,
              paddingHorizontal: space[3],
              borderRadius: radius.filter,
              justifyContent: "center",
              ...(sel ? fillStyle(c) : { backgroundColor: "transparent" }),
              flexDirection: "row",
              alignItems: "center",
              gap: space[1],
              ...(sel ? null : { borderWidth: component.hairline, borderColor: c.bd }),
            }}
          >
            {sel ? <Icon name="check" s={sizes.iconSm} color={c.ink} /> : null}
            <T v="button" w={sel ? "semibold" : undefined} style={{ color: sel ? c.ink : c.mut }}>
              {it.label}
            </T>
          </Press>
        );
      })}
    </View>
  );
  return strip ? <ChipStrip testID={testID}>{row}</ChipStrip> : row;
}
