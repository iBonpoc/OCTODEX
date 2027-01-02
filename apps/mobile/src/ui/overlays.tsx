import type { ComponentProps } from "react";
import { toastArmed } from "./toastArm";
import { NestRadius, SheetGround } from "./nestedRadius";
import { NEST_OUTERS } from "./nestedRadiusPairs";
import { useOverField } from "./toastOver";
import { NO_TOAST, toastHold, toastLeave, toastLeft, toastLetGo, toastNext, toastReplace, toastShow, toastStamp, toastSwipeOut, toastTick, type ToastSlot } from "./toastStack";
import { webTouch } from "./dragTouch";
import { useQueueLineHeight } from "./queueLineHeight";
import { toastBottom, useFooterInset, useToastRight, wideToastBottom } from "./footerInset";
import { actionMenuWidth, fitMenuPlace, menuListHeight, menuRowsShown, menuScrollTo } from "./menuLayout";
import { Fragment, createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { ScreenScrollCtx } from "./requiredForm";
import { AccessibilityInfo, AppState, KeyboardAvoidingView, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type ScrollViewInstance } from "react-native";
import { avoidBehavior, useWebKeyboardBox } from "./keyboard";
import { GestureDetector, GestureHandlerRootView, GestureStateManager, State, useNativeGesture, usePanGesture } from "react-native-gesture-handler";
import { menuPick } from "./menuPick";
import { exitDuration, scrimLevel, swipeCloses, swipeStart, swipeStep, type SwipeState } from "./sheetSwipe";
import { enterOpacity, enterScale, enterShift, sheetEntrance } from "./sheetEnter";
import { menuGrows, menuOrigin, menuScaleAt } from "./menuEnter";
import { leaveBefore } from "./sheetLeave";
import { focusBack } from "./sheetFocus";
import { helpBack, helpClosed, helpOpen, pageSwitch, sheetHeader, type HelpPage } from "./sheetHelp";
import { useScrollFade } from "./scrollFade";
import { noteQuestionCancelled, registerDirtySheet } from "./dirtySheets";
import { SheetBackHold } from "./sheetBackHold";
import { BlurView } from "expo-blur";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { panelTopInWindow } from "./sheetPanelTop";
import Animated, { FadeIn, FadeOut, useAnimatedStyle, ReduceMotion, cancelAnimation, runOnJS, useReducedMotion, useSharedValue, withSpring, withTiming, Easing } from "react-native-reanimated";
import { component, font, gesture, motion, radius, size, space, statusIcon, z } from "@octo/design-tokens";
import { dissolveOut, useReducedFadeIn } from "./dissolve";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { useI18n } from "@/i18n";
import { router, type Href } from "expo-router";
import { Icon, Press, T, type IconKey } from "./primitives";
import { HitBound } from "./hitBound";
import { IconButton } from "./controls";
import { UnsavedAsk } from "./unsavedAsk";
import type { GuardedUndo } from "@/data/undo";
import { useOpenLayer } from "./openLayers";
import { chosenRow } from "./fill";
import { FooterArea, FooterSlotCtx, useFooterSlot } from "./sheetFooter";
import { FieldColumnCtx } from "./inRow";
import { SheetHead } from "./templates/screenHeader";

/**
 * Every modal turns with the device (docs/specs/32): without it an iPhone shows a modal in portrait only
 * (React Native's default) — a sheet opened in landscape turns the whole screen. Upside down too: an iPad in a stand
 * turned over (without the prop React Native gives an iPad all four); on an iPhone the app's own mask drops it.
 */
export const ALL_ORIENTATIONS: ("portrait" | "portrait-upside-down" | "landscape")[] = ["portrait", "portrait-upside-down", "landscape"];

/* ---------- Glass panel (overlay background --ov + blur --blurov) ---------- */
export function Glass({ children, style, strong, solid, testID }: { children: ReactNode; style?: object; strong?: boolean; solid?: boolean; testID?: string }) {
  const { c } = useTheme();
  // solid: no blur, `ovSolid` — a layer that sits over scrolling text must not show it through (the tab bar, #1467)
  if (solid) return <View testID={testID} style={[{ overflow: "hidden", backgroundColor: c.ovSolid, borderColor: c.bd, borderWidth: 1 }, style]}>{children}</View>;
  return (
    <View testID={testID} style={[{ overflow: "hidden", backgroundColor: c.ov, borderColor: c.bd, borderWidth: 1 }, style]}>
      <BlurView intensity={strong ? c.blurOverlay * 3 : c.blur * 3} tint={c.blurTint} style={StyleSheet.absoluteFill} />
      {children}
    </View>
  );
}

/** the dim layer under a window; a tap on it asks to close (a window of a module that is not a Sheet) */
/** `clear` — what the window asks about is under it and stays in full view (the side of the drawing whose length is asked, #3557): no dimming, a tap closes as ever */
export function Scrim({ onPress, clear }: { onPress: () => void; clear?: boolean }) {
  const { c } = useTheme();
  const { t } = useI18n();
  return <Pressable style={[StyleSheet.absoluteFill, clear ? null : { backgroundColor: c.scrim }]} onPress={onPress} accessibilityRole="button" accessibilityLabel={t("common.close")} />;
}

/* ---------- Menu: iOS-style menu that opens right at the control (not a sheet from the bottom) ----------
 * `anchor` = the control's frame in the window (measureInWindow). Tap outside or Android back closes.
 */
/** #4259: the places of an object's «⋯», top to bottom (`moreItems`) */
export type MorePlace = "edit" | "send" | "rare" | "view";

export interface MenuItem<K extends string> {
  key: K;
  label: string;
  icon?: IconKey;
  selected?: boolean;
  destructive?: boolean;
  /** a destructive item whose screen asks its own question (what goes with it, #2013): red and last, but the template's
   *  «Удалить …?» is not asked again (two questions in a row, a module's own delete, #3016) */
  ownAsk?: boolean;
  /** #5432: a destructive item whose press gives «Вернуть» in its toast — nothing is asked before it (rule 5) */
  undoable?: boolean;
  /** pale (`dimOpacity`) but pressable: the press explains why it cannot be done */
  dim?: boolean;
  /** #5432 (DS Б4): the second line under the word — why it cannot be done now («Клиент подписал»); never pale, the word and the icon are */
  note?: string;
  /** the first item of its own group (after a line): actions after the choices of a label menu — «Сделать основным» (DS §9 А14а) */
  group?: boolean;
  /** #4259 (DS §12.13.0 «Порядок «⋯»»): where an object's «⋯» item stands — `edit` («Изменить»), `send` (sending and contact: mail,
   *  copy the link, SMS, «В пути»), `rare` (the kind's rare things — the default), `view` (the look: plain / job line); the dangerous
   *  (`destructive`) always last, red, after a line. Ordered by `moreItems`; a key `edit` with no place is `edit` */
  place?: MorePlace;
  /** what stands before the word (a person's `Avatar` in `PeopleField`, DS §9 А3) — the caller draws it, the menu gives it its place */
  lead?: ReactNode;
  /** the item opens the next step (a sheet with the reason, a page): «›» after its icon, as `ActionList` (DS §9в, А10) */
  next?: boolean;
  /** what the screen reader adds after the label (the next step, the risk) — DS §9в.1 */
  hint?: string;
  testID?: string;
}
const menuHintId = (key: string) => `menu-hint-${key.replace(/[^a-zA-Z0-9_-]/g, "")}`;
export function Menu<K extends string>({
  visible,
  anchor,
  items,
  onSelect,
  onClose,
  title,
  matchWidth,
  fit,
  a11yLabel,
  header,
  foot,
  whole,
}: {
  visible: boolean;
  anchor: { x: number; y: number; w: number; h: number } | null;
  items: MenuItem<K>[];
  onSelect: (k: K) => void;
  onClose: () => void;
  title?: string;
  /** a menu of a field: not narrower than its row, not wider than `modalW` (DS А2) */
  matchWidth?: boolean;
  /** the value menu of a field (DS §9б.4, #2412): as wide as its words (`menuW`…`select.menuMaxW`), its right edge on the field's
   *  (a field narrower than the menu — its left edge), `select.menuGap` under the field; no title */
  fit?: boolean;
  /** what the backdrop reads out when there is no title */
  a11yLabel?: string;
  /** a row over the items instead of the `title` text: the status menu's current status as its icon and word (DS А10) */
  header?: ReactNode;
  /** #5523: a quiet line under the items — what goes by itself («Чертёж сохраняется сам»), not a press */
  foot?: string;
  /** #5523: a menu of commands shown whole while the window has room — its last row, the dangerous one, is never half hidden */
  whole?: boolean;
}) {
  const { c } = useTheme();
  const { wide } = useDevice();
  const { width: winW, height: winH } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  // the check's column only in a menu of a value (an item says `selected`, true or false): a command menu («⋯», the status) has
  // none — its words stand on one line with its header (#3539 review)
  const checks = items.some((it) => it.selected !== undefined);
  const icons = items.some((it) => it.icon);
  // a row with a person (`lead`) is as high as a row of the sheet's list: 48 (`rowOption`), the avatar 32 (#3539 review)
  const rowH = items.some((it) => it.lead) ? component.rowOption : size.hitMin;
  // an item picked runs only once the menu's Modal is gone (#743: on iOS a sheet opened while it closes never shows,
  // and its invisible layer takes every touch) — menuPick.ts
  const live = useRef({ onSelect, onClose });
  live.current = { onSelect, onClose };
  const picker = useMemo(
    () =>
      menuPick<K>({
        close: () => live.current.onClose(),
        select: (k) => live.current.onSelect(k),
        waitsForDismiss: Platform.OS === "ios",
        nextFrame: (f) => requestAnimationFrame(f),
        later: (f, ms) => {
          const id = setTimeout(f, ms);
          return () => clearTimeout(id);
        },
        // the net for a lost onDismiss: longer than any close of the menu (it has no animation on iOS)
        waitMs: motion.durSlow + motion.durFast,
      }),
    [],
  );
  // web: the focus goes back to what opened the menu when it closes — Esc, a pick or a tap outside (DS А2, З6)
  const opener = useRef<Element | null>(null);
  const isOpen = visible && !!anchor;
  useOpenLayer(isOpen);
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    if (isOpen) {
      opener.current = document.activeElement;
      return;
    }
    const el = opener.current as HTMLElement | null;
    opener.current = null;
    if (el && el.isConnected && typeof el.focus === "function") el.focus();
  }, [isOpen]);
  // the Modal stays mounted after it closes (visible false), so iOS can say when it is gone; it keeps where it stood
  const listRef = useRef<ScrollViewInstance>(null);
  const scrolled = useRef(false);
  const rowAt = useRef<Record<string, { y: number; h: number }>>({});
  const contentSize = useRef(0);
  if (!(visible && !!anchor)) {
    scrolled.current = false;
    rowAt.current = {};
    contentSize.current = 0;
  }
  const last = useRef(anchor);
  if (anchor) last.current = anchor;
  const at = anchor ?? last.current;
  const fadeIn = useReducedFadeIn(visible && !!anchor);
  const [contentH, setContentH] = useState(0);
  // from 820 it grows out of its element (menuEnter.ts, #5132): a shared value, as the dissolves of dissolve.ts — no first frame hidden
  const grows = menuGrows(wide, reduce);
  const grow = useSharedValue(1);
  useLayoutEffect(() => {
    if (!grows || !isOpen) return;
    grow.value = 0;
    grow.value = withTiming(1, { duration: motion.durFast, easing: Easing.bezier(...motion.easeOut) });
    // only an opening: a window resized across 820 does not grow an open menu again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, grow]);
  const growStyle = useAnimatedStyle(() => ({ opacity: grow.value, transform: [{ scale: menuScaleAt(grow.value) }] }));
  if (!at) return null;
  const open = visible && !!anchor;
  // the edges: 16 from the window, and clear of the notch and the home indicator (docs/specs/32)
  const e = { l: Math.max(insets.left, space[4]), r: Math.max(insets.right, space[4]), t: Math.max(insets.top, space[4]), b: Math.max(insets.bottom, space[4]) + (wide ? 0 : size.tabbarH) };
  // ↑ the phone: a menu never stands over the tab bar — near the bottom it opens upward (#3539 review)
  const w = Math.min(fit ? component.select.menuMaxW : matchWidth ? Math.min(Math.max(component.menuW, at.w), component.modalW) : actionMenuWidth(items.map((it) => it.label)), winW - e.l - e.r);
  const left = Math.max(e.l, Math.min(at.x, winW - w - e.r));
  // a value menu: the right edge on the field's when the field is as wide as the menu can be; else from the field's left edge
  const fitPlace = fitMenuPlace({ x: at.x, w: at.w, winW, minW: Math.min(component.menuW, w), maxW: w, edgeL: e.l, edgeR: e.r });
  const below = at.y + at.h + (fit ? component.select.menuGap : space[1]);
  // the menu never grows past the window (a phone on its side): it scrolls inside, every item can be reached
  const room = winH - e.t - e.b;
  // at most `menuMaxRows` rows show (the last one half: it scrolls); a window shorter than that cuts it further
  // the lines between groups (drawn below, before a group's first item) take their place too
  const lines = items.filter((it, i) => i > 0 && ((it.destructive && !items[i - 1]!.destructive) || it.group)).length;
  const listH = menuListHeight({ count: items.length, rowH, maxRows: menuRowsShown(items.length, !!whole || !checks), content: contentH, room, pad: space[2], titleH: (title || header ? size.hitMin : 0) + (foot ? size.hitMin : 0), extra: lines * (component.hairline + space[1] * 2) + items.filter((it) => it.note).length * Math.round(font.size.caption * font.lineHeight.body) });
  const scrollToChosen = () => {
    if (scrolled.current) return;
    const rows = Object.values(rowAt.current);
    if (rows.length < items.length) return; // every row has its place: the content is as high as the last one ends
    const contentH = Math.max(contentSize.current, ...rows.map((r) => r.y + r.h));
    if (contentH <= listH) return;
    const at = items.find((it) => it.selected);
    const row = at ? rowAt.current[at.key as string] : undefined;
    if (!row) return;
    scrolled.current = true;
    listRef.current?.scrollTo({ y: menuScrollTo({ rowY: row.y, rowH: row.h, viewH: listH, contentH }), animated: false });
  };
  const estH = Math.min(listH + (title || header ? size.hitMin : 0) + (foot ? size.hitMin : 0) + space[2] * 2, room);
  const gap = fit ? component.select.menuGap : space[1];
  const top = below + estH > winH - e.b ? Math.max(e.t, Math.min(at.y - estH - gap, winH - e.b - estH)) : below;
  const rightAligned = fit && fitPlace.right !== undefined;
  const menuLeft = fit ? (fitPlace.left ?? 0) : left;
  const origin = menuOrigin({ rightAligned: !!rightAligned, anchorMid: at.x + at.w / 2, menuMid: menuLeft + w / 2, above: top < at.y });
  return (
    <Modal transparent visible={open} animationType="none" onRequestClose={onClose} onDismiss={picker.dismissed} statusBarTranslucent supportedOrientations={ALL_ORIENTATIONS}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={title ?? a11yLabel ?? ""} />
      <Animated.View
        // reduced motion: it dissolves in and goes at once — a menu on its way out would still be there for the next press (§14.4)
        entering={reduce || grows ? undefined : FadeIn.duration(motion.durFast)}
        exiting={reduce ? undefined : FadeOut.duration(motion.durFast)}
        style={[fit ? { position: "absolute", top, ...fitPlace } : { position: "absolute", left, top, width: w }, fadeIn, grows && { transformOrigin: origin }, grows && growStyle]}
        accessibilityRole="menu"
      >
        <Glass strong style={{ borderRadius: radius.inner, paddingVertical: space[2] }}>
          {header ? (
            <View style={{ minHeight: size.hitMin, justifyContent: "center", paddingHorizontal: space[4] }}>{header}</View>
          ) : title ? (
            <T v="micro" tone="mut" style={{ paddingHorizontal: space[4], paddingVertical: space[1] }}>
              {title}
            </T>
          ) : null}
          <ScrollView
            ref={listRef}
            style={{ maxHeight: listH }}
            testID="menu-items"
            bounces={false}
            showsVerticalScrollIndicator
            // opens at the chosen item (in the middle of the window when the list is longer than it): by the rows' real
            // places (a long label wraps), once the content has its size (on a phone it can come after the first layout)
            onContentSizeChange={(_, contentH) => {
              contentSize.current = contentH;
              setContentH(contentH);
              scrollToChosen();
            }}
          >
          {items.map((it, i) => (
            <Fragment key={it.key}>
            {/* the dangerous ones are the last group, after a line (DS Б4): drawn before the first of them when others come before */}
            {(it.destructive && i > 0 && !items[i - 1]!.destructive) || (it.group && i > 0) ? (
              <View testID="menu-divider" style={{ height: component.hairline, backgroundColor: c.bd, marginVertical: space[1], marginHorizontal: space[4] }} />
            ) : null}
            <Press
              testID={it.testID}
              onLayout={(e) => {
                rowAt.current[it.key as string] = { y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height };
                scrollToChosen(); // every row has its place, or not yet: tried at each
              }}
              onPress={() => picker.pick(it.key)}
              visibleHeight={rowH}
              accessibilityRole="menuitem"
              accessibilityState={{ selected: !!it.selected }}
              accessibilityLabel={it.note ? `${it.label}. ${it.note}` : it.label}
              accessibilityHint={it.hint}
              {...(Platform.OS === "web" && it.hint ? ({ "aria-describedby": menuHintId(it.key) } as object) : null)}
              // a menu of values (#5562): the chosen one — the frame and the check at the right; a menu of commands — plain rows
              style={[{ minHeight: rowH, paddingHorizontal: space[4], flexDirection: "row", alignItems: "center", gap: space[2] }, checks ? { ...chosenRow(c, !!it.selected, radius.tab), marginHorizontal: space[1], paddingHorizontal: space[4] - space[1] - component.selectedBorder } : null]}
            >
              {it.lead ?? null}
              {/* the icon stands left of its word (#5523, the founder's decision for menus); a row without one keeps its place, so that the words stand on one line.
                  A dangerous item: the red word and its red icon (DS §9в.1, rule 2 — the icon and the word) */}
              {it.icon ? (
                <View style={it.dim ? { opacity: component.dimOpacity } : undefined}>
                  <Icon name={it.icon} color={it.destructive ? c.status.bad.text : undefined} />
                </View>
              ) : icons && !it.lead ? <View style={{ width: size.iconMd }} /> : null}
              <View style={fit ? { flexShrink: 1 } : { flex: 1 }}>
                <T v="body" w={fit && it.selected ? "semibold" : undefined} tone={it.destructive ? "bad" : "ink"} style={it.dim ? { opacity: component.dimOpacity } : undefined} numberOfLines={fit ? 1 : undefined}>
                  {it.label}
                </T>
                {it.note ? (
                  <View testID={it.testID ? `${it.testID}-note` : undefined}>
                    <T v="caption" tone="mut">
                      {it.note}
                    </T>
                  </View>
                ) : null}
              </View>
              {it.next ? (
                <View testID={it.testID ? `${it.testID}-next` : undefined} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                  <Icon name="chevronRight" s={size.iconSm} color={c.mut} />
                </View>
              ) : null}
              {/* the web drops `accessibilityHint`: a hidden line the item points to (as ChoiceRow) */}
              {Platform.OS === "web" && it.hint ? (
                <View nativeID={menuHintId(it.key)} style={{ display: "none" }}>
                  <T v="caption">{it.hint}</T>
                </View>
              ) : null}
            {checks ? <View style={{ width: size.iconMd, marginLeft: "auto" }}>{it.selected ? <Icon name="check" color={c.ink} /> : null}</View> : null}
            </Press>
            </Fragment>
          ))}
          </ScrollView>
          {foot ? (
            <View testID="menu-foot" style={{ flexDirection: "row", alignItems: "center", gap: space[2], paddingHorizontal: space[4], paddingVertical: space[2] }}>
              <Icon name="check" s={size.iconSm} color={c.mut} />
              <T v="micro" w="regular" tone="mut" style={{ flex: 1 }}>{foot}</T>
            </View>
          ) : null}
        </Glass>
      </Animated.View>
    </Modal>
  );
}

/**
 * A child of a sheet that keeps its finger (the tape, a signature): it says so while it holds it, and the sheet's
 * swipe to close never takes the finger over (#714). Outside a sheet — a ref nobody reads.
 */
const SheetHold = createContext<{ current: boolean }>({ current: false });
export const useSheetHold = () => useContext(SheetHold);

/** the sheet's own way out for its body and `footer` (DS Б1, §7.3): a «Закрыть» button of the sheet's own goes the way ✕, the scrim and the
 *  swipe go — with `dirty` it asks «Сохранить изменения?» first. Outside a sheet — null (the caller closes by itself) */
const SheetCloseCtx = createContext<(() => void) | null>(null);
export const useSheetClose = () => useContext(SheetCloseCtx);

/** the sheet's body scroll, for its content: a value list opens at the chosen row (DS А2, #3635). Outside a sheet — null */
export interface SheetBody {
  /** the body's visible height and its content's height, as last laid out */
  size: () => { viewH: number; contentH: number };
  scrollTo: (y: number) => void;
}
const SheetBodyCtx = createContext<SheetBody | null>(null);
export const useSheetBody = () => useContext(SheetBodyCtx);

const SheetEscapeCtx = createContext<{ add: (f: () => boolean) => () => void } | null>(null);
/**
 * Inside a `Sheet`: `onEscape` runs first on Esc / Android «Назад»; it returns true when it closed something of its own (an open
 * calendar) — then the sheet stays. Outside a sheet nothing happens (a screen's Esc is its own).
 */
export function useSheetEscape(onEscape: (() => boolean) | null) {
  const api = useContext(SheetEscapeCtx);
  const live = useRef(onEscape);
  live.current = onEscape;
  const on = !!onEscape;
  useEffect(() => {
    if (!api || !on) return;
    return api.add(() => live.current?.() ?? false);
  }, [api, on]);
}

/**
 * The side insets of the open sheet (its left / right padding). A list inside a sheet scrolls in `SheetScroll`: the scroll view spans
 * the insets (negative margin) and pads its content back by the same, so the scroll indicator stands in the inset — not over the
 * arrows «›» at the end of the rows (founder 13.11, #1339; DS Б1).
 */
const SheetInset = createContext<{ l: number; r: number }>({ l: 0, r: 0 });
/** #3742: room under the sheet's body for the shadow of its last card — the body's gap to the footer (`space[3]`); the sheet's
 *  own bottom padding is `space[4]` or more, so the room never runs past the sheet */
export const SHEET_SHADOW_ROOM = space[3];
export function SheetScroll({ style, contentContainerStyle, ...rest }: ComponentProps<typeof ScrollView>) {
  const g = useContext(SheetInset);
  return (
    <ScrollView
      {...rest}
      style={[{ marginLeft: -g.l, marginRight: -g.r }, style]}
      contentContainerStyle={[{ paddingLeft: g.l, paddingRight: g.r }, contentContainerStyle]}
    />
  );
}

/* ---------- Sheet: iOS-style bottom sheet on phone, centered modal on tablet/desktop ----------
 * Phone: grabber; drag the top of the sheet down to close, up to open it full height; tap outside or Android back closes.
 * Swipe down anywhere on the body closes too, as on iPhone (#505, #714): a Gesture Handler pan alongside the list's own
 * scroll — the list scrolls back to its top first, then the sheet follows; a sideways drag stays a slider (the tape),
 * an upward drag stays a scroll.
 * `dirty` (unsaved changes): any way of closing asks "Save / Don't save / Cancel" first (DS rule 10).
 */
const releaseRule = {
  settle: component.sheetDismissRatio,
  project: component.sheetProjectMs,
  slow: component.sheetSlowVelocity,
  flick: component.sheetFlickVelocity,
};

/** runs `effect` for as long as the views it stands among are mounted (a Modal keeps and drops its content by its own time) */
function Life({ effect }: { effect: () => () => void }) {
  useEffect(effect, [effect]);
  return null;
}

export function Sheet({
  visible,
  onClose,
  title: titleNow,
  children: childrenNow,
  dirty,
  onSave,
  onExited,
  onDismiss,
  onEscape,
  canClose,
  noClose,
  footer: footerNow,
  sticky,
  height: heightNow = "fit",
  onBack: onBackNow,
  closeIsBack,
  help: helpNow,
  more: moreNow,
  onPanelTop,
}: {
  visible: boolean;
  onClose: () => void;
  /** #1989: where the panel's top stands in the window (px), each time it is laid out — a screen under the sheet keeps what it edits
   *  above it. The layout's own place: the slide-in and the drag (transforms) are not in it */
  onPanelTop?: (y: number) => void;
  title?: string;
  children: ReactNode;
  /** the pinned bottom bar (DS Б1): the main action, always in view above the keyboard; the body scrolls above it */
  footer?: ReactNode;
  /** #3247 (DS А3): what stays pinned under the header while the body scrolls — the search of a long list */
  sticky?: ReactNode;
  /** `fit` — by the content (default), at most `sheetHeightRatio`; `medium` — half the screen, can be pulled to `large`;
   *  `large` — nearly the full screen. Centred windows from 820 are always by the content. */
  height?: "fit" | "medium" | "large";
  /** a nested step is a page inside the sheet, never a second sheet (DS Б1): «‹ Назад» goes to the page before */
  onBack?: () => void;
  /** #5511: closing this sheet goes one step back (a form opened from a list that opens again): «‹ Назад» stands in the header in place of «✕» and
   *  closes the same way, with the question about unsaved work */
  closeIsBack?: boolean;
  /** «?» right after the title (DS Б1, Б7): what it is, then the way to where it is set or made (`to`). It opens as a page inside
   *  this sheet (header «‹ Назад» + the help's title), never a second sheet; «‹» goes back to the content as it was */
  help?: SheetHelp;
  /** #5432 (DS Б1): the sheet's «⋯» (`MoreButton`) — what is rare or dangerous about what it shows («Удалить» of a task); left of «✕», not on the help page */
  more?: ReactNode;
  /** unsaved changes in the sheet */
  dirty?: boolean;
  /** "Save" in the unsaved-changes question */
  onSave?: () => void;
  /** the sheet has left the screen (after the way out): an owner that mounts it by data lets the data go now (`useHeldSheet`) */
  onExited?: () => void;
  /** iOS only (#5473): the Modal is really gone — what the system shows next (camera, gallery) waits for it (`menuPick`) */
  onDismiss?: () => void;
  /** Esc / Android «Назад» first asks the content: true — it took the key (a search to clear), the sheet stays (DS А3) */
  onEscape?: () => boolean;
  /** #4661 PR-3: no «✕» in the header — the content has its own way back (the one unsaved question's «Продолжить правку»: one action,
   *  one place); the scrim, Esc and the swipe still close it */
  noClose?: boolean;
  /** false while the owner will not let it close (a refund under way, a key to copy): ✕, the scrim, Esc and the swipe do nothing — it does not go out and come back */
  canClose?: boolean;
}) {
  // While the sheet goes out the owner has often already emptied what it showed (`visible={!!x}`, `{x ? … : null}`):
  // it keeps showing the last render from while it was open, so it does not collapse or jump on the way out
  const seen = useRef({ title: titleNow, children: childrenNow, footer: footerNow, height: heightNow, onBack: onBackNow, help: helpNow, more: moreNow });
  if (visible) seen.current = { title: titleNow, children: childrenNow, footer: footerNow, height: heightNow, onBack: onBackNow, help: helpNow, more: moreNow };
  const { title: ownTitle, children, footer: ownFooterSeen, height, onBack: ownBack, help, more } = seen.current;
  const footerSlot = useFooterSlot();
  const { c, highContrast } = useTheme();
  const { wide } = useDevice();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { t } = useI18n();
  const { height: windowH } = useWindowDimensions();
  // #3847: a phone browser's keyboard shrinks (and Safari pans) the visual viewport only — the sheet takes what it leaves
  // (KeyboardAvoidingView does nothing on the web); native: null, KeyboardAvoidingView does it
  const kb = useWebKeyboardBox(visible);
  const winH = kb ? kb.height : windowH;
  // the help page (DS Б1): the content stays mounted under it (its state is kept), its scroll is given back on «‹»
  const [helpPage, setHelpPage] = useState<HelpPage>(helpClosed);
  const bodyRef = useRef<ScrollViewInstance>(null);
  const bodyTop = useRef(0);
  const restoreTo = useRef<number | null>(null);
  const hdr = sheetHeader(helpPage, { title: ownTitle, hasBack: !!ownBack, help }, t("common.help"));
  const title = hdr.title;
  // the way between the pages (DS Б1, like a page of the sheet): the new page slides in over durBase and the body's height
  // goes from the old page's to the new one's — the window never jumps in one frame; reduced motion: no slide, no glide —
  // the new page dissolves in over durFast (DS §14.5)
  const slideX = useSharedValue(0);
  const pageFade = useSharedValue(1);
  const bodyFixH = useSharedValue(-1); // ≥ 0 while the height glides: the body is held at it
  const bodyBox = useRef({ w: 0, h: 0 });
  const switching = useRef<null | "in" | "back">(null);
  const releaseBody = useCallback(() => {
    switching.current = null;
    bodyFixH.value = -1;
  }, [bodyFixH]);
  const startSwitch = (dir: "in" | "back") => {
    if (reduce) {
      pageFade.value = 0;
      pageFade.value = withTiming(1, { duration: motion.durFast, reduceMotion: ReduceMotion.Never });
      return;
    }
    switching.current = dir;
    bodyFixH.value = bodyBox.current.h;
    slideX.value = dir === "in" ? bodyBox.current.w : -bodyBox.current.w;
    slideX.value = withTiming(0, { duration: motion.durBase, easing: Easing.bezier(...motion.easeOut) });
    // the new page has not told its size (the same as the old): the body is let go after the way
    setTimeout(() => {
      if (switching.current === dir) releaseBody();
    }, motion.durBase * 2);
  };
  // the new page's size is known: the body glides from the old height to the new, then is let go
  const pageSized = (contentH: number) => {
    const dir = switching.current;
    if (!dir) return;
    switching.current = null;
    const room = (wide ? winH - insets.top - insets.bottom - space[8] * 2 : maxH) - (sheetH.value || 0);
    const sw = pageSwitch(dir, bodyBox.current.w, bodyBox.current.h, room, contentH);
    bodyFixH.value = withTiming(sw.toH, { duration: motion.durBase, easing: Easing.bezier(...motion.easeOut) }, (done) => {
      "worklet";
      if (done) bodyFixH.value = -1;
    });
  };
  const openHelp = () => {
    startSwitch("in");
    setHelpPage((s) => helpOpen(s, bodyTop.current));
    restoreTo.current = 0;
  };
  const closeHelp = () => {
    startSwitch("back");
    const r = helpBack(helpPage);
    setHelpPage(r.state);
    restoreTo.current = r.restore;
  };
  const pageSlide = useAnimatedStyle(() => ({ opacity: pageFade.value, transform: [{ translateX: slideX.value }] }));
  const bodyHold = useAnimatedStyle(() => (bodyFixH.value >= 0 ? { height: bodyFixH.value, flexShrink: 0 } : {}));
  const onBack = hdr.back === "help" ? closeHelp : ownBack;
  const footer = helpPage.on ? null : ownFooterSeen;
  useEffect(() => {
    // the page switched: the content goes back to where it was scrolled, the help starts at its top
    const y = restoreTo.current;
    if (y === null) return;
    restoreTo.current = null;
    const id = requestAnimationFrame(() => bodyRef.current?.scrollTo({ y, animated: false }));
    return () => cancelAnimationFrame(id);
  }, [helpPage.on]);
  // the help's way (`to`) is taken after the sheet has gone (onExited), never while it slides out (rule 27)
  const goTo = useRef<Href | null>(null);
  const drag = useSharedValue(0);
  const sideR = wide ? space[4] : Math.max(insets.right, space[4]);
  const edgeFade = useScrollFade(bodyRef, c.ov, sideR);
  const fade = useSharedValue(1); // the sheet and its scrim dissolve (reduce motion, the centred window): 1 → 0
  const sheetH = useSharedValue(0); // the sheet's own height: how far it has to go, and how the scrim follows
  const leaving = useRef(false); // a close is asked or under way: one onClose per close, whatever is pressed meanwhile
  const shown = useRef(visible);
  shown.current = visible;
  // How a sheet leaves (DS Б1, #1163) — two ways, by platform:
  //  after  (web, Android): the owner is asked first (`onClose`); the sheet stays on the screen while it goes out, also
  //         when the owner closes it by itself — `present` is "mounted", `visible` is what the owner wants;
  //  before (iOS): the Modal must be dismissed the very moment the owner closes it — a sheet the owner opens in the same
  //         beat (a chain: «Следующий шаг» → the next one) never shows over a Modal that is still going out, and its
  //         invisible layer takes every touch (#743). So the owner's own close cuts, as it always did, and the person's
  //         close (✕, the scrim, Esc, the swipe) goes out FIRST, inside the Modal, and only then asks the owner.
  // `session` marks one opening or one exit: the callback of an earlier one does nothing.
  const before = leaveBefore();
  const [present, setPresent] = useState(visible);
  const presentRef = useRef(present);
  presentRef.current = present;
  const open = before ? visible : visible || present;
  // iOS: the sheet is going out by the person's close — its body takes no touches meanwhile (a second answer must not be possible)
  const [goingOut, setGoingOut] = useState(false);
  // How it comes in (#5132, sheetEnter.ts): `enter` 1 → 0 from the panel's first layout of an opening — the way is the sheet's own
  // height, known only then; until then the panel is not drawn. Armed anew only when the panel's views have gone: opened again while
  // they are still there (it was going out; an iOS Modal not dismissed yet) it is in place at once
  const enter = useSharedValue(1);
  const arriving = useRef(true);
  // read at the moment it comes in: the window crossing 820 under an open sheet must not arm the way in again (`panelLife` stays)
  const wideNow = useRef(wide);
  wideNow.current = wide;
  const arrive = useCallback(() => {
    if (!arriving.current) return;
    arriving.current = false;
    const way = sheetEntrance(reduce, wideNow.current);
    enter.value = withTiming(0, { duration: way.duration, easing: Easing.bezier(...way.curve), reduceMotion: way.always ? ReduceMotion.Never : ReduceMotion.System });
  }, [enter, reduce]);
  const panelLife = useCallback(() => {
    // a net: a layout that is never told (an old browser) must not leave the sheet unseen
    const id = setTimeout(arrive, motion.durBase);
    return () => {
      clearTimeout(id);
      arriving.current = true;
      enter.value = 1;
    };
  }, [enter, arrive]);
  useOpenLayer(open);
  const session = useRef(0);
  const exitSpeed = useRef(0);
  const [asked, setAsked] = useState(0);
  const [full, setFull] = useState(false);
  const [ask, setAsk] = useState(false);
  const asking = useRef(false);
  asking.current = ask;
  const live = useRef({ dirty, onClose, onExited, onEscape, canClose });
  // what is open inside the sheet takes Esc and Android «Назад» first (DateField's calendar, DS А7): the first press closes it,
  // the next one the sheet; the newest one asks first
  const childEscape = useRef<(() => boolean)[]>([]);
  const escapeApi = useMemo(() => ({
    add: (f: () => boolean) => {
      childEscape.current = [f, ...childEscape.current];
      return () => { childEscape.current = childEscape.current.filter((x) => x !== f); };
    },
  }), []);
  live.current = { dirty, onClose, onExited, onEscape, canClose };
  useEffect(() => {
    if (visible) {
      session.current++;
      exitSpeed.current = 0;
      passThrough(false);
      drag.value = 0;
      fade.value = 1;
      leaving.current = false;
      setGoingOut(false);
      setPresent(true);
      setFull(false);
      setAsk(false);
      setHelpPage(helpClosed);
      goTo.current = null;
      switching.current = null;
      slideX.value = 0;
      pageFade.value = 1;
      bodyFixH.value = -1;
    }
  }, [visible, drag, fade]);
  // iOS: the owner closed it (by itself, or at a moment of its own while the sheet was going out): the exit that was under
  // way is void — a late end of it asks nothing — and the owner may let the data go now (the Modal is gone at once)
  // #5505: only a sheet that stood on the screen has left it — one mounted closed tells nobody «gone» (the estimate's and
  // the job's «Направление» picker opened «Сведения» by itself with every opening of the screen on iPhone)
  const wasUp = useRef(false);
  useEffect(() => {
    if (visible) wasUp.current = true;
    if (!before || visible || !wasUp.current) return;
    wasUp.current = false;
    session.current++;
    leaving.current = false;
    setGoingOut(false);
    exited();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  // web: the Modal's root is a fixed layer that takes every tap; while the sheet goes out it lets them through (DS §10:
  // do not wait for an animation to press). Native: the Modal is its own window — ⬜ (DS Б1)
  const rootRef = useRef<React.ComponentRef<typeof Animated.View>>(null);
  const passThrough = useCallback((on: boolean) => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    let el = rootRef.current as unknown as HTMLElement | null;
    if (!(el instanceof Element)) return;
    // every fixed layer above the sheet (the Modal has two): no taps (`important`: react-native-web puts
    // `pointer-events: auto !important` in the layer's class) and `inert` — the layer's focus trap lets go too
    for (; el; el = el.parentElement) {
      if (getComputedStyle(el).position !== "fixed") continue;
      if (on) {
        el.style.setProperty("pointer-events", "none", "important");
        el.setAttribute("inert", "");
      } else {
        el.style.removeProperty("pointer-events");
        el.removeAttribute("inert");
      }
    }
  }, []);
  const exited = useCallback(() => {
    live.current.onExited?.();
    const to = goTo.current;
    goTo.current = null;
    if (to) router.push(to);
  }, []);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);
  const gone = useCallback((id: number) => {
    if (id !== session.current || !mounted.current) return;
    leaving.current = false;
    setPresent(false);
    exited();
  }, [exited]);
  // it goes down at the finger's speed (✕, the scrim, Esc, the owner's own close — in durBase), the scrim fades with
  // it; reduce motion and the centred window (no swipe) — it dissolves; `then` runs once, when it has left
  const animateOut = useCallback(
    (speed: number, then: (id: number) => void) => {
      const id = ++session.current;
      leaving.current = true;
      if (before) setGoingOut(true);
      let ran = false;
      const finish = () => {
        if (ran || id !== session.current || !mounted.current) return;
        ran = true;
        then(id);
      };
      const done = (finished?: boolean) => {
        "worklet";
        if (finished) runOnJS(finish)();
      };
      // the animation's end can fail to come (the screen under the sheet went to the background, the frames stopped):
      // the sheet is taken off by this safety net too, once the exit has had its time
      if (reduce || wide) {
        // a dissolve is what reduce motion allows: it must not be skipped by the system setting
        fade.value = withTiming(0, { duration: motion.durFast, reduceMotion: ReduceMotion.Never }, done);
        setTimeout(finish, motion.durFast + motion.durBase);
        return;
      }
      const h = sheetH.value || winH;
      const ms = exitDuration(Math.max(h - drag.value, 0), speed, motion.durFast, motion.durSlow, motion.durBase);
      drag.value = withTiming(h, { duration: ms, easing: speed > 0 ? Easing.linear : Easing.bezier(...motion.easeOut) }, done);
      setTimeout(finish, ms + motion.durBase);
    },
    [reduce, wide, winH, drag, fade, sheetH, before],
  );
  // #2471 web: what had the focus when the sheet opened — react-native-web's Modal focuses it again by a plain focus() as it
  // unmounts: the page scrolled up to it (the estimate jumped 539 → 0, «Итого» unfolded under the click) and the cursor left a
  // field taken meanwhile. The sheet gives it back itself as it begins to go, without scrolling (`focusBack`), and that late
  // focus() of the Modal scrolls nothing and takes nothing from a field the person chose
  const opener = useRef<HTMLElement | null>(null);
  // the opener whose focus() is shadowed while the sheet goes, and how to let it go
  const guarded = useRef<HTMLElement | null>(null);
  const unguardRef = useRef<() => void>(() => {});
  // (before the Modal's own effects: its focus trap may take the focus into the sheet at once)
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined" || !visible) return;
    const a = document.activeElement;
    // opened again while it was still going out: the Modal never unmounted and still gives the focus to the first opener
    opener.current = guarded.current ?? (a instanceof HTMLElement && a !== document.body && !a.closest('[aria-modal="true"]') ? a : null);
  }, [visible]);
  const giveFocusBack = useCallback(() => {
    unguardRef.current(); // an earlier going-out's own focus() is let go first (never left on the element)
    const el = opener.current;
    opener.current = null;
    if (!el || !el.isConnected) return;
    const at = (): "none" | "sheet" | "opener" | "other" => {
      const a = document.activeElement;
      if (!a || a === document.body) return "none";
      if (a === el) return "opener";
      // (only this sheet: the focus in the next sheet of a chain is the person's place, not a lost one)
      return (rootRef.current as unknown as HTMLElement | null)?.contains(a) ? "sheet" : "other";
    };
    const own = HTMLElement.prototype.focus;
    if (focusBack(at()) === "give") own.call(el, { preventScroll: true });
    // the Modal's own focus() on its way out (an own property shadows the prototype's while the sheet goes); it comes a commit
    // or more after the sheet is taken off (react-native-web unmounts the Modal's content in an effect of its own)
    const unguard = () => {
      if (guarded.current !== el) return;
      delete (el as { focus?: unknown }).focus;
      guarded.current = null;
    };
    el.focus = (o?: FocusOptions) => {
      if (focusBack(at()) === "give") own.call(el, { ...o, preventScroll: true });
      if (!presentRef.current) unguard();
    };
    guarded.current = el;
    unguardRef.current = unguard;
  }, []);
  // (a net: a Modal that gave nothing back — its own focus() was the first after the sheet went, or never came)
  useEffect(() => {
    if (present || !guarded.current) return;
    const id = setTimeout(() => unguardRef.current(), motion.durSlow * 6);
    return () => clearTimeout(id);
  }, [present]);
  useEffect(() => () => unguardRef.current(), []);
  // after-way: the owner closed it (after its own «Сохранить», or because we asked): now it goes out
  useEffect(() => {
    if (before || visible || !present) return;
    passThrough(true);
    giveFocusBack();
    animateOut(exitSpeed.current, gone);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  // we asked the owner (onClose); if it is still open after the answer, the sheet comes back at once (busy, a key to enter…)
  useEffect(() => {
    if (asked === 0 || !shown.current) return;
    goTo.current = null; // the owner kept it open: the help's way is not taken
    leaving.current = false;
    setGoingOut(false);
    exitSpeed.current = 0;
    drag.value = withSpring(0, motion.spring);
    fade.value = withTiming(1, { duration: motion.durFast, reduceMotion: ReduceMotion.Never });
  }, [asked, drag, fade]);
  const requestClose = useCallback(
    (v?: number, discard?: boolean) => {
      if (leaving.current) return;
      if (live.current.canClose === false) {
        drag.value = withSpring(0, motion.spring); // a pull that began is let go back
        return;
      }
      if (live.current.dirty && !discard) {
        drag.value = withSpring(0, motion.spring);
        // on the question itself the scrim, a pull, Esc and Android «Назад» are «Продолжить правку» (DS Б1, #4034)
        if (asking.current) {
          setAsk(false);
          noteQuestionCancelled();
        } else setAsk(true);
        return;
      }
      exitSpeed.current = typeof v === "number" ? v : 0;
      const ask = () => {
        live.current.onClose();
        setAsked((n) => n + 1);
      };
      if (before) {
        // iOS: it goes out first, inside the Modal, then the owner is asked (a refusal brings it back)
        animateOut(exitSpeed.current, ask);
      } else {
        leaving.current = true;
        ask();
      }
    },
    [drag, before, animateOut],
  );
  const closeByOwnButton = useCallback(() => requestClose(), [requestClose]);
  // #1912: while the sheet holds unsaved work, «Обновить» asks it through its own question and never reloads over it
  useEffect(() => {
    if (!visible || !dirty) return;
    return registerDirtySheet({ ask: () => requestClose() });
  }, [visible, dirty, requestClose]);
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 4,
        onPanResponderMove: (_, g) => {
          // down follows the finger; up is resisted (rubber band) until it opens full height
          drag.value = g.dy > 0 ? g.dy : g.dy / 3;
        },
        onPanResponderRelease: (_, g) => {
          const h = sheetH.value || winH;
          if (swipeCloses(g.dy, g.vy, h, releaseRule)) requestClose(g.vy);
          else {
            if (g.dy < -component.sheetExpandDrag || g.vy < -component.sheetFlickVelocity) setFull(true);
            drag.value = withSpring(0, motion.spring);
          }
        },
        onPanResponderTerminate: () => {
          drag.value = withSpring(0, motion.spring);
        },
      }),
    [drag, requestClose, sheetH, winH],
  );
  const scrollTop = useRef(0);
  // the body's own size, for a list that opens at its chosen row (`useSheetBody`, #3635)
  const bodySize = useRef({ viewH: 0, contentH: 0 });
  const bodyApi = useMemo<SheetBody>(
    () => ({
      size: () => bodySize.current,
      scrollTo: (y: number) => bodyRef.current?.scrollTo({ y, animated: false }),
    }),
    [],
  );
  const held = useRef(false);
  // the body (#505, #714): a native gesture together with the list's own scroll — on iPhone the list's scroll takes the
  // finger from a JS responder, so the swipe is a Gesture Handler pan that runs alongside it: down only (activeOffsetY),
  // not sideways (a slider, the tape), and the sheet follows only while the list is at its top (sheetSwipe.ts)
  const swipe = useRef<SwipeState>({ base: null });
  const scrollNative = useNativeGesture({});
  // activated by hand: a child that keeps its finger (the tape, a signature — useSheetHold) is never taken over
  const touchAt = useRef<[number, number] | null>(null);
  const bodyPan = usePanGesture({
    runOnJS: true,
    enabled: !wide,
    manualActivation: true,
    simultaneousWith: [scrollNative],
    onTouchesDown: (e) => {
      const t0 = e.allTouches[0];
      touchAt.current = t0 ? [t0.absoluteX, t0.absoluteY] : null;
    },
    onTouchesMove: (e) => {
      const t0 = e.allTouches[0];
      if (!t0 || !touchAt.current || e.state === State.ACTIVE) return;
      const go = swipeStart(t0.absoluteX - touchAt.current[0], t0.absoluteY - touchAt.current[1], component.sheetBodySlop, held.current);
      if (go === "activate") GestureStateManager.activate(e.handlerTag);
      else if (go === "fail") GestureStateManager.fail(e.handlerTag);
    },
    onActivate: () => {
      swipe.current = { base: null };
    },
    onUpdate: (e) => {
      const r = swipeStep(swipe.current, scrollTop.current, e.translationY);
      swipe.current = r.state;
      drag.value = r.drag;
    },
    onDeactivate: (e) => {
      const r = swipeStep(swipe.current, scrollTop.current, e.translationY);
      swipe.current = { base: null };
      // Gesture Handler counts pt per second, the grabber pt per ms
      const v = e.velocityY / 1000;
      if (swipeCloses(r.drag, v, sheetH.value || winH, releaseRule)) requestClose(v);
      else drag.value = withSpring(0, motion.spring);
    },
  });
  useEffect(() => {
    if (visible) scrollTop.current = 0;
  }, [visible]);
  const follow = useAnimatedStyle(() => ({
    transform: [{ translateY: drag.value + enterShift(enter.value, sheetH.value, winH, wide, reduce) }, { scale: enterScale(enter.value, wide, reduce) }],
    opacity: fade.value * enterOpacity(enter.value, reduce, wide),
  }));
  // the scrim goes out as the sheet goes down (1 → 0 over the sheet's height), and with the dissolve; reduced motion: it comes in
  // with the sheet's dissolve (its own FadeIn below is off)
  const scrimFollow = useAnimatedStyle(() => {
    return { opacity: fade.value * scrimLevel(drag.value, sheetH.value || winH) * (reduce ? enterOpacity(enter.value, true) : 1) };
  });
  // #3847 (web): the keyboard came up or Safari panned — the field being typed in is brought back into the sheet's body
  useEffect(() => {
    if (!kb || typeof document === "undefined") return;
    const id = requestAnimationFrame(() => {
      const el = document.activeElement as HTMLElement | null;
      const root = rootRef.current as unknown as HTMLElement | null;
      if (el && root instanceof Element && root.contains(el)) el.scrollIntoView?.({ block: "nearest" });
    });
    return () => cancelAnimationFrame(id);
  }, [kb]);
  const fullH = winH - insets.top - space[2];
  const maxH = full || height === "large" ? fullH : height === "medium" ? winH * component.sheetMediumRatio : winH * component.sheetHeightRatio;
  // Android «Назад», Esc and the browser's «назад» (#5674) do the same: first what is open inside, then the sheet itself
  const systemBack = () => {
    if (leaving.current || childEscape.current.some((f) => f())) return;
    if (onBack) onBack();
    else if (!live.current.onEscape?.()) requestClose();
  };
  return (
    <Modal visible={open} transparent animationType="none" onDismiss={onDismiss} onRequestClose={systemBack} statusBarTranslucent supportedOrientations={ALL_ORIENTATIONS}>
      {/* #5674: the browser's «назад» asks too, while there is something typed */}
      {visible && dirty ? <SheetBackHold onBack={systemBack} /> : null}
      {/* a form in a sheet scrolls the sheet's own body, never the screen under it (DS §11 п.3) */}
      <ScreenScrollCtx.Provider value={null}>
      <SheetEscapeCtx.Provider value={escapeApi}>
      {/* a Modal is its own native root: gestures in it need their own root view (Gesture Handler) */}
      <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardAvoidingView
        pointerEvents={visible && !goingOut ? "auto" : "none"}
        behavior={avoidBehavior}
        // 820/1280: the centred sheet keeps clear of the home indicator too (docs/specs/32) — without one, as before;
        // the phone sheet runs to the edge
        // 820/1280: the window never comes closer than space[8] to the window's top and bottom (DS Б1); its body scrolls inside
        style={[{ flex: 1, justifyContent: wide ? "center" : "flex-end", alignItems: "center", paddingTop: insets.top + (wide ? space[8] : space[2]), paddingBottom: wide ? insets.bottom + space[8] : 0 },
          // #3847 (web): the keyboard is up — the layer is the part of the window the keys leave, wherever Safari has panned it
          kb ? { position: "absolute", left: 0, right: 0, top: kb.top, height: kb.height, flex: 0, paddingBottom: wide ? space[8] : 0 } : null]}
      >
        <Animated.View
          entering={reduce ? undefined : FadeIn.duration(motion.durBase)}
          style={StyleSheet.absoluteFill}
        >
          <Animated.View testID="sheet-scrim" style={[StyleSheet.absoluteFill, scrimFollow]}>
            <Pressable
              style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]}
              onPress={() => requestClose()}
              accessibilityRole="button"
              accessibilityLabel={t("common.close")}
            />
          </Animated.View>
        </Animated.View>
        <Animated.View
          ref={rootRef}
          testID="sheet-panel"
          onLayout={(e) => {
            sheetH.value = e.nativeEvent.layout.height;
            onPanelTop?.(panelTopInWindow(e.nativeEvent.layout.y, kb));
            arrive();
          }}
          style={[{ width: wide ? component.modalW + space[8] * 2 : "100%", maxWidth: "100%", maxHeight: wide ? "100%" : maxH }, // medium / large: the height the sheet wants, but it gives way when the keyboard takes room (the header never leaves the screen)
            !wide && height !== "fit" ? { flexBasis: maxH, flexShrink: 1 } : null, follow]}
          accessibilityViewIsModal
        >
          <Life effect={panelLife} />
          <SheetInset.Provider value={{ l: wide ? space[4] : Math.max(insets.left, space[4]), r: sideR }}>
          {/* DS §6.1а (#4045): fields, rows and tiles in the sheet round by 24 − 16 = 8 */}
          <NestRadius r={NEST_OUTERS.sheet.r} pad={NEST_OUTERS.sheet.pad}>
          {/* DS §6.1 (#4120): a Card straight on the glass — surf + hairline bd, no shadow */}
          <SheetGround>
          <Glass
            strong
            style={{
              flexShrink: 1,
              flexGrow: !wide && height !== "fit" ? 1 : 0,
              borderRadius: component.sheetRadius,
              borderBottomLeftRadius: wide ? component.sheetRadius : 0,
              borderBottomRightRadius: wide ? component.sheetRadius : 0,
              padding: space[4],
              paddingTop: wide ? space[4] : 0,
              // the keyboard up (web, #3847): no home indicator under the sheet — the keys are there
              paddingBottom: wide ? space[4] : (kb ? 0 : insets.bottom) + space[4],
              // the phone sheet is as wide as the screen: in landscape its rows keep clear of the notch (docs/specs/32)
              paddingLeft: wide ? space[4] : Math.max(insets.left, space[4]),
              paddingRight: wide ? space[4] : Math.max(insets.right, space[4]),
              gap: space[3],
            }}
          >
            {/* drag zone: grabber + title (44 pt tall at least) */}
            <View {...(wide ? {} : pan.panHandlers)} style={{ gap: space[2], paddingTop: wide ? 0 : space[2] }}>
              {!wide ? (
                <View
                  accessibilityRole="adjustable"
                  accessibilityLabel={t("sheet.grabber")}
                  accessibilityHint={t("sheet.grabberHint")}
                  style={{ alignSelf: "center", width: component.grabber.w, height: component.grabber.h, borderRadius: radius.round.dot, backgroundColor: c.track }}
                />
              ) : null}
              {title || onBack ? (
                // the one header's sheet kind (design/gorix-ds/GORIX-DS.md §12.12 «Шторка»): the title 22/700 on the left, «×» 32 on the right
                <SheetHead title={title} onClose={ask || noClose || (closeIsBack && !onBack) ? undefined : () => requestClose()} closeLabel={t("common.close")} back={ask ? undefined : onBack ? { label: t("common.back"), onPress: onBack } : closeIsBack ? { label: t("common.back"), onPress: () => requestClose() } : undefined} after={!ask && hdr.showHelp && help ? <HelpMark title={help.title ?? ownTitle ?? ""} onPress={openHelp} testID="sheet-help" /> : undefined} more={ask || helpPage.on ? undefined : more} />
              ) : (
                <View style={{ height: space[2] }} />
              )}
            </View>
            {sticky && !ask ? <View testID="sheet-sticky" style={{ paddingBottom: space[2] }}>{sticky}</View> : null}
            {ask ? (
              // #4661 PR-3: the one question about unsaved work (DS Б1) — the same component as a form screen's and the tab bar's
              <UnsavedAsk
                onSave={onSave ? () => { setAsk(false); onSave(); } : undefined}
                onDiscard={() => requestClose(0, true)}
                onKeep={() => { setAsk(false); noteQuestionCancelled(); }}
              />
            ) : (
              /* the form scrolls when the keyboard leaves less room than the sheet needs */
              <GestureDetector gesture={bodyPan}>
              <Animated.View
                style={[{ flexShrink: 1, flexGrow: !wide && height !== "fit" ? 1 : 0 }, bodyHold]}
                testID="sheet-body"
                onLayout={(e) => {
                  bodyBox.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height };
                }}
              >
                <GestureDetector gesture={scrollNative}>
                <SheetScroll
                  ref={bodyRef}
                  testID="sheet-scroll"
                  // #3742: the last card's shadow is not cut by the scroll's edge — the scroll reaches into the room under
                  // the body (the sheet's gap to its footer or its own padding, both `space[3]` or more) and gives it back inside
                  style={{ flexGrow: 0, marginBottom: -SHEET_SHADOW_ROOM }}
                  contentContainerStyle={{ gap: space[3], paddingBottom: SHEET_SHADOW_ROOM }}
                  keyboardShouldPersistTaps="handled"
                  bounces={false}
                  scrollEventThrottle={16}
                  onLayout={(e) => {
                    bodySize.current.viewH = e.nativeEvent.layout.height;
                    edgeFade.onLayout(e);
                  }}
                  onContentSizeChange={(w, h) => {
                    bodySize.current.contentH = h;
                    edgeFade.onContentSizeChange(w, h);
                    pageSized(h);
                  }}
                  onScroll={(e) => {
                    scrollTop.current = e.nativeEvent.contentOffset.y;
                    if (!helpPage.on) bodyTop.current = e.nativeEvent.contentOffset.y;
                    edgeFade.onScroll(e);
                  }}
                >
                  {/* the content stays mounted under the help page (its fields, its choices are kept) */}
                  <Animated.View style={[{ gap: space[3], display: helpPage.on ? "none" : "flex" }, pageSlide]} testID="sheet-content">
                    <SheetHold.Provider value={held}><SheetBodyCtx.Provider value={bodyApi}><SheetCloseCtx.Provider value={closeByOwnButton}><FooterSlotCtx.Provider value={footerSlot}><FieldColumnCtx.Provider value>{children}</FieldColumnCtx.Provider></FooterSlotCtx.Provider></SheetCloseCtx.Provider></SheetBodyCtx.Provider></SheetHold.Provider>
                  </Animated.View>
                  {helpPage.on && help ? (
                    <Animated.View testID="sheet-help-page" style={[{ gap: space[3] }, pageSlide]}>
                      {typeof help.body === "string" ? <T v="body">{help.body}</T> : help.body}
                    </Animated.View>
                  ) : null}
                </SheetScroll>
                </GestureDetector>
                {edgeFade.overlay}
              </Animated.View>
              </GestureDetector>
            )}
            {helpPage.on && help?.to && !ask ? (
              // the help's way at the bottom, where the sheet's main button stands (DS Б7)
              <View testID="sheet-footer" style={{ paddingTop: space[2] }}>
                <HelpLink
                  to={help.to}
                  testID="sheet-help-to"
                  onPress={() => {
                    goTo.current = help.to!.href;
                    requestClose();
                  }}
                />
              </View>
            ) : null}
            {!ask && !helpPage.on ? (
              <SheetCloseCtx.Provider value={closeByOwnButton}>
                <FooterArea slot={footerSlot} own={footer} />
              </SheetCloseCtx.Provider>
            ) : null}
          </Glass>
          </SheetGround>
          </NestRadius>
          </SheetInset.Provider>
        </Animated.View>
      </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </SheetEscapeCtx.Provider>
    </ScreenScrollCtx.Provider>
    </Modal>
  );
}

/* ---------- "?" help: visible 18, hit 44 ---------- */
/** «?» (DS Б7). `onPress` — the screen opens its own sheet (several steps, not one text): the same «?», the same place */
/**
 * «?» (DS Б7, founder 16.11, #1843, #1853): it stands right after the words it explains — a screen's title, a section's, a field's,
 * a row's — never alone in a corner. Inside: what it is, then a way to it — `to` opens the place where the value is set (a
 * company or module setting) or where the thing is made (suppliers, catalog items). A value that can be set has `to`.
 */
export type SheetHelp = { title?: string; body: ReactNode | string; to?: { href: Href; label?: string } };

/** the «?» mark itself: visible 18, hit 44 (DS Б7); the label for the screen reader is «Справка: <title>» */
function HelpMark({ title, onPress, testID }: { title: string; onPress: () => void; testID?: string }) {
  const { c } = useTheme();
  const { t } = useI18n();
  const s = component.help.visible;
  const bound = useContext(HitBound);
  return (
    <Press onPress={onPress} hitBound={bound} visibleHeight={s} accessibilityRole="button" accessibilityLabel={`${t("common.help")}: ${title}`} testID={testID}>
      <View
        style={{
          width: s,
          height: s,
          borderRadius: radius.checkbox,
          borderWidth: 1,
          // #5029: the field's frame — 3:1 against the ground (the hairline `bd` on `surf2` was lost in the light theme)
          borderColor: c.bdField,
          backgroundColor: c.surf2,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <T v="micro" w="bold" style={{ fontSize: component.help.icon, lineHeight: component.help.icon + 2 }}>
          ?
        </T>
      </View>
    </Press>
  );
}

/** the way to where it is set or made: a secondary button with «›», the whole row is the target (DS Б7) */
/** #5432 (DS Б7): the ways out of «?» — one line; two («Лиды», «Сметы») stand side by side, never one over the other */
function HelpLinks({ to, also, onGo, testID }: { to?: HelpWay; also?: HelpWay; onGo: (href: Href) => void; testID?: string }) {
  const ways = [to, also].filter((x): x is HelpWay => !!x);
  if (!ways.length) return null;
  if (ways.length === 1) return <HelpLink to={ways[0]!} onPress={() => onGo(ways[0]!.href)} testID={testID ? `${testID}-to` : undefined} />;
  return (
    <View style={{ flexDirection: "row", gap: space[2] }}>
      {ways.map((x, i) => (
        <View key={i} style={{ flex: 1, minWidth: 0 }}>
          <HelpLink to={x} onPress={() => onGo(x.href)} testID={testID ? `${testID}-${i ? "also" : "to"}` : undefined} />
        </View>
      ))}
    </View>
  );
}
type HelpWay = { href: Href; label?: string };

function HelpLink({ to, onPress, testID }: { to: { href: Href; label?: string }; onPress: () => void; testID?: string }) {
  const { c } = useTheme();
  const { t } = useI18n();
  return (
    <Press onPress={onPress} visibleHeight={component.button.phone} accessibilityRole="link" testID={testID}>
      <View
        style={{
          minHeight: component.button.phone,
          borderRadius: radius.button,
          borderWidth: 1,
          borderColor: c.bdField,
          backgroundColor: c.surf2,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: space[1],
          paddingHorizontal: space[4],
        }}
      >
        <T v="body" w="semibold">
          {to.label ?? t("common.helpSettings")}
        </T>
        <Icon name="chevronRight" s={size.iconSm} />
      </View>
    </Press>
  );
}

/**
 * «?» (DS Б7 «место → размер», #4124): by the words (a large title, a row, a field, a card, a sheet's head) — the mark 18 / 11, zone 44;
 * `place="header"` — in a row of the header's round buttons («‹» · «?» · «⋯»): the round button 40 like its neighbours (rule 3)
 */
export function HelpButton({ title, text, to, also, onPress, testID, place }: { title: string; text?: string; to?: HelpWay; also?: HelpWay; onPress?: () => void; testID?: string; place?: "header" }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const leaving = useRef(false);
  // the way is taken after the sheet has gone (onExited), never while it slides out: a Modal closing under a new screen
  // jumps on iPhone (rule 27)
  const way = useRef<Href | null>(null);
  const go = (href: Href) => {
    way.current = href;
    leaving.current = true;
    setOpen(false);
  };
  const exited = () => {
    if (!leaving.current) return;
    leaving.current = false;
    if (way.current) router.push(way.current);
  };
  return (
    <>
      {place === "header" ? (
        <IconButton icon="help" label={`${t("common.help")}: ${title}`} onPress={onPress ?? (() => setOpen(true))} testID={testID} />
      ) : (
        <HelpMark title={title} onPress={onPress ?? (() => setOpen(true))} testID={testID} />
      )}
      <Sheet visible={open} onClose={() => setOpen(false)} onExited={exited} title={title}>
        <T v="body">{text}</T>
        <HelpLinks to={to} also={also} onGo={go} testID={testID} />
      </Sheet>
    </>
  );
}

/* ---------- Toasts «Вернуть» — one on the screen (DS rule 10, Б8, §15.2; #5478, #5377) ---------- */

interface ToastItem {
  /** the toast itself (it comes in once); a toast that grows (`grow`) keeps it */
  id: number;
  /** when its text last changed: «Вернуть» is armed from it */
  at: number;
  /** when it leaves, by the wall clock */
  until: number;
  text: string;
  /** false: nothing could be taken back (it was changed since, #1193 п.6) — the toast then says so */
  undo?: GuardedUndo;
  /** the word of its button when it is not «Вернуть»: «Показать» (#5516) */
  act?: string;
  /** a refusal (DS §15.2, Н-63): the `bad` glyph by its words */
  bad?: boolean;
}
/**
 * One plate: a new message takes its place; while «Вернуть» is offered plain messages wait in a short queue and a refusal (`tone: "bad"`) stands
 * over it on the same plate (`toastStack.ts`). The clock is 5 s by the wall clock (it stands while a finger is on the plate or the
 * keyboard on «Вернуть»; with VoiceOver a toast with «Вернуть» has none); the plate is swiped away to either side, Esc on the web.
 * Nothing is written when it leaves — the action was done when it was made, so replacing or swiping loses no data.
 * `grow` — the id of the toast on screen, which then stays and takes the new text and «Вернуть» with 5 fresh seconds (a series of
 * deletions is one toast «Удалено позиций: N»). `act` — the button's own word («Показать»), else «Вернуть». `show` returns the toast's id; `showing(id)` — is it the toast on screen;
 * `hide(id)` — its «Вернуть» is no longer true (something was done on top of it): it leaves, others stay.
 */
type ToastApi = { show: (text: string, undo?: GuardedUndo, opts?: { grow?: number; tone?: "bad"; act?: string }) => number; showing: (id: number) => boolean; hide: (id: number) => void };
const ToastCtx = createContext<ToastApi | null>(null);
/** a toast is on the screen now (#3895): a full-screen canvas gives its bottom row's place to it — nothing else changes */
const ToastShownCtx = createContext(false);

/** VoiceOver / TalkBack on: the toasts lose their clock (DS §2.8) */
function useScreenReader(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    // the web cannot tell: react-native-web answers «on» always — there the toasts keep their clock
    if (Platform.OS === "web") return;
    let live = true;
    AccessibilityInfo.isScreenReaderEnabled?.()
      .then((v) => live && setOn(!!v))
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener?.("screenReaderChanged", (v: boolean) => setOn(!!v));
    return () => {
      live = false;
      sub?.remove();
    };
  }, []);
  return on;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<ToastSlot<ToastItem>>(NO_TOAST);
  const current = useRef<ToastSlot<ToastItem>>(NO_TOAST);
  const reader = useScreenReader();
  const readerRef = useRef(reader);
  readerRef.current = reader;
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** what stops the clocks: a finger on the plate, the keyboard on «Вернуть» */
  const finger = useRef(false);
  const focused = useRef(false);
  /** the id of the toast whose «Вернуть» is running: what it says from inside is shown at once */
  const acting = useRef<number | null>(null);
  const lastId = useRef(0);
  const set = useCallback((next: ToastSlot<ToastItem>) => {
    current.current = next;
    setSlot(next);
  }, []);
  /** the timer to the next deadline */
  const run = useCallback(
    function run() {
      clearTimeout(timer.current);
      const next = toastNext(current.current, readerRef.current);
      if (next === null) return;
      timer.current = setTimeout(() => {
        const next = toastTick(current.current, { now: Date.now(), reader: readerRef.current });
        // «Вернуть» gone from under a finger or the focus: nothing will let go of the toast that stays
        if (next.cur?.id !== current.current.cur?.id) finger.current = focused.current = false;
        set(next);
        run();
      }, toastLeft(next, Date.now()));
    },
    [set],
  );
  /** a new state: what has just come starts its time now */
  const put = useCallback(
    (next: ToastSlot<ToastItem>) => {
      const before = current.current;
      if (next === before) return;
      if (next.cur?.id !== before.cur?.id) finger.current = focused.current = false;
      const came = (x: ToastItem | null) => (x && x !== before.cur && x !== before.refusal ? toastStamp(x, Date.now(), readerRef.current) : x);
      const stamped = { ...next, cur: came(next.cur), refusal: came(next.refusal) };
      set(finger.current || focused.current ? toastHold(stamped) : stamped);
      run();
    },
    [run, set],
  );
  const show = useCallback(
    (text: string, undo?: GuardedUndo, opts?: { grow?: number; tone?: "bad"; act?: string }) => {
      // ids are the moment it showed, made unique: two actions in one tick are two toasts
      const at = Math.max(Date.now(), lastId.current + 1);
      lastId.current = at;
      const before = current.current;
      const item: ToastItem = { id: at, at, until: at + motion.toastUndoMs, text, undo, act: opts?.act, bad: opts?.tone === "bad" };
      const next = toastShow(before, item, { now: Date.now(), grow: opts?.grow, reader: readerRef.current, acting: acting.current !== null && acting.current === before.cur?.id });
      // with a screen reader a plain message does not take «Вернуть» away: it is only spoken
      if (next === before) AccessibilityInfo.announceForAccessibility?.(text);
      put(next);
      const grown = opts?.grow;
      return grown !== undefined && (next.cur?.id === grown || next.waiting.some((w) => w.id === grown)) ? grown : at;
    },
    [put],
  );
  const late = useCallback(
    (id: number, text: string) => {
      // the button under the finger or the focus is gone with this
      if (current.current.cur?.id === id) finger.current = focused.current = false;
      put(toastReplace(current.current, id, { id, at: Date.now(), until: 0, text, bad: true }));
    },
    [put],
  );
  const done = useCallback((id: number, o?: { undone?: boolean; at?: number; refusal?: number | null }) => put(toastLeave(current.current, { id, now: Date.now(), ...o })), [put]);
  const hide = useCallback((id: number) => done(id), [done]);
  const act = useCallback((id: number, undo: () => boolean | void) => {
    acting.current = id;
    try {
      return undo();
    } finally {
      acting.current = null;
    }
  }, []);
  const stop = useCallback(
    (by: { current: boolean }, id: number, on: boolean) => {
      if (current.current.cur?.id !== id || by.current === on) return;
      by.current = on;
      set(finger.current || focused.current ? toastHold(current.current) : toastLetGo(current.current, Date.now(), readerRef.current));
      run();
    },
    [run, set],
  );
  const hold = useCallback((id: number) => stop(finger, id, true), [stop]);
  const letGo = useCallback((id: number) => stop(finger, id, false), [stop]);
  const focus = useCallback((id: number, on: boolean) => stop(focused, id, on), [stop]);
  const showing = useCallback((id: number) => current.current.cur?.id === id, []);
  // the screen reader turned on or off: the plate takes its clock anew
  useEffect(() => {
    set(toastLetGo(current.current, Date.now(), reader));
    run();
  }, [reader, run, set]);
  // back from the background a timer may be late: the wall clock says what is left
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => s === "active" && run());
    return () => {
      sub.remove();
      clearTimeout(timer.current);
    };
  }, [run]);
  // the web: the toast takes Esc only when nobody else does — it listens last (the window, after the document's listeners): not with
  // a sheet or a window open, not from a field, not one already taken (the list's side panel). The screen's «up» waits (surfaces.tsx)
  const on = slot.cur !== null;
  useEffect(() => {
    if (Platform.OS !== "web" || !on) return;
    const onKey = (e: KeyboardEvent) => {
      const cur = current.current.cur;
      if (!cur || e.key !== "Escape" || e.repeat || e.defaultPrevented || e.isComposing || document.querySelector('[aria-modal="true"]')) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      e.preventDefault();
      done(cur.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [on, done]);
  return (
    <ToastCtx.Provider value={{ show, showing, hide }}>
      <ToastShownCtx.Provider value={on}>
        {children}
        <ToastView item={slot.cur} refusal={slot.refusal} onDone={done} onLate={late} onAct={act} onHold={hold} onLetGo={letGo} onFocus={focus} />
      </ToastShownCtx.Provider>
    </ToastCtx.Provider>
  );
}

type ToastActs = {
  onDone: (id: number, o?: { undone?: boolean; at?: number; refusal?: number | null }) => void;
  onLate: (id: number, text: string) => void;
  onAct: (id: number, undo: () => boolean | void) => boolean | void;
  onHold: (id: number) => void;
  onLetGo: (id: number) => void;
  onFocus: (id: number, on: boolean) => void;
};

function ToastView({ item, refusal, ...acts }: { item: ToastItem | null; refusal: ToastItem | null } & ToastActs) {
  const { wide } = useDevice();
  const insets = useSafeAreaInsets();
  const bar = useFooterInset();
  // a panel the screen keeps at its right edge (from 820): the toast is centred in the rest (#1895)
  const side = useToastRight();
  // the offline queue's line over the tab bar (#2214) lifts the toasts by its height
  const queue = useQueueLineHeight();
  // above the screen's pinned action bar when it has one (the toast must not cover «Сохранить»), on every width (DS §15.2; a
  // module's full-screen canvas gives the height of its bottom bar the same way — #1819: from 820 the toast lay on it too)
  const bottom = wide ? toastBottom(wideToastBottom(insets.bottom), bar, space[3]) : toastBottom(Math.max(insets.bottom, space[3]) + size.tabbarH + space[4] + queue, bar, space[3]);
  return (
    <View
      pointerEvents="box-none"
      style={{ position: "absolute", left: Math.max(insets.left, space[4]), right: Math.max(insets.right, space[4]) + side, bottom, alignItems: "center", zIndex: z.toast }}
    >
      {item ? (
        // one place: a message that takes another's comes in over it at once; only the last one dissolves away
        <Animated.View exiting={dissolveOut()} pointerEvents="box-none" style={{ width: "100%", maxWidth: component.modalW + space[8] }}>
          <OneToast key={item.id} item={item} refusal={refusal} {...acts} />
        </Animated.View>
      ) : null}
    </View>
  );
}

/** The toast (DS: a solid plate `toast`, radius `inner`, `body` 500, «Вернуть» a word in `toastAction`; no ring) */
function OneToast({ item, refusal, onDone, onLate, onAct, onHold, onLetGo, onFocus }: { item: ToastItem; refusal: ToastItem | null } & ToastActs) {
  const { c } = useTheme();
  const { t } = useI18n();
  const reduce = useReducedMotion();
  // comes in: rises `space[3]` with opacity, ease-out (transform / opacity only); «Уменьшить движение» — only opacity, faster
  const p = useSharedValue(0);
  useEffect(() => {
    // (only opacity is left with reduced motion: the system setting must not skip it, DS §14.5)
    p.value = withTiming(1, { duration: reduce ? motion.durFast : motion.durBase, easing: Easing.bezier(...motion.easeOut), reduceMotion: reduce ? ReduceMotion.Never : ReduceMotion.System });
  }, [p, reduce]);
  // iOS: a toast is read out once when it comes (Android and the web: the live region)
  useEffect(() => {
    if (Platform.OS === "ios") AccessibilityInfo.announceForAccessibility?.(item.undo ? `${item.text}. ${item.act ?? t("common.undo")}` : item.text);
  }, [item.text, item.undo, item.act, t]);
  useEffect(() => {
    if (Platform.OS === "ios" && refusal) AccessibilityInfo.announceForAccessibility?.(refusal.text);
  }, [refusal?.id, refusal?.text]); // eslint-disable-line react-hooks/exhaustive-deps
  // the swipe aside (#5478): the toast goes with the finger and leaves past the line or on a flick (`toastSwipeOut`)
  const x = useSharedValue(0);
  const w = useSharedValue(0);
  const gone = useSharedValue(1);
  const dragged = useRef(false);
  const leaving = useRef(false);
  const close = () => onDone(item.id);
  // over a field that is drawn on (a signature) the plate lets the finger through: not swiped, only «Вернуть» takes its own
  const plate = useRef<ComponentRef<typeof View>>(null);
  const over = useOverField(plate);
  // the plate changed while it was leaving (the toast grew, a refusal came): it comes back — the person has not seen that yet
  useEffect(() => {
    if (!leaving.current) return;
    leaving.current = false;
    cancelAnimation(x);
    cancelAnimation(gone);
    x.value = 0;
    gone.value = 1;
    // nothing else will start its clocks again
    onLetGo(item.id);
  }, [item.at, refusal?.id, x, gone]); // eslint-disable-line react-hooks/exhaustive-deps
  const leave = (dir: -1 | 1, vx: number) => {
    leaving.current = true;
    const seen = { at: item.at, refusal: refusal?.id ?? null };
    const swiped = () => onDone(item.id, seen);
    const after = (finished?: boolean) => {
      "worklet";
      if (finished) runOnJS(swiped)();
    };
    // reduced motion: it dissolves where it is, without sliding
    if (reduce) {
      gone.value = withTiming(0, { duration: motion.durFast, reduceMotion: ReduceMotion.Never }, after);
      return;
    }
    const to = dir * (w.value + space[8]);
    x.value = withTiming(to, { duration: exitDuration(Math.abs(to - x.value), vx / 1000, motion.durFast, motion.durBase, motion.durBase), easing: Easing.bezier(...motion.easeOut) }, after);
  };
  const back = () => {
    // the click of a mouse drag comes in the same tick: after it «Вернуть» is a press again (a screen reader starts no touch)
    setTimeout(() => (dragged.current = false), 0);
    x.value = reduce ? withTiming(0, { duration: motion.durFast, reduceMotion: ReduceMotion.Never }) : withSpring(0, motion.spring);
  };
  const pan = usePanGesture({
    runOnJS: true,
    activeOffsetX: [-gesture.slop, gesture.slop],
    failOffsetY: [-gesture.slop, gesture.slop],
    // @ts-expect-error RNGH takes it (`allowedNativeProps`), its config type does not say so
    touchAction: webTouch("pan-y"),
    onBegin: () => {
      dragged.current = false;
      onHold(item.id);
    },
    onActivate: () => {
      dragged.current = true;
    },
    onUpdate: (e) => {
      if (!leaving.current) x.value = e.translationX;
    },
    onDeactivate: (e) => {
      const out = e.canceled ? 0 : toastSwipeOut(e.translationX, e.velocityX, w.value);
      if (out) leave(out, e.velocityX);
      else back();
    },
    onFinalize: () => {
      if (!leaving.current) onLetGo(item.id);
    },
  });
  const a = useAnimatedStyle(() => ({
    opacity: p.value * gone.value * (w.value > 0 ? 1 - Math.min(1, Math.abs(x.value) / w.value) : 1),
    transform: [{ translateX: x.value }, { translateY: reduce ? 0 : (1 - p.value) * space[3] }],
  }));
  return (
    <GestureDetector gesture={pan}>
    <Animated.View
      testID="toast"
      pointerEvents={over ? "box-none" : "auto"}
      accessibilityLiveRegion="polite"
      onLayout={(e) => {
        w.value = e.nativeEvent.layout.width;
      }}
      style={a}
    >
      <View
        ref={plate}
        collapsable={false}
        pointerEvents={over ? "box-none" : "auto"}
        style={{
          borderRadius: radius.toast,
          backgroundColor: c.toast,
          shadowColor: c.shadow.color,
          shadowOpacity: c.shadow.opacity,
          shadowRadius: c.shadow.radius,
          shadowOffset: { width: 0, height: c.shadow.offsetY },
          elevation: component.shadowSm.elevation,
        }}
      >
        {refusal ? (
          <View testID="toast-refusal" pointerEvents={over ? "none" : "auto"} style={{ paddingHorizontal: space[4], paddingTop: space[2] }}>
            <ToastWords text={refusal.text} bad close={close} />
          </View>
        ) : null}
        <View pointerEvents={over ? "box-none" : "auto"} style={{ minHeight: size.hitMin, flexDirection: "row", alignItems: "center", gap: space[3], paddingLeft: space[4], paddingRight: item.undo ? space[1] : space[4] }}>
          <View pointerEvents={over ? "none" : "auto"} style={{ flex: 1, paddingVertical: space[2] }}>
            <ToastWords text={item.text} bad={item.bad} close={close} />
          </View>
          {item.undo ? (
            <UndoButton
              key={item.at}
              shownAt={item.at}
              label={item.act}
              onFocus={(on) => onFocus(item.id, on)}
              onPress={() => {
                // the second tap of the double tap that made the thing is not «Отменить» (item.at = when it showed or grew);
                // the end of a mouse swipe over the word is not a press of it
                if (dragged.current || !toastArmed(item.at, Date.now())) return;
                // #1193 п.6: «Отменить» refused (the thing was changed since): the same toast says so instead of a silent nothing
                if (onAct(item.id, () => item.undo?.()) === false) return onLate(item.id, t("common.undoLate"));
                onDone(item.id, { undone: true });
              }}
            />
          ) : null}
        </View>
      </View>
    </Animated.View>
    </GestureDetector>
  );
}

/** the words of the plate; a refusal has the `bad` glyph by them. VoiceOver / TalkBack: «Закрыть» among the actions, the two-finger scrub */
function ToastWords({ text, bad, close }: { text: string; bad?: boolean; close: () => void }) {
  const { c } = useTheme();
  const { t } = useI18n();
  return (
    <View
      testID="toast-text"
      accessible={Platform.OS !== "web"}
      accessibilityActions={[{ name: "close", label: t("common.close") }]}
      onAccessibilityAction={close}
      onAccessibilityEscape={close}
      style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}
    >
      {bad ? (
        <View testID="toast-bad">
          <Icon name={statusIcon.bad} s={size.iconMd} color={c.toastBad} />
        </View>
      ) : null}
      <T v="body" w="medium" numberOfLines={2} style={{ color: c.onToast, flex: 1 }}>
        {text}
      </T>
    </View>
  );
}

/** «Отменить» — a word in `toastAction` on the plate (DS: no countdown ring — «полос и колец прогресса нет»), hit area 44 */
function UndoButton({ onPress, shownAt, onFocus, label }: { label?: string; onPress: () => void; shownAt: number; onFocus: (on: boolean) => void }) {
  const { c } = useTheme();
  const { t } = useI18n();
  // not yet armed (toastArmMs after the toast showed, see toastArm.ts): said as «busy» — a screen reader and an e2e know when a
  // press counts (#2086, #2134: a test pressed once at once; it waits for this, never for seconds)
  const [armed, setArmed] = useState(() => toastArmed(shownAt, Date.now()));
  useEffect(() => {
    if (armed) return;
    const left = Math.max(0, motion.toastArmMs - (Date.now() - shownAt));
    const id = setTimeout(() => setArmed(true), left);
    return () => clearTimeout(id);
  }, [armed, shownAt]);
  return (
    <Press onPress={onPress} onFocus={() => onFocus(true)} onBlur={() => onFocus(false)} testID="toast-undo" visibleHeight={size.hitMin} accessibilityRole="button" accessibilityLabel={label ?? t("common.undo")} aria-busy={!armed}>
      <View style={{ minHeight: size.hitMin, justifyContent: "center", paddingHorizontal: space[3] }}>
        <T v="button" style={{ color: c.toastAction }}>
          {label ?? t("common.undo")}
        </T>
      </View>
    </Press>
  );
}

/** Is a toast on the screen now (#3895: a module's full-screen canvas gives its bottom row to it). Read only — it changes nothing by itself. */
export function useToastShown(): boolean {
  return useContext(ToastShownCtx);
}

export function useToast() {
  const v = useContext(ToastCtx);
  if (!v) throw new Error("useToast outside ToastProvider");
  return v;
}

/**
 * A full-screen mode (DS Б11: the signature, the canvas, a photo, a colour sample): the whole screen, no tabs, closed only by its own
 * button or Android «Назад» / Esc (`onClose`) — no swipe down, so it does not close by accident. `statusBar` — the icons' tone over the
 * content (a light sample — "dark"). Fades in and out; every orientation. The one place a full-screen `Modal` is drawn (rule 29).
 */
export function FullscreenOverlay({ visible, onClose, statusBar, testID, children }: { visible: boolean; onClose: () => void; statusBar?: "light" | "dark"; testID?: string; children: ReactNode }) {
  useOpenLayer(visible);
  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose} supportedOrientations={ALL_ORIENTATIONS} statusBarTranslucent>
      {statusBar ? <StatusBar style={statusBar} /> : null}
      <View testID={testID} style={{ flex: 1 }}>
        {children}
      </View>
    </Modal>
  );
}
