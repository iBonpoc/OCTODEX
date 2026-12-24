/**
 * The one skeleton of the app (#5132, DS §13 «Скелетон», §14.2): grey blocks in the shape of what is coming — only while there
 * is nothing to show (the company's first read on this device, a page from the server). Data already on the phone is never
 * covered. When to show it — `useSkeleton`: nothing for `spinnerDelayMs`, once shown — at least `skeletonMinMs`.
 * It pulses on the UI thread (opacity 1 ↔ `dimOpacity`, a cycle `skeletonCycle`); «Reduce motion» — it stands still.
 */
import { useEffect, useLayoutEffect, useReducer, useRef, type ReactNode } from "react";
import { AccessibilityInfo, Platform, View, type DimensionValue } from "react-native";
import Animated, { Easing, ReduceMotion, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { component, font, layout, motion, radius, rhythm, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { sayChangeBy } from "./bannerRules";
import { T } from "./primitives";
import { skeletonStep, type SkeletonPhase } from "./skeletonRules";
import { Card, RowView } from "./surfaces";

/** `waiting` — nothing to show and the read is on its way; answers what stands in the content's place now */
export function useSkeleton(waiting: boolean): SkeletonPhase {
  const since = useRef<number | null>(null);
  const shownAt = useRef<number | null>(null);
  const [, again] = useReducer((n: number) => n + 1, 0);
  const now = Date.now();
  if (!waiting) since.current = null;
  else if (since.current === null) since.current = now;
  const { phase, wake } = skeletonStep({ waiting, since: since.current, shownAt: shownAt.current, now, delayMs: motion.spinnerDelayMs, minMs: motion.skeletonMinMs });
  if (phase === "skeleton") shownAt.current ??= now;
  else shownAt.current = null;
  useEffect(() => {
    if (wake === null) return;
    const id = setTimeout(again, wake);
    return () => clearTimeout(id);
  });
  return phase;
}

/**
 * The place of the content while it is waited for (#5132): the data that comes after the skeleton or the error dissolves in
 * (`durFast`, opacity only — also with «Reduce motion»), and a screen reader hears `say` once when the skeleton appears: iOS by an
 * announcement, Android and the web by the live region, which is on the page before its words (bannerRules).
 */
export function Arrive({ phase, say, fill, children }: { phase: SkeletonPhase | "failed"; say: string; /** around a whole screen */ fill?: boolean; children: ReactNode }) {
  const o = useSharedValue(1);
  const was = useRef(phase);
  useLayoutEffect(() => {
    const from = was.current;
    was.current = phase;
    if (phase !== "content" || (from !== "skeleton" && from !== "failed")) return;
    o.value = 0;
    o.value = withTiming(1, { duration: motion.durFast, easing: Easing.bezier(...motion.easeOut), reduceMotion: ReduceMotion.Never });
  }, [phase, o]);
  const fade = useAnimatedStyle(() => ({ opacity: o.value }));
  const waiting = phase === "skeleton";
  const by = sayChangeBy(Platform.OS);
  useEffect(() => {
    if (waiting && by === "announce") AccessibilityInfo.announceForAccessibility(say);
    // once per skeleton, not again when the language of `say` changes under it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting]);
  return (
    <Animated.View style={[fill ? { flex: 1 } : null, fade]}>
      {by === "live" ? (
        <View accessibilityLiveRegion="polite" aria-live="polite" style={{ position: "absolute", height: 0, overflow: "hidden", opacity: 0 }}>
          {waiting ? <T v="caption">{say}</T> : null}
        </View>
      ) : null}
      {children}
    </Animated.View>
  );
}

/** the shape of what is coming: `list` — records of three lines (clients, leads, payments); `overview` —
 *  «Главная» of the office and of the technician and a client's card: a low «Дальше» and ONE block of one record of one line (`columns` — the
 *  desktop of the office: they stand in the left column, the crews' column stays empty); `page` — a block and its rows (a page from
 *  the server) */
export type SkeletonShape = "list" | "overview" | "page";

export function Skeleton({ shape, label, columns, testID = "skeleton" }: { shape: SkeletonShape; /** what a screen reader hears */ label: string; columns?: boolean; testID?: string }) {
  const reduce = useReducedMotion();
  const o = useSharedValue(1);
  useEffect(() => {
    if (reduce) return;
    o.value = withRepeat(withTiming(component.dimOpacity, { duration: motion.skeletonCycle / 2, easing: Easing.bezier(...motion.easeOut) }), -1, true);
    return () => {
      cancelAnimation(o);
      o.value = 1;
    };
  }, [reduce, o]);
  const pulse = useAnimatedStyle(() => ({ opacity: o.value }));
  return (
    <View testID={testID} accessible accessibilityRole="progressbar" accessibilityLabel={label} aria-busy>
      <Animated.View testID={`${testID}-pulse`} style={[{ gap: rhythm.blockGap }, pulse]}>
        {shape === "list" ? (
          // no title bar: not every list has groups («Клиенты → Все» starts with a record) — a title only pushes the records down
          <View testID={`${testID}-group`} style={{ gap: rhythm.cardGap }}>
            {[0, 1, 2, 3, 4].map((i) => (
              <Row key={i} lead="avatar" lines={3} testID={`${testID}-row`} />
            ))}
          </View>
        ) : shape === "page" ? (
          <>
            <Card>
              <Bar w="40%" h={space[4]} />
              <Bar w="80%" />
              <Bar w="60%" />
            </Card>
            <View style={{ gap: rhythm.cardGap }}>
              {[0, 1, 2].map((i) => (
                <Row key={i} />
              ))}
            </View>
          </>
        ) : (
          <Overview columns={columns} testID={testID} />
        )}
      </Animated.View>
    </View>
  );
}

/** a low «Дальше» and one block under it: the screen only grows down when the data comes */
function Overview({ columns, testID }: { columns?: boolean; testID: string }) {
  const column = (
    <>
      <Next testID={`${testID}-next`} />
      <Group testID={`${testID}-block`}>
        <Row lines={1} testID={`${testID}-row`} />
      </Group>
    </>
  );
  return columns ? (
    <View style={{ flexDirection: "row", gap: rhythm.blockGap }}>
      <View style={{ flex: 1, minWidth: 0, gap: rhythm.blockGap }}>{column}</View>
      <View style={{ width: layout.sidePanel }} />
    </View>
  ) : (
    column
  );
}

type TextRole = "micro" | "caption" | "body" | "heading";

/** the height of a line of text of a `T` role — the bars stand where the words will */
const lineBox = (v: TextRole) => Math.round(font.size[v] * font.lineHeight.body);

function Line({ v, w }: { v: TextRole; w: DimensionValue }) {
  return (
    <View style={{ height: lineBox(v), justifyContent: "center" }}>
      <Bar w={w} h={v === "heading" ? space[4] : space[3]} />
    </View>
  );
}

function Bar({ w, h = space[3] }: { w: DimensionValue; h?: number }) {
  const { c } = useTheme();
  return <View style={{ width: w, height: h, borderRadius: radius.nestMin, backgroundColor: c.surf2 }} />;
}

/** a block of a screen: its title (`GroupHead`) and the cards under it (`ListGroup`) */
function Group({ children, testID }: { children: ReactNode; testID: string }) {
  return (
    <View testID={testID} style={{ gap: rhythm.headGap }}>
      <Line v="heading" w="40%" />
      <View style={{ gap: rhythm.cardGap }}>{children}</View>
    </View>
  );
}

/** «Дальше» (`NowCard`) in its low form — the kicker and one line, as on a day with no visits: what comes is not known yet, and a
 *  block that only grows does not pull the screen back up */
function Next({ testID }: { testID: string }) {
  return (
    <View testID={testID}>
      <Card>
        <Line v="micro" w="35%" />
        <Line v="body" w="70%" />
      </Card>
    </View>
  );
}

/** the geometry of a `GroupRow`: the initials, the name and one or two lines under it */
function Cells({ lead, lines = 2 }: { lead?: "avatar"; lines?: 1 | 2 | 3 }) {
  const { c } = useTheme();
  return (
    <RowView gap={space[3]} style={{ minHeight: lines === 1 ? component.rowCompact : component.listRow.h, paddingHorizontal: space[4], paddingVertical: space[2] }}>
      {lead === "avatar" ? <View style={{ width: component.avatar.md, height: component.avatar.md, borderRadius: radius.round.avatar, backgroundColor: c.surf2 }} /> : null}
      <View style={{ flex: 1 }}>
        <Line v="body" w="55%" />
        {lines > 1 ? <Line v="caption" w="75%" /> : null}
        {lines === 3 ? <Line v="caption" w="60%" /> : null}
      </View>
    </RowView>
  );
}

/** a record in its own frame */
function Row({ testID, ...cells }: { lead?: "avatar"; lines?: 1 | 2 | 3; testID?: string }) {
  return (
    <View testID={testID}>
      <Card record style={{ padding: 0, gap: 0 }}>
        <Cells {...cells} />
      </Card>
    </View>
  );
}
