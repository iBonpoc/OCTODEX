import { useEffect, useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import { GestureDetector, GestureStateManager, State, usePanGesture } from "react-native-gesture-handler";
import Animated, { Easing, runOnJS, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { component, motion, size, space, type StatusName } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { useI18n } from "@/i18n";
import { claimTouch, webTouch } from "./dragTouch";
import { NestRadius } from "./nestedRadius";
import { NEST_OUTERS } from "./nestedRadiusPairs";
import { Avatar, IconButton, StatusChip } from "./controls";
import { MetaLine } from "./metaLine";
import { StatusMenu, type StatusMenuItem } from "./statusMenu";
import { ButtonPair } from "./pairs";
import { Press, T, type IconKey } from "./primitives";
import { IconRow, type IconRowItem } from "./iconRow";
import { HeadStatus, HeaderFade, useHeaderParent } from "./templates/screenHeader";
import { compactProgress, expandEndsOpen, expandShown, expandSwipeStart, followFrom, isCompact, panelMotion, type ExpandRule } from "./objectHeaderMath";

/** a tag of the meta line («VIP», «Regular»): drawn as `MetaTag`, the ones that do not fit go into «+N» (MetaLine) */
export type MetaPart = { id: string; label: string };

export interface ObjectHeaderLabels {
  /** «Раскрыть» — the «⌄» button and the compact bar's «⌄» */
  expand: string;
  /** «Свернуть» — the «⌄» when open and the panel's bottom button */
  collapse: string;
  /** «ещё 2» — what MetaLine's «+N» reads */
  more: (n: number) => string;
}

export interface ObjectHeaderProps {
  /** the name — once on the screen (П7) */
  title: string;
  /** #3850 (DS §12.13 «Строка вида»): what this record is and its number, over the name — `recordLine(t("rec.kind.job"), j.number)` */
  record?: string;
  /** #5105: whose the record is («Sarah Mitchell») — after the number only when the row's «‹» does not say it already */
  recordOwner?: string;
  /** #5105 (the visit): the `record` words lead to the parent record (the job) */
  recordPress?: { onPress: () => void; label: string; testID?: string };
  /** the tags after the status: «VIP · Regular» */
  meta?: MetaPart[];
  /** the contacts panel over the page when «⌄» is pressed in the folded row (DS «⌄ в свёрнутой»: 4 rows 48); `details` by default */
  contacts?: ReactNode;
  /** the sum at the end of the meta line («$1,840») */
  amount?: string;
  /** StatusPill; `menu` — the transitions of the office at the badge (`StatusMenu`, DS А10); `onPress` — the old StatusPicker */
  status?: { name: StatusName; label: string; /** grey «draft» — the dashed ring */ draft?: boolean; onPress?: () => void; menu?: { title: string; items: StatusMenuItem[] }; /** the icon of the status line instead of the status's own (DS «◷ Активный») */ icon?: IconKey };
  /** the address line 13 — opens the route in the platform's maps (#2353), with the «Маршрут» icon beside it (#5562); hidden
   *  while the panel is open */
  address?: { text: string; onPress: () => void };
  /** proto #5151: the name belongs to another card — «›» after it opens that card */
  titleOpen?: { label: string; onPress: () => void; testID?: string };
  /** the parent object («Клиент») */
  link?: { label: string; onPress: () => void };
  /** initials (36, `avatar.md`) */
  avatar?: string;
  /** QuickActions `inline` at the end of the address line: «Позвонить», «SMS» (≤ 2) */
  actions?: IconRowItem[];
  /** the screen's own row of actions has «Маршрут» already: none beside the address */
  routeInRow?: boolean;
  /** the panel under the header: «Контакты · N», «Адреса · N», «Сведения» (Collapsible / ListRow of the screen) */
  details?: ReactNode;
  /** #5105 (the client): `details` open as a sheet over the page — the screen under it does not move, «⌄» stays «⌄». `open` /
   *  `onToggle` are the sheet's; `onExited` — it has left the screen (a form opens in its place, one sheet at a time) */
  detailsSheet?: { title: string; onExited?: () => void };
  /** #4822 п.Б (the estimate): the panel opens from the screen's row of actions («Связано») — no «⌄» beside the big title */
  toggleInRow?: boolean;
  /** controlled: open + onToggle; else the header keeps its own state */
  open?: boolean;
  defaultOpen?: boolean;
  onToggle?: (open: boolean) => void;
  labels: ObjectHeaderLabels;
  /**
   * The one header draws the name (templates/screenHeader.tsx, v2 «Объект»: «Имя | две строки», the «⌄» after it): here only what
   * stands under it — the parent link and the address line (they fade 0–48 as the page goes up) and the panel. ObjectScreen sets it.
   */
  inHead?: boolean;
  testID: string;
}

/**
 * The object's lines for the one header's big block (DS «Объект»): right of the rule — what it is, the tags and the sum 15/600
 * («Клиент · VIP»), under them the status 13/500 «◷ Активный» — its icon and word, no plate (the office's StatusPicker on a tap). testIDs `<testID>-status`, `<testID>-meta`.
 */
export function objectHeadSub(p: ObjectHeaderProps): { line1?: string; line2?: ReactNode } {
  const id = (part: string) => `${p.testID}-${part}`;
  const line1 = [...(p.meta ?? []).map((m) => m.label), p.amount].filter(Boolean).join(" · ") || undefined;
  // DS: «◷ Активный» 13/500 — the status's icon and word, no plate
  const s = p.status;
  const badge = (b?: { open?: () => void; expanded: boolean; a11y: string }) =>
    s ? <HeadStatus testID={id("status")} status={s.name} draft={s.draft} icon={s.icon} label={s.label} onPress={b ? b.open : s.onPress} a11y={b?.open ? b.a11y : undefined} expanded={b?.open ? b.expanded : undefined} /> : null;
  const line2 = s?.menu ? <StatusMenu testID={id("status")} status={s.name} draft={s.draft} label={s.label} title={s.menu.title} items={s.menu.items} trigger={badge} /> : s ? badge() : undefined;
  return { line1, line2 };
}

const releaseRule: ExpandRule = {
  settle: component.sheetDismissRatio,
  project: component.sheetProjectMs,
  slow: component.sheetSlowVelocity,
  flick: component.sheetFlickVelocity,
};

/**
 * The object's header (BUILD-SPEC §1 ObjectHeader, client-card.html): who it is and what is with it now.
 * Shut (by default, ≤ `objectHeader.maxH` 104 without the status bar): initials 36 · the name 22 semibold, under it MetaLine
 * «StatusPill · tags · sum», on the right «⌄» (zone 44); the address line 13 `accText` «›» with QuickActions `inline` on the right.
 * Open (by «⌄» or a swipe down on the header): the panel `surf` slides out from under it with a fade (`durBase`, `easeOut`; only
 * transform and opacity — the content below takes the panel's place at once, no height is animated; Reduce Motion — the fade only)
 * with `details` and, at its bottom, «✎ Изменить» · «⌃ Свернуть»; the address line is hidden then. A swipe up on the header shuts it.
 * The swipe follows the finger and lets go by the sheet's rule (`objectHeaderMath.ts`, rule 27а). The compact bar «‹ Имя ⌄ ⋯» that
 * comes in on scroll is `ObjectHeaderBar` (the screen puts it in its header row). The nav row «‹ ＋ ⋯» is the Screen's.
 * testIDs: `<testID>`, `-toggle`, `-status`, `-address`, `-link`, `-panel`, `-edit`, `-collapse`, `-meta`.
 */
export function ObjectHeader(p: ObjectHeaderProps) {
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const [own, setOwn] = useState(!!p.defaultOpen);
  const open = p.open ?? own;
  const openRef = useRef(open);
  openRef.current = open;
  const setOpen = (next: boolean) => {
    if (next === openRef.current) return;
    if (p.open === undefined) setOwn(next);
    p.onToggle?.(next);
  };
  const id = (part: string) => `${p.testID}-${part}`;
  const { t } = useI18n();
  // #5562: the address reads as words, «Маршрут» is its own button — the same icon as in the lists' rows; never twice
  const address = p.address;
  const route: IconRowItem[] =
    address && !p.routeInRow && !p.actions?.some((a) => a.icon === "route") ? [{ icon: "route", a11y: `${t("client.route")}: ${address.text}`, onPress: address.onPress, testID: id("route") }] : [];
  const actions = [...route, ...(p.actions ?? [])];
  // the row's «← Sarah Mitchell» already says the parent: its link here would say it a second time (П7, audit 12 «Работа»)
  const parent = useHeaderParent();
  const link = p.link && !(p.inHead && parent && p.link.label.trim() === parent.trim()) ? p.link : undefined;

  // the panel: its natural height is measured where it lies (absolutely, under a clip of 0, while shut); `shown` is how far it is
  // out. Only transform and opacity move (LAYOUT-RULES §8 п.5): open, it stands in the flow at its full height and slides out from
  // under the header with a fade (`panelMotion`); the content below takes its place at once — no height is animated.
  const [panelH, setPanelH] = useState(0);
  const [inFlow, setInFlow] = useState(open);
  const shown = useSharedValue(0);
  const dragging = useRef(false);
  const ease = Easing.bezier(...motion.easeOut);
  const settle = (to: boolean) => {
    if (to) setInFlow(true);
    shown.value = withTiming(to ? panelH : 0, { duration: motion.durBase, easing: ease }, (done) => {
      if (done && !to) runOnJS(setInFlow)(false);
    });
  };
  useEffect(() => {
    if (dragging.current) return;
    settle(open);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, panelH]);
  const look = useAnimatedStyle(() => {
    const m = panelMotion(shown.value, panelH, reduce);
    return { opacity: m.opacity, transform: [{ translateY: m.translateY }] };
  }, [panelH, reduce]);

  // the swipe on the header: down opens, up shuts; the page's scroll keeps the other direction
  const touchAt = useRef<[number, number] | null>(null);
  const base = useRef(0);
  const pan = usePanGesture({
    runOnJS: true,
    manualActivation: true,
    // #5358: the web — a finger on the header still scrolls the page; only the pull-down of a shut header is the gesture's
    // @ts-expect-error RNGH takes it (`allowedNativeProps`), its config type does not say so
    touchAction: webTouch("pan-y"),
    onTouchesDown: (e) => {
      claimTouch((dx, dy) => !openRef.current && dy > 0 && dy > Math.abs(dx));
      const t0 = e.allTouches[0];
      touchAt.current = t0 ? [t0.absoluteX, t0.absoluteY] : null;
    },
    onTouchesMove: (e) => {
      const t0 = e.allTouches[0];
      if (!t0 || !touchAt.current || e.state === State.ACTIVE) return;
      const go = expandSwipeStart(t0.absoluteX - touchAt.current[0], t0.absoluteY - touchAt.current[1], component.sheetBodySlop, openRef.current);
      if (go === "activate") GestureStateManager.activate(e.handlerTag);
      else if (go === "fail") GestureStateManager.fail(e.handlerTag);
    },
    onActivate: (e) => {
      dragging.current = true;
      base.current = e.translationY;
      setInFlow(true);
    },
    onUpdate: (e) => {
      shown.value = expandShown(openRef.current, followFrom(base.current, e.translationY), panelH);
    },
    onDeactivate: (e) => {
      const travel = followFrom(base.current, e.translationY);
      // Gesture Handler counts pt per second, the rule pt per ms
      const next = expandEndsOpen(openRef.current, travel, e.velocityY / 1000, panelH, releaseRule);
      dragging.current = false;
      settle(next);
      setOpen(next);
    },
  });

  const statusChip = p.status ? (
    p.status.onPress ? (
      <Press key="status" testID={id("status")} onPress={p.status.onPress} visibleHeight={component.chip.h} accessibilityRole="button" accessibilityLabel={p.status.label}>
        <StatusChip status={p.status.name} label={p.status.label} />
      </Press>
    ) : (
      <View key="status" testID={id("status")}>
        <StatusChip status={p.status.name} label={p.status.label} />
      </View>
    )
  ) : null;
  const fixed = [
    statusChip,
    p.amount ? (
      <T key="amount" v="caption" tone="mut" tabular numberOfLines={1}>
        {p.amount}
      </T>
    ) : null,
  ].filter(Boolean) as ReactNode[];
  const meta = p.meta ?? [];

  return (
    <GestureDetector gesture={pan}>
      {/* in the one header nothing of it shows while shut and without a link / address: no gap of its own then */}
      <View testID={p.testID} style={{ gap: p.inHead && (!open || p.detailsSheet) && !link && !p.address && !p.actions?.length ? 0 : space[2] }}>
        {p.inHead ? null : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
          {p.avatar ? <Avatar initials={p.avatar} s={component.avatar.md} /> : null}
          <View style={{ flex: 1, minWidth: 0, gap: space[1] }}>
            <T v="title" numberOfLines={1}>
              {p.title}
            </T>
            {fixed.length || meta.length ? (
              <MetaLine testID={id("meta")} fixed={fixed} tags={meta} tagsLabel={meta.map((x) => x.label).join(", ")} moreLabel={p.labels.more} />
            ) : null}
          </View>
          <IconButton bare testID={id("toggle")} icon={open ? "chevronUp" : "chevronDown"} label={open ? p.labels.collapse : p.labels.expand} onPress={() => setOpen(!open)} />
        </View>
        )}
        <HeaderFade>
        {link ? (
          <Press testID={id("link")} onPress={link.onPress} accessibilityRole="link" accessibilityLabel={link.label} style={{ alignSelf: "flex-start", minHeight: size.hitMin, justifyContent: "center" }}>
            {/* DS §12.13 «Шапка» (#2841, #5562): a link is the text tone, semibold, no «›» — yellow is the main action only (rule 2) */}
            <T v="caption" w="semibold" numberOfLines={1}>
              {link.label}
            </T>
          </Press>
        ) : null}
        {!open && (p.address || p.actions?.length) ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: space[3], minHeight: size.hitMin }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              {p.address ? (
                <Press testID={id("address")} onPress={p.address.onPress} accessibilityRole="link" accessibilityLabel={p.address.text} style={{ minHeight: size.hitMin, justifyContent: "center" }}>
                  <T v="caption" numberOfLines={1}>
                    {p.address.text}
                  </T>
                </Press>
              ) : null}
            </View>
            {actions.length ? <IconRow variant="inline" actions={actions} testID={id("actions")} /> : null}
          </View>
        ) : null}
        </HeaderFade>
        {p.detailsSheet ? null : (
        <View
          style={inFlow ? { overflow: "hidden" } : { height: 0, overflow: "hidden" }}
          accessibilityElementsHidden={!open}
          importantForAccessibility={open ? "auto" : "no-hide-descendants"}
        >
          <Animated.View
            testID={id("panel")}
            onLayout={(e) => setPanelH(Math.ceil(e.nativeEvent.layout.height))}
            pointerEvents={open ? "auto" : "none"}
            style={[inFlow ? null : { position: "absolute", top: 0, left: 0, right: 0 }, look]}
          >
            <View style={{ backgroundColor: c.surf, borderRadius: NEST_OUTERS.card.r, padding: NEST_OUTERS.card.pad, gap: space[3] }}>
              {/* DS §6.1а (#4045 п.9): the panel is an outer (a card on the ground) — its fields and cells round by it, 22 − 16 = 6 */}
              <NestRadius r={NEST_OUTERS.card.r} pad={NEST_OUTERS.card.pad}>
              {p.details}
              {/* #4102 п.3 (design- and crm-review 11.12): no «✎ Изменить» here — it is in every screen's «⋯»; «⌃» by the name folds.
                  Only the long contacts panel (a client: contacts, addresses, facts) keeps one «⌃ Свернуть» at its foot — the «⌃» by
                  the name has scrolled away by then and a swipe is never the only way (П8) */}
              {p.contacts ? (
                <ButtonPair main={{ testID: id("collapse"), label: p.labels.collapse, icon: "chevronUp", variant: "secondary", onPress: () => setOpen(false) }} />
              ) : null}
              </NestRadius>
            </View>
          </Animated.View>
        </View>
        )}
      </View>
    </GestureDetector>
  );
}

/**
 * The compact header on scroll (BUILD-SPEC §1 «сжатый», client-card.html (в)): one row 44 «‹ Имя ⌄ ⋯» — `back` «‹» on the left, the
 * name 17 semibold and «⌄» in the middle (the screen scrolls up and opens the header), `right` (the screen's «⋯») on the right.
 * With `scrollY` it comes in once the page is past `objectHeader.collapseAt` (`compactProgress`, over one bar's height — no jump) and
 * takes touches only when in; without it the bar is simply in (the screen shows it where the full header has gone — ObjectScreen
 * puts it over the stuck sections strip). The line `bd` under it only when in. testIDs: `<testID>`, `-expand`, `-back`.
 */
export function ObjectHeaderBar({ title, scrollY, onExpand, expandLabel, back, right, testID }: {
  title: string;
  /** the page's scroll: the bar fades in past `collapseAt`; none — always in */
  scrollY?: SharedValue<number>;
  onExpand: () => void;
  expandLabel: string;
  /** «‹» on the left (its label names where it goes: «Назад») */
  back?: { label: string; onPress: () => void };
  /** the screen's «⋯» (MoreButton) — the last on the right */
  right?: ReactNode;
  testID: string;
}) {
  const { c } = useTheme();
  const at = component.objectHeader.collapseAt;
  const [compact, setCompact] = useState(!scrollY);
  useAnimatedReaction(
    () => (scrollY ? isCompact(scrollY.value, at) : true),
    (now, before) => {
      if (now !== before) runOnJS(setCompact)(now);
    },
    [at, scrollY],
  );
  const fade = useAnimatedStyle(() => ({ opacity: scrollY ? compactProgress(scrollY.value, at, size.hitMin) : 1 }), [scrollY]);
  const side = back || right ? { width: size.hitMin, alignItems: "center" as const } : null;
  return (
    <Animated.View
      testID={testID}
      pointerEvents={compact ? "auto" : "none"}
      accessibilityElementsHidden={!compact}
      importantForAccessibility={compact ? "auto" : "no-hide-descendants"}
      style={[fade, { flexDirection: "row", alignItems: "center", minHeight: size.hitMin, gap: space[1], borderBottomWidth: compact ? component.hairline : 0, borderColor: c.bd }]}
    >
      {side ? <View style={side}>{back ? <IconButton bare testID={`${testID}-back`} icon="chevronLeft" label={back.label} onPress={back.onPress} /> : null}</View> : null}
      <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space[1] }}>
        <T v="heading" numberOfLines={1} style={{ flexShrink: 1 }}>
          {title}
        </T>
        <IconButton bare testID={`${testID}-expand`} icon="chevronDown" label={expandLabel} onPress={onExpand} />
      </View>
      {side ? <View style={side}>{right}</View> : null}
    </Animated.View>
  );
}
