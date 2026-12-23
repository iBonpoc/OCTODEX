/**
 * The one skeleton of the app (#5132, DS §13 «Скелетон», §14.2): grey blocks in the shape of what is coming — only while there
 * is nothing to show (the company's first read on this device, a page from the server). Data already on the phone is never
 * covered. When to show it — `useSkeleton`: nothing for `spinnerDelayMs`, once shown — at least `skeletonMinMs`.
 * It pulses on the UI thread (opacity 1 ↔ `dimOpacity`, a cycle `skeletonCycle`); «Reduce motion» — it stands still.
 */
import { useEffect, useReducer, useRef, type ReactNode } from "react";
import { View, type DimensionValue } from "react-native";
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { component, font, layout, motion, radius, rhythm, space, spaceHalf } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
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

/** the shape of what is coming: `list` — a group's title and its records of three lines (clients, leads, payments); `overview` —
 *  the office's «Главная» (#5124): «Дальше», «Сегодня у бригад», «Деньги» (`columns` — the desktop: «Деньги» on the left, the crews
 *  on the right, no «Дальше»: a day with no visits has none there); `day` — the technician's: «Дальше», tasks, two tiles, the rest
 *  of the day; `page` — a block and its rows (a page from the server) */
export type SkeletonShape = "list" | "overview" | "day" | "page";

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
          <Group testID={`${testID}-group`}>
            {[0, 1, 2, 3, 4].map((i) => (
              <Row key={i} lead="avatar" lines={3} testID={`${testID}-row`} />
            ))}
          </Group>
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
        ) : shape === "overview" ? (
          <Overview columns={columns} testID={testID} />
        ) : (
          <>
            <Next testID={`${testID}-next`} />
            <Group testID={`${testID}-tasks`}>
              <Row lead="avatar" />
            </Group>
            <View style={{ flexDirection: "row", gap: rhythm.cardGap }}>
              <Tile testID={`${testID}-tile`} />
              <Tile testID={`${testID}-tile`} />
            </View>
            <Group testID={`${testID}-day`}>
              <Visits testID={testID} />
            </Group>
          </>
        )}
      </Animated.View>
    </View>
  );
}

/** the office's «Главная» (#5124): the top stays low, under it the crews' visits and «Деньги» in one frame */
function Overview({ columns, testID }: { columns?: boolean; testID: string }) {
  const crews = (
    <Group testID={`${testID}-crews`}>
      <Visits testID={testID} />
    </Group>
  );
  const money = (
    <Group testID={`${testID}-money`}>
      <Card style={{ padding: 0, gap: 0 }}>
        {[0, 1, 2].map((i) => (
          <Cells key={i} testID={`${testID}-money-row`} />
        ))}
      </Card>
    </Group>
  );
  return columns ? (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: rhythm.blockGap }}>
      <View style={{ flex: 1, minWidth: 0 }}>{money}</View>
      <View style={{ width: layout.sidePanel }}>{crews}</View>
    </View>
  ) : (
    <>
      <Next testID={`${testID}-next`} />
      {crews}
      {money}
    </>
  );
}

/** three visits of a day, each its own frame */
function Visits({ testID }: { testID: string }) {
  return (
    <>
      {[0, 1, 2].map((i) => (
        <Row key={i} lead="time" testID={`${testID}-visit`} />
      ))}
    </>
  );
}

type TextRole = "micro" | "caption" | "body" | "heading" | "title";

/** the height of a line of text of a `T` role — the bars stand where the words will */
const lineBox = (v: TextRole) => Math.round(font.size[v] * (v === "title" ? font.lineHeight.tight : font.lineHeight.body));

function Line({ v, w }: { v: TextRole; w: DimensionValue }) {
  return (
    <View style={{ height: lineBox(v), justifyContent: "center" }}>
      <Bar w={w} h={v === "title" || v === "heading" ? space[4] : space[3]} />
    </View>
  );
}

function Bar({ w, h = space[3] }: { w: DimensionValue; h?: number }) {
  const { c } = useTheme();
  return <View style={{ width: w, height: h, borderRadius: radius.nestMin, backgroundColor: c.surf2 }} />;
}

function Block({ h, w, flex }: { h: number; w?: number; flex?: number }) {
  const { c } = useTheme();
  return <View style={{ height: h, width: w, flex, borderRadius: radius.button, backgroundColor: c.surf2 }} />;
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

/** the geometry of a `GroupRow`: the lead (initials or the hour), the name and one or two lines under it */
function Cells({ lead, lines = 2, testID }: { lead?: "avatar" | "time"; lines?: 2 | 3; testID?: string }) {
  const { c } = useTheme();
  return (
    <View testID={testID}>
      <RowView gap={space[3]} style={{ minHeight: component.listRow.h, paddingHorizontal: space[4], paddingVertical: space[2] }}>
        {lead === "avatar" ? <View style={{ width: component.avatar.md, height: component.avatar.md, borderRadius: radius.round.avatar, backgroundColor: c.surf2 }} /> : null}
        {lead === "time" ? (
          <View style={{ width: component.listRow.timeW }}>
            <Line v="heading" w="80%" />
            <Line v="micro" w="50%" />
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <Line v="body" w="55%" />
          <Line v="caption" w="75%" />
          {lines === 3 ? <Line v="caption" w="60%" /> : null}
        </View>
      </RowView>
    </View>
  );
}

/** a record in its own frame */
function Row({ testID, ...cells }: { lead?: "avatar" | "time"; lines?: 2 | 3; testID?: string }) {
  return (
    <View testID={testID}>
      <Card record style={{ padding: 0, gap: 0 }}>
        <Cells {...cells} />
      </Card>
    </View>
  );
}

/** a `StatTile`: the icon, the word and the figure */
function Tile({ testID }: { testID: string }) {
  return (
    <View testID={testID} style={{ flex: 1 }}>
      <Card record containerStyle={{ flex: 1 }} style={{ flex: 1, minHeight: component.statTile.h, padding: space[3], gap: spaceHalf.tight, justifyContent: "space-between" }}>
        <Block w={component.statTile.icon} h={component.statTile.icon} />
        <View>
          <Line v="micro" w="70%" />
          <Line v="title" w="40%" />
        </View>
      </Card>
    </View>
  );
}
