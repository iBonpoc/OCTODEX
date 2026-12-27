/**
 * The shared row swipe (#2350, DS Б13 п.2): a swipe RIGHT shows the `left` actions, a swipe LEFT the `right` ones. The lists and
 * the estimate lines (features/estimate/SwipeRow) are both drawn by it. The first action of a side stands at the outer edge.
 * Full swipe — only to the right and only for a left action marked `full` (reversible, with «Вернуть»): past
 * `component.swipeAction.full` of the row (and past its buttons) it is armed — `light` vibration once (`haptics`) — and letting
 * go there runs it. To the left — only a press on a button.
 * One row open at a time. Not closer than `gesture.edgeGuard` to the left edge (the system «back» of iOS owns it).
 * In the app and on the web under a finger (#5146); with a mouse the children are drawn as they are (`swipeOn`), and the same
 * actions stay in the card's own buttons / menu.
 * An irreversible action here keeps its own «Вернуть» toast (rule 5): the row only calls it.
 * The math is `./swipeRowLogic` (unit-tested).
 */
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Dimensions, Platform, View } from "react-native";
import ReanimatedSwipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, { runOnJS, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming, type SharedValue } from "react-native-reanimated";
import { component, gesture, motion, radius as radii, size, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { Icon, Press, T, type IconKey } from "./primitives";
import { haptics } from "./haptics";
import { finePointer } from "./pointer";
import { armBuzz, armedAt, createSwipeGroup, openThreshold, screenOrder, swipeOn, type SwipeGeom, type SwipeSide } from "./swipeRowLogic";

export interface SwipeAction {
  key: string;
  label: string;
  icon: IconKey;
  /** «bad» — the dangerous one (status `bad` fill); «ok» — «Готово» (status `ok` fill, DS Б13 п.2); the others «surf2» */
  tone?: "bad" | "ok";
  /** the first LEFT action only: a full swipe right runs it (reversible, with «Отменить»); ignored elsewhere */
  full?: boolean;
  /** #5432: pale (`dimOpacity`) but pressable: the press says why it cannot be done (as a menu item's `dim`) */
  dim?: boolean;
  onPress: () => void;
  testID?: string;
}

/** which rows of a screen are open; `touched` — a swipe happened just now (the tap that follows it is the finger leaving) */
export interface SwipeGroup {
  opened: (c: { close: () => void }) => void;
  closed: (c: { close: () => void }) => void;
  touched?: () => void;
}

/** a hint of the gesture: the row slides `left` buttons left, back, `right` buttons right, back (each `durSlow`) */
export interface SwipeHint {
  left: number;
  right: number;
  onPlayed?: () => void;
}

// The web: a finger must still scroll the page from a row. `ReanimatedSwipeable` says `pan-y` on its `GestureDetector`, but RNGH
// (3.3) keeps that prop only until the next render and then sets its default `none` (the same trap as `./dragTouch` `webTouch`,
// and the library gives no config of its own here) — the browser then never scrolled from the row. So the page's own rule holds it.
if (Platform.OS === "web" && typeof document !== "undefined") {
  const css = document.createElement("style");
  css.textContent = '[data-swipe-row] [style*="touch-action: none"]{touch-action:pan-y!important}';
  document.head?.appendChild(css);
}
/** marks the row for that rule (react-native-web's `dataSet`; the app ignores it) */
const WEB_MARK = { dataSet: { swipeRow: "1" } } as object;

/** the rows of a screen: opening one closes the other */
const rows = createSwipeGroup();

export function SwipeRow({
  children,
  left = [],
  right = [],
  round = radii.inner,
  testID,
  group = rows,
  hint,
  onDrag,
  onOpenChange,
}: {
  children: ReactNode;
  /** revealed on the left by a swipe to the right; the first runs on a full swipe */
  left?: SwipeAction[];
  /** revealed on the right by a swipe to the left; the first runs on a full swipe */
  right?: SwipeAction[];
  /** the corner of the card inside (the buttons are clipped to it) */
  round?: number;
  testID?: string;
  /** the screen's own state of swipes, when it needs more than «one row open» */
  group?: SwipeGroup;
  /** played once when the row is wholly on the screen; never under «уменьшить движение», no vibration */
  hint?: SwipeHint;
  /** the person began to open the row by hand */
  onDrag?: () => void;
  /** the buttons are out (something of the screen's that lies over the row steps aside) */
  onOpenChange?: (open: boolean) => void;
}) {
  const { c } = useTheme();
  const ref = useRef<SwipeableMethods>(null);
  const [rowW, setRowW] = useState(0);
  const armed = useRef<SwipeSide | null>(null);
  const busy = useRef(false);
  const w = component.swipeAction.w;
  const reduce = useReducedMotion();
  const tx = useSharedValue(0);
  const [hinting, setHinting] = useState(false);
  const box = useRef<ComponentRef<typeof View>>(null);
  const on = swipeOn(Platform.OS, finePointer()) && (left.length > 0 || right.length > 0);
  const hintRef = useRef(hint);
  hintRef.current = hint;
  const hinted = !!hint;
  useEffect(() => {
    if (!hinted || reduce || !on) return;
    let gone = false;
    // a moment after the screen settles: only a row that is WHOLLY on the screen plays it
    const t = setTimeout(() => {
      box.current?.measureInWindow((_x: number, y: number, _w: number, h: number) => {
        const h0 = hintRef.current;
        if (gone || !h0 || h <= 0 || y < 0 || y + h > Dimensions.get("window").height) return;
        setHinting(true);
        h0.onPlayed?.();
        const d = { duration: motion.durSlow };
        const done = (fin?: boolean) => {
          "worklet";
          if (fin) runOnJS(setHinting)(false);
        };
        tx.value = withSequence(withTiming(right.length ? -h0.left * w : 0, d), withTiming(0, d), withTiming(left.length ? h0.right * w : 0, d), withTiming(0, d, done));
      });
    }, motion.durSlow);
    return () => {
      gone = true;
      clearTimeout(t);
    };
    // the hint is decided once, when the row is first shown with it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hinted, reduce, on]);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: tx.value }] }));
  const openRef = useRef(onOpenChange);
  openRef.current = onOpenChange;
  useEffect(() => () => openRef.current?.(false), []);
  const g: SwipeGeom = {
    rowW,
    btnW: w,
    full: component.swipeAction.full,
    nLeft: left.length,
    nRight: right.length,
    fullLeft: !!left[0]?.full,
    hysteresis: gesture.swipeFullHysteresis,
  };
  if (!on) return <>{children}</>;

  const run = (a: SwipeAction) => {
    // once: until the row has closed a second press does nothing
    if (busy.current) return;
    busy.current = true;
    group.touched?.();
    ref.current?.close();
    // the web starts the closing a frame later: an action that takes the row away («Удалить») must come after it, else the
    // library talks to a gesture that is already gone («No handler for tag», a page error)
    if (Platform.OS === "web") requestAnimationFrame(a.onPress);
    else a.onPress();
  };
  const onArm = (side: SwipeSide, arm: boolean) => {
    const was = armed.current;
    const now = arm ? side : was === side ? null : was;
    armed.current = now;
    if (armBuzz(was, now)) haptics.light();
  };
  const tint = (a: SwipeAction) => (a.tone ? { bg: c.status[a.tone].fill, fg: c.status[a.tone].on } : { bg: c.surf2, fg: c.ink });
  const face = (a: SwipeAction) => (
    // two lines: «Скрыть от клиента» is whole in the button's width
    <View style={{ width: w, paddingHorizontal: space[1], alignItems: "center", opacity: a.dim ? component.dimOpacity : 1 }}>
      <Icon name={a.icon} s={size.iconMd} color={tint(a).fg} />
      <T v="caption" w="semibold" style={{ color: tint(a).fg, textAlign: "center" }} numberOfLines={2}>
        {a.label}
      </T>
    </View>
  );
  const side = (list: SwipeAction[], s: SwipeSide) => (_p: SharedValue<number>, tx: SharedValue<number>) => (
    <Side list={list} side={s} tx={tx} geom={g} onArm={onArm} face={face} tint={tint} run={run} testID={testID} />
  );
  return (
    <View {...WEB_MARK} onLayout={(e) => setRowW(e.nativeEvent.layout.width)} testID={testID}>
      <ReanimatedSwipeable
        ref={ref}
        friction={1}
        // past the buttons the row goes on only toward a full swipe
        overshootLeft={g.fullLeft}
        overshootRight={false}
        dragOffsetFromLeft={gesture.slop}
        dragOffsetFromRight={-gesture.slop}
        leftThreshold={openThreshold(w)}
        rightThreshold={openThreshold(w)}
        renderLeftActions={left.length ? side(left, "left") : undefined}
        renderRightActions={right.length ? side(right, "right") : undefined}
        hitSlop={{ left: -gesture.edgeGuard }}
        // the row is opaque (the buttons lie under it) and clipped to the card's corner: no background between them
        containerStyle={{ borderRadius: round, overflow: "hidden" }}
        childrenContainerStyle={{ backgroundColor: c.surfSolid }}
        onSwipeableOpenStartDrag={() => {
          group.touched?.();
          onDrag?.();
          openRef.current?.(true);
        }}
        onSwipeableCloseStartDrag={() => group.touched?.()}
        onSwipeableWillOpen={() => {
          group.touched?.();
          // #5146 п.2: the person opened the row again — a new press is meant. `onSwipeableClose` never comes when a new drag
          // cuts the closing spring short, and the buttons stayed dead until the row was closed by hand
          busy.current = false;
          openRef.current?.(true);
          if (ref.current) group.opened(ref.current);
          const a = armed.current === "left" ? left[0] : armed.current === "right" ? right[0] : undefined;
          armed.current = null;
          if (a) run(a);
        }}
        onSwipeableClose={() => {
          group.touched?.();
          busy.current = false;
          armed.current = null;
          openRef.current?.(false);
          if (ref.current) group.closed(ref.current);
        }}
      >
        <View ref={box} collapsable={false}>
          {/* while the hint plays, the buttons lie under the row as a swipe would show them (not pressable: it is a picture) */}
          {hinting ? (
            <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, flexDirection: "row", justifyContent: "space-between" }}>
              {[screenOrder(left, "left"), screenOrder(right, "right")].map((list, i) => (
                <View key={i} style={{ flexDirection: "row" }}>
                  {list.map((a) => (
                    <View key={a.key} style={{ width: w, alignItems: "center", justifyContent: "center", gap: space[1], backgroundColor: tint(a).bg }}>
                      {face(a)}
                    </View>
                  ))}
                </View>
              ))}
            </View>
          ) : null}
          <Animated.View style={[{ backgroundColor: c.surfSolid }, slide]}>{children}</Animated.View>
        </View>
      </ReanimatedSwipeable>
    </View>
  );
}

/** the buttons of one side; past the full-swipe line the first one's colour covers the side (the action that will run) */
function Side({
  list,
  side,
  tx,
  geom,
  onArm,
  face,
  tint,
  run,
  testID,
}: {
  list: SwipeAction[];
  side: SwipeSide;
  tx: SharedValue<number>;
  geom: SwipeGeom;
  onArm: (side: SwipeSide, on: boolean) => void;
  face: (a: SwipeAction) => ReactNode;
  tint: (a: SwipeAction) => { bg: string; fg: string };
  run: (a: SwipeAction) => void;
  testID?: string;
}) {
  const w = geom.btnW;
  // the armed state lives on the UI thread (the hysteresis needs the last one); the JS side hears only a change
  const on = useSharedValue(false);
  useAnimatedReaction(
    () => armedAt(tx.value, geom, on.value) === side,
    (now, was) => {
      on.value = now;
      if (was !== null && now !== was) runOnJS(onArm)(side, now);
    },
    [geom.rowW, geom.nLeft, geom.nRight, geom.fullLeft],
  );
  const first = list[0]!;
  const band = useAnimatedStyle(() => ({ width: Math.max(w, Math.abs(tx.value)), opacity: on.value ? 1 : 0 }));
  return (
    <View style={{ flexDirection: "row", width: list.length * w }}>
      {screenOrder(list, side).map((a) => (
        <Press
          key={a.key}
          testID={testID ? `${testID}-${a.key}` : a.testID}
          accessibilityRole="button"
          accessibilityLabel={a.label}
          onPress={() => run(a)}
          containerStyle={{ width: w }}
          style={{ flex: 1, width: w, alignItems: "center", justifyContent: "center", gap: space[1], backgroundColor: tint(a).bg }}
        >
          {face(a)}
        </Press>
      ))}
      <Animated.View
        pointerEvents="none"
        style={[
          { position: "absolute", top: 0, bottom: 0, backgroundColor: tint(first).bg, justifyContent: "center", gap: space[1], paddingHorizontal: space[4] },
          // the band grows from the outer edge to the row; the words stand by the row (as iOS Mail)
          side === "left" ? { left: 0, alignItems: "flex-end" } : { right: 0, alignItems: "flex-start" },
          band,
        ]}
      >
        <View style={{ alignItems: "center", gap: space[1] }}>{face(first)}</View>
      </Animated.View>
    </View>
  );
}
