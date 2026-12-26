import { useEffect, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from "react";
import { ActivityIndicator, View } from "react-native";
import { component, motion, radius, rhythm, size, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { Button, IconButton } from "./controls";
import { Icon, Press, T } from "./primitives";
import { barReasonShown, loadPhase, mainStepLayout, shrinkFloor, stackedBar, totalNeed } from "./mainStepRules";
import { fitBoxWidth, fitKey, fitScale, natFor, roomFor, type FitMeasure, type FitRoom } from "./templates/headerMath";
import { useFontScale } from "./fontScale";
import { useKeyboardHeight } from "./keyboard";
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
  /** #5381 (orchestrator 25.12): the estimate editor's bar — one low line «Итого · налог  $…  ＋ Добавить» over the buttons, the
   *  same size whatever the page does (no big sum, no folding) */
  compact?: boolean;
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
  add,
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
  /** #5381: «＋ Добавить» — on the right of «Итого», drawn whether the total is folded or not (without a total — first in the row);
   *  `anchor` — the screen measures it to open its menu there */
  add?: { label: string; a11y: string; onPress: () => void; testID?: string; anchor?: RefObject<ComponentRef<typeof View> | null> };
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
  const [addW, setAddW] = useState(0);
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
  const compact = !!total?.compact;
  const stacked = placement === "bar" && layout === "total" && (compact ? !!(add || aside) : stackedBar(add ? { ...room, need: room.need + addW + space[2] } : room, stuck.current));
  if (stacked) stuck.current = true;
  const addButton = add ? (
    <View ref={add.anchor} collapsable={false} onLayout={(e) => setAddW(Math.round(e.nativeEvent.layout.width))} style={{ flexShrink: 0 }}>
      <Button testID={add.testID} label={add.label} accessibilityLabel={add.a11y} icon="plus" onPress={add.onPress} size="sm" variant="outline" />
    </View>
  ) : null;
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
            {/* #5381 (e2e 5051): three in a row (the 360 column from 820 has no «Итого» in the bar) leave the two buttons no room for
                their words — they broke mid-word, the bar grew and jumped from under a double press; there «＋» is its sign alone */}
            {add && other ? (
              <View ref={add.anchor} collapsable={false} style={{ justifyContent: "center" }}>
                <IconButton testID={add.testID} icon="plus" label={add.a11y} onPress={add.onPress} />
              </View>
            ) : addButton ? (
              <View style={{ justifyContent: "center" }}>{addButton}</View>
            ) : null}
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
  // #5381: «＋ Добавить» takes its room beside the total — told to the measure, so a long sum gets its own line rather than shrink
  if (layout === "total" && total) left = total.compact ? <CompactTotal total={total} /> : <TotalPart total={total} onNeed={(need) => setRoom((f) => (f.need === need ? f : { ...f, need }))} />;
  // DS §12.12 «Редактор» (макет 5, образец №5 «Approximate amount 640 · Schedule»): the bottom is a card `figureRow.h` 64, radius 22,
  // 16 from the sides (the Screen's footer) and `cardGap` 8 over the bottom zone, on the cell `surf2` with the card's shadow — what the step
  // is about on the left, the button 40 by its words on the right
  // (no `elevation` on the plate: on Android it would lift it over the buttons drawn after it)
  const { elevation: _lift, ...plate } = card;
  return (
    // (the Screen's footer already stands `rhythm.screen` from the sides)
    <View pointerEvents="box-none" style={{ paddingBottom: rhythm.cardGap }}>
      <View
        testID={`${base}-bar`}
        pointerEvents="box-none"
        style={{ ...plate, minHeight: component.figureRow.h, paddingLeft: space[4], paddingRight: space[3], paddingBottom: above ? space[2] : 0, justifyContent: "center", gap: above ? space[2] : 0 }}
      >
        {above ? <View pointerEvents="box-none" style={{ paddingTop: space[3], marginLeft: space[3] - space[4] }}>{above}</View> : null}
        <View
          pointerEvents="box-none"
          onLayout={(e) => { const row = Math.round(e.nativeEvent.layout.width); setRoom((f) => (f.row === row ? f : { ...f, row })); }}
          style={stacked ? { gap: space[2], paddingVertical: space[3] } : { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: component.button.phone }}
        >
          <View pointerEvents="box-none" style={[{ flexDirection: "row", alignItems: "center", gap: space[2], minHeight: compact ? component.button.sm : undefined }, stacked ? undefined : { flex: 1, minWidth: 0 }]}>
            <View pointerEvents="box-none" style={{ flex: 1, minWidth: 0, alignItems: "flex-start" }}>
              {left}
            </View>
            {addButton}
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
    </View>
  );
}

/** #5381: «Итого · налог $14.52  $772.36» in one low line, always one: the sum is never cut nor moved */
function CompactTotal({ total }: { total: MainStepTotal }) {
  const [line, setLine] = useState(0);
  return (
    <View testID={total.testID} style={{ flexDirection: "row", alignItems: "baseline", gap: total.label ? space[2] : 0, maxWidth: "100%" }}>
      {/* one line high: the tax that has no room beside the sum wraps out of sight whole — a figure is never cut in the middle (it
          is in the totals card too); the word alone gives way with «…» */}
      <View testID={total.testID ? `${total.testID}-caption` : undefined} style={{ flexDirection: "row", flexWrap: "wrap", columnGap: space[1], maxHeight: line || undefined, overflow: "hidden", flexShrink: 1, minWidth: 0 }}>
        <View onLayout={(e) => setLine(e.nativeEvent.layout.height)} style={{ maxWidth: "100%" }}>
          <T v="caption" tone="mut" numberOfLines={1}>
            {total.label}
          </T>
        </View>
        {total.sub ? (
          // never shrunk: without room it goes to the hidden second line as it is
          <View style={{ flexShrink: 0 }}>
            <T v="caption" tone="mut">
              {`· ${total.sub}`}
            </T>
          </View>
        ) : null}
      </View>
      <View testID={total.testID ? `${total.testID}-sum` : undefined} style={{ flexShrink: 0 }}>
        <T v="body" w="semibold" tabular numberOfLines={1}>
          {total.value}
        </T>
      </View>
    </View>
  );
}

function TotalPart({ total, onNeed }: { total: MainStepTotal; onNeed?: (need: number) => void }) {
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
      <View style={{ flexDirection: "row", alignItems: "center", gap: space[1], maxWidth: "100%" }}>
        <FitText v="caption" tone="mut" text={total.sub ? `${total.label} · ${total.sub}` : total.label} floor={1} onNat={setCap} testID={total.testID ? `${total.testID}-caption` : undefined} />
        {total.onPress ? <Icon name={total.open ? "chevronUp" : "chevronDown"} s={size.iconSm} color={c.mut} /> : null}
      </View>
      <View>
        <FitText v="title" text={total.value} floor={shrinkFloor()} onNat={setSum} testID={total.testID ? `${total.testID}-sum` : undefined} />
      </View>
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
 * `wrapPast` (#5381, a group's title beside its sum): words that do not fit even at `floor` wrap in 2 lines instead of being cut.
 */
export function FitText({ v, tone, text, floor, testID, onNat, wrapPast }: { v: "title" | "heading" | "caption"; tone?: "mut"; text: string; floor: number; testID?: string; onNat?: (w: number) => void; wrapPast?: boolean }) {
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
  const wraps = !!wrapPast && nat > 0 && room > 0 && room < nat * floor - 0.5;
  return (
    // #3004: the measuring layer (ten thousand wide) is clipped here, or the page scrolls sideways (the editor's «Итого · налог» on 390)
    <View testID={testID} onLayout={(e) => setRoom({ box: boxW, w: e.nativeEvent.layout.width })} style={{ flexShrink: 1, minWidth: 0, width: boxW, maxWidth: "100%", overflow: "hidden" }}>
      {wraps ? (
        <T v={v} tone={tone} numberOfLines={2} tabular>
          {text}
        </T>
      ) : (
        <>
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
        </>
      )}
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
