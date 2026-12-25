import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import Animated, { Easing, FadeIn, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { component, motion, radius, rhythm, size, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { Button, IconButton } from "./controls";
import { Icon, Press, T } from "./primitives";
import { barReasonShown, loadPhase, mainStepLayout, shrinkFloor, stackedBar, totalFoldFrame, totalFoldTiming, totalNeed } from "./mainStepRules";
import { fitBoxWidth, fitKey, fitScale, natFor, roomFor, type FitMeasure, type FitRoom } from "./templates/headerMath";
import { useFontScale } from "./fontScale";
import { useKeyboardHeight } from "./keyboard";
import { setFooterOverhang } from "./footerInset";
import type { MainAction } from "./templates/types";

/** «Итого ˅ $1,240.00» on the left of the bar: it opens the tax and the deposit (the screen's sheet or its Collapsible) */
export interface MainStepTotal {
  label: string;
  value: string;
  onPress?: () => void;
  open?: boolean;
  testID?: string;
  /** DS §12.12 №5: a quiet word after the sum, 12 `mut` («налог $14.52») */
  sub?: string;
}

/**
 * The main step of an object or an editor (BUILD-SPEC §1 MainStepBar; BUILD-PLAN §1 поток Б; LAYOUT-RULES П3 as of 21.11, #2350).
 * `placement="bar"` — the pinned bottom of an EDITOR only (the screen's `footer`; DS §8.9, #3348 — founder 02.12 «давай на всю длину и
 * подсказку над ней», 25.11 #2526 «на всю ширину»): the hint 13 `mut` (why the step is early / what will happen, up to 2 lines) OVER the
 * button, the main button 44 (`size="bar"`) across the whole bar; with a second step — one row 2 : 3, the second (outlined) on the left,
 * the hint over the row. The estimate's bar with its `total` keeps «Итого ˅» 13 and the sum 22 on the left and the buttons by their
 * words on the right. A second step that does not stand there (with a total, or a label longer than `pair.labelMax`) is not drawn —
 * the screen puts it into «⋯» (`mainStepLayout().secondInMore`). `outline` (or `main.outline`) — the main one outlined when the step is not about selling.
 * `placement="top"` — in the content (an object: right under its header and quick actions): the button 44 (rule 3, #4804), the reason under it;
 * `fit` — the button by its words on the left line (an object), else across the column.
 * Loading (`loading`): nothing for `spinnerDelayMs`, then a spinner by the reason, after `actionTimeoutMs` the reason reads `failedLabel`.
 * Disabled (`main.disabled`) — the reason says why. testIDs: `main.testID`, `second.testID`, `total.testID`, `<main.testID>-reason`,
 * `<main.testID>-bar`.
 */
export function MainStep({
  main,
  placement,
  second,
  total,
  outline,
  fit,
  loading,
  failedLabel,
  folded,
  onUnfold,
  foldAdd,
  aside,
  testIDBase,
  above,
}: {
  main: MainAction;
  placement: "top" | "bar";
  second?: MainAction | null;
  total?: MainStepTotal | null;
  outline?: boolean;
  /** `top`: the button by its words on the left line, not across the column (an object) */
  fit?: boolean;
  loading?: boolean;
  /** what the reason reads once a loading step took longer than `actionTimeoutMs` («Не получилось») */
  failedLabel?: string;
  /** #2363 q72, #5146 А3: `bar` with a `total`, scrolled down — the buttons stay where they stand, the two-line total shrinks into
   *  one line and the card's top comes down with it (transform / opacity only, the bar's height in the layout stays); a tap on that
   *  line opens it again (`onUnfold`). A one-row bar keeps its height: the caption fades, the sum comes to the middle */
  folded?: boolean;
  onUnfold?: () => void;
  /** #2363 q72 вариант Г (founder 21.11): while folded a «＋» over the card's right corner — a new line from anywhere in a long list */
  foldAdd?: { a11y: string; onPress: () => void; testID?: string };
  /** #2381 (founder 21.11: «внизу „Готово“. И „Отменить“»): a quiet way back BEFORE the main button in the bar with the total —
   *  `ghost` by its words («Отменить»); the total keeps its place on the left. Only when there is something to take back.
   *  #2935 (founder 27.11, «как у Джобер»): with `outline` it is the second step beside the main one — «Готово» (`secondary`) by «Отправить» */
  aside?: MainAction | null;
  /** #2935: the bar's own ids (`<base>-bar`, `<base>-total-folded`, `<base>-reason`) when the main one changes but the bar stays the
   *  same place (the estimate: «Отправить» became the main one, the bar is still `ue-save-bar`); default — `main.testID` */
  testIDBase?: string;
  /** #5146: one line that stands over the step inside the pinned bar («Нет цены: N · поставить») — the bar grows upward, so nothing
   *  on the page moves when it goes; it stays when the total folds */
  above?: ReactNode;
}) {
  const { c } = useTheme();
  const phase = useLoadPhase(!!loading);
  const base = testIDBase ?? main.testID;
  // review 27.11 (#2935): «Итого · налог» and the sum must never be cut. The bar is one row while the total's own width (its caption
  // line, the sum at `shrinkFloor`) stands beside the buttons; when it does not (390 with «Готово · Отправить изменения», a long sum)
  // the total takes its own line over the buttons (`stackedBar`, measured, not guessed by the words' length)
  const [room, setRoom] = useState({ row: 0, right: 0, need: 0 });
  const { layout } = mainStepLayout({ second, total, reason: placement === "bar" ? main.reason : undefined });
  // #3348 (founder 02.12: «давай на всю длину и подсказку над ней»; 25.11, #2526): the bar's main button is 44 across the whole bar,
  // the hint over it; only the estimate's bar with its total keeps the buttons by their words on the right of «Итого»
  const wholeBar = placement === "bar" && layout !== "total";
  // #3878: a «what will happen» hint (`note`) steps aside while the keyboard is up; «why early» stays (DS Б1 «Клавиатура»)
  const keyboard = useKeyboardHeight() > 0;
  const showReason = barReasonShown({ placement, keyboard, note: main.note, busy: phase === "spinner" || phase === "failed" });
  const reasonText = phase === "failed" ? failedLabel : main.reason;
  const reason =
    showReason && (reasonText || phase === "spinner") ? (
      <View testID={`${base}-reason`} style={{ flexDirection: "row", alignItems: "center", justifyContent: wholeBar ? "center" : undefined, gap: space[2], marginTop: placement === "top" ? component.mainStep.reasonGap : 0 }}>
        {phase === "spinner" ? <ActivityIndicator color={c.mut} /> : null}
        {reasonText ? (
          <T v="caption" tone="mut" numberOfLines={placement === "bar" ? 2 : 1} style={{ flexShrink: 1, textAlign: wholeBar ? "center" : undefined }}>
            {reasonText}
          </T>
        ) : null}
      </View>
    ) : null;
  // Ж2: two lines stick for the life of the bar (the editor) — no jumping between one line and two while a price is typed
  const stuck = useRef(false);
  const stacked = placement === "bar" && layout === "total" && stackedBar(room, stuck.current);
  if (stacked) stuck.current = true;
  // #5146 А3: the bar with a total folds; two lines — the card gets lower, one row — only the total changes; the buttons never move
  const foldable = placement === "bar" && layout === "total" && !!onUnfold;
  const isFolded = foldable && !!folded;
  const fold = useTotalFold(isFolded);
  // the «＋» is out of the layout: the toast is told of it (its zone, `hitMin`, over the bar's top)
  const plus = !!folded && !!total && !!onUnfold && !!foldAdd;
  useEffect(() => {
    if (!plus) return;
    setFooterOverhang(size.hitMin);
    return () => setFooterOverhang(0);
  }, [plus]);
  const byWords = (placement === "bar" && !wholeBar) || fit;
  // М1 (round 2): in the two-line bar the main one takes the row's remaining width, «Готово» keeps its words' width
  const stackedMain = stacked;
  const button = (
    <Button
      testID={main.testID}
      label={main.label}
      icon={main.icon}
      accessibilityLabel={main.a11y}
      onPress={main.onPress}
      disabled={main.disabled || phase === "spinner" || phase === "wait"}
      variant={outline || main.outline ? (wholeBar ? "outline" : "secondary") : "primary"}
      // rule 3 (#4669, #4804, DS §7.1): the main (primary) button is seen 44 high — on an object (`top`) and in the editor's bar with
      // its sum too; an outlined one («not about selling») stays 40 outside the whole bar
      size={wholeBar || !(outline || main.outline) ? "bar" : undefined}
      full={!byWords}
      grow={stackedMain}
    />
  );
  if (placement === "top")
    return (
      <View style={fit ? { alignSelf: "flex-start", maxWidth: "100%" } : undefined}>
        {button}
        {reason}
      </View>
    );
  const card = {
    borderRadius: radius.card,
    backgroundColor: c.surf2,
    borderTopWidth: component.hairline,
    borderTopColor: c.hl,
    shadowColor: c.shadow.color,
    shadowOpacity: c.shadow.opacity,
    shadowRadius: c.shadow.radius,
    shadowOffset: { width: 0, height: c.shadow.offsetY },
    elevation: component.shadowSm.elevation,
  };
  if (wholeBar) {
    // #3348: the hint (why it is early / what will happen) — a caption line OVER the button; the main one 44 across the bar; a second
    // one (or the editor's `aside`) stands on its left in one row, 2 : 3 (DS §8.9 «вторая слева, главная справа»), the hint over the row
    const other = layout === "pair" && second ? second : aside;
    return (
      <View style={{ paddingBottom: rhythm.cardGap }}>
        <View testID={`${base}-bar`} style={{ ...card, minHeight: component.figureRow.h, paddingHorizontal: space[3], paddingVertical: space[2], justifyContent: "center", gap: component.mainStep.reasonGap }}>
          {above}
          {reason}
          <View style={{ flexDirection: "row", alignItems: "stretch", gap: space[2] }}>
            {other ? (
              <View style={{ flex: 2, minWidth: 0 }}>
                {/* on the bar's own `surf2` a `secondary` would vanish: the second one is outlined; a quiet way back («Отменить») stays `ghost` */}
                <Button testID={other.testID} label={other.label} onPress={other.onPress} disabled={other.disabled} size="bar" full variant={other === aside && !aside.outline ? "ghost" : "outline"} />
              </View>
            ) : null}
            <View style={{ flex: 3, minWidth: 0 }}>{button}</View>
          </View>
        </View>
      </View>
    );
  }
  let left: ReactNode = reason;
  if (layout === "pair" && second) left = <Button testID={second.testID} label={second.label} onPress={second.onPress} disabled={second.disabled} variant="secondary" />;
  if (layout === "total" && total) left = <TotalPart total={total} fold={foldable && !stacked ? fold : undefined} onNeed={(need) => setRoom((f) => (f.need === need ? f : { ...f, need }))} />;
  // DS §12.12 «Редактор» (макет 5, образец №5 «Approximate amount 640 · Schedule»): the bottom is a card `figureRow.h` 64, radius 22,
  // 16 from the sides (the Screen's footer) and `cardGap` 8 over the bottom zone, on the cell `surf2` with the card's shadow — what the step
  // is about on the left, the button 40 by its words on the right
  // (no `elevation` on the plate: on Android it would lift it over the buttons drawn after it)
  const { backgroundColor, borderTopWidth, borderTopColor, elevation: _lift, ...shade } = card;
  return (
    // (the Screen's footer already stands `rhythm.screen` from the sides)
    <View pointerEvents="box-none" style={{ paddingBottom: rhythm.cardGap }}>
      <View
        testID={`${base}-bar`}
        pointerEvents="box-none"
        style={{ ...(foldable ? { borderTopWidth, borderTopColor: "transparent" } : card), minHeight: component.figureRow.h, paddingLeft: space[4], paddingRight: space[3], paddingBottom: above ? space[2] : 0, justifyContent: "center", gap: above ? space[2] : 0 }}
      >
        {foldable ? (
          // #5146 А3: the card's ground apart from its content — it comes down by the fold, clipped by itself moved back, so its
          // corners stay round and its bottom stays put (transform only)
          <Animated.View pointerEvents="none" onLayout={(e) => fold.plate(e.nativeEvent.layout.height)} style={[StyleSheet.absoluteFill, shade, { top: -borderTopWidth, backgroundColor, borderRadius: card.borderRadius, transformOrigin: "bottom" }, fold.shade]} />
        ) : null}
        {foldable ? (
          <Animated.View testID={`${base}-plate`} pointerEvents="none" style={[StyleSheet.absoluteFill, { top: -borderTopWidth }, fold.down]}>
            <View style={{ flex: 1, borderRadius: card.borderRadius, overflow: "hidden", borderTopWidth, borderTopColor }}>
              <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: card.borderRadius, backgroundColor }, fold.up]} />
            </View>
          </Animated.View>
        ) : null}
        {above ? <Animated.View pointerEvents="box-none" style={[{ paddingTop: space[3], marginLeft: space[3] - space[4] }, foldable ? fold.down : null]}>{above}</Animated.View> : null}
        <View
          pointerEvents="box-none"
          onLayout={(e) => { const row = Math.round(e.nativeEvent.layout.width); setRoom((f) => (f.row === row ? f : { ...f, row })); }}
          style={stacked ? { gap: space[2], paddingVertical: space[3] } : { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: component.button.phone }}
        >
          <View pointerEvents="box-none" style={stacked ? undefined : { flex: 1, minWidth: 0 }}>
            <Animated.View
              pointerEvents={isFolded ? "none" : "auto"}
              aria-hidden={isFolded}
              accessibilityElementsHidden={isFolded}
              importantForAccessibility={isFolded ? "no-hide-descendants" : "auto"}
              onLayout={(e) => fold.measure("open", e.nativeEvent.layout.height)}
              style={[{ alignItems: "flex-start" }, foldable && stacked ? fold.open : null]}
            >
              {left}
            </Animated.View>
            {isFolded && !stacked && total && onUnfold ? (
              // one row: the sum stays drawn (TotalPart moves it), the press that opens it lies over it
              <Press testID={`${base}-total-folded`} onPress={onUnfold} accessibilityRole="button" accessibilityLabel={`${total.label} ${total.value}`} accessibilityState={{ expanded: false }} aria-expanded={false} containerStyle={StyleSheet.absoluteFill}>
                {null}
              </Press>
            ) : null}
            {stacked && fold.line && total && onUnfold ? (
              <Animated.View pointerEvents={isFolded ? "auto" : "none"} aria-hidden={!isFolded} style={[{ position: "absolute", left: 0, right: 0, bottom: 0 }, fold.one]}>
                <FoldedTotal total={total} onPress={onUnfold} testID={isFolded ? `${base}-total-folded` : undefined} onHeight={(v) => fold.measure("folded", v)} />
              </Animated.View>
            ) : null}
          </View>
          <View
            onLayout={(e) => { const right = Math.round(e.nativeEvent.layout.width); setRoom((f) => (f.right === right ? f : { ...f, right })); }}
            style={{ flexDirection: "row", alignItems: "center", gap: space[3], flexShrink: 0, alignSelf: stacked ? "stretch" : undefined }}
          >
            {/* #2935: an `outline` aside is the second step beside the main one («Готово» by «Отправить») — `outline` (a `secondary` is the bar's own `surf2`); else a quiet `ghost` («Отменить») */}
            {aside ? <Button testID={aside.testID} label={aside.label} onPress={aside.onPress} disabled={aside.disabled} variant={aside.outline ? "outline" : "ghost"} /> : null}
            {button}
          </View>
        </View>
      </View>
      {folded && total && onUnfold && foldAdd ? (
        // over the card's right corner, out of the layout: the buttons and the bar's height stay
        <Animated.View entering={FadeIn.duration(motion.durBase)} exiting={FadeOut.duration(motion.durFast)} style={{ position: "absolute", right: 0, bottom: "100%" }}>
          <Animated.View style={fold.down}>
            <IconButton icon="plus" label={foldAdd.a11y} onPress={foldAdd.onPress} testID={foldAdd.testID} />
          </Animated.View>
        </Animated.View>
      ) : null}
    </View>
  );
}

/** #5146 А3: the total folded into one line 32 — the words on the left, the sum on the right; `Press` widens its zone to 44: 6 up
 *  and 6 down (a lower line lost its zone's bottom under the buttons, `space[2]` below) */
function FoldedTotal({ total, onPress, testID, onHeight }: { total: MainStepTotal; onPress: () => void; testID?: string; onHeight: (h: number) => void }) {
  const [line, setLine] = useState(0);
  return (
    <Press testID={testID} onPress={onPress} visibleHeight={line || undefined} accessibilityRole="button" accessibilityLabel={`${total.label} ${total.value}`} accessibilityState={{ expanded: false }} aria-expanded={false}>
      <View onLayout={(e) => { setLine(e.nativeEvent.layout.height); onHeight(e.nativeEvent.layout.height); }} style={{ minHeight: component.button.sm, flexDirection: "row", flexWrap: "wrap", alignItems: "center", alignContent: "center", justifyContent: "space-between", columnGap: space[2] }}>
        <T v="caption" tone="mut">{total.sub ? `${total.label} · ${total.sub}` : total.label}</T>
        <T v="body" w="semibold" tabular>{total.value}</T>
      </View>
    </Press>
  );
}

type TotalFold = ReturnType<typeof useTotalFold>;

/**
 * #5146 А3: the fold's motion (`totalFoldFrame`). `drop` — what the total gives up, from the two measured heights; `line` — the one
 * line is drawn (while folded and until it has faded out).
 */
function useTotalFold(folded: boolean) {
  const reduce = !!useReducedMotion();
  const p = useSharedValue(0);
  const drop = useSharedValue(0);
  const cap = useSharedValue(0);
  const tall = useSharedValue(0);
  const h = useRef({ open: 0, folded: 0 });
  const [line, setLine] = useState(false);
  useEffect(() => {
    const { ms, bezier } = totalFoldTiming(reduce);
    p.value = withTiming(folded ? 1 : 0, { duration: ms, easing: Easing.bezier(...bezier) });
    if (folded) {
      setLine(true);
      return;
    }
    const t = setTimeout(() => setLine(false), ms);
    return () => clearTimeout(t);
  }, [folded, reduce, p]);
  const measure = (k: "open" | "folded", v: number) => {
    h.current[k] = v;
    if (h.current.open > 0 && h.current.folded > 0) drop.value = h.current.open - h.current.folded;
  };
  return {
    line: folded || line,
    measure,
    plate: (v: number) => {
      tall.value = v;
    },
    shade: useAnimatedStyle(() => ({ transform: [{ scaleY: tall.value > 0 ? 1 - totalFoldFrame(p.value, drop.value).shift / tall.value : 1 }] })),
    captionHeight: (v: number) => {
      cap.value = v;
    },
    caption: useAnimatedStyle(() => ({ opacity: 1 - p.value })),
    sum: useAnimatedStyle(() => ({ transform: [{ translateY: (-p.value * cap.value) / 2 }] })),
    down: useAnimatedStyle(() => ({ transform: [{ translateY: totalFoldFrame(p.value, drop.value).shift }] })),
    up: useAnimatedStyle(() => ({ transform: [{ translateY: -totalFoldFrame(p.value, drop.value).shift }] })),
    open: useAnimatedStyle(() => {
      const f = totalFoldFrame(p.value, drop.value);
      return { opacity: f.openOpacity, transform: [{ translateY: f.shift }] };
    }),
    one: useAnimatedStyle(() => ({ opacity: totalFoldFrame(p.value, drop.value).foldedOpacity })),
  };
}

function TotalPart({ total, onNeed, fold }: { total: MainStepTotal; onNeed?: (need: number) => void; /** #5146 А3, a one-row bar: the caption fades, the sum comes to the middle */ fold?: TotalFold }) {
  const { c } = useTheme();
  // review 27.11 (#2935: «налог ˎ» was cut on 390 once «Готово · Отправить» stood beside it): the tax goes onto the caption line —
  // «Итого · налог $14.52», one line; the sum alone under it, shrunk to its room down to `shrinkFloor` — neither is ever cut: the
  // width they need (`onNeed`) tells the bar when to give the total its own line
  const [cap, setCap] = useState(0);
  const [sum, setSum] = useState(0);
  const chevron = total.onPress ? size.iconSm + space[1] : 0;
  useEffect(() => {
    if (cap > 0 && sum > 0) onNeed?.(totalNeed(cap + chevron, sum));
  }, [cap, sum, chevron, onNeed]);
  const body = (
    <View style={{ justifyContent: "center", maxWidth: "100%" }}>
      <Animated.View onLayout={(e) => fold?.captionHeight(e.nativeEvent.layout.height)} style={[{ flexDirection: "row", alignItems: "center", gap: space[1], maxWidth: "100%" }, fold?.caption]}>
        <FitText v="caption" tone="mut" text={total.sub ? `${total.label} · ${total.sub}` : total.label} floor={1} onNat={setCap} testID={total.testID ? `${total.testID}-caption` : undefined} />
        {total.onPress ? <Icon name={total.open ? "chevronUp" : "chevronDown"} s={size.iconSm} color={c.mut} /> : null}
      </Animated.View>
      <Animated.View style={fold?.sum}>
        <FitText v="title" text={total.value} floor={shrinkFloor()} onNat={setSum} testID={total.testID ? `${total.testID}-sum` : undefined} />
      </Animated.View>
    </View>
  );
  if (!total.onPress) return <View testID={total.testID} style={{ maxWidth: "100%" }}>{body}</View>;
  return (
    <Press testID={total.testID} onPress={total.onPress} accessibilityRole="button" accessibilityLabel={`${total.label} ${total.value}`} accessibilityState={{ expanded: !!total.open }} aria-expanded={!!total.open}>
      {body}
    </Press>
  );
}

/**
 * One line, the same on every platform (as `FitTitle`; no `adjustsFontSizeToFit` — the web has none): its natural width is measured
 * once (`onNat`), then it is drawn scaled from its left into the room it has, down to `floor` (the sum: 22 → 18; the caption: 1).
 */
function FitText({ v, tone, text, floor, testID, onNat }: { v: "title" | "caption"; tone?: "mut"; text: string; floor: number; testID?: string; onNat?: (w: number) => void }) {
  const [measured, setMeasured] = useState<FitMeasure>({ key: "", w: 0 });
  const [fit, setRoom] = useState<FitRoom>({ box: undefined, w: 0 });
  const fontScale = useFontScale();
  // #3697: measured for these words at this text size, else measured again in this very drawing (the layer below is keyed); the
  // box keeps its last width meanwhile, and its room counts only for the width it was laid out at
  const key = fitKey(text, fontScale);
  const nat = natFor(measured, key);
  const boxW = fitBoxWidth(measured, nat);
  const room = roomFor(fit, boxW);
  const s = fitScale(nat, room, floor);
  const measuring = nat <= 0;
  return (
    // #3004: the measuring layer (ten thousand wide) is clipped here, or the page scrolls sideways (the editor's «Итого · налог» on 390)
    <View testID={testID} onLayout={(e) => setRoom({ box: boxW, w: e.nativeEvent.layout.width })} style={{ flexShrink: 1, minWidth: 0, width: boxW, maxWidth: "100%", overflow: "hidden" }}>
      {/* the line's height (a space: no second copy of the words for the tests and the screen reader) */}
      <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ opacity: 0 }}>
        <T v={v}> </T>
      </View>
      <View
        pointerEvents="none"
        style={{ position: "absolute", top: 0, left: 0, alignItems: "flex-start", width: measuring ? 10000 : s < 1 ? room / s : 10000, transform: [{ scale: s }], transformOrigin: "left center" }}
      >
        <View
          key={key}
          onLayout={measuring ? (e) => { const w = Math.ceil(e.nativeEvent.layout.width) + 1; setMeasured({ key, w }); onNat?.(w); } : undefined}
          style={{ maxWidth: "100%" }}
        >
          <T v={v} tone={tone} numberOfLines={1} tabular>
            {text}
          </T>
        </View>
      </View>
    </View>
  );
}

/** the loading phase as time goes (`loadPhase`): ticks at the spinner's delay and at the timeout, nothing else */
function useLoadPhase(loading: boolean) {
  const [since, setSince] = useState<number | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!loading) {
      setSince(null);
      return;
    }
    setSince(Date.now());
    const a = setTimeout(() => tick((n) => n + 1), motion.spinnerDelayMs);
    const b = setTimeout(() => tick((n) => n + 1), motion.actionTimeoutMs);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [loading]);
  return loadPhase(loading, since === null ? 0 : Date.now() - since);
}
