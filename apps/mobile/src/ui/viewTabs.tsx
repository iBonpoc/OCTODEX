import { useEffect, useRef, useState } from "react";
import { Platform, ScrollView, View, type LayoutChangeEvent, type ScrollViewInstance } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useReducedMotion } from "react-native-reanimated";
import { component, layout, motion, radius, size, space, spaceHalf } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { fillStyle } from "./fill";
import { Icon, Press, T } from "./primitives";
import { fadedEdges, nudgeDistance, stepStates, tailRoom, wholeOffset } from "./viewTabsLogic";

/** the rows that have nudged already (one nudge per row and app run — «при первом открытии», DS §9 А1п) */
const nudged = new Set<string>();

/**
 * Вкладки вида, листаются (DS §9 А1п, #1343): a screen of an object with 5+ sections. Pills `tab.h` 30 in a zone of 44 (a real
 * box, not a hit slop), no track;
 * the selected one is «Заливка» (§9). All tabs are always there; a number in a pill is what waits for an action (none when
 * nothing waits). The row scrolls sideways: the selected pill comes to the middle, an edge with more tabs past it fades
 * (`tab.fadeW`), and on the first open the row nudges once to show it scrolls (none with reduced motion).
 * `bleed` — the screen's side padding: the row runs to the screen's edges, its pills start at the padding.
 */
export function ViewTabs<K extends string>(p: ViewTabsProps<K> | (ViewStepsProps<K> & { variant: "steps" })) {
  if (p.variant === "steps") return <ViewSteps items={p.items} value={p.value} label={p.label} testID={p.testID} />;
  return <Tabs {...p} />;
}

type ViewTabsProps<K extends string> = {
  /** `tabs` (default) — the sections of the object; `steps` — the passed / current / next steps (ViewSteps) */
  variant?: "tabs";
  items: { key: K; label: string; count?: number }[];
  value: K;
  onChange: (k: K) => void;
  label: string;
  testID?: string;
  bleed?: number;
  fade?: string;
  /** DS §12.12 «Клиент» (#2350, макет 3): `chips` — every pill a plate 32 on `surf`, the selected one light (`ink`) with `bg` words */
  /** `fit` (#5105, the card template) — plain, tighter sides and the pills share the row, so five sections are seen whole at 390;
   *  the height and the 44 zone are the same; longer words (es, big text) scroll with the fade as before */
  look?: "plain" | "chips" | "fit";
};

function Tabs<K extends string>({
  items,
  value,
  onChange,
  label,
  testID,
  bleed = space[4],
  fade,
  look = "plain",
}: {
  items: { key: K; label: string; count?: number }[];
  value: K;
  onChange: (k: K) => void;
  /** what the tabs are of — read with the group («Разделы клиента») */
  label: string;
  /** each tab gets `<testID>-<key>` (tests find a tab by it — CHECKS §9 п.2) */
  testID?: string;
  bleed?: number;
  /** the colour the edges fade into — what is behind the row (the page, or the bar once it sticks) */
  fade?: string;
  look?: "plain" | "chips" | "fit";
}) {
  const chips = look === "chips";
  const fit = look === "fit";
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const strip = useRef<ScrollViewInstance>(null);
  const [boxes, setBoxes] = useState<Record<string, { x: number; w: number }>>({});
  /** the tab under the mouse (web, iPad with a mouse): an unselected one shows a light `track` plate — a button, not words (DS А1п) */
  const [hover, setHover] = useState<string | null>(null);
  const [view, setView] = useState(0);
  const [content, setContent] = useState(0);
  const [offset, setOffset] = useState(0);
  const ready = Object.keys(boxes).length === items.length && view > 0;
  // #3060: room after the last tab, so the row can stop on a whole tab at its end too (no sliver «4» at the left edge)
  // `fit` with counts («Выезды 2», «Деньги 1»): five words still whole at 390 (#5105)
  const gapW = chips ? spaceHalf.tight : fit ? spaceHalf.hair : space[2];
  const tail = ready ? tailRoom(items.map((it) => boxes[it.key]).filter((x): x is { x: number; w: number } => !!x), view) : 0;

  // the selected pill to the middle (a remembered tab past the edge comes into view too)
  useEffect(() => {
    const b = boxes[value];
    if (!ready || !b) return;
    strip.current?.scrollTo({ x: wholeOffset(b, items.map((it) => boxes[it.key]).filter((x): x is { x: number; w: number } => !!x), view, content), animated: !reduce });
  }, [value, ready, boxes, view, content, reduce, items]);

  // the one nudge: out and back, only when the row is longer than the screen
  useEffect(() => {
    const key = testID ?? label;
    if (!ready || reduce || nudged.has(key)) return;
    const d = nudgeDistance(view, content);
    if (!d || value !== items[0]?.key) return;
    nudged.add(key);
    const out = setTimeout(() => strip.current?.scrollTo({ x: d, animated: true }), motion.durSlow * 2);
    const back = setTimeout(() => strip.current?.scrollTo({ x: 0, animated: true }), motion.durSlow * 2 + motion.durBase * 2);
    return () => {
      clearTimeout(out);
      clearTimeout(back);
    };
  }, [ready, reduce, view, content, value, items, testID, label]);

  const edges = fadedEdges(offset, view, content);
  // the web: the pills themselves fade (a mask) — right on any background, glass or not; a phone draws the fade over them
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const node = (strip.current as unknown as { getScrollableNode?: () => HTMLElement | null } | null)?.getScrollableNode?.();
    if (!node) return;
    const l = edges.left ? component.tab.fadeW : 0;
    const r = edges.right ? component.tab.fadeW : 0;
    const mask = l || r ? `linear-gradient(to right, transparent 0, #000 ${l}px, #000 calc(100% - ${r}px), transparent 100%)` : "none";
    node.style.maskImage = mask;
    node.style.setProperty("-webkit-mask-image", mask);
  }, [edges.left, edges.right]);
  const fadeTo = fade ?? c.bg;
  const fadeW = component.tab.fadeW;
  const edge = (side: "left" | "right") => (
    <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, [side]: 0, width: fadeW }}>
      <Svg width={fadeW} height="100%">
        <Defs>
          <LinearGradient id={`vt-${side}`} x1={side === "left" ? "0" : "1"} y1="0" x2={side === "left" ? "1" : "0"} y2="0">
            <Stop offset="0" stopColor={fadeTo} stopOpacity={1} />
            <Stop offset="1" stopColor={fadeTo} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width={fadeW} height="100%" fill={`url(#vt-${side})`} />
      </Svg>
    </View>
  );

  return (
    <View testID={testID} style={{ marginHorizontal: -bleed }}>
      <ScrollView
        ref={strip}
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityRole="tablist"
        accessibilityLabel={label}
        // stops at a pill's start (the padding before it), not between two pills
        snapToOffsets={ready ? items.map((it) => Math.max(0, (boxes[it.key]?.x ?? 0) - bleed)) : undefined}
        decelerationRate="fast"
        scrollEventThrottle={16}
        onScroll={(e) => setOffset(e.nativeEvent.contentOffset.x)}
        onLayout={(e) => setView(e.nativeEvent.layout.width)}
        onContentSizeChange={(w) => setContent(w)}
        contentContainerStyle={{ paddingHorizontal: bleed, alignItems: "center" }}
      >
        {/* #5200: the pills share THIS row's width, and the tail stands after it — in one row the tail took the width back, the pills
            shrank, no tail was needed, they grew, and so without end (no tab could be pressed) */}
        <View style={{ flexDirection: "row", gap: gapW, alignItems: "center", ...(fit ? { minWidth: Math.max(0, view - bleed * 2) } : null) }}>
        {items.map((it) => {
          const sel = it.key === value;
          return (
            <Press
              key={it.key}
              testID={testID ? `${testID}-${it.key}` : undefined}
              onPress={() => onChange(it.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: sel }}
              // the web does not turn `selected` into aria-selected by itself (a screen reader and the tests read it)
              {...({ "aria-selected": sel } as object)}
              accessibilityLabel={it.count ? `${it.label}, ${it.count}` : it.label}
              onHoverIn={() => setHover(it.key)}
              onHoverOut={() => setHover((h) => (h === it.key ? null : h))}
              onLayout={(e: LayoutChangeEvent) => {
                const { width: w } = e.nativeEvent.layout;
                const x = e.nativeEvent.layout.x + bleed; // a place in the scrolled content, its side padding included
                setBoxes((p) => (p[it.key]?.x === x && p[it.key]?.w === w ? p : { ...p, [it.key]: { x, w } }));
              }}
              // the zone is the whole 44 (a real box, not a hit slop: a slop is cut at the strip's edge and the web has none;
              // nor do two neighbours' zones overlap) — the visible tab of 30 sits in its middle (#1343 review)
              style={{ minHeight: size.hitMin, justifyContent: "center" }}
              // a phone: the pills share the row's width; from 820 they stay by their words on the left
              containerStyle={fit && view <= layout.formMax ? { flexGrow: 1 } : undefined}
            >
              {chips ? (
                // v2 макет 3 «.chp»: a plate 32 on `surf` each; the selected one light with dark words; the number paler
                <View
                  style={{
                    minHeight: component.button.sm,
                    paddingHorizontal: space[3],
                    borderRadius: radius.filter,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: space[1],
                    backgroundColor: hover === it.key ? c.surf2 : c.surf,
                    ...(sel ? fillStyle(c) : null),
                  }}
                >
                  <T v="caption" w="semibold" style={{ color: sel ? c.ink : c.mut }} numberOfLines={1}>
                    {it.label}
                  </T>
                  {it.count ? (
                    <View testID={testID ? `${testID}-${it.key}-count` : undefined}>
                      <T v="caption" w="semibold" tabular style={{ color: sel ? c.ink : c.dash }}>
                        {String(it.count)}
                      </T>
                    </View>
                  ) : null}
                </View>
              ) : (
              <View
                style={{
                  minHeight: component.tab.h,
                  paddingHorizontal: fit ? space[1] : space[3],
                  borderRadius: radius.tab,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: space[1],
                  // not selected — no plate, `mut` words (DS §9 А1п, «Выделение выбранного»; on `track` the dark theme hid the choice, #1416)
                  ...(sel ? fillStyle(c) : hover === it.key ? { backgroundColor: c.track } : null),
                }}
              >
                <T v="button" w={sel ? "semibold" : undefined} style={{ color: sel ? c.ink : c.mut }} numberOfLines={1}>
                  {it.label}
                </T>
                {it.count ? (
                  <View testID={testID ? `${testID}-${it.key}-count` : undefined}>
                    <T v="caption" tone="mut" tabular>
                      {String(it.count)}
                    </T>
                  </View>
                ) : null}
              </View>
              )}
            </Press>
          );
        })}
        </View>
        {tail ? <View pointerEvents="none" style={{ width: tail }} /> : null}
      </ScrollView>
      {Platform.OS !== "web" && edges.left ? edge("left") : null}
      {Platform.OS !== "web" && edges.right ? edge("right") : null}
    </View>
  );
}

export interface ViewStepsProps<K extends string> {
  items: { key: K; label: string }[];
  /** the current step; `"done"` — all passed */
  value: K | "done";
  /** what the steps are of — read with them («Шаги выезда») */
  label: string;
  /** each step gets `<testID>-<key>` and `-done` / `-now` / `-next` in `accessibilityValue.text` for the tests */
  testID?: string;
}

/**
 * SectionStrip `steps` (BUILD-SPEC §1; the visit «В пути · На месте · Работа · Подпись · Оплата»): one row of pills `tab.h` 30 — a passed
 * step is «✓» and its word `ink`; the current one is the accent's TONE `tint` with `accText` words (DS §12.12: «остальное жёлтое —
 * тон 16 %»; the visit's one yellow fill is its main button «Завершить»), its number and word semibold; the steps ahead — the number and the word `mut`. Not pressable: the step moves by the screen's main button. A row longer
 * than the screen scrolls sideways (the current step is in view at the start). VoiceOver reads the row as one: «Шаги выезда: На месте,
 * 2 / 5». `ViewTabs variant="steps"` is the same.
 */
export function ViewSteps<K extends string>({ items, value, label, testID }: ViewStepsProps<K>) {
  const { c } = useTheme();
  const states = stepStates(items.map((i) => i.key), value);
  const at = states.indexOf("now");
  const said = at >= 0 ? `${label}: ${items[at]!.label}, ${at + 1} / ${items.length}` : `${label}: ${items.map((i) => i.label).join(", ")}`;
  return (
    <ScrollView
      testID={testID}
      horizontal
      showsHorizontalScrollIndicator={false}
      accessible
      accessibilityLabel={said}
      contentContainerStyle={{ gap: space[2], alignItems: "center", minHeight: size.hitMin }}
    >
      {items.map((it, i) => {
        const st = states[i]!;
        const now = st === "now";
        const color = now ? c.accText : st === "done" ? c.ink : c.mut;
        return (
          <View
            key={it.key}
            testID={testID ? `${testID}-${it.key}` : undefined}
            accessibilityValue={{ text: st }}
            style={{
              minHeight: component.tab.h,
              paddingHorizontal: space[3],
              borderRadius: radius.tab,
              flexDirection: "row",
              alignItems: "center",
              gap: space[1],
              backgroundColor: now ? c.tint : undefined,
            }}
          >
            {st === "done" ? (
              <Icon name="check" s={size.iconSm} color={c.ink} />
            ) : (
              <T v="caption" w={now ? "semibold" : undefined} tabular style={{ color }}>
                {String(i + 1)}
              </T>
            )}
            <T v="button" w={now ? "semibold" : "medium"} style={{ color }} numberOfLines={1} capped>
              {it.label}
            </T>
          </View>
        );
      })}
    </ScrollView>
  );
}
