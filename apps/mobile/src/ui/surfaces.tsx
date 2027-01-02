import { InRowCtx } from "./inRow";
import { useQueueLineHeight } from "./queueLineHeight";
import { NestRadius, SheetGround, useOnSheet, useOuterNest } from "./nestedRadius";
import { NEST_OUTERS } from "./nestedRadiusPairs";
import { BlurView } from "expo-blur";
import { UpdateBar } from "@/features/UpdateBar";
import { ScreenScrollCtx, type ScreenScroll } from "./requiredForm";
import { RequiredMark, useRequiredName } from "./requiredMark";
import { HeaderIcon } from "./headerIcon";
import { coveredBottomOf, scrollTargetY } from "./requiredLogic";
import { scrollBottom, setFooterInset } from "./footerInset";
import { gridRows } from "./gridRules";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { ColumnGapCtx, FIELD_ROOM, FORM_COLUMN_GAP, blockTop } from "./inBlock";
import { FieldGroupAnchorCtx, type GroupAnchor } from "./fieldGroupAnchor";
import { router, useFocusEffect, useLocalSearchParams, useNavigation, useRoute, type Href } from "expo-router";
import { isAppPath, navInsets } from "@/nav/shell";
import { goTo } from "@/nav/go";
import { historyLabel, prevKey, rememberScreen, shownScreen, type StackLike, clientPage } from "@/nav/backTarget";
import { rememberFocus, takeFocus } from "@/nav/focusMemory";
import { isTabScreen } from "@/nav/roles";
import { BackSwipe } from "@/nav/BackSwipeView";
import { tabBackSwipe } from "@/nav/backSwipe";
import { showsTabBar } from "@/nav/tabBarRule";
import { useTabBarHidden } from "@/nav/tabBarHide";
import { onTabReselect } from "@/nav/tabReselect";
import { useAuth } from "@/cloud/auth";
import { Fab } from "@/nav/Fab";
import { HomeHeader } from "@/nav/HomeHeader";
import { CompanyLine, CompanyWaiting } from "@/features/CompanySwitcher";
import { SearchEntry } from "@/nav/SearchEntry";
import { type FabCtx, type FabItem, type FabSet } from "@/nav/sections";
import { useSyncSay } from "@/data/useSyncSay";
import { screenPath } from "./screenPath";
import { breadcrumbs, collapseCrumbs, navContext, type Crumb, type Label } from "@/nav/hierarchy";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, useWindowDimensions, type ScrollViewInstance, type StyleProp, type ViewStyle } from "react-native";
import { avoidBehavior, useKeyboardHeight } from "./keyboard";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { component, layout, motion, radius, rhythm, size, space, spaceHalf, z, type StatusName } from "@octo/design-tokens";
import Animated, { Easing, FadeIn, FadeOut, cancelAnimation, runOnJS, scrollTo, useAnimatedReaction, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { EditorKicker, HeaderAvatar, HeaderBack, HeaderBar, HeaderBig, HeaderClose, HeaderParent, HeaderPlate, HeaderScroll, type HeadSpec } from "./templates/screenHeader";
import { foldRoom, panelCloses, pauseTarget, settleTarget, stickShift, type HeaderKind } from "./templates/headerMath";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { useStore } from "@/data/store";
import { pullControl } from "./pullRefreshBox";
import { useI18n, type DictKey } from "@/i18n";
import { Icon, Press, T, type IconKey } from "./primitives";
import { HelpButton, Menu, Scrim } from "./overlays";
import { selectedFrame } from "./fill";
import type { IconAction } from "./templates/types";
import { backLabel, type BackKind } from "./templates/templateRules";
import { useHints } from "./hints";

/* ---------- Background: --bg, or the ground gradient (--ground) ---------- */
export function Background() {
  const { c, name } = useTheme();
  // #2363 (founder: «в открытой карточке клиента градиента нет»): every screen's own gradient id — on the web the screen under it
  // in the stack stays in the page hidden, and a shared id made the new screen point at the hidden one's gradient (not drawn)
  const gid = `ground${name}${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const { width, height } = useWindowDimensions();
  return (
    // clipped to the screen: next to the side menu (820/1280) the screen is narrower than the window
    <View style={[StyleSheet.absoluteFill, { backgroundColor: c.bg, overflow: "hidden" }]} pointerEvents="none">
      <Svg width={width} height={height}>
        <Defs>
          {c.ground ? (
            <LinearGradient id={gid} x1={c.ground.x1} y1={c.ground.y1} x2={c.ground.x2} y2={c.ground.y2}>
              {c.ground.stops.map((st) => (
                <Stop key={st.offset} offset={st.offset} stopColor={st.color} />
              ))}
            </LinearGradient>
          ) : null}
        </Defs>
        <Rect width={width} height={height} fill={c.ground ? `url(#${gid})` : c.bg} />
      </Svg>
    </View>
  );
}

/* ---------- Card (glass surface) ---------- */
export function Card({
  children,
  style,
  status,
  onPress,
  accessibilityLabel,
  inner,
  record,
  selected,
  containerStyle,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** layout of the touch target when the card is pressable (flex in a row) */
  containerStyle?: StyleProp<ViewStyle>;
  /** tints the left edge with a status color (color = status only) */
  status?: StatusName;
  onPress?: () => void;
  accessibilityLabel?: string;
  inner?: boolean;
  /** #4661 (DS §8.3а, «Дизайн-аудит GoRix»): a list's record — its own card `radius.inner` 14 (a block stays `radius.card` 22) */
  record?: boolean;
  /** DS «Выделение выбранного» (#4890, #5146): the chosen record of a few — the frame `selectedFrame`, the ground unchanged */
  selected?: boolean;
}) {
  const { c } = useTheme();
  // DS §6.1а (#4045): a card inside another surface rounds by that one's nested radius; its nested ones — by its radius − its padding
  const outer = useOuterNest();
  // DS §6.1 «L1 в шторке» (#4120, вариант Г): a card straight on a sheet's glass — `surf`, a hairline `bd` frame, no shadow
  const onSheet = useOnSheet() && !inner;
  const own = inner ? NEST_OUTERS.cardInner : record ? NEST_OUTERS.record : NEST_OUTERS.card;
  const r = outer ?? own.r;
  const frame = onSheet ? NEST_OUTERS.cardOnSheet.border : 0;
  // DS §12.12 («Слои»): the screen → a card `surf` (22) → a cell `surf2` (14); no frames, a card has a 1-pt highlight along its top
  const base: ViewStyle = {
    backgroundColor: inner ? c.surf2 : c.surf,
    borderWidth: frame,
    borderTopWidth: inner ? 0 : component.hairline,
    borderColor: onSheet ? c.bd : "transparent",
    borderTopColor: inner ? "transparent" : onSheet ? c.bd : c.hl,
    borderRadius: r,
    padding: own.pad,
    gap: space[2],
    overflow: "hidden",
    // #4661 (founder 18.12, «Дизайн-аудит GoRix»): a card lying on the flat ground has NO shadow — the shadow is only what floats
    // (a menu, a toast, a sheet, a lifted row); the card stands out by `surf` on `bg` and its `hl` top line
  };
  if (selected) Object.assign(base, selectedFrame(c), { borderTopColor: c.acc, borderTopWidth: component.selectedBorder });
  const edge =
    status && status !== "neutral" ? (
      <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: component.statusEdge, backgroundColor: c.status[status].fill }} />
    ) : null;
  if (onPress)
    return (
      <Press onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel} style={[base, style]} containerStyle={containerStyle}>
        {edge}
        <NestRadius r={r} pad={own.pad} border={frame}>
          <SheetGround on={false}>{children}</SheetGround>
        </NestRadius>
      </Press>
    );
  return (
    <View style={[base, style]}>
      {edge}
      <NestRadius r={r} pad={own.pad} border={frame}>
          <SheetGround on={false}>{children}</SheetGround>
        </NestRadius>
    </View>
  );
}

/* ---------- Layout helpers ---------- */
export function RowView({ children, style, gap = space[2] }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return (
    <FieldColumnCtx.Provider value={false}>
      <InRowCtx.Provider value>
        <View style={[{ flexDirection: "row", alignItems: "center", gap }, style]}>{children}</View>
      </InRowCtx.Provider>
    </FieldColumnCtx.Provider>
  );
}

/**
 * True inside a `FieldGroup` (a column of fields), false again inside a `RowView`. A labelled field shares a row's width (`flex: 1`),
 * but in a column it takes its own height: on the web a column of `flex: 1` items makes them all one height, and a tall
 * field (a note) was cut (#1411).
 */
const FieldColumnCtx = createContext(false);
export const useFieldColumn = () => useContext(FieldColumnCtx);


export function Grid({ children, raise }: { children: ReactNode[] | ReactNode; /** index of the item to draw above siblings (drag) */ raise?: number }) {
  const { device } = useDevice();
  const cols = layout.gridCols[device];
  const arr = (Array.isArray(children) ? children : [children]).filter(Boolean);
  if (cols === 1)
    return (
      <View style={{ gap: space[3] }}>
        {arr.map((ch, i) => (
          <View key={i} style={{ zIndex: raise === i ? z.dragged : z.under }}>
            {ch}
          </View>
        ))}
      </View>
    );
  // #4476: rows of `cols` equal cells (flex 1, the last row filled with empty ones) — the right width from the FIRST frame. It was a
  // guess (`48%`) until `onLayout` gave the width: a column 19 px narrower for a frame wrapped a hint to one more line, and what stood
  // under it jumped (the estimate editor's «＋ Позиция», 22 px at 1280: a press in those frames was lost).
  return (
    <View style={{ gap: space[3] }}>
      {gridRows(arr.length, cols).map((row, r) => (
        <View key={r} style={{ flexDirection: "row", gap: space[3], alignItems: "flex-start", zIndex: raise !== undefined && row.includes(raise) ? z.dragged : z.under }}>
          {row.map((i, k) =>
            i === null ? (
              <View key={`f${k}`} style={{ flex: 1, minWidth: 0 }} />
            ) : (
              <View key={i} style={{ flex: 1, minWidth: 0, zIndex: raise === i ? z.dragged : z.under }}>
                {arr[i]}
              </View>
            ),
          )}
        </View>
      ))}
    </View>
  );
}

/** What the screen is about and, from 1280, a column `layout.sidePanel` at its right (the estimate: the lines · the money and the client's document, #5571, DS §12.3); narrower — one
 *  under the other. The right width from the first frame, as `Grid` */
export function MainSide({ children: [main, side] }: { children: [ReactNode, ReactNode] }) {
  const { device } = useDevice();
  const beside = device === "desktop";
  return (
    <View style={{ gap: space[3], flexDirection: beside ? "row" : "column", alignItems: beside ? "flex-start" : undefined }}>
      <View style={beside ? { flex: 1, minWidth: 0 } : undefined}>{main}</View>
      <View style={beside ? { width: layout.sidePanel } : undefined}>{side}</View>
    </View>
  );
}

/** `under` (#5105) — first right under the sections strip, which keeps its own room: none added above (as `FieldGroup under`).
 * `required` (#5229) — the section's choice must be made and no field says it (two buttons «pick · new») */
export function SectionTitle({ title, right, under, required }: { title: string; right?: ReactNode; under?: boolean; required?: boolean }) {
  const columnGap = useContext(ColumnGapCtx);
  const requiredName = useRequiredName();
  return (
    <RowView style={{ justifyContent: "space-between", marginTop: under ? 0 : blockTop(columnGap) }}>
      <View {...(required ? { accessible: true, role: "group" as const, "aria-label": requiredName(title, true, "button") } : null)}>
        <T v="heading">
          {title}
          <RequiredMark on={required} />
        </T>
      </View>
      {right}
    </RowView>
  );
}

/**
 * A group of a form's fields. `block` (DS §11 п.17; #4728, founder 19.12 #4729 — «всё в единой дизайн-системе»): a group with its
 * heading (`rhythm.headGap` under it), the fields `space[3]` apart, each in its own frame with the label inside — no card around them
 * (was #4358: rows of one card with no frames); what the group is for — a caption under it (`note`). Without `block` (forms not moved
 * yet, sheets — §11 п.17б): the title a `SectionTitle` (a group without one keeps the same room above it).
 */
export function FieldGroup({
  title,
  right,
  children,
  testID,
  under,
  block,
  head: ownHead,
  note,
}: {
  title?: string;
  right?: ReactNode;
  children: ReactNode;
  testID?: string;
  /** the group stands right under a title the screen already shows: no room of its own above it */
  under?: boolean;
  /** DS §11 п.17 (#4358, founder 14.12): the fields stand in one block (`surf`, `radius.card`), rows with hairlines between them */
  block?: boolean;
  /** a block's own head in place of the title (a title with its «?») */
  head?: ReactNode;
  /** DS §11 п.17 (#4358): what the block is for, a quiet caption under its card (not a row inside it) */
  note?: string;
}) {
  const { c } = useTheme();
  const columnGap = useContext(ColumnGapCtx);
  // a group without a title (a form not moved yet) keeps `space[3]` of its own above it: groups stay apart;
  // flexShrink 0: the screen's column never squeezes the group
  // #3772 п.2: a wrong first field is scrolled to with this title in sight — the fields learn the group from here
  const node = useRef<ComponentRef<typeof View>>(null);
  const head = useRef(0);
  const anchor = useMemo<GroupAnchor>(() => ({ node, head }), []);
  return (
    <FieldColumnCtx.Provider value>
      <InRowCtx.Provider value={false}>
      <FieldGroupAnchorCtx.Provider value={anchor}>
        <View ref={node} collapsable={false} testID={testID} style={{ gap: block ? rhythm.headGap : space[3], marginTop: block ? blockTop(columnGap) + FIELD_ROOM : title || under ? 0 : space[3], flexShrink: 0 }}>
          {ownHead ?? (title ? (
            <View onLayout={(e) => void (head.current = e.nativeEvent.layout.height + (block ? rhythm.headGap : space[3]))}>
              {block ? (
                <RowView style={{ justifyContent: "space-between" }}>
                  <T v="heading">{title}</T>
                  {right}
                </RowView>
              ) : (
                <SectionTitle title={title} right={right} />
              )}
            </View>
          ) : null)}
          {block ? (
            // founder 19.12 (#4729, #4728): «всё должно быть в единой дизайн-системе… как новый поставщик» — a block is a group with its
            // title: each field keeps its own frame 44 with the label inside (DS §11 п.3), no card around them (was #4358: rows of one card)
            <View style={{ gap: space[3] }}>
              {children}
              {note ? <T v="caption" tone="mut">{note}</T> : null}
            </View>
          ) : children}
        </View>
      </FieldGroupAnchorCtx.Provider>
      </InRowCtx.Provider>
    </FieldColumnCtx.Provider>
  );
}

/**
 * The main button of a form group: it stands apart from the fields — `space[4]` more than the usual gap, so it reads as the
 * step after them, not as one more field (DS §11 п.17, #1594). A second button of the group (the quiet one) goes after it, not inside.
 */
export function FormMain({ children, testID }: { children: ReactNode; testID?: string }) {
  return (
    <View testID={testID} style={{ marginTop: space[4] }}>
      {children}
    </View>
  );
}

/** List row: 44–52 tall (rows are not buttons). */
export function ListRow({
  title,
  subtitle,
  left,
  right,
  onPress,
  selected,
  chevron = true,
  minHeight = size.rowMax,
  lines = 1,
}: {
  title: string;
  subtitle?: string;
  left?: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  /** a chosen row of a list of choices: read out as selected (a mark is `right`) */
  selected?: boolean;
  /** the «›» of a row that opens something; a row that CHOOSES shows its own mark instead (default: shown with `onPress`) */
  chevron?: boolean;
  /** the row's least height (`rowMax` 52; a choice row — `rowOption` 48) */
  minHeight?: number;
  /** how many lines the title and the subtitle may take (default 1; long addresses — 2; 0 — no limit, the text wraps whole) */
  lines?: number;
}) {
  const { c } = useTheme();
  const body = (
    <RowView style={{ minHeight, paddingVertical: space[2], gap: space[3] }}>
      {left}
      <View style={{ flex: 1 }}>
        <T v="body" w="semibold" numberOfLines={lines}>
          {title}
        </T>
        {subtitle ? (
          <T v="caption" tone="mut" numberOfLines={lines}>
            {subtitle}
          </T>
        ) : null}
      </View>
      {right}
      {onPress && chevron ? <Icon name="chevronRight" s={size.iconSm} color={c.mut} /> : null}
    </RowView>
  );
  return onPress ? (
    <Press onPress={onPress} accessibilityRole="button" accessibilityLabel={title} accessibilityState={selected === undefined ? undefined : { selected }} aria-selected={selected}>
      {body}
    </Press>
  ) : (
    body
  );
}

/**
 * Lists of objects (clients, leads, estimates, invoices, receipts, catalog items, attention items):
 * every object is its own card (founder's rule, 04.11). Rows inside one card are only for details of ONE object.
 */
export function CardList({ children }: { children: ReactNode }) {
  return <View style={{ gap: space[2] }}>{children}</View>;
}

export function Divider() {
  const { c } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.bd }} />;
}

export function Empty({ icon, title, hint, action, testID }: { icon: IconKey; title: string; hint?: string; action?: ReactNode; testID?: string }) {
  const { c } = useTheme();
  return (
    <Card style={{ alignItems: "center", paddingVertical: space[8], gap: space[3] }}>
      <View
        testID={testID}
        style={{
          width: component.fab + space[4],
          height: component.fab + space[4],
          borderRadius: radius.inner,
          backgroundColor: c.surf2,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name={icon} s={size.iconLg} />
      </View>
      <T v="heading" center>
        {title}
      </T>
      {hint ? (
        <T v="body" tone="mut" center>
          {hint}
        </T>
      ) : null}
      {action}
    </Card>
  );
}

/* ---------- Sync badge (DS rule 11: queue counter visible; 13 v2 §2.2, §2.6) ----------
 * Only while there is something to say: no network, the server does not answer (warn), changes it refuses (bad), a change
 * that waits too long (info) — never the usual sending (#5509, data/syncLink.ts). */
export function SyncBadge({ compact, noSync }: { compact?: boolean; /** the screen says the network itself (Home's `home-sync` icon, #3233): only «Не сохранено на устройстве» is left */ noSync?: boolean }) {
  const { notSavedOnDevice } = useStore();
  const { c } = useTheme();
  const { t } = useI18n();
  const sync = noSync ? null : <SyncChip compact={compact} />;
  if (!notSavedOnDevice) return sync;
  // the device refused a write (full storage, A-02): its own line next to «Не отправлено: N», never instead of it
  const label = t("storage.notSaved.badge");
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", alignSelf: compact ? "center" : "flex-start", gap: space[1] }}>
      {sync}
      <View
        testID="storage-not-saved"
        accessibilityLabel={label}
        style={{
          flexDirection: "row",
          alignItems: "center",
          height: component.chip.h,
          paddingHorizontal: component.chip.px,
          borderRadius: radius.badge,
          backgroundColor: c.status.bad.fill,
          gap: space[1],
        }}
      >
        <Icon name="alert" s={size.iconSm} color={c.status.bad.on} />
        <T v="caption" w="semibold" style={{ color: c.status.bad.on }} numberOfLines={1}>
          {label}
        </T>
      </View>
    </View>
  );
}
function SyncChip({ compact }: { compact?: boolean }) {
  const { state, queued, stuck } = useSyncSay();
  const { c } = useTheme();
  const { t } = useI18n();
  // the network is there, the server answers «not now» (5xx, 429): not «no network» (docs/specs/23 §3)
  if (!state) return null;
  const tone = state === "sending" ? c.status.info : state === "stuck" ? c.status.bad : c.status.warn;
  const label =
    state === "offline" ? t("offline.badge", { n: queued }) : state === "server" ? t("sync.server.badge", { n: queued }) : state === "stuck" ? t("sync.stuck.badge", { n: stuck }) : t("nav.sync.sending", { n: queued });
  const chip = (
    <View
      testID="sync-badge"
      accessibilityLabel={label}
      style={{
        flexDirection: "row",
        alignItems: "center",
        alignSelf: compact ? "center" : "flex-start",
        height: component.chip.h,
        paddingHorizontal: component.chip.px,
        borderRadius: radius.badge,
        backgroundColor: tone.fill,
        gap: space[1],
      }}
    >
      <Icon name={state === "offline" ? "wifiOff" : state === "server" || state === "stuck" ? "alert" : "send"} s={size.iconSm} color={tone.on} />
      <T v="caption" w="semibold" style={{ color: tone.on }} numberOfLines={1}>
        {label}
      </T>
    </View>
  );
  // «Не отправлено»: the badge opens the cards with «Повторить» / «Отменить изменение…» (docs/specs/23 §3)
  return state === "stuck" ? (
    <Press accessibilityRole="button" accessibilityLabel={label} visibleHeight={component.chip.h} onPress={() => router.push("/settings/profile")} containerStyle={{ alignSelf: compact ? "center" : "flex-start" }}>
      {chip}
    </Press>
  ) : (
    chip
  );
}
/* ---------- Nav metrics shared by Screen, TabBar, «＋», sheets (pure part: navInsets in nav/shell.ts) ---------- */
/** `path`: the screen's own address — the client page and sign-in have no side menu, their left edge takes the notch */
export function useNavInsets(path?: string) {
  const insets = useSafeAreaInsets();
  const { wide } = useDevice();
  // #2214: the offline queue's line over the tab bar makes the bar taller — the content's bottom reserve grows with it
  const line = useQueueLineHeight();
  const nav = navInsets(insets, wide, wide && (path === undefined || isAppPath(path)));
  return line && !wide ? { ...nav, bottom: nav.bottom + line } : nav;
}

/* ---------- Breadcrumbs: "⌂ Today › Clients › Client card" — like an address bar, every level is a link ----------
 * Phone: more than 3 levels fold into "⌂ › … › Parent"; "…" opens the hidden levels as a menu.
 * The parent keeps the "Back to …" name (screen readers, the e2e runs).
 */
function Breadcrumbs({ trail, current, go, parentIsBack = true }: { trail: Crumb[]; current?: string; go: (href: string) => void; /** false when «‹» goes by history (#4015 PR 3): the trail is a map then, its parent is «Перейти: …» — one «Назад» on the screen */ parentIsBack?: boolean }) {
  const { c } = useTheme();
  const { t } = useI18n();
  const { wide } = useDevice();
  const moreRef = useRef<ComponentRef<typeof View>>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const text = (l: Label) => ("key" in l ? t(l.key) : l.text);
  const { shown, hidden, at } = collapseCrumbs(trail, wide ? trail.length : 3);
  const parent = trail[trail.length - 1]!;
  const sep = <Icon name="chevronRight" s={size.iconSm} color={c.mut} />;
  const crumb = (cr: Crumb) => {
    const name = text(cr.label);
    const isParent = cr === parent;
    return (
      <Press
        key={cr.href}
        testID={`crumb-${cr.href}`}
        onPress={() => go(cr.href)}
        visibleHeight={component.dockBtn}
        accessibilityRole="button"
        accessibilityLabel={isParent && parentIsBack ? t("nav.backTo", { to: name }) : t("nav.goTo", { to: name })}
        containerStyle={{ flexShrink: 1, minWidth: 0 }}
      >
        <RowView gap={space[1]} style={{ height: component.dockBtn, maxWidth: component.crumbMax }}>
          {cr.home ? <Icon name="home" s={size.iconSm} color={c.ink} /> : null}
          {cr.home && !wide && trail.length > 1 ? null : (
            <T v="caption" w={isParent ? "semibold" : "medium"} numberOfLines={1} style={{ flexShrink: 1 }}>
              {name}
            </T>
          )}
        </RowView>
      </Press>
    );
  };
  const items: ReactNode[] = [];
  shown.forEach((cr, i) => {
    if (i === at)
      items.push(
        <View key="more" ref={moreRef} collapsable={false}>
          <Press
            onPress={() => moreRef.current?.measureInWindow((x: number, y: number, w: number, h: number) => setMenu({ x, y, w, h }))}
            visibleHeight={component.dockBtn}
            accessibilityRole="button"
            accessibilityLabel={t("nav.hiddenLevels")}
          >
            <RowView style={{ height: component.dockBtn }}>
              <Icon name="more" s={size.iconSm} color={c.ink} />
            </RowView>
          </Press>
        </View>,
        <View key="sep-more">{sep}</View>,
      );
    items.push(crumb(cr));
    if (i < shown.length - 1 || current) items.push(<View key={`sep-${cr.href}`}>{sep}</View>);
  });
  return (
    <View accessibilityRole="toolbar" accessibilityLabel={t("nav.trail")} style={{ flex: 1, minWidth: 0 }}>
      <RowView gap={space[1]} style={{ minHeight: size.hitMin }}>
        {items}
        {/* where I am takes only the room the links leave (no width of its own): the links keep their names first (#1427) */}
        {current ? (
          <T v="caption" tone="mut" numberOfLines={1} style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 }}>
            {current}
          </T>
        ) : null}
      </RowView>
      <Menu
        visible={!!menu}
        anchor={menu}
        title={t("nav.hiddenLevels")}
        items={hidden.map((cr) => ({ key: cr.href, label: text(cr.label) }))}
        onSelect={(href) => go(href)}
        onClose={() => setMenu(null)}
      />
    </View>
  );
}

/** The screen title takes focus only so a screen reader starts there (spec 10, Н3а): it is not a control, no ring.
 *  react-native-web passes outlineStyle through; RN's types only list solid/dotted/dashed. */
const noFocusRing = (Platform.OS === "web" ? { outlineStyle: "none" } : {}) as ViewStyle;

/* ---------- Screen: background, header with title + "?" + offline badge, scroll ---------- */
/**
 * Lock the screen's scroll while a finger draws (signature, founder 07.11: «страница скроллится вместе с пальцем —
 * подписать нельзя»). On iOS the native scroll takes the gesture from a JS responder inside it; the pad asks the
 * screen to stop scrolling for the stroke. Outside a Screen it is a no-op.
 */
/** the pinned bar (`footer`) stands only on a phone, and only where the route has no tab bar (NO_TAB_BAR — a form, an object of
 *  DS §12.11), else the two would meet; the templates ask the same to put the main step into the content where the bar is not */
/** `barAway` — a focused screen has taken the tab bar away (useHideTabBar: a module's full-screen step — the canvas): no bar to meet */
const footerShown = (wide: boolean, routeName: string, barAway = false) => !wide && (barAway || !showsTabBar(routeName));
/** #4831: how far the stuck tabs band reaches up under the pinned header row (pt) — covers a rounding gap between them */
export const STICK_OVERLAP = 2;

export function useFooterShown(): boolean {
  const { wide } = useDevice();
  const away = useTabBarHidden();
  return footerShown(wide, useRoute().name, away);
}

const ScrollLockCtx = createContext<(locked: boolean) => void>(() => {});
export const useScrollLock = () => useContext(ScrollLockCtx);

const BACK_WORD: Record<BackKind, DictKey> = {
  job: "job.card", estimate: "est.detail", invoice: "inv.title", client: "client.card", lead: "lead.card",
  property: "prop.card", visit: "visit.title", receipt: "rcpt.title", order: "po.order",
};
function backWord(label: string, href: string, t: (k: DictKey) => string): string {
  const b = backLabel(label, href);
  return "label" in b ? b.label : t(BACK_WORD[b.kind]);
}

/** how far the page scrolls at all (#4015: a settle never goes past it); unknown sizes (the web may not report them) — no limit */
function scrollMax(e: { contentSize?: { height: number }; layoutMeasurement?: { height: number } }): number {
  "worklet";
  return e.contentSize?.height && e.layoutMeasurement?.height ? e.contentSize.height - e.layoutMeasurement.height : Infinity;
}

export function Screen({
  title,
  help,
  right,
  children,
  scroll = true,
  onScrollBegin,
  onRefresh,
  back,
  subtitle,
  views,
  hintKey,
  tabs,
  tabKey,
  below,
  tabsMini,
  fab,
  fabCtx,
  fabOn,
  headerIcons,
  titleHidden,
  home,
  sync,
  footer,
  footerFlush,
  footerWide,
  place,
  onLeave,
  aside,
  side,
  headerLead,
  testID,
  form,
  head,
  creating,
}: {
  title: string;
  /** the screen's «?» (DS Б7, rule 33): its words, or its words and where to set / what is related (`to` — the link in the «?») */
  help?: string | { body: string; to: { href: Href; label?: string }; also?: { href: Href; label?: string } };
  right?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
  /** a finger starts to scroll the page (an open row of the estimate closes and keeps what is typed, DS §8.3) */
  onScrollBegin?: () => void;
  /** #4557 (DS §14.6, §16 7.6): pull to refresh — the system indicator on a phone (the web has no finger pull); spins until it resolves */
  onRefresh?: () => Promise<void>;
  back?: () => void;
  subtitle?: string;
  /** the switch between two views of one screen (`Segmented`, DS §9 А1): right under the title, over the line about the view */
  views?: ReactNode;
  /** stable id for the first-visit hint (shown once when `help` is set) */
  hintKey?: string;
  /**
   * Tabs that stick to the top while scrolling (like the App Store), with `below` = the tab's content.
   * When `tabKey` changes and the page is scrolled past the tabs, it glides back so the tabs sit at the top;
   * the content area is at least one screen tall, so switching tabs never makes the page jump.
   */
  tabs?: ReactNode;
  tabKey?: string;
  below?: ReactNode;
  /**
   * The mini header over the stuck tabs (DS §9 А1п «Прилипание», #1416): the object's name and quick actions, shown only once the
   * tabs have stuck to the top (the big header with the same name has scrolled away).
   */
  tabsMini?: ReactNode;
  /** the screen's «＋» set (13 v2 §2.4): phone — floating bottom-right; 820/1280 — «＋» in the header */
  fab?: FabSet;
  /** what the new thing is tied to (the screen's client, job, visit…) */
  fabCtx?: FabCtx;
  /** «＋» items only this screen can do (Plan: its own «Записать в план» sheet) */
  fabOn?: Partial<Record<NonNullable<FabItem["act"]>, () => void>>;
  /** DS §12.11 (BUILD-PLAN §1 поток А): round icons of the header (search, the bell) — they stand left of «＋»; each names its object (`a11y`, П6) */
  headerIcons?: IconAction[];
  /** DS §12.11 (templates/ObjectScreen): the screen's own header shows the name (ObjectHeader) — the title is not drawn a second time (П7);
   *  `title` still names the screen (the mini header, the tests) */
  titleHidden?: boolean;
  /** «Главная» of a role: the bell, the sync badge and the profile on the right (13 v2 §2.2, §3.14) */
  home?: boolean;
  /** false — the screen says the connection itself (the profile card of «Ещё», 13 §2.3): no second badge under the title (#3233) */
  sync?: boolean;
  /** the pinned panel of the screen's main action (ui/actionBar.tsx, DS §8.9): phone — at the bottom over the content, which leaves room
   *  for it; hidden while the keyboard is up (the keys cover it, the field is what the person is in). From 820 the screen puts the same
   *  buttons in its own column. */
  footer?: ReactNode;
  /** #4692: the footer edge to edge (the card's `CardBar` — its own sides and the home zone); else the bar sits inside the screen's
   *  sides with the safe zone's fill under it (`ActionBar`) */
  footerFlush?: boolean;
  /** DS Б14: the panel «Выбрано» stands at the bottom of the list's column from 820 too */
  footerWide?: boolean;
  /** #5172: the page opens at `y` (as soon as it is tall enough) and tells where it goes — a list a tab press took off (useKeptPlace) */
  place?: { y: number; onY: (y: number) => void };
  /** #2381: asked before the screen's own way up («×», «‹», Esc) goes — `proceed` leaves; not called, the screen stays (an editor with
   *  unsaved edits asks «Сохранить изменения?»). The trail's crumbs and the tabs leave as before (the edits stay on the phone) */
  onLeave?: (proceed: () => void) => void;
  /** a form screen (sign-in, a company, a client link): the column is at most `layout.formMax` wide, on the same left line as the title (DS §12.3, #1594); not together with `tabs` (their sticky offset is measured on the plain column).
   *  `"wide"` — an editor (the estimate, #5571): in the middle, formMax on a tablet, the whole column from 1280; one tree on every width, so a turned tablet keeps what is open and typed.
   *  `"center"` — a public page of the client with no side menu (the request form /f/): the column with its title stands in the middle
   *  of a wide screen, not at its left edge with the right side empty (DS §12.3, 1.15.8, #1728) */
  form?: boolean | "center" | "wide";
  /** a tab root: what stands on the LEFT of the icons row instead of nothing — the Overview's Greeting (avatar · «Доброе утро, Алекс» ·
   *  the date); with it the big title is usually `titleHidden` */
  headerLead?: ReactNode;
  /** 1280: the open card beside the list (ui/listPanel.tsx, spec 06 «Панель 1280»): the list scrolls on its own, the panel on the right */
  aside?: ReactNode;
  /**
   * DS §12.13.0 «Ширины» (#4015): an object's right column on 1280 — `layout.sidePanel` 360, a hairline on the left like the list
   * panel, its own scroll (always seen while the body scrolls), its top on the content's first line. The template asks for it
   * (`objectColumns`), a screen never does.
   */
  side?: { node: ReactNode; testID: string; /** #4283: the room kept empty — no hairline, nothing inside */ empty?: boolean };
  /** the screen's content, for the tests (a record that opened: its own testID, not its words — CHECKS §9 п.2) */
  testID?: string;
  /**
   * The one header (templates/screenHeader.tsx, design/gorix-ds/GORIX-DS.md §12.12 «Единая шапка»): root / object / editor and what each shows. Without it
   * the Screen works the kind out: a parent (or «‹ Ещё») — an object; else a root. An editor says so (EditorScreen, the estimate).
   */
  head?: HeadSpec;
  /** #5562: a form that MAKES a record and asks about unsaved input (useLeaveGuard) — it closes by «✕», as the editor's header;
   *  looking at or editing a saved record stays «‹» */
  creating?: boolean;
}) {
  const kb = useKeyboardHeight();
  /** the pinned panel stands on a phone only, and not under the keyboard */
  const [footH, setFootH] = useState(0);
  // the pinned bar stands on the screen's own bottom edge (the home indicator), not on the room kept for the tab bar and «＋»
  const safe = useSafeAreaInsets();
  const hints = useHints();
  const { c } = useTheme();
  const { t } = useI18n();
  const store = useStore();
  // #4557: the pull's own spinning (the store's `loading` also turns on for its 30 s poll — the indicator must not jump out by itself)
  const [pulling, setPulling] = useState(false);
  const pull = onRefresh && Platform.OS !== "web"
    ? () => {
        setPulling(true);
        void onRefresh().finally(() => setPulling(false));
      }
    : undefined;
  // This screen's own address, not the app's: during «back» the app's address still points at the card
  // for a moment, and the list under it drew the card's header (screenPath.ts).
  const params = useLocalSearchParams();
  const pathname = screenPath(useRoute().name, params);
  const navInsets = useNavInsets(pathname);
  const routeName = useRoute().name;
  const auth = useAuth();
  // the legal texts: «‹ Помощь» only inside the open app; from sign-in / the consent gate their own «back» (review #274)
  const nav = navContext(pathname, params, store.db, store.role, { appOpen: !!auth.session && auth.legal !== "first" && auth.legal !== "changed" });
  const up = nav.up;
  /** a ☰ root (Leads, Jobs, Catalog…, docs/specs/13а §3): a root like a tab — ☰, not the screen's own «back» */
  const menuRoot = !up && !!nav.section;
  const hasUp = !!(up || (back && !menuRoot));
  // DS §12.13 «Шапка» (#2841): a parent's title longer than BACK_MAX is said by its kind word, never cut with «…»
  // «‹» goes where you came from (DS §12.13 п.1, #4015 PR 3): the screen under this one in the app's stack; none (a link, a
  // notification, a reload) — one level up (hierarchy.ts), as before. The screen says its title for the one that comes back to it.
  const routeKey = useRoute().key;
  useEffect(() => rememberScreen(routeKey, { title, path: pathname }), [routeKey, title, pathname]);
  const navigation = useNavigation() as unknown as { getState?: () => StackLike; goBack?: () => void };
  // read as the screen renders: the stack under a screen does not change while it is shown; a title the screen under says later
  // (a name that loads) reaches this label on its next render — the way back itself (goBack) is always the live one
  // #5562: the word is said for every screen with a «back», also one the hierarchy has no parent for
  const backKey = hasUp && !clientPage(pathname) ? prevKey(navigation.getState?.(), routeKey) : null;
  const prev = up ? backKey : null;
  const came = backKey ? historyLabel(shownScreen(backKey)) : null;
  const upLabel = came
    ? "label" in came
      ? came.label
      : "kind" in came
        ? t(BACK_WORD[came.kind])
        : undefined
    : up
      ? backWord("key" in up.label ? t(up.label.key) : up.label.text, up.href, t)
      : undefined;
  const trail = up ? breadcrumbs(pathname, params, store.db, store.role) : [];
  const go = goTo;
  const goUp = () => {
    const proceed = () => (prev && navigation.goBack ? navigation.goBack() : up ? go(up.href) : back?.());
    if (onLeave) onLeave(proceed);
    else proceed();
  };
  const { wide, device } = useDevice();
  /** the pinned bar stands only where the phone has no tab bar (docs: NO_TAB_BAR — a form, a full-screen flow), else the two would meet */
  const barAway = useTabBarHidden();
  const footerOn = !!footer && (footerShown(wide, routeName, barAway) || (wide && !!footerWide));
  /** tablet/desktop: the address bar is pinned above the scroll, with a round «‹» (spec 10, Н2) */
  // a tab opened from «More» (Plan, Triage…) has a parent too, but it lives in the tab navigator that already draws the pill
  const pinned = wide && !!up && !isTabScreen(routeName);
  /** phone, a section opened from «Ещё» (Jobs, Money, Catalog…; Leads with from=more): «‹ Ещё» — no ☰ any more (variant Б) */
  // redesign #2348: the three money lists are the «Деньги» tab — no «‹ Ещё» on them
  const moneyTab = ["finance", "estimates", "invoice", "invoice/index", "payments", "payments/index"].includes(routeName) && params.from !== "more";
  const backMore = !wide && menuRoot && !moneyTab && (!isTabScreen(routeName) || params.from === "more");
  const toMore = () => go("/more");
  /** a tab screen with a header «back» swipes back from the left edge too, by the same handler (nav/backSwipe.ts) */
  const swipeBack = tabBackSwipe({ tabScreen: isTabScreen(routeName), wide, os: Platform.OS, back: hasUp || backMore, keyboard: kb > 0 });
  // Esc = one level up on the web (spec 10, Н3); only screens with a parent (not the client page /p, not sign-in).
  const goUpRef = useRef(goUp);
  goUpRef.current = goUp;
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "web" || !up || typeof document === "undefined") return;
      const onKey = (e: KeyboardEvent) => {
        if (e.key !== "Escape" || e.defaultPrevented || e.repeat || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        // an open sheet or menu closes first (react-native-web Modal closes on keyup, aria-modal is still there now)
        if (document.querySelector('[aria-modal="true"]')) return;
        // #5478: a toast on the screen goes first (it takes this Esc after this handler, ui/overlays.tsx)
        if (document.querySelector('[data-testid="toast"]')) return;
        // typing in a field: Esc is not "leave the screen"
        const el = document.activeElement as HTMLElement | null;
        if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
        goUpRef.current();
      };
      document.addEventListener("keydown", onKey);
      return () => document.removeEventListener("keydown", onKey);
    }, [up?.href]),
  );
  // Focus after a move (spec 10, 1.7, Н3а; web only): coming back UP — where you left; coming DOWN — this screen's title.
  const titleRef = useRef<ComponentRef<typeof View>>(null);
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "web" || typeof document === "undefined") return;
      const back = takeFocus(pathname) as HTMLElement | undefined;
      const frame = requestAnimationFrame(() => {
        // the screen already put the focus somewhere (a field with autoFocus): leave it
        const cur = document.activeElement as HTMLElement | null;
        if (cur && cur !== document.body && cur.offsetParent !== null) return;
        const target = back && back.isConnected && back.offsetParent !== null ? back : (titleRef.current as unknown as HTMLElement | null);
        // never a scroll of its own: a new screen stands at its top, or already on the line it was opened at (#5571) — the title would pull it back up
        target?.focus?.({ preventScroll: true });
      });
      return () => {
        cancelAnimationFrame(frame);
        const el = document.activeElement;
        rememberFocus(pathname, el && el !== document.body ? el : null);
      };
    }, [pathname]),
  );
  /** DS §12.11 (BUILD-SPEC «Решения по умолчанию», BUILD-PLAN §0): «＋» is in the header on every width and every screen — no floating «＋» */
  const headerFab = fab ? <Fab placement="header" set={fab} ctx={fabCtx} on={fabOn} /> : null;
  /** the header's round icons (search, bell): left of «＋», «⋯» stays the last */
  const headerIconRow = headerIcons?.length
    ? headerIcons.map((a) => <HeaderIcon key={a.testID} action={a} />)
    : null;
  const addressRow = hasUp ? (
          <RowView style={{ justifyContent: "space-between", minHeight: size.hitMin, gap: space[2] }}>
            {/* from 820 the round «‹» goes the same way as the phone's — by history when there is one (#4015 PR 3) */}
            {pinned && up ? (
              <Press
                onPress={goUp}
                visibleHeight={component.button.md}
                accessibilityRole="button"
                accessibilityLabel={upLabel ? t("nav.backTo", { to: upLabel }) : t("common.back")}
                style={{ width: component.button.md, height: component.button.md, borderRadius: radius.iconButton, borderWidth: component.hairline, borderColor: c.bd, backgroundColor: c.surf2, alignItems: "center", justifyContent: "center" }}
              >
                <Icon name="chevronLeft" s={size.iconSm} color={c.ink} />
              </Press>
            ) : null}
            {/* DS §12.11 (HIG, BUILD-SPEC «Назад»): on a phone one «‹ <parent>» top left; the trail «⌂ › … › Parent» only from 820 */}
            {trail.length && wide ? (
              <Breadcrumbs trail={trail} current={nav.kind ? t(nav.kind) : nav.ownTitle ? title : undefined} go={go} parentIsBack={!prev} />
            ) : (
              <Press
                onPress={goUp}
                visibleHeight={component.dockBtn}
                accessibilityRole="button"
                accessibilityLabel={upLabel ? t("nav.backTo", { to: upLabel }) : t("common.back")}
                containerStyle={{ flexShrink: 1 }}
              >
                <RowView gap={space[1]} style={{ height: component.dockBtn, paddingRight: space[2], maxWidth: component.backMax }}>
                  <Icon name="chevronLeft" color={c.ink} />
                  <T v="body" w="medium" numberOfLines={1} style={{ flexShrink: 1 }}>
                    {upLabel ?? t("common.back")}
                  </T>
                </RowView>
              </Press>
            )}
            {device === "desktop" ? (
              <RowView gap={space[1]} style={{ flexShrink: 0 }}>
                <View style={{ borderWidth: component.hairline, borderColor: c.bd, borderRadius: radius.tip, paddingHorizontal: space[1] }}>
                  <T v="caption" w="semibold">
                    Esc
                  </T>
                </View>
                <T v="caption" tone="mut">
                  {t("nav.escHint")}
                </T>
              </RowView>
            ) : null}
            {right || headerFab || headerIconRow || (help && titleHidden) ? (
              <RowView gap={space[2]} style={{ flexShrink: 0 }}>
                {/* DS §12.2, Б4: icons · «＋» · «⋯», «⋯» always the last (#1474). #5029: one «?» a screen — it stands by the big title
                    (DS Б7); in this bar only when the screen draws no title of its own */}
                {help && titleHidden ? <HelpButton title={title} text={typeof help === "string" ? help : help.body} to={typeof help === "string" ? undefined : help.to} also={typeof help === "string" ? undefined : help.also} /> : null}
                {headerIconRow}
                {headerFab}
                {right}
              </RowView>
            ) : null}
          </RowView>
  ) : null;
  /** the contacts panel open over the folded header: the scroll the header is held at (−1 — not open) */
  const held = useSharedValue(-1);
  const [panelOpen, setPanelOpen] = useState(false);
  const openPanel = () => {
    held.value = scrollY.value;
    setPanelOpen(true);
  };
  const closePanel = useCallback(() => {
    held.value = -1;
    setPanelOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* ---- the one header (templates/screenHeader.tsx, design/gorix-ds/GORIX-DS.md §12.12 «Единая шапка»): one row of the same parts on every screen ---- */
  const kind: HeaderKind = head?.kind ?? (creating ? "editor" : hasUp || backMore ? "object" : "root");
  /** the row stands pinned over the page and folds as the page goes up; 820/1280 with a parent keep the pinned address bar */
  const overlay = scroll && !pinned;
  /** an editor's header row as it stands: 52, more with a state of two lines (#5381) — the page starts under it */
  const [editorBar, setEditorBar] = useState<number>(component.header.bar);
  const backLabel = upLabel ? t("nav.backTo", { to: upLabel }) : t("common.back");
  const me = store.db.members.find((m) => m.id === store.db.me);
  // the root's avatar (→ «Ещё», v2 «Корень вкладки»): a phone only (820/1280 have the profile in the side menu), not on «Ещё» itself
  const avatar =
    kind !== "root" || wide
      ? null
      : head?.kind === "root" && head.avatar !== undefined
        ? head.avatar
        // #4829: the client's pages (/p/ estimate and extra work, /f/ intake form) are not the company's app: no app avatar, no way into «Ещё»
        : pathname === "/more" || /^\/[pf]\//.test(pathname)
          ? null
          : { initials: me?.initials ?? "··", onPress: toMore, label: t("nav.profile"), testID: home ? "home-profile" : "hdr-avatar" };
  const lead =
    headerLead ? (
      headerLead
    ) : kind === "editor" ? (
      hasUp ? head?.kind === "editor" && head.exit === "back" ? <HeaderBack label={backLabel} onPress={goUp} /> : <HeaderClose label={backLabel} onPress={goUp} /> : null
    ) : kind === "object" ? (
      hasUp ? (
        <HeaderBack label={backLabel} onPress={goUp} />
      ) : backMore ? (
        <HeaderBack testID="back-more" onPress={toMore} label={t("nav.more")} />
      ) : null
    ) : backMore ? (
      // #5230: a root with its own head (the calendar) opened from «Ещё» goes back like every section, not to the avatar
      <HeaderBack testID="back-more" onPress={toMore} label={t("nav.more")} />
    ) : avatar ? (
      <HeaderAvatar {...avatar} />
    ) : null;
  // #5562: «‹» is never without its word
  const parent = kind === "object" && hasUp && !clientPage(pathname) ? { label: upLabel ?? t("common.back"), onPress: goUp } : kind !== "editor" && !hasUp && backMore ? { label: t("nav.more"), onPress: toMore } : undefined;
  const objHead = head?.kind === "object" ? head : undefined;
  /* DS §12.2, Б4: icons · «＋» · «⋯», «⋯» always the last (#1474); the «?» stands right after the title it explains (DS Б7), not in
     the row's corner; «Главная»: its own icons (`headerIcons`, with their counts) replace the stock search · bell; the sync stays */
  const helpMark = help ? <HelpButton title={title} text={typeof help === "string" ? help : help.body} to={typeof help === "string" ? undefined : help.to} also={typeof help === "string" ? undefined : help.also} /> : null;
  const rightRow =
    right || headerFab || headerIconRow || home ? (
      <>
        {headerIconRow}
        {headerFab}
        {right}
        {/* #3233: with its own icons the Overview has the network icon (`home-sync`) — a second «Без сети · в очереди» chip went off the
            right edge of 390; only «Не сохранено на устройстве» is left to say here */}
        {home ? headerIcons?.length ? <SyncBadge compact noSync /> : <HomeHeader /> : null}
      </>
    ) : null;
  const bar = (
    <HeaderBar
      kind={kind}
      lead={lead}
      parent={parent}
      mini={head?.kind === "root" && head.mini ? head.mini : title}
      state={kind === "editor" ? (head?.kind === "editor" && head.state ? head.state : subtitle) : undefined}
      stateStatus={head?.kind === "editor" ? head.stateStatus : undefined}
      stateKeep={head?.kind === "editor" ? head.stateKeep : undefined}
      chevron={
        objHead?.expand?.sheet
          ? { open: false, label: objHead.expand.expandLabel, onPress: () => objHead.expand!.onToggle(true) }
          : objHead?.expand
          ? {
              open: panelOpen,
              label: panelOpen ? objHead.expand.collapseLabel : objHead.expand.expandLabel,
              // folded (DS «⌄ в свёрнутой»): the same panel over the page with a veil 50 %; while it is open the header holds
              // still; a scroll of more than 8 or a tap on the veil closes it
              onPress: () => (panelOpen ? closePanel() : openPanel()),
            }
          : undefined
      }
      right={rightRow}
      help={kind === "editor" ? helpMark : undefined}
      titleRef={kind === "editor" && !pinned ? titleRef : undefined}
      onHeight={kind === "editor" ? setEditorBar : undefined}
    />
  );
  // the big block 64 (root, object; an editor on 820/1280 with the pinned bar has its title here too)
  const big =
    titleHidden || (kind === "editor" && !pinned) ? null : (
      <HeaderBig
        kind={kind === "root" ? "root" : "object"}
        title={title}
        titleRef={titleRef}
        kicker={head?.kind === "root" || head?.kind === "object" ? head.kicker : undefined}
        kickerStatus={head?.kind === "object" ? head.kickerStatus : head?.kind === "editor" && head.exit === "back" && subtitle ? <EditorKicker state={subtitle} status={head.stateStatus} /> : undefined}
        kickerOwner={head?.kind === "object" ? head.kickerOwner : undefined}
        kickerPress={head?.kind === "object" ? head.kickerPress : undefined}
        titlePress={head?.kind === "root" ? head.titlePress : undefined}
        trailing={head?.kind === "root" ? head.trailing : undefined}
        sub={objHead?.sub}
        expand={objHead?.expand?.inRow ? undefined : objHead?.expand}
        help={helpMark}
      />
    );
  const header = (
    // v2 макет 1: the big title → the first card ~12 (the block's own 4 + the column's gap 12); no margin of its own
    <View style={{ gap: space[2], marginBottom: 0 }}>
      {/* no version line and no «Демо» strip over the header any more (DS «Где строка версии и «Демо»»): the version is at the
          bottom of «Ещё» and in «Настройки → О приложении»; «Демо» is a plate in the header's smallest line */}
      {overlay || pinned ? null : bar}
      {/* the big block is the page's first part: its cut at the pinned row's bottom starts right where it stands (headerMath `bigClip`) */}
      {big}
      <UpdateBar />
      {views}
      {subtitle && kind !== "editor" ? (
        // the line under the title («Открытых: 5», Д-шапка-7): its own testID — the tests read it, not its words
        <View testID={testID ? `${testID}-subtitle` : undefined}>
          <T v="body" tone="mut">
            {subtitle}
          </T>
        </View>
      ) : null}
      {/* spec 42 S34: the company's name ▾ (two or more companies); a company not loaded here yet, offline — what to do */}
      {home ? <CompanyLine /> : null}
      {home ? <CompanyWaiting /> : null}
      {home || sync === false ? null : <SyncBadge />}
      {/* «Искать везде» on «Главная» (13 v2 §2.2) */}
      {/* redesign #2348: on a phone search is its own tab — the line stays on 820/1280 only */}
      {home && wide ? <SearchEntry /> : null}
      {help && hintKey && !hints.seen(hintKey) ? (
        // redesign #2348 (К6 п.4): a quiet one-line hint, not a half-screen card with an accent frame — the word, then ×
        <RowView
          style={{ gap: space[2], paddingLeft: space[3], paddingVertical: space[1], borderRadius: radius.inner, backgroundColor: c.surf2 }}
        >
          <Icon name="help" s={size.iconSm} color={c.mut} />
          <T v="caption" tone="mut" style={{ flex: 1 }}>
            {typeof help === "string" ? help : help.body}
          </T>
          <Press
            onPress={() => hints.dismiss(hintKey)}
            visibleHeight={component.button.sm}
            accessibilityRole="button"
            accessibilityLabel={t("common.gotIt")}
            style={{ width: size.hitMin, height: component.button.sm, alignItems: "center", justifyContent: "center" }}
          >
            <Icon name="close" s={size.iconSm} color={c.mut} />
          </Press>
        </RowView>
      ) : null}
    </View>
  );
  const formColumn = (
    <View
      // a form without its own testID is found by the tests as `form-column` (e2e 440: the column is at most 560 on every form)
      testID={testID ?? (form ? "form-column" : undefined)}
      // where the sticky tabs start: right under the content. The sticky wrapper's own layout says 0 on the web (react-native-web
      // measures it inside its sticky box), so the tabs' place is the content's bottom (#1416)
      onLayout={
        tabs
          ? (e) => {
              tabsY.current = e.nativeEvent.layout.y + e.nativeEvent.layout.height;
              tabsTop.value = tabsY.current;
            }
          : undefined
      }
      style={{ width: "100%", maxWidth: form && !(form === "wide" && device === "desktop") ? layout.formMax : layout.contentMax, alignSelf: form === true ? "flex-start" : "center", gap: FORM_COLUMN_GAP }}
    >
      {header}
      {children}
    </View>
  );
  // a form column stands on the left line of the 1200 column the other screens' titles stand on, not at the page's edge (DS §12.3)
  const content = form ? (
    <View style={{ width: "100%", maxWidth: layout.contentMax, alignSelf: "center" }}>{formColumn}</View>
  ) : (
    formColumn
  );
  const { height: winH } = useWindowDimensions();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [scrollLocked, setScrollLocked] = useState(false);
  /** the content has gone up under the status bar: the clock gets its glass backdrop (spec 32 §7) */
  const [under, setUnder] = useState(false);
  const reduce = useReducedMotion();
  const tabsY = useRef(0);
  /** the page's scroll and where the sticky strip lies on the page — shared values the header and the strip read on the UI thread */
  const scrollY = useSharedValue(0);
  const tabsTop = useSharedValue(0);
  /** the web: when a person last scrolled the page themselves (the wheel, a finger, the keys) */
  const userScrollAt = useRef(0);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const page = (scrollRef.current as unknown as { getScrollableNode?: () => HTMLElement | null } | null)?.getScrollableNode?.();
    if (!page?.addEventListener) return;
    const mark = () => (userScrollAt.current = Date.now());
    // #5172: a person who acts on the page before it grew tall enough is not thrown to the kept place afterwards
    const stay = () => (toPlace.current = 0);
    for (const k of ["pointerdown", "wheel", "keydown"] as const) page.addEventListener(k, stay, { passive: true });
    const kinds = ["wheel", "touchmove", "keydown"] as const;
    for (const k of kinds) page.addEventListener(k, mark, { passive: true });
    return () => {
      for (const k of kinds) page.removeEventListener(k, mark);
      for (const k of ["pointerdown", "wheel", "keydown"] as const) page.removeEventListener(k, stay);
    };
  }, [scroll]);
  /** the veil under the open panel: where a finger went down on it; the web — its wheel scrolls the page on */
  const veilTouch = useRef<number | null>(null);
  const veilRef = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (Platform.OS !== "web" || !panelOpen) return;
    const node = veilRef.current as unknown as HTMLElement | null;
    const page = (scrollRef.current as unknown as { getScrollableNode?: () => HTMLElement | null } | null)?.getScrollableNode?.();
    if (!node?.addEventListener || !page) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      page.scrollTop += e.deltaY;
    };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, [panelOpen]);
  /** the web: the scroll stood still `header.pauseMs` between the ends — let go (there is no finger to lift) */
  const pause = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => (pause.current ? clearTimeout(pause.current) : undefined), []);
  const [stuck, setStuck] = useState(false);
  /** the scroll already moved for this time the mini header appeared */
  const miniShifted = useRef(false);
  const offset = useRef(0);
  // the forms under the screen scroll it to a field (DS §11 п.3): the view's place in the window, then to `margin` below the top
  // the top of the content lies under the status bar / header (`top`, below): the field stops below it, not at the very top
  const coveredTop = useRef(0);
  const coveredBottom = useRef(0);
  /** the height of the content and of the window it scrolls in: the page can go no further than their difference */
  const contentH = useRef(0);
  /** the last jump we made with scrollTo: scroll events of the jumps before it may still arrive and are older than it */
  const lastJump = useRef<{ y: number; at: number } | null>(null);
  const viewH = useRef(0);
  /** #5172: the place still to go to; 0 — none, or the page was moved first */
  const toPlace = useRef(place?.y ?? 0);
  const goToPlace = () => {
    const y = toPlace.current;
    if (!y || !viewH.current || contentH.current - viewH.current < y - 1) return;
    toPlace.current = 0;
    scrollRef.current?.scrollTo({ y, animated: false });
  };
  /** the browser's page: where it is scrolled to right now (a phone: unknown here — the scroll events tell) */
  const realTop = (): number | undefined => {
    if (Platform.OS !== "web") return undefined;
    const top = (scrollRef.current as unknown as { getScrollableNode?: () => { scrollTop?: number } | null } | null)?.getScrollableNode?.()?.scrollTop;
    return typeof top === "number" ? top : undefined;
  };
  const screenScroll = useRef<ScreenScroll>({
    scrollBy: (dy) => {
      // the place is kept at once: the next tick of a held row must not read the old one while the scroll event is on its way
      offset.current = Math.max(0, Math.min(offset.current + dy, contentH.current > 0 ? Math.max(0, contentH.current - viewH.current) : Number.POSITIVE_INFINITY));
      scrollRef.current?.scrollTo({ y: offset.current, animated: false });
      // the browser scrolls at once and stops at the real end (the page may have got shorter a moment ago — a held row folds the
      // list): read where it really is, else the asked place runs past the end and a held row drifts from the finger (#1307 «б»)
      const real = realTop();
      if (real !== undefined) offset.current = real;
      lastJump.current = { y: offset.current, at: Date.now() };
    },
    offsetNow: () => {
      const real = realTop();
      if (real !== undefined) offset.current = real;
      return offset.current;
    },
    measureVisible: (cb) => {
      const sv = scrollRef.current;
      if (!sv) return cb(null);
      sv.measureInWindow((_x, y, _w, h) => cb({ top: y + coveredTop.current, bottom: y + h - coveredBottom.current }));
    },
    offset: () => offset.current,
    toTop: (animated) => {
      offset.current = 0;
      scrollRef.current?.scrollTo({ y: 0, animated });
    },
    scrollToNode: (node, margin, animated, done) => {
      const sv = scrollRef.current;
      if (!sv) return void done?.();
      const go = (sy: number, y: number) => {
        // #5495: from where the page IS (the browser), not from the last scroll event: a jump made a moment after the page moved
        // (a finger, the browser holding the view as a card grows above) read the old place and threw the page elsewhere
        sv.scrollTo({ y: scrollTargetY({ offset: realTop() ?? offset.current, nodeY: y, viewY: sy, covered: coveredTop.current, margin }), animated });
        // the scroll event of a jump comes a frame later: a caller that focuses a field waits for it (a scroll right after
        // the focus is a drag to «on-drag» keyboard dismiss, and the field loses it)
        if (done) requestAnimationFrame(() => requestAnimationFrame(done));
      };
      // the browser: measured at once. `measureInWindow` there is a timer each, and a busy phone ran them only after the whole page was drawn: an estimate
      // opened on a line stood at its top for a second and more (#5571)
      const top = (x: unknown) => (x as { getBoundingClientRect?: () => { top: number } } | null)?.getBoundingClientRect?.().top;
      const page = Platform.OS === "web" ? top((sv as unknown as { getScrollableNode?: () => unknown }).getScrollableNode?.()) : undefined;
      const at = page === undefined ? undefined : top(node);
      if (page !== undefined && at !== undefined) return go(page, at);
      sv.measureInWindow((_sx, sy) => node.measureInWindow((_x, y) => go(sy, y)));
    },
  }).current;
  // DS §7.3 (З35): the lit tab pressed again on its root — the focused page goes to its top (at once under reduced motion)
  useFocusEffect(useCallback(() => onTabReselect(() => screenScroll.toTop?.(!reduce)), [screenScroll, reduce]));
  /** the pinned row covers the top of the page: the sticky strip stops under it, a field scrolled to stops below it */
  const stickOff = overlay ? navInsets.safeTop + component.header.bar : 0;
  // #5124 п.2: a tab's body ends with its content. It is given a screen's height only to keep the page still — a section switched
  // with the page scrolled (a short one would pull it up and unfold the header); the room goes once the page is back at its top.
  // Set while rendering: the new section must have it in the same frame, or the web clamps the scroll first
  const [hold, setHold] = useState({ key: tabKey, on: false });
  if (hold.key !== tabKey) setHold({ key: tabKey, on: offset.current > 0 });
  // only when the chip changes: `tabs` is a new element on every render — on it, every re-render of a list (↓/↑ of the 1280 panel)
  // scrolled the page back up to the strip and cut the open row's scrollIntoView short (#2737)
  useEffect(() => {
    // #3060 (founder: «Объекты нажимаются со второго раза»): a jump, not a glide — a finger on the new section during an animated scroll
    // only stops the scroll on iPhone (the tap is eaten); the strip is at the top at once
    if (tabs && offset.current > tabsY.current - stickOff) scrollRef.current?.scrollTo({ y: Math.max(0, tabsY.current - stickOff), animated: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabKey, !!tabs]);
  const column = { width: "100%" as const, maxWidth: layout.contentMax, alignSelf: "center" as const };
  // the page starts under the pinned row 48 (the big block's first 4 pt lie under the folded row's 52)
  const top = pinned ? space[3] : overlay ? navInsets.safeTop + (kind === "editor" ? editorBar + space[2] : component.header.row) : navInsets.top;
  coveredTop.current = pinned ? 0 : overlay ? stickOff : navInsets.top;
  coveredBottom.current = coveredBottomOf({ keyboard: !!kb, keyboardMargin: space[6], navBottom: navInsets.bottom, fab: 0, footer: footerOn ? footH : 0 });
  useEffect(() => {
    setFooterInset(footerOn && !kb ? footH : 0);
    return () => setFooterInset(0);
  }, [footerOn, kb, footH]);
  /** the pinned bar is outside the scroll: the sticky-tabs area below is one screen minus the bar */
  const [barH, setBarH] = useState(0);
  /* ---- the page's scroll: a shared value the header reads on the UI thread (templates/headerMath.ts) ---- */
  const tabsShift = useAnimatedStyle(() => ({ transform: [{ translateY: stickShift(scrollY.value, tabsTop.value, stickOff) }] }), [stickOff]);
  const animRef = useAnimatedRef<Animated.ScrollView>();
  const setScrollRef = useCallback((r: ScrollViewInstance | null) => {
    (scrollRef as { current: ScrollViewInstance | null }).current = r;
    (animRef as unknown as (x: unknown) => void)(r);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** what the page's scroll tells JS: the place (fields, held rows), the clock's glass, the stuck strip */
  const onJsScroll = (y: number, max = Number.MAX_SAFE_INTEGER) => {
    if (y > 0) toPlace.current = 0;
    if (!toPlace.current) place?.onY(y);
    // a late event of an earlier jump (a held row's autoscroll makes one every 16 ms) is older than what we asked of the
    // scroll: the place is the last one asked, until the events catch up with it (else the held row lagged by a few steps)
    const jump = lastJump.current;
    if (!jump || Date.now() - jump.at > 250 || Math.abs(y - jump.y) < 1) offset.current = y;
    const now = y > 0;
    if (now !== under) setUnder(now);
    if (!now && hold.on) setHold((h) => ({ ...h, on: false }));
    if (Platform.OS === "web" && settles && !panelOpen) {
      if (pause.current) clearTimeout(pause.current);
      pause.current = setTimeout(() => {
        pause.current = null;
        // a jump of ours (a field, a held row) is not a page let go; nor a place at an end (e2e `scrollTo` to the end stays put)
        const jumpAt = lastJump.current?.at ?? 0;
        if (Date.now() - jumpAt < 250) return;
        // only a scroll a person made (the wheel, a finger, the keys): a script's `scrollTo` / `scrollIntoView` (e2e) never moves on
        if (Date.now() - userScrollAt.current > component.header.pauseMs * 4) return;
        const at = realTop() ?? offset.current;
        const to = pauseTarget(kind, at, max);
        if (to === null || Math.abs(to - at) < 1) return;
        scrollRef.current?.scrollTo({ y: to, animated: !reduce });
      }, component.header.pauseMs);
    }
    const isStuck = !!tabs && tabsY.current > 0 && y >= tabsY.current - stickOff - 1;
    if (isStuck !== stuck) {
      if (!isStuck) miniShifted.current = false;
      setStuck(isStuck);
    }
  };
  const jsScroll = useRef(onJsScroll);
  jsScroll.current = onJsScroll;
  const callJsScroll = useCallback((y: number, max: number) => jsScroll.current(y, max), []);
  // let go between the open and the folded header: the page goes to the nearer end in `durBase` easeOut (DS «Отпустил посередине»)
  const snapY = useSharedValue(0);
  const snapping = useSharedValue(false);
  const settles = overlay && kind !== "editor";
  // a page that scrolls, but less than the header's fold, gets room at its bottom up to the fold (#4015, as iOS large titles):
  // the header then folds whole and never stays half folded; a page that does not scroll stays as it was
  const [foldPad, setFoldPad] = useState(0);
  const foldPadNow = useRef(0);
  /** the room as it is drawn now (the state), for measuring the page as it is drawn */
  const foldPadDrawn = useRef(0);
  foldPadDrawn.current = foldPad;
  const fitFold = () => {
    // #5105: the web tells a new content size by the content's box only — the bottom bar's room (padding) coming later was not told,
    // and a page a little longer than the screen stayed without its fold's room (the header half folded). Measured as drawn there
    const drawn = Platform.OS === "web" ? (scrollRef.current as unknown as { getScrollableNode?: () => { firstElementChild?: { offsetHeight?: number } } | null } | null)?.getScrollableNode?.()?.firstElementChild?.offsetHeight : undefined;
    const r = settles && !kb ? foldRoom(kind, drawn ?? contentH.current, viewH.current, drawn === undefined ? foldPadNow.current : foldPadDrawn.current) : 0;
    if (r === foldPadNow.current) return;
    foldPadNow.current = r;
    setFoldPad(r);
  };  // the keyboard takes the room back (its own bottom); it gone — the room is fitted again
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(fitFold, [kb, settles, footH]);

  const ease = Easing.bezier(...motion.easeOut);
  useAnimatedReaction(
    () => snapY.value,
    (v) => {
      if (snapping.value) scrollTo(animRef, 0, v, false);
    },
  );
  const scrollHandler = useAnimatedScrollHandler(
    {
      onScroll: (e) => {
        scrollY.value = e.contentOffset.y;
        if (held.value >= 0 && panelCloses(held.value, e.contentOffset.y)) {
          held.value = -1;
          runOnJS(closePanel)();
        }
        // (the web may not report the sizes: then no end — the fold opens only up or at the top)
        runOnJS(callJsScroll)(e.contentOffset.y, e.contentSize?.height && e.layoutMeasurement?.height ? e.contentSize.height - e.layoutMeasurement.height : 1e9);
      },
      onEndDrag: (e) => {
        // a slow finger lets go: settle now; a fling runs on (its momentum's end settles)
        const v = e.velocity?.y ?? 0;
        if (!settles || Math.abs(v) >= component.header.slow) return;
        const to = settleTarget(kind, e.contentOffset.y, 0, scrollMax(e));
        if (to === null) return;
        snapping.value = true;
        snapY.value = e.contentOffset.y;
        snapY.value = withTiming(to, { duration: motion.durBase, easing: ease }, () => {
          snapping.value = false;
        });
      },
      onMomentumEnd: (e) => {
        if (!settles) return;
        const to = settleTarget(kind, e.contentOffset.y, 0, scrollMax(e));
        if (to === null) return;
        snapping.value = true;
        snapY.value = e.contentOffset.y;
        snapY.value = withTiming(to, { duration: motion.durBase, easing: ease }, () => {
          snapping.value = false;
        });
      },
    },
    [kind, settles],
  );
  return (
    <HeaderScroll y={scrollY} kind={kind} reduce={reduce} held={held} clip={overlay}>
    <HeaderParent value={parent?.label}>
    <BackSwipe enabled={swipeBack} edge={navInsets.left} onBack={hasUp ? goUp : toMore}>
      <View style={{ flex: 1 }}>
        <Background />
        {pinned ? (
          // 820/1280 with a parent: the pinned address bar IS the screen's one header (its row) — the same testID as HeaderBar's
          <View
            testID="screen-head"
            onLayout={(e) => setBarH(e.nativeEvent.layout.height)}
            style={{ paddingTop: navInsets.safeTop + space[3], paddingBottom: space[1], paddingLeft: navInsets.left, paddingRight: navInsets.right, gap: space[2], borderBottomWidth: component.hairline, borderBottomColor: c.bd }}
          >
            <View style={column}>{addressRow}</View>
          </View>
        ) : null}
        <View style={{ flex: 1, flexDirection: "row" }}>
        <View style={{ flex: 1 }}>
        {scroll ? (
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "android" ? avoidBehavior : undefined} enabled={Platform.OS === "android"}>
            {/* from 820 the end of the page scrolls out from under the toast (the toast lane, DS §15.2, #1701) */}
            <Animated.ScrollView
              ref={setScrollRef}
              scrollEnabled={!scrollLocked}
              contentContainerStyle={{ paddingTop: top, paddingBottom: kb ? space[6] : scrollBottom(navInsets.bottom + (footerOn ? footH : 0), navInsets.wide, safe.bottom) + foldPad, paddingLeft: navInsets.left, paddingRight: navInsets.right }}
              keyboardShouldPersistTaps="handled"
              // react-native-web closes the field on ANY scroll event with "on-drag" (even the browser's own scroll to a field that takes the
              // focus, or ours to a heading): a field closed after 0–1 letters (#1241). The web has no finger dragging a keyboard away.
              keyboardDismissMode={Platform.OS === "ios" ? "interactive" : Platform.OS === "android" ? "on-drag" : "none"}
              automaticallyAdjustKeyboardInsets
              stickyHeaderIndices={tabs ? [1] : undefined}
              scrollEventThrottle={16}
              onContentSizeChange={(_w, h) => {
                contentH.current = h;
                fitFold();
                goToPlace();
              }}
              onLayout={(e) => {
                viewH.current = e.nativeEvent.layout.height;
                fitFold();
                goToPlace();
              }}
              onTouchStart={() => (toPlace.current = 0)}
              onScrollBeginDrag={() => {
                // a finger takes the page: a settle on its way stops where it is
                cancelAnimation(snapY);
                snapping.value = false;
                onScrollBegin?.();
              }}
              onScroll={scrollHandler}
              refreshControl={pull ? pullControl({ refreshing: pulling, onRefresh: pull, top, c }) : undefined}
            >
              <ScrollLockCtx.Provider value={setScrollLocked}>
                <ScreenScrollCtx.Provider value={screenScroll}>{content}</ScreenScrollCtx.Provider>
              </ScrollLockCtx.Provider>
              {tabs ? (
                // the strip sticks right under the pinned row (DS: the sections strip / the segment stick to the row's bottom): from where
                // it meets the row it goes down as the page goes up (transform only), until the scroll's own sticking holds it there
                <Animated.View style={tabsShift}>
                <View
                  testID="tabs-band"
                  // glass (--ov + blur), not a solid plate: in the light theme the bar blends with the page (unslop 05.11)
                  // the glass only once the row has stuck (DS А1п «Прилипание»): in its place on the page it is a plain row, no band (#1416)
                  // #4831: the band reaches `stickOverlap` up under the pinned row — a 1–2 pt rounding gap (web zoom, a phone's safe-area
                  // fraction) never shows the page through; the row's own place is the same (the margin and the padding cancel)
                  style={{ backgroundColor: stuck ? c.ov : undefined, overflow: "hidden", marginTop: -STICK_OVERLAP, paddingTop: space[2] + STICK_OVERLAP, paddingBottom: rhythm.blockGap - space[2], marginHorizontal: -space[4], paddingHorizontal: space[4] }}
                >
                  {stuck ? <BlurView intensity={c.blur * 3} tint={c.blurTint} style={StyleSheet.absoluteFill} /> : null}
                  {/* the mini header appears at once when the tabs stick (no motion: it is the same name that scrolled away, §14.3) */}
                  {stuck && tabsMini ? (
                    <View
                      testID="tabs-mini"
                      // the band pushes the content under the tabs down by its height: the page scrolls by the same, so nothing jumps
                      onLayout={(e) => {
                        const h = e.nativeEvent.layout.height;
                        if (miniShifted.current) return;
                        miniShifted.current = true;
                        scrollRef.current?.scrollTo({ y: offset.current + h, animated: false });
                      }}
                      style={[column, { paddingBottom: space[2] }]}
                    >
                      <ScreenScrollCtx.Provider value={screenScroll}>{tabsMini}</ScreenScrollCtx.Provider>
                    </View>
                  ) : null}
                  <View style={column}>{tabs}</View>
                </View>
                </Animated.View>
              ) : null}
              {/* #3154: the open tab gets the scroll lock too (a signature on the estimate's «Подпись» stops the page under the finger);
                  its own provider, not one around all children — the sticky tabs stay child 1 (stickyHeaderIndices) */}
              {tabs ? (
                <ScrollLockCtx.Provider value={setScrollLocked}>
                  <View style={[column, { gap: space[3], paddingTop: space[2], minHeight: hold.on ? winH - top - navInsets.bottom - (pinned ? barH : 0) - stickOff : undefined }]}>{below}</View>
                </ScrollLockCtx.Provider>
              ) : null}
            </Animated.ScrollView>
          </KeyboardAvoidingView>
        ) : (
          <View style={{ flex: 1, paddingTop: top, paddingBottom: navInsets.bottom, paddingLeft: navInsets.left, paddingRight: navInsets.right }}>{content}</View>
        )}
        {/* v2 «⌄ в свёрнутой»: the contacts panel over the page under the folded row, a veil 50 % under it (a tap closes) */}
        {overlay && panelOpen && objHead?.expand?.panel ? (
          <View testID="hdr-panel-layer" style={{ position: "absolute", top: navInsets.safeTop + component.header.bar, bottom: 0, left: 0, right: 0, zIndex: z.nav }}>
            {/* the veil: a tap closes; a finger (or the wheel) that goes on over it scrolls — more than 8 closes the panel */}
            <View
              ref={veilRef}
              style={StyleSheet.absoluteFill}
              onTouchStart={(e) => (veilTouch.current = e.nativeEvent.pageY)}
              onTouchMove={(e) => {
                if (veilTouch.current !== null && panelCloses(veilTouch.current, e.nativeEvent.pageY)) {
                  veilTouch.current = null;
                  closePanel();
                }
              }}
            >
              <Scrim onPress={closePanel} />
            </View>
            <View pointerEvents="box-none" style={{ paddingLeft: navInsets.left, paddingRight: navInsets.right, paddingTop: spaceHalf.tight }}>
              <View testID="hdr-panel" style={column}>
                {objHead.expand.panel}
              </View>
            </View>
          </View>
        ) : null}
        {/* the one header's row, pinned over the page: its plate fades in as it folds (templates/screenHeader.tsx) */}
        {overlay ? (
          <View pointerEvents="box-none" style={{ position: "absolute", top: 0, left: 0, right: 0, zIndex: z.nav, paddingTop: navInsets.safeTop, paddingLeft: navInsets.left, paddingRight: navInsets.right }}>
            <HeaderPlate top={navInsets.safeTop} />
            <View pointerEvents="box-none" style={column}>
              {bar}
            </View>
          </View>
        ) : null}
        </View>
        {side ? (
          side.empty ? (
            <View testID={side.testID} style={{ width: layout.sidePanel }} />
          ) : (
          <View testID={side.testID} style={{ width: layout.sidePanel, borderLeftWidth: component.hairline, borderLeftColor: c.bd }}>
            <ScrollView contentContainerStyle={{ paddingTop: top, paddingHorizontal: space[4], paddingBottom: navInsets.bottom + space[4], gap: space[3] }}>{side.node}</ScrollView>
          </View>
          )
        ) : null}
        {aside}
        </View>
        {/* the status bar backdrop: the same glass as the bars (--ov + blur), only while something is under the clock */}
        {scroll && under && !pinned && navInsets.safeTop > 0 ? (
          // the hairline makes the cut-off card go under the glass, not end at a line; it fades in (none with reduced motion)
          <Animated.View
            testID="status-backdrop"
            pointerEvents="none"
            entering={reduce ? undefined : FadeIn.duration(motion.durFast)}
            exiting={reduce ? undefined : FadeOut.duration(motion.durFast)}
            style={{ position: "absolute", top: 0, left: 0, right: 0, height: navInsets.safeTop, backgroundColor: c.ov, overflow: "hidden", borderBottomWidth: component.hairline, borderBottomColor: c.bd }}
          >
            <BlurView intensity={c.blur * 3} tint={c.blurTint} style={StyleSheet.absoluteFill} />
          </Animated.View>
        ) : null}
        {footerOn && !kb ? (
          <View
            onLayout={(e) => setFootH(e.nativeEvent.layout.height)}
            style={{ position: "absolute", left: 0, right: 0, bottom: 0, zIndex: z.nav, paddingLeft: footerFlush ? 0 : navInsets.left, paddingRight: footerFlush ? 0 : navInsets.right }}
          >
            {footer}
            {/* under the home indicator the bar goes on in one fill (the glass has its own, the corners above stay round) */}
            {/* an editor's low part is the floating card «Итого» (DS: 64, 16 from the edges, 8 over the home zone) — under it the
                screen's own ground, no band; other bars go on in one fill under the home indicator */}
            {safe.bottom > 0 && !footerFlush ? <View style={{ height: safe.bottom, backgroundColor: kind === "editor" ? undefined : c.ov }} /> : null}
          </View>
        ) : null}
      </View>
    </BackSwipe>
    </HeaderParent>
    </HeaderScroll>
  );
}
