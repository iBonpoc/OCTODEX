/**
 * The one skeleton of the app (#5132, DS §13 «Скелетон», §14.2): grey blocks in the shape of what is coming — only while there
 * is nothing to show (the company's first read on this device, a page from the server). Data already on the phone is never
 * covered. When to show it — `useSkeleton`: nothing for `spinnerDelayMs`, once shown — at least `skeletonMinMs`.
 * It pulses on the UI thread (opacity 1 ↔ `dimOpacity`, a cycle `skeletonCycle`); «Reduce motion» — it stands still.
 */
import { useEffect, useReducer, useRef } from "react";
import { View, type DimensionValue } from "react-native";
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { component, motion, radius, rhythm, space } from "@octo/design-tokens";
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

/** `list` — records, each its own card (a list screen); `overview` — the 2 × 2 tiles and rows (a role's «Главная»);
 *  `page` — a block and its rows (a page from the server) */
export type SkeletonShape = "list" | "overview" | "page";

export function Skeleton({ shape, label, testID = "skeleton" }: { shape: SkeletonShape; /** what a screen reader hears */ label: string; testID?: string }) {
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
        {shape === "overview" ? (
          <View style={{ gap: rhythm.cardGap }}>
            {[0, 1].map((i) => (
              <View key={i} style={{ flexDirection: "row", gap: rhythm.cardGap }}>
                <Tile />
                <Tile />
              </View>
            ))}
          </View>
        ) : null}
        {shape === "page" ? (
          <Card>
            <Bar w="40%" h={space[4]} />
            <Bar w="80%" />
            <Bar w="60%" />
          </Card>
        ) : null}
        <View style={{ gap: rhythm.cardGap }}>
          {(shape === "list" ? [0, 1, 2, 3, 4] : [0, 1, 2]).map((i) => (
            <Row key={i} lead={shape !== "page"} />
          ))}
        </View>
      </Animated.View>
    </View>
  );
}

function Bar({ w, h = space[3] }: { w: DimensionValue; h?: number }) {
  const { c } = useTheme();
  return <View style={{ width: w, height: h, borderRadius: radius.nestMin, backgroundColor: c.surf2 }} />;
}

/** the geometry of a `GroupRow`: 56 high, the avatar, the name and the line under it */
function Row({ lead }: { lead: boolean }) {
  const { c } = useTheme();
  return (
    <Card record style={{ padding: 0, gap: 0 }}>
      <RowView gap={space[3]} style={{ minHeight: component.listRow.h, paddingHorizontal: space[4], paddingVertical: space[2] }}>
        {lead ? <View style={{ width: component.avatar.md, height: component.avatar.md, borderRadius: radius.round.avatar, backgroundColor: c.surf2 }} /> : null}
        <View style={{ flex: 1, gap: space[2] }}>
          <Bar w="55%" />
          <Bar w="35%" />
        </View>
      </RowView>
    </Card>
  );
}

function Tile() {
  return (
    <Card record containerStyle={{ flex: 1 }} style={{ flex: 1, minHeight: component.statTile.h, justifyContent: "flex-end" }}>
      <Bar w="50%" />
      <Bar w="30%" h={space[5]} />
    </Card>
  );
}
