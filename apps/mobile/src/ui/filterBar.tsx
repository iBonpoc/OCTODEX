import { useEffect, useRef, useState, type ElementRef, type ReactNode } from "react";
import { Platform, ScrollView, TextInput, View } from "react-native";
import Animated, { Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { component, font, motion, radius, size, space } from "@octo/design-tokens";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { useI18n } from "@/i18n";
import { Icon, Press, T } from "./primitives";
import { Sheet } from "./overlays";
import { Button, TextField } from "./controls";
import { ButtonPair } from "./pairs";
import { CountCircle } from "./countCircle";
import { useScrollFade } from "./scrollFade";
import { activeFilterCount, chosenFilters, chosenLabel, filterLabel, SEARCH_FROM, searchAfter, sheetOptions, searchState, laneFilters, type FilterGroup, type FilterItem, type SearchState } from "./filterBarRules";
import { fillStyle } from "./fill";
import { SelectedCheck } from "./selectedCheck";
import type { IconAction } from "./templates/types";

export type { FilterGroup, FilterOption } from "./filterBarRules";

/**
 * FilterBar «значки в шапке» (#2350, founder 21.11: no row of circles of its own over a calendar / a list on a phone; #5562:
 * every list, phone and tablet — 1280 keeps FilterBar's own row, so there `icons` is empty and `state` is none): the search
 * and «Фильтры» are icons of the screen's header (`icons` — give them to the template's `headerIcons`; «Фильтры» carries the number
 * of what is on as its badge), and `<FilterBar header={state} …>` draws only what they open — the search field (open while it is
 * tapped open or holds text, focused), the lane if any, the chosen chips «Мастер: Ivan ✕ · Сбросить» and the same sheet.
 * testIDs: `<testID>-search`, `<testID>-filters` (the icons).
 */
export type FilterHeaderState = { search: boolean; held?: boolean; setSearch: (o: boolean) => void; sheet: boolean; setSheet: (o: boolean) => void };

export function useFilterHeader({ search, groups = [], searchA11y, testID }: {
  search?: { value: string };
  groups?: FilterGroup[];
  /** the search icon's words («Искать в плане») */
  searchA11y?: string;
  testID: string;
}): { icons: IconAction[]; state: FilterHeaderState | undefined } {
  const { t } = useI18n();
  const desktop = useDevice().device === "desktop";
  const [open, setOpen] = useState(false);
  // #5172: a search the list came back with keeps its field while it is erased — without the keyboard jumping up on entry
  const [held, setHeld] = useState(() => !!search?.value);
  const [sheet, setSheet] = useState(false);
  const shown = groups.filter((g) => g.options.length > 0);
  const active = activeFilterCount(shown);
  const icons: IconAction[] = [
    ...(search
      ? [{ icon: "search" as const, a11y: searchA11y ?? t("card.filter.search"), onPress: () => { setHeld(false); setOpen(!(open || held) || search.value !== ""); }, testID: `${testID}-search` }]
      : []),
    ...(shown.length
      ? [{ icon: "sliders" as const, a11y: t("fix.filters.a11y", { n: active }), onPress: () => setSheet(true), testID: `${testID}-filters`, badge: active ? { n: active, tone: "info" as const } : undefined }]
      : []),
  ];
  return desktop ? { icons: [], state: undefined } : { icons, state: { search: open, held, setSearch: setOpen, sheet, setSheet } };
}

/**
 * Filters over a list (docs/specs/31-list-filters.md, variant Б — founder 07.11: «очень много кнопок сверху»).
 * - phone / tablet: row 1 — the search and the «Фильтр» button (a number when something is on); row 2 — one lane of
 *   statuses with counts, never wrapped, scrolls sideways; empty ones hidden (visibleFilters);
 * - desktop 1280: one row — the search (panel-w), the lane, a button per group («Метки ▾»);
 * - under it, only when something is on in the sheet: «VIP ✕ · HOA ✕ · Сбросить».
 * The sheet holds the groups as rows (rule 12). No status colour on the chips: chosen = ink frame on surf2 (rule 2).
 */
export function FilterBar<K extends string>({
  search,
  items,
  value,
  onChange,
  groups = [],
  onReset,
  header,
}: {
  /** row 1: the search field of the list */
  search?: { value: string; onChange: (s: string) => void; placeholder: string };
  /** the lane: the first is the list's broad default, then the statuses in the order of the work; empty — no lane
   *  (a list whose main switch is elsewhere, e.g. the periods of «Оплаты») */
  items: FilterItem<K>[];
  value: K;
  onChange: (k: K) => void;
  /** the «Фильтр» sheet: sources, people, tags… (only the groups that have options) */
  groups?: FilterGroup[];
  /** «Сбросить»: everything in the sheet off */
  onReset?: () => void;
  /** «значки в шапке»: the search and «Фильтры» are the header's icons (useFilterHeader); the bar draws only what they open */
  header?: FilterHeaderState;
}) {
  const { c } = useTheme();
  const { t } = useI18n();
  const { device } = useDevice();
  const desktop = device === "desktop";
  // which sheet is open: all groups (phone, tablet) or one group (a desktop button)
  const [own, setOwn] = useState<string | null>(null);
  const open = header ? (header.sheet ? "*" : null) : own;
  const setOpen = (k: string | null) => (header ? header.setSheet(k !== null) : setOwn(k));
  // the search inside the sheet (a long «Мастер»), forgotten when the sheet closes
  const [sheetQ, setSheetQ] = useState("");
  const closeSheet = () => { setOpen(null); setSheetQ(""); };
  const scroller = useRef<ElementRef<typeof ScrollView>>(null);
  // #5644: a lane wider than its place fades at the edge, as the view tabs
  const fade = useScrollFade(scroller, c.bg, 0, true);
  const shown = groups.filter((g) => g.options.length > 0);
  const active = activeFilterCount(shown);
  const chosen = chosenFilters(shown);
  const chips = laneFilters(items, value);
  const hasLane = chips.length > 0;

  // web: a vertical mouse wheel scrolls the lane sideways (a horizontal row does not take it by default)
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const node = (scroller.current as unknown as { getScrollableNode?: () => HTMLElement } | null)?.getScrollableNode?.();
    if (!node) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || node.scrollWidth <= node.clientWidth) return;
      node.scrollLeft += e.deltaY;
      e.preventDefault();
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [hasLane]);

  const h = desktop ? component.button.sm : component.button.md;
  const pill = (key: string, label: string, sel: boolean, onPress: () => void, a11y: { role: "radio" | "button"; label: string }, icon?: ReactNode, testID?: string, count?: number) => (
    <Press
      key={key}
      onPress={onPress}
      visibleHeight={h}
      accessibilityRole={a11y.role}
      accessibilityState={a11y.role === "radio" ? { selected: sel, checked: sel } : undefined}
      {...(a11y.role === "radio" ? ({ "aria-checked": sel } as object) : {})}
      accessibilityLabel={a11y.label}
      testID={testID}
      style={{
        minHeight: h,
        paddingHorizontal: space[3],
        borderRadius: radius.filter,
        flexDirection: "row",
        alignItems: "center",
        gap: space[1],
        // chosen: «Заливка» (DS «Выделение выбранного»); yellow is the main action's alone (rule 2)
        ...(sel ? fillStyle(c) : { backgroundColor: "transparent" }),
        ...(sel ? null : { borderWidth: component.hairline, borderColor: c.bd }),
      }}
    >
      {icon}
      <T v="button" w={sel ? "semibold" : undefined} style={{ color: sel ? c.ink : c.mut }}>
        {label}
      </T>
      <CountCircle n={count} />
    </Press>
  );

  const lane = (
    <View style={desktop ? { position: "relative", flexShrink: 1 } : { position: "relative" }}>
    <ScrollView
      onLayout={fade.onLayout}
      onContentSizeChange={fade.onContentSizeChange}
      onScroll={fade.onScroll}
      scrollEventThrottle={16}
      ref={scroller}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: space[1], paddingVertical: space[1] }}
      accessibilityRole="radiogroup"
      testID="filter-lane"
    >
      {/* each chip by its key (tests find a filter by it, not by its words — CHECKS §9 п.2) */}
      {chips.map((it) => pill(it.key, it.label, it.key === value, () => onChange(it.key), { role: "radio", label: filterLabel(it) }, undefined, `filter-lane-${it.key}`, it.count))}
    </ScrollView>
    {fade.overlay}
    </View>
  );

  // phone / tablet: one square button next to the search, always visible (spec 31 §6 п.3)
  const sliders = <Icon name="sliders" s={size.iconSm} color={c.ink} />;
  // alone in its row (no search, no lane — «Оплаты»): the button says what it is, on the left
  const alone = !search && !hasLane;
  const filterButton = shown.length ? (
    <Press
      onPress={() => setOpen("*")}
      visibleHeight={component.button.phone}
      accessibilityRole="button"
      accessibilityLabel={t("fix.filters.a11y", { n: active })}
      testID="filter-button"
      style={{
        minHeight: component.button.phone,
        minWidth: component.button.phone,
        paddingHorizontal: alone ? space[3] : active ? space[2] : 0,
        borderRadius: radius.filter,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: space[1],
        ...(active ? fillStyle(c) : { backgroundColor: "transparent" }),
        ...(active ? null : { borderWidth: component.hairline, borderColor: c.bd }),
      }}
    >
      {sliders}
      {alone ? (
        <T v="button" w={active ? "bold" : undefined} style={{ color: c.ink }}>
          {active ? `${t("fix.filters.button")} ${active}` : t("fix.filters.button")}
        </T>
      ) : active ? (
        <T v="button" w="bold" tabular style={{ color: c.ink }}>
          {String(active)}
        </T>
      ) : null}
    </Press>
  ) : null;

  const sheetGroups = open === "*" ? shown : shown.filter((g) => g.key === open);
  // the search is an icon (founder 07.11): a tap opens the field in the same row with focus; a blur or ✕ folds it back.
  // Phone: the open field takes row 1 next to «Фильтр» and the lane drops to row 2 for that time (~100 pt would be left
  // for the lane otherwise). Tablet and desktop: the field (panel-w) stays in the row with the lane.
  const inline = device !== "phone";
  const [searchOpen, setSearchOpen] = useState(false);
  const [rowW, setRowW] = useState(0);
  const st = searchState(searchOpen, search?.value ?? "");
  const fieldW = inline ? component.panelW : Math.max(0, rowW - (filterButton ? component.button.phone + space[2] : 0));
  const searchEl = search ? (
    <SearchToggle
      state={st}
      value={search.value}
      placeholder={search.placeholder}
      width={fieldW}
      onChange={search.onChange}
      onEvent={(ev) => {
        const next = searchAfter(ev, search.value);
        setSearchOpen(next.open);
        if (next.q !== search.value) search.onChange(next.q);
      }}
    />
  ) : null;
  const rowOne = !inline && st === "open";

  // «значки в шапке»: the field the header's magnifier opened (focused), the lane alone in its row
  const headerRow = header ? (
    <>
      {search && (header.search || header.held || search.value !== "") ? (
        <TextField testID="filter-search-field" type="search" icon="search" value={search.value} onChangeText={search.onChange} placeholder={search.placeholder} label={search.placeholder} autoFocus={header.search} />
      ) : null}
      {hasLane ? lane : null}
    </>
  ) : null;

  const sheetEl = (
    <Sheet
      visible={open !== null}
      onClose={closeSheet}
      title={open === "*" ? t("fix.filters.title") : (sheetGroups[0]?.title ?? t("fix.filters.title"))}
      // #5562 (DS Б1): the window's pair pinned at its foot — «Сбросить» left of «Готово», 44; nothing chosen — «Готово» across
      footer={
        <ButtonPair
          fill
          main={{ testID: "filter-done", label: t("fix.filters.done"), variant: "secondary", size: "bar", onPress: closeSheet }}
          second={active > 0 && onReset ? { testID: "filter-reset", label: t("fix.filters.reset"), size: "bar", onPress: onReset } : null}
        />
      }
    >
      {sheetGroups.map((g) => (
        <View key={g.key} style={{ gap: space[1] }}>
          {open === "*" ? (
            <T v="caption" w="semibold" tone="mut">
              {g.title}
            </T>
          ) : null}
          {g.searchable && g.options.length > SEARCH_FROM ? (
            <View testID={`filter-find-${g.key}`}>
              <TextField type="search" value={sheetQ} onChangeText={setSheetQ} placeholder={t("card.filter.findPerson")} icon="search" />
            </View>
          ) : null}
          {sheetOptions(g, sheetQ).map((o) => (
            <FilterRow key={o.key} label={o.label} count={o.count} on={o.on} single={g.single} onToggle={() => g.onToggle(o.key)} />
          ))}
        </View>
      ))}
    </Sheet>
  );
  // «значки в шапке» with nothing open and nothing on: no row at all (the sheet is a layer, it takes no place)
  if (header && !(search && (header.search || header.held || search.value !== "")) && !hasLane && !chosen.length) return sheetEl;
  // nothing to draw at all (a lane of one button, no search, no «Фильтры»): no empty block taking a gap
  if (!header && !search && !hasLane && !shown.length) return null;

  return (
    <View style={{ gap: space[2] }} testID="filter-bar">
      {header ? headerRow : desktop ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
          {searchEl}
          <View style={{ flex: 1, minWidth: 0 }}>{hasLane ? lane : null}</View>
          {shown.map((g) => {
            const n = g.options.filter((o) => o.on).length;
            return pill(`g:${g.key}`, n ? `${g.title} ${n}` : g.title, n > 0, () => setOpen(g.key), { role: "button", label: t("fix.filters.a11y", { n }) }, <Icon name="chevronDown" s={size.iconXs} color={c.ink} />, `filter-group-${g.key}`);
          })}
        </View>
      ) : (
        <>
          {/* one row: the magnifier, the lane, «Фильтр»; on a phone the open field sends the lane to row 2.
              Alone in its row (no search, no lane) the «Фильтры» button says what it is, on the left */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: space[2] }} onLayout={(e) => setRowW(e.nativeEvent.layout.width)}>
            {searchEl}
            {rowOne || alone ? null : <View style={{ flex: 1, minWidth: 0 }}>{hasLane ? lane : null}</View>}
            {filterButton}
          </View>
          {rowOne && hasLane ? lane : null}
        </>
      )}
      {chosen.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space[2] }} testID="filter-chosen">
          {chosen.map(({ group, option }) => (
            <Press
              testID={group.single ? `filter-chosen-${group.key}` : undefined}
              key={`${group.key}:${option.key}`}
              onPress={() => group.onToggle(option.key)}
              visibleHeight={component.button.sm}
              accessibilityRole="button"
              accessibilityLabel={t("card.filter.remove", { v: chosenLabel(group, option) })}
              style={{ minHeight: component.button.sm, paddingLeft: space[3], paddingRight: space[2], borderRadius: radius.filter, flexDirection: "row", alignItems: "center", gap: space[1], backgroundColor: c.surf2, borderWidth: component.hairline, borderColor: c.bd }}
            >
              <T v="button" w="semibold" style={{ color: c.ink }}>
                {chosenLabel(group, option)}
              </T>
              <Icon name="close" s={size.iconXs} color={c.mut} />
            </Press>
          ))}
          {onReset ? <Button label={t("fix.filters.reset")} variant="ghost" size="sm" onPress={onReset} /> : null}
        </View>
      ) : null}
      {sheetEl}
    </View>
  );
}

/**
 * A row in the «Фильтр» sheet: a tag / a source / a person to show; several can be on (rule 12 — choice menus are rows). The chosen
 * one has the app's one look of «выбранное» (#5562): the frame (fill.ts) and «✓» (selectedCheck.tsx).
 */
export function FilterRow({ label, count, on, single, onToggle }: { label: string; count?: number; on: boolean; single?: boolean; onToggle: () => void }) {
  const { c } = useTheme();
  const empty = count === 0;
  return (
    <Press
      onPress={onToggle}
      // one at a time («Мастер» of the Plan) — a radio; several — a checkbox
      accessibilityRole={single ? "radio" : "checkbox"}
      accessibilityState={{ checked: on }}
      {...({ "aria-checked": on } as object)}
      accessibilityLabel={count === undefined ? label : `${label} · ${count}`}
    >
      {/* the look in a box inside the touch zone, as a tab of ViewTabs; the room of «✓» in the corner is kept on every row:
          nothing moves when one is chosen */}
      <View
        style={{
          minHeight: component.rowOption,
          flexDirection: "row",
          alignItems: "center",
          gap: space[3],
          paddingLeft: space[3],
          paddingRight: space[6],
          borderRadius: radius.filter,
          ...(on ? fillStyle(c) : { borderWidth: component.hairline, borderColor: c.bd }),
        }}
      >
        <T v="body" tone={empty && !on ? "mut" : undefined} style={{ flex: 1 }}>
          {label}
        </T>
        {count !== undefined ? (
          <T v="body" tone="mut" tabular>
            {String(count)}
          </T>
        ) : null}
        {on ? <SelectedCheck /> : null}
      </View>
    </Press>
  );
}

/**
 * The search of a list as an icon (founder 07.11, spec 31 §6 п.2а). closed — a magnifier button; closedActive — the same,
 * framed in ink (a search is on, the list stays searched); open — the field grows to `width` (motion.durBase, easeOut;
 * at once with «Уменьшить движение»), takes the focus, ✕ inside empties and folds it.
 */
function SearchToggle({ state, value, placeholder, width, onChange, onEvent }: {
  state: SearchState;
  value: string;
  placeholder: string;
  width: number;
  onChange: (s: string) => void;
  onEvent: (ev: "tap" | "blur" | "clear") => void;
}) {
  const { c } = useTheme();
  const { t } = useI18n();
  const { wide } = useDevice();
  const reduce = useReducedMotion();
  const h = wide ? component.button.md : component.button.phone;
  const fieldH = wide ? component.field.h : component.field.phone;
  const open = state === "open";
  const grow = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    grow.value = withTiming(open ? 1 : 0, { duration: reduce ? 0 : motion.durBase, easing: Easing.bezier(...motion.easeOut) });
  }, [open, reduce, grow]);
  const target = Math.max(width, h);
  // a blur folds the field a moment later: a press on ✕ blurs the field first (web), and must still reach ✕
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (blurTimer.current) clearTimeout(blurTimer.current); }, []);
  const style = useAnimatedStyle(() => ({ width: interpolate(grow.value, [0, 1], [h, target]) }));
  if (!open)
    return (
      <Press
        onPress={() => onEvent("tap")}
        visibleHeight={h}
        accessibilityRole="button"
        accessibilityLabel={state === "closedActive" ? t("card.filter.searchWith", { q: value.trim() }) : t("card.filter.search")}
        testID="filter-search-toggle"
        style={{
          width: h,
          minHeight: h,
          borderRadius: radius.field,
          alignItems: "center",
          justifyContent: "center",
          // on: «Заливка», like a chosen filter — not a colour (rule 2)
          ...(state === "closedActive" ? fillStyle(c) : { backgroundColor: "transparent" }),
          ...(state === "closedActive" ? null : { borderWidth: component.hairline, borderColor: c.bd }),
        }}
      >
        <Icon name="search" s={size.iconSm} color={c.ink} />
      </Press>
    );
  return (
    <Animated.View style={[{ height: fieldH, borderRadius: radius.field, borderWidth: component.hairline, borderColor: c.ink, backgroundColor: c.in, flexDirection: "row", alignItems: "center", paddingLeft: space[3], gap: space[2], overflow: "hidden" }, style]} testID="filter-search-open">
      <Icon name="search" s={size.iconSm} color={c.mut} />
      <TextInput
        testID="filter-search-field"
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={c.ph}
        autoFocus
        onBlur={() => {
          blurTimer.current = setTimeout(() => onEvent("blur"), motion.durFast);
        }}
        inputMode="search"
        returnKeyType="search"
        autoCorrect={false}
        accessibilityLabel={placeholder}
        style={{ flex: 1, minWidth: 0, height: fieldH, color: c.ink, fontFamily: font.families.regular, fontSize: font.size.input, outlineStyle: "none" } as object}
      />
      <Press
        onPress={() => {
          if (blurTimer.current) clearTimeout(blurTimer.current);
          onEvent("clear");
        }}
        visibleHeight={h}
        accessibilityRole="button"
        accessibilityLabel={t("card.filter.clearSearch")}
        testID="filter-search-clear"
        style={{ width: h, height: h, alignItems: "center", justifyContent: "center" }}
      >
        <Icon name="close" s={size.iconSm} color={c.mut} />
      </Press>
    </Animated.View>
  );
}
