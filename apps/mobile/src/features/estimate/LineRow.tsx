import { GroupRowBody } from "@/ui/groupedList";
import { memo, useEffect, useRef, useState, type ComponentRef } from "react";
import { Platform, View, type GestureResponderEvent } from "react-native";
import Animated, { Easing, useReducedMotion, useSharedValue, useAnimatedStyle, withTiming } from "react-native-reanimated";
import { component, font, motion, radius, size, space, spaceHalf } from "@octo/design-tokens";
import type { CustomLine, LineGroup } from "@octo/estimating-engine";
import type { CatalogItem } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { Button, IconButton, StatusChip, TextField } from "@/ui/controls";
import { ActionRow } from "@/ui/multiValueField";
import { ToggleRow } from "@/ui/toggleRow";
import { Menu, type MenuItem } from "@/ui/overlays";
import { NumberField } from "@/ui/numberField";
import { Icon, Press, T, type IconKey } from "@/ui/primitives";
import { FieldError, useScreenScroll, type RequiredForm } from "@/ui/requiredForm";
import { SelectField } from "@/ui/selectField";
import { Divider, RowView } from "@/ui/surfaces";
import { keptPrice, lineMarks, lineOpen, otherQty, shownQty } from "@/features/estimateDoc";
import { revealThenFocus } from "./reveal";
import { lineProblems, marksBeside } from "./lineProblems";
import { LineProfit } from "./LineProfit";
import { bottomFacts } from "./lineProfitWords";
import { canHide, fullSwipeRuns, hiddenAtZero, hiddenSpend, isHidden, rowActions, rowPriceTimes, actOfName, type RowAct } from "@/features/estimateRows";
import type { RowView as RowLook } from "./rowView";
import { LineMarks } from "@/features/LineMarks";
import { SwipeRow, type SwipeBtn } from "./SwipeRow";
import { DashedFrame, HiddenMark, OpenFrame } from "@/ui/dashedFrame";
import { useRowHandle, useRowHead } from "@/features/SortableList";
import { swipes } from "./swipeState";
import { docMoney, rowQtyLine, rowSum } from "./rowLine";
import { dragEnd, holdStill } from "./rowGesture";
import { finePointer } from "@/ui/pointer";
import { spendRelease } from "@/ui/dragTouch";
import { useFontScale } from "@/ui/fontScale";
import { openClip } from "./rowOpen";

/**
 * A line of the estimate, in place (DS §8.3, spec 2026-11-12-estimate-editor §11.2.2): folded — «Подробно» (the name, the
 * description, «$12.00 × 86 LF» and the sum, the marks; the default, #5571) or «Кратко» (the name, the quantity, the sum); a tap opens it where
 * it stands (one open); open, by the founder's prototype — «⌃ Свернуть», the eye, the trash, «≡»; the name and the description, «Цена · Единица · Кол-во»,
 * the sum, «Ваш расход · Группа», the profit. At the bottom of EVERY line, folded and open, «Прибыль $30.00 (23%)» (`LineProfit`; #5146, founder
 * 23.12: «внизу каждой позиции хочу видеть, какая маржинальность») — only for who sees costs, never on «Экран для клиента», the PDF
 * or /p/. The screen decides who is open and when a row closes; the row only draws and edits.
 */
export const UNITS = ["ea", "ft", "LF", "sq ft", "hr", "day", "lot"] as const;
const GROUPS: LineGroup[] = ["service", "labor", "material"];
/** the line's mark of the module once the person answered about the price that stayed */
const settled = (l: CustomLine): CustomLine["source"] => (({ kept: _k, ...s }) => s)(l.source!);
/** the id of the choice «Своя…» in the unit list */
const OWN = "__own__";

export type RowAction = RowAct;

/** what the rows ask of the screen: ONE object with stable functions (the rows are memoised: a row redraws when its own data does) */
export interface RowApi {
  open: (id: string) => void;
  close: () => void;
  change: (id: string, patch: Partial<CustomLine>) => void;
  action: (id: string, a: RowAction) => void;
  /** a number field of the row holds text that is not a number (the line itself keeps the last right value) */
  bad: (id: string, field: "qty" | "price" | "cost", bad: boolean) => void;
  /** #5517: the person left «Кол-во»: what goes with it may be asked */
  qtyLeft?: (id: string) => void;
  /** «Открыть в каталоге ›» */
  openInCatalog: (id: string) => void;
  /** «›» in «Кол-во» of a line from a template: the next line from it opens, the cursor in its «Кол-во» (DS §8.13) */
  nextQty?: (id: string) => void;
  /** #4590 (DS §8.2а): «Ввод» in the quantity (iOS: «Новая позиция» on the number bar; #5571: it stands after the price, and the price leads to it) — a new line right after this one, in its group */
  nextLine?: (id: string) => void;
  /** #5146: the line was opened by «Нет цены · Нет себестоимости» — «Далее» in its last field to fill goes to the next such line */
  nextProblem?: (id: string) => void;
  /** «Выше» / «Ниже» of «⋯» — the drag's stand-in (direction 20.11 §8: every gesture has one in «⋯») */
  shift?: (id: string, dir: -1 | 1) => void;
  /** #5146: the row did the jump the screen asked for — the ask is spent (a row drawn anew must not repeat it) */
  revealed?: () => void;
}

export interface LineRowProps {
  line: CustomLine;
  open: boolean;
  /** the sum of the line, the engine's (the screen has it from the totals) */
  total: number;
  /** who sees the cost (not the tech): the cost field, the profit */
  costsVisible: boolean;
  form: RequiredForm;
  api: RowApi;
  /** #4403: a counter — each new value scrolls the row into view (the problem banner under the lines opened it) */
  revealAt?: number;
  /** #5505: the screen was opened on this line (a press on the estimate's card): the page stands on it at once — a glide from
   *  the top under a screen still sliding in read as «вся смета пролистывается сверху вниз» */
  revealInstant?: boolean;
  /** #5146 п.9: the field of the banner's jump — it takes the cursor in step with the scroll (`./reveal`), not at the mount */
  revealField?: "price" | "cost";
  /** the field that takes the cursor when the row opens */
  autoFocus?: "name" | "qty" | "price" | "cost";
  /** a line from a template with another after it: «›» (Enter on the web) in «Кол-во» goes to that line's «Кол-во» */
  qtyNext?: string;
  checkPrice?: boolean;
  /** a signed estimate: the row does not open (DS §8.3) */
  locked?: boolean;
  /** #3854: a line that takes work away (a change order's «Убрать из работ»): its sum in the open row with a minus, as the
   *  folded row's `total` (the price is typed as it is; the estimate never passes it) */
  minus?: boolean;
  /** the price list as it is now: «Нет цены» of a line whose item has a price (#5571) */
  priceList?: readonly CatalogItem[];
  /** the open row's place in the catalog (not for the tech): in it already, or the choice to save it and what the engine says */
  catalog?: { linked: boolean };
  /** «Добавить в каталог» is in the «⋯» (not the tech's; not for a line that is in the catalog already) */
  catalogAdd?: boolean;
  /** a hidden line got a price not typed here (a template, the price list, a copy): the client sees it again */
  unhiddenMark?: boolean;
  /** «Кратко» / «Подробно» — how a folded row looks (the device's choice) */
  view?: RowLook;
  /** «Экран для клиента» (DS §8.3): no cost, no profit, no «расход». The mode itself comes with #1307 part «г»; the row is ready */
  clientScreen?: boolean;
  /** a finger went down on the open row: a scroll that starts there does not close it (DS §8.3) */
  onTouchOpen?: () => void;
  /** the swipe hint of the first estimates plays on this row (DS §8.11): the screen gives it to the first line only */
  swipeHint?: boolean;
  onSwipeHintPlayed?: () => void;
  /** #5146: another line has something to fill (the «Далее» of the price and the cost) */
  moreProblems?: boolean;
  /** #5051: this line's number stopped «Отправить» / «Готово» — «Не отправлено — проверьте цену», over its number fields */
  stopNote?: string;
  /** `false` — a document with no hidden lines (a change order): no «Скрыть от клиента» */
  hides?: boolean;
  /** #2424: `false` — the list draws the hidden line's dashed frame around the whole row with its «≡» (`SortableList rowFrame`) */
  frame?: boolean;
}

export const rowFieldId = (lineId: string, f: "name" | "qty" | "price" | "cost") => `est-${f}-${lineId}`;

function LineRowView(p: LineRowProps) {
  const { l, open } = { l: p.line, open: p.open };
  const { t } = useI18n();
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const [menu, setMenu] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  // the list draws «≡» of this open line over the right end of its header (DS §8.3): the header keeps the place
  const handleInHeader = useRowHandle();
  // …and how high the row is that «≡» is centred on: the name's first line, folded and open alike, so «≡» stays put when the line opens (#5571)
  const setHeadH = useRowHead();
  const headH = Math.max(size.hitMin, 2 * space[3] + font.size.body * font.lineHeight.body * useFontScale());
  useEffect(() => setHeadH?.(headH), [setHeadH, headH]);
  const rowRef = useRef<ComponentRef<typeof View>>(null);
  // #4403: the banner opened this row — to it on the page (autoFocus alone does not scroll a native page for sure, rule 27)
  const screenScroll = useScreenScroll();
  const stopReveal = useRef<() => void>(() => {});
  useEffect(() => () => stopReveal.current(), []);
  useEffect(() => {
    if (!p.revealAt) return;
    const node = rowRef.current;
    const field = p.revealField;
    stopReveal.current();
    stopReveal.current = revealThenFocus({
      web: Platform.OS === "web",
      reduce,
      scroll: (done) => (node && screenScroll ? screenScroll.scrollToNode(node, space[6], !reduce && !p.revealInstant, done) : done?.()),
      focus: () => field && p.form.focus(rowFieldId(l.id, field)),
      waitMs: motion.durSlow,
    });
    p.api.revealed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.revealAt]);
  const openMenuAt = (r: React.RefObject<ComponentRef<typeof View> | null>) => r.current?.measureInWindow((x: number, y: number, w: number, h: number) => setMenu({ x, y, w, h }));
  // #5381: a finger's hold opens the folded row's menu only when it is let go in place (rowGesture holdStill) — a finger that
  // rested and then moved is the page's scroll (`onTouchCancel`, or too far)
  const down = useRef<{ at: number; x: number; y: number } | null>(null);
  const at = (e: GestureResponderEvent) => e.nativeEvent.changedTouches?.[0] ?? e.nativeEvent;
  const fingerHold = {
    onTouchStart: (e: GestureResponderEvent) => {
      down.current = (e.nativeEvent.touches?.length ?? 1) > 1 ? null : { at: Date.now(), x: at(e).pageX, y: at(e).pageY };
    },
    onTouchEnd: (e: GestureResponderEvent) => {
      const d = down.current;
      down.current = null;
      // a finger that swiped the row and came back is not a hold
      if (!d || swipes.justSwiped(motion.durSlow) || !holdStill({ canceled: false, ms: Date.now() - d.at, dx: at(e).pageX - d.x, dy: at(e).pageY - d.y })) return;
      // the menu lands under the finger: without this the browser's tap of the release presses «Удалить» in it (web)
      spendRelease(e);
      openMenuAt(rowRef);
    },
    onTouchCancel: () => {
      down.current = null;
    },
  };
  // «Своя…»: the unit is written by hand — chosen so, or not one of the list (a catalog thing, a module, «Отменить»)
  const known = (UNITS as readonly string[]).includes(l.unit);
  const [pickedOwn, setPickedOwn] = useState(false);
  useEffect(() => {
    if (known) setPickedOwn(false);
  }, [known, l.unit]);
  // #2387 (design audit: «Ед. — „Св…“ и отдельное поле „flat“»): a unit written by hand stands IN the choice (the list holds it); the
  // field to write one shows only after «Своя…» is chosen (or while there is no unit at all)
  const ownUnit = pickedOwn || (!known && !l.unit);
  // the phone's bigger text: the narrow rows go in two — «Цена», «Себестоимость» get a line of their own, nothing is cut (#5481)
  const bigText = useFontScale() >= component.buttonRow.twoRowsFromScale;
  const { wide } = useDevice();
  const ownLine = bigText && !wide;
  // the height of the row opens in `durBase` (reduced motion: at once)
  const grow = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    grow.value = reduce ? (open ? 1 : 0) : withTiming(open ? 1 : 0, { duration: motion.durBase, easing: Easing.out(Easing.cubic) });
  }, [open, reduce, grow]);
  // #2421/#2426: the fields come out by height under the line's face (not a fade) — see `openClip`
  const fieldsH = useSharedValue(0);
  const clip = useAnimatedStyle(() => openClip(grow.value, fieldsH.value));

  const marks = lineMarks(l);
  const kept = keptPrice(l);
  const drawnQty = p.clientScreen ? undefined : otherQty(l);
  // one list of what can be done: the «⋯» menu, the swipe and the screen reader's actions all take it (DS Б13, Р2)
  const acts = rowActions(l, { locked: p.locked, catalog: p.catalogAdd, hides: p.hides });
  const META: Record<RowAct, { label: string; icon: IconKey }> = {
    replace: { label: t("est.row.replace"), icon: "refresh" },
    duplicate: { label: t("est.row.duplicate"), icon: "copy" },
    hide: { label: t("est.row.hide"), icon: "eye" },
    show: { label: t("est.row.show"), icon: "eye" },
    move: { label: t("est.sec.moveTitle"), icon: "sections" },
    catalog: { label: t("est.row.addToCatalog"), icon: "catalog" },
    delete: { label: t("est.row.delete"), icon: "trash" },
  };
  // «Выше» / «Ниже» are the screen reader's actions only (a line the person may move — not a module's): in the menu they were two
  // more items (7 rows — «Удалить» out of the list's 6½, #2448) and «Переместить» opens the sheet that has both (#2450)
  const shifts: ("up" | "down")[] = acts.menu.includes("move") && p.api.shift ? ["up", "down"] : [];
  const items: MenuItem<RowAction>[] = [
    ...acts.menu.map((k) => ({ key: k, ...META[k], destructive: k === "delete", undoable: true, ...(k === "hide" && !canHide(l) ? { dim: true, note: t("est.row.hideNeedZero") } : {}), testID: `est-act-${k}-${l.id}` })),
  ];
  const pick = (a: RowAction) => p.api.action(l.id, a);
  const swipeBtn = (k: RowAct): SwipeBtn => ({ key: k, ...META[k], ...(k === "replace" ? { label: t("est.row.replaceShort") } : {}), tone: k === "delete" ? "bad" : undefined, dim: k === "hide" && !canHide(l), full: fullSwipeRuns(k, l), testID: `est-swipe-${k}-${l.id}` });
  const f = (id: "name" | "qty" | "price" | "cost") => p.form.field(rowFieldId(l.id, id));

  // the line's actions for the screen reader — the folded row and the open line's head take the same
  const a11yActs = [...shifts.map((k) => ({ name: k, label: t(k === "up" ? "est.sec.moveUp" : "est.sec.moveDown") })), ...acts.menu.map((k) => ({ name: k, label: META[k].label }))];
  const onA11yAct = (e: { nativeEvent: { actionName: string } }) => {
          const n = e.nativeEvent.actionName;
          if ((n === "up" || n === "down") && shifts.length) return p.api.shift?.(l.id, n === "up" ? -1 : 1);
          const a = actOfName(n, acts);
          if (a) p.api.action(l.id, a);
        };
  const full = p.view === "full";
  const hidden = isHidden(l);
  const spend = hiddenSpend(l, { costsVisible: p.costsVisible, clientScreen: !!p.clientScreen });
  // #4403: the problems of the line — a chip with the word on the folded row too (no figure of the cost, DS §8.3)
  const probs = lineProblems(l, { costsVisible: p.costsVisible, clientScreen: p.clientScreen, catalog: p.priceList });
  const waits = lineOpen(l); // #5314: not chosen — no sum, no «× $0.00», whatever stands in the price
  const noPriceNow = probs.includes("noPrice") || waits;
  const noCostNow = probs.includes("noCost");
  // the line over the buttons opened this one: «Далее» walks on to what is left to fill, until the line closes
  const [walked, setWalked] = useState(false);
  useEffect(() => {
    if (p.revealAt) setWalked(true);
  }, [p.revealAt]);
  useEffect(() => {
    if (!open) setWalked(false);
  }, [open]);
  const onward = walked && p.moreProblems && p.api.nextProblem ? () => p.api.nextProblem?.(l.id) : undefined;
  const fromPrice = walked && noCostNow ? () => p.form.focus(rowFieldId(l.id, "cost")) : onward;
  // #5146: what stands at the bottom of the line — folded and open: the profit, or what it waits for
  const bottom = <LineProfit mine line={l} costsVisible={p.costsVisible && !p.minus} clientScreen={p.clientScreen} catalog={p.priceList} open={open} spent={!!spend && (!l.optional || !!l.selected)} />;
  // (folded: nothing to say there — no empty row of it)
  const hasBottom = !!bottomFacts(l, { costsVisible: p.costsVisible && !p.minus, clientScreen: p.clientScreen, catalog: p.priceList }, t);
  // #4415: one «Нет цены» per row — the module's mark steps aside where the row's chip says it
  const rowMarks = marksBeside(marks, probs);
  // open, the words with both prices stand in place of the «Проверьте цену» mark
  const openMarks = rowMarks.filter((m) => m !== "priceKept");
  // the right side of a folded row: the line's sum — a hidden one with a price too, it is in the total (#5571); $0 for one hidden at $0: its
  // «расход» goes under the name, by its mark, for who sees costs — the name keeps its width
  const right = hiddenAtZero(l) ? rowSum(0) : rowSum(p.total, noPriceNow);
  // what the estimate tells of the line: shown again, a price to check
  const toldChips = (
    <>
      {p.unhiddenMark ? (
        <View testID={`est-unhidden-${l.id}`}>
          <StatusChip status="info" label={t("est.row.unhiddenMark")} />
        </View>
      ) : null}
      {p.checkPrice ? (
        <View testID={`est-checkprice-${l.id}`}>
          <StatusChip status="warn" label={t("est.tpl.checkLine")} />
        </View>
      ) : null}
    </>
  );
  const spendWords = spend !== null ? (
    <View testID={`est-spend-${l.id}`}>
      <T v="caption" tone="mut" tabular>
        {t("est2.row.spend", { spend: docMoney(spend) })}
      </T>
    </View>
  ) : null;
  const chipsOf = (withOptional: boolean) => (
    <>
      {hidden ? (
        <HiddenMark testID={`est-hidden-${l.id}`} label={t("est.row.hidden")} />
      ) : null}
      {spendWords}
      {withOptional && l.optional ? (
        <View testID={`est-optional-${l.id}`}>
          <RowView gap={space[1]}>
            <Icon name="plus" s={size.iconSm} color={c.mut} />
            <T v="caption" tone="mut">
              {t("ue.addon")}
            </T>
          </RowView>
        </View>
      ) : null}
      {toldChips}
    </>
  );
  const chips = chipsOf(true);
  // «Кратко»: the optional word is in the second line, not a chip under it
  const briefChips = chipsOf(false);
  const sum = (
    <View testID={`est-sum-${l.id}`}>
      <T v="body" w="semibold" tabular tone={hidden || l.optional ? "mut" : "ink"}>
        {right}
      </T>
    </View>
  );
  const told = hidden || spend !== null || !!p.unhiddenMark || !!p.checkPrice;
  const markLines = <LineMarks marks={rowMarks} lineId={l.id} />;
  // the folded row's face (the open line has its own short head: the name stands once, in its field, #5481)
  const face = full ? (
          <View style={{ minHeight: size.rowMin, paddingVertical: space[3], paddingHorizontal: space[4], gap: space[1] }}>
            {/* «≡» of the list stands at the end of the name's row (#5571, the prototype): what is under the name takes the whole width */}
            <View testID={`est-title-${l.id}`} style={handleInHeader ? { paddingRight: space[6] } : undefined}>
              <T v="body" w="semibold" tone={hidden ? "mut" : "ink"}>
                {l.name || t("est.row.unnamed")}
              </T>
            </View>
            {l.description ? (
              <View testID={`est-desc-${l.id}`}>
                <T v="caption" tone="mut" numberOfLines={2}>
                  {l.description}
                </T>
              </View>
            ) : null}
            <RowView style={{ justifyContent: "space-between" }}>
              <View testID={`est-times-${l.id}`} style={{ flexShrink: 1 }}>
                <T v="caption" tone="mut" tabular>
                  {noPriceNow ? rowQtyLine(l, true) : rowPriceTimes(l, docMoney)}
                </T>
              </View>
              {sum}
            </RowView>
            {/* under the sum: the profit on the right, in one row with the marks when both fit */}
            {hidden || spend !== null || l.optional || p.unhiddenMark || p.checkPrice || hasBottom ? (
              <RowView style={{ flexWrap: "wrap" }}>
                {chips}
                {hasBottom ? <View style={{ marginLeft: "auto" }}>{bottom}</View> : null}
              </RowView>
            ) : null}
            <LineMarks marks={rowMarks} lineId={l.id} />
          </View>
        ) : (
          // #2387: the folded line is a GroupRow's inside (one look with every list of the app): the name 15/600 over
          // «кол-во × цена» 13, the sum 15 on the right; a hidden or optional line reads `mut`; its marks under the line
          <>
            <GroupRowBody
              title={l.name || t("est.row.unnamed")}
              subtitle={[l.optional ? t("px3.est.optional") : null, rowQtyLine(l, noPriceNow)].filter(Boolean).join(" · ") || undefined}
              value={right}
              quiet={hidden || !!l.optional}
              whole
              padRight={0}
              ids={{ title: `est-title-${l.id}`, subtitle: `est-times-${l.id}`, subtitleInner: l.optional ? `est-optional-${l.id}` : undefined, value: `est-sum-${l.id}` }}
              below={told ? undefined : markLines}
            />
            {/* #5571: what is said of the line takes the whole width — «Скрыто от клиента» and «расход» in one line, as in «Подробно» */}
            {told ? (
              <View style={{ paddingLeft: space[4], paddingBottom: space[2], gap: space[1] }}>
                <RowView style={{ flexWrap: "wrap" }}>{briefChips}</RowView>
                {markLines}
              </View>
            ) : null}
          </>
        );
  if (!open) {
    // #5146: the whole line in one breath — the name, the sum, what is missing or the profit (`bottomFacts`: only for who sees it)
    const said = [l.name || t("est.row.unnamed"), hidden ? t("est.row.hidden") : null, spend ? t("est2.row.spend", { spend: docMoney(spend) }) : null, right === "—" ? null : right, kept && !p.clientScreen ? t("ue.src.priceKept") : null, ...(bottomFacts(l, { costsVisible: p.costsVisible && !p.minus, clientScreen: p.clientScreen, catalog: p.priceList }, t)?.facts ?? [])].filter(Boolean).join(", ");
    const body = (
      <Press onPress={p.locked ? undefined : () => (swipes.justSwiped(motion.durSlow) || dragEnd.justDragged(motion.durSlow) || swipes.closeOpen() ? undefined : p.api.open(l.id))} onLongPress={items.length ? () => (finePointer() ? openMenuAt(rowRef) : undefined) : undefined} accessibilityHint={items.length ? t("px3.est.lineActions") : undefined} disabled={p.locked} visibleHeight={size.rowMin} accessibilityRole="button" accessibilityLabel={said} accessibilityState={{ expanded: false }} accessibilityActions={a11yActs} onAccessibilityAction={onA11yAct} testID={`est-line-${l.id}`}>
        {/* #5146 (founder 23.12, variant «Б»): no trash on a folded line — it is on the open line and in the swipe */}
        {full ? (
          face
        ) : (
          <>
            <RowView gap={0} style={{ paddingRight: handleInHeader ? 0 : space[4] }}>
              <View style={{ flex: 1 }}>{face}</View>
              {/* «≡» of the list stands over this place */}
              {handleInHeader ? <View style={{ width: size.hitMin }} /> : null}
            </RowView>
            {!hasBottom ? null : <View style={{ paddingHorizontal: space[4], paddingBottom: space[2], alignItems: "flex-end" }}>{bottom}</View>}
          </>
        )}
      </Press>
    );
    // the row's other actions are in «⋯» (and, under a finger, the swipe): no trash or buttons standing on every row (direction 20.11,
    // the founder's «простыня, на которой 44 кнопки»); «⋯» is the bare glyph, the handle «≡» the list draws after it
    // DS §12.12 №5 (#2344): no «⋯» on a folded row — its actions are the swipe (a finger), a hold let go in place (a finger), a
    // long press (a mouse) and the screen reader's actions; the open line has the same actions on its head (#5481)
    const row = (
      <View ref={rowRef} collapsable={false}>
        {hidden && p.frame !== false ? <DashedFrame testID={`est-hidden-frame-${l.id}`} /> : null}
        <View {...(items.length && !p.locked && !finePointer() ? fingerHold : null)}>{body}</View>
        <Menu visible={!!menu} anchor={menu} items={items} onSelect={pick} onClose={() => setMenu(null)} />
      </View>
    );
    // a mouse has no swipe (the shared row decides, `swipeOn`): the same actions are in the menu (DS Б13)
    return (
      <SwipeRow left={acts.swipeRight.map(swipeBtn)} right={acts.swipeLeft.map(swipeBtn)} onAct={(k) => p.api.action(l.id, k as RowAct)} hint={p.swipeHint} onHintPlayed={p.onSwipeHintPlayed}>
        {row}
      </SwipeRow>
    );
  }
  const unitItems = [...UNITS, ...(l.unit && !(UNITS as readonly string[]).includes(l.unit) ? [l.unit] : [])].map((u): { key: string; label: string; own?: boolean } => ({ key: u as string, label: u }));
  unitItems.push({ key: OWN, label: t("est.row.unitOwn"), own: true });
  return (
    // #5571 (the founder's approved prototype): the head is one row — «⌃ Свернуть», the eye, the trash, «≡»; «≡» stands where it stood folded. A tap on
    // «Свернуть» folds the line; its actions (the folded row's menu) are a long press of it (a finger too: an open line is dragged by its «≡») and the
    // screen reader's actions, which still name the line. The name stands once, in its field (#5481). The fields come out under the head by height (`openClip`)
    <View testID={`est-line-${l.id}`} accessibilityState={{ expanded: true }} onTouchStart={p.onTouchOpen} style={p.frame !== false ? { backgroundColor: c.surf2, borderRadius: radius.inner } : undefined}>
      {p.frame !== false ? <OpenFrame testID={`est-open-frame-${l.id}`} /> : null}
      <View ref={rowRef} collapsable={false}>
        <RowView gap={0} style={{ height: headH }}>
          {/* #5571 (the founder's prototype): «⌃ Свернуть» on the left; the eye, the trash and «≡» on the right. The name, the sum and the profit stand in
              the fields under it; the eye alone says that the line is hidden (founder 01.01: no mark beside it) */}
          <View testID={`est-collapse-${l.id}`} style={{ flex: 1 }}>
            <Press onPress={p.api.close} onLongPress={items.length ? () => openMenuAt(rowRef) : undefined} visibleHeight={size.hitMin} accessibilityRole="button" accessibilityLabel={[t("est.row.collapse"), l.name || t("est.row.unnamed"), right === "—" ? null : right, hidden ? t("est.row.hidden") : null].filter(Boolean).join(", ")} accessibilityState={{ expanded: true }} accessibilityActions={a11yActs} onAccessibilityAction={onA11yAct} containerStyle={{ flex: 1 }}>
              <View testID={`est-head-${l.id}`} style={{ minHeight: size.hitMin, paddingLeft: space[4], justifyContent: "center" }}>
                <RowView gap={space[2]}>
                  <Icon name="chevronUp" s={size.iconSm} color={c.accText} />
                  <T v="button" style={{ color: c.accText }} numberOfLines={1}>
                    {t("est.row.collapse")}
                  </T>
                </RowView>
              </View>
            </Press>
          </View>
          <RowView gap={space[3]} style={handleInHeader ? undefined : { paddingRight: space[4] }}>
            {acts.swipeRight.map((k) => (
              <View key={k} testID={`est-eye-${l.id}`}>
                <IconButton raised size="card" icon={k === "show" ? "eyeOff" : "eye"} label={META[k].label} dim={k === "hide" && !canHide(l) ? t("est.row.hideNeedZero") : undefined} onPress={() => p.api.action(l.id, k)} />
              </View>
            ))}
            {p.locked ? null : (
              <View testID={`est-trash-${l.id}`}>
                <IconButton raised size="card" icon="trash" label={t("est2.row.trash")} onPress={() => p.api.action(l.id, "delete")} />
              </View>
            )}
            {/* the list draws «≡» over this place */}
            {handleInHeader ? <View style={{ width: size.hitMin }} /> : null}
          </RowView>
        </RowView>
      </View>
      <Animated.View style={clip}>
        <View onLayout={(e) => { fieldsH.value = e.nativeEvent.layout.height; }} style={{ paddingTop: space[1], paddingBottom: space[3], paddingHorizontal: space[4], gap: space[3] }}>
      {openMarks.length || p.unhiddenMark || p.checkPrice ? (
        <RowView style={{ flexWrap: "wrap" }}>
          {toldChips}
          <LineMarks marks={openMarks} lineId={l.id} />
        </RowView>
      ) : null}
      {marks.length ? (
        <View testID="ue-line-source-hint">
          <T v="caption" tone="mut">
            {t("ue.src.hint")}
          </T>
          {/* #5517: the estimate and the drawing say different numbers — said where the number is */}
          {drawnQty !== undefined ? (
            <View testID={`est-measured-${l.id}`}>
              <T v="caption" tone="mut">{t("est.linked.measured", { q: shownQty(drawnQty), unit: l.unit })}</T>
            </View>
          ) : null}
        </View>
      ) : null}
      {/* (its mark is on the folded row; open, these words say it) */}
      {kept && !p.clientScreen ? (
        <View testID={`est-kept-${l.id}`} style={{ gap: space[2] }}>
          <T v="caption">{t("ue.src.priceKept.why", { was: docMoney(kept.was), now: docMoney(kept.now) })}</T>
          <RowView style={{ flexWrap: "wrap" }}>
            <View testID={`est-kept-take-${l.id}`}>
              <Button size="sm" variant="secondary" label={t("ue.src.priceKept.take", { now: docMoney(kept.now) })} onPress={() => p.api.change(l.id, { unitPriceCents: kept.now, source: settled(l) })} />
            </View>
            <View testID={`est-kept-keep-${l.id}`}>
              <Button size="sm" variant="secondary" label={t("ue.src.priceKept.keep", { was: docMoney(kept.was) })} onPress={() => p.api.change(l.id, { source: settled(l) })} />
            </View>
          </RowView>
        </View>
      ) : null}
      <TextField type="title" wrap value={l.name} onChangeText={(v) => p.api.change(l.id, { name: v })} placeholder={t("ue.lineName")} label={t("ue.lineName")} float field={f("name")} autoFocus={p.autoFocus === "name"} testID={`est-name-${l.id}`} />
      <TextField type="note" rows={1} value={l.description ?? ""} onChangeText={(v) => p.api.change(l.id, { description: v || undefined })} placeholder={t("est2.row.descHint")} label={t("est2.row.descHint")} float a11yLabel={t("ue.lineDesc")} testID={`est-note-${l.id}`} />
      <FieldError text={p.stopNote} testID={`est-stop-${l.id}`} />
      {/* #5571 (the prototype): «Цена · Единица · Кол-во», what comes of them and the sum, «Ваш расход · Группа», the profit */}
      <RowView style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
        <View style={ownLine ? { width: "100%" } : { flex: 1 }}>
          <NumberField kind="money" bare label={t("est.row.price")} cents={l.unitPriceCents} onChange={(cents) => p.api.change(l.id, { unitPriceCents: cents })} field={f("price")} onBad={(b) => p.api.bad(l.id, "price", b)} autoFocus={p.autoFocus === "price"} selectOnFocus onNext={p.locked ? undefined : fromPrice ?? (() => p.form.focus(rowFieldId(l.id, "qty")))} nextLabel={fromPrice ? t("ue.next") : undefined} zeroEmpty={!hidden || waits} attention={noPriceNow ? t("est5146.askPrice") : undefined} testID={`est-price-${l.id}`} />
        </View>
        <View style={{ width: component.estRow.unit }}>
          <SelectField<string>
            labelOnBorder
            label={t("ue.unit")}
            value={ownUnit ? OWN : l.unit}
            items={unitItems}
            onChange={(u) => (u === OWN ? setPickedOwn(true) : (setPickedOwn(false), p.api.change(l.id, { unit: u })))}
            testID={`est-unit-${l.id}`}
          />
        </View>
        <View style={{ width: component.estRow.qty }}>
          <NumberField kind="qty" label={t("ue.qty")} qty={String(l.quantity)} onChange={(q) => p.api.change(l.id, { quantity: q })} field={f("qty")} onBad={(b) => p.api.bad(l.id, "qty", b)} onLeft={() => p.api.qtyLeft?.(l.id)} autoFocus={p.autoFocus === "qty"} selectOnFocus onNext={p.locked ? undefined : p.qtyNext ? () => p.api.nextQty?.(p.qtyNext!) : p.api.nextLine ? () => p.api.nextLine?.(l.id) : undefined} nextLabel={!p.qtyNext && p.api.nextLine ? t("e4590.nextLine") : undefined} testID={`est-qty-${l.id}`} />
        </View>
      </RowView>
      {ownUnit ? <TextField type="unit" value={l.unit} onChangeText={(v) => p.api.change(l.id, { unit: v })} placeholder="ea" label={t("est.row.unitOwn")} float testID={`est-unit-own-${l.id}`} /> : null}
      <RowView style={{ justifyContent: "space-between", marginTop: -space[2] }}>
        <View testID={`est-times-${l.id}`} style={{ flexShrink: 1 }}>
          <T v="caption" tone="mut" tabular>
            {noPriceNow ? rowQtyLine(l, true) : rowPriceTimes(l, docMoney)}
          </T>
        </View>
        {sum}
      </RowView>
      {/* the cost — only for who sees costs */}
      <RowView style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
        {p.costsVisible && !p.clientScreen ? (
          <View style={ownLine ? { width: "100%" } : { flex: 1 }}>
            <NumberField kind="money" bare spent label={t("est.row.cost")} cents={l.unitCostCents} onChange={(cents) => p.api.change(l.id, { unitCostCents: cents })} onClear={() => p.api.change(l.id, { unitCostCents: undefined })} field={f("cost")} onBad={(b) => p.api.bad(l.id, "cost", b)} autoFocus={p.autoFocus === "cost"} placeholder="" selectOnFocus onNext={onward} nextLabel={onward ? t("ue.next") : undefined} attention={noCostNow ? t("est5146.askCost") : undefined} testID={`est-cost-${l.id}`} />
          </View>
        ) : null}
        <View style={ownLine ? { width: "100%" } : { flex: 1 }}>
          <SelectField<LineGroup> labelOnBorder label={t("est2.row.kind")} value={l.group} items={GROUPS.map((g) => ({ key: g, label: t(`ue.group.${g}` as DictKey) }))} onChange={(g) => p.api.change(l.id, { group: g })} testID={`est-kind-${l.id}`} />
        </View>
      </RowView>
      {spendWords || l.optional || (p.costsVisible && !p.clientScreen && !p.minus) ? (
        <View testID={`est-figures-${l.id}`} style={{ gap: space[1], marginTop: -space[2] }}>
          {spendWords}
          {l.optional ? (
            <T v="caption" tone="mut">
              {t("est2.row.optionalNote")}
            </T>
          ) : null}
          {bottom}
        </View>
      ) : null}
      {/* #5146 п.6: two rows of one look — the switch and the way to the catalog; no «Ещё» */}
      <View testID={`est-optional-toggle-${l.id}`}>
        <ToggleRow variant="row" label={t("ue.addon")} caption={t("est.row.optionalHint")} value={!!l.optional} onChange={(on) => p.api.change(l.id, { optional: on })} />
      </View>
      {/* founder 23.11 (MAP §12 п.7): no switch «Скрыть от клиента» here — a line is hidden by the eye, the swipe and «⋯» (a priced one is not: they are pale, a press says why) */}
      {p.catalog?.linked ? (
        <>
          <Divider />
          <View testID={`est-open-catalog-${l.id}`}>
            <ActionRow label={t("est.row.openInCatalog")} onPress={() => p.api.openInCatalog(l.id)} next />
          </View>
        </>
      ) : null}
        </View>
      </Animated.View>
      <Menu visible={!!menu} anchor={menu} items={items} onSelect={pick} onClose={() => setMenu(null)} />
    </View>
  );
}

export const LineRow = memo(LineRowView);
