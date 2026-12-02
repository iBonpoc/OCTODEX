import { useEffect, useRef, useState } from "react";
import { Platform, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, type SharedValue } from "react-native-reanimated";
import { component, motion, radius, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { useI18n } from "@/i18n";
import { CheckMark } from "./checkMark";
import { Button } from "./controls";
import { colorItems, type ColorChoice } from "./colorField";
import { haptics } from "./haptics";
import { PickerSheet } from "./pickerSheet";
import { Press, T } from "./primitives";
import {
  a11yPosition,
  arcSpacing,
  cardPose,
  carouselColors,
  chosenIndex,
  clampIndex,
  drawWindow,
  dragPos,
  indexAfterChange,
  rowHeight,
  snapIndex,
  stepsThatFit,
  type ArcGeometry,
} from "./arcPickerRule";

const A = component.arcPicker;
const GEO: ArcGeometry = { radius: A.arc.radius, stepDeg: A.stepDeg };
const SPACING = arcSpacing(GEO);
const TOP = space[2];

/**
 * The arc colour picker (DS §9б.6а; sample S20 «Arc carousel», founder 29.11 #3218: «показать свою палитру цветов клиенту… вот такая
 * карусель»; 02.12 #3479, #3555: «образцы большие… большая дуга, которая пролистывается»). Large colour cards on an arc, to show a palette
 * to a client: a swipe turns the row, a tap on a side card brings it to the centre — that is only looking. The colour is chosen by the one
 * button «Выбрать «<name>»» (or a pick in «Все цвета»): a client leafing through 8 colours does not write 8 colours (crm-reviewer).
 * The chosen one is marked by the check in the corner, not by being in the centre; nothing chosen — no card marked and «Цвет не выбран».
 * Only the palette rides the arc: «Без покраски» and the special group stay in the list. Every card has the colour's name under its
 * sample (rule 2, 3rd exception — only in a colour choice); the name stays level while the card turns. The screen reader hears one
 * adjustable control «<title>», its value «<name>, N из M». Reduced motion: no inertia, at once. Web: ← → Home End.
 * The math is `arcPickerRule.ts` (unit-tested, rule 27а).
 */
export function ArcColorPicker<K extends string>({
  colors: all,
  value,
  onChange,
  title,
  testID = "arc-picker",
}: {
  colors: ColorChoice<K>[];
  value: K | null | undefined;
  onChange: (k: K) => void;
  /** the control's name and the title of the «all colours» list (the field's label: «Цвет») */
  title: string;
  testID?: string;
}) {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const colors = carouselColors(all);
  const keys = colors.map((x) => x.key);
  const n = colors.length;
  // the centre is a draft — what is being looked at; `value` is what is chosen
  const [index, setIndex] = useState(() => indexAfterChange(keys, value, 0));
  const indexRef = useRef(index);
  indexRef.current = index;
  const [near, setNear] = useState(index);
  const nearRef = useRef(index);
  const pos = useSharedValue(index);
  const start = useRef(index);
  const dragging = useRef(false);
  // a drag that started on a card ends with that card's press on the web: a press right after a drag is not a tap
  const draggedAt = useRef(0);
  const [listOpen, setListOpen] = useState(false);
  const [halfW, setHalfW] = useState(0);
  const steps = halfW ? stepsThatFit(halfW, GEO, A.card.w) : 1;
  const rowH = rowHeight(GEO, A.card, steps, TOP, A.minScale);

  const passing = (at: number) => {
    const r = clampIndex(at, n);
    if (r !== nearRef.current) {
      nearRef.current = r;
      setNear(r);
      haptics.selection();
    }
  };
  const goTo = (i: number, velocity = 0) => {
    const to = clampIndex(i, n);
    pos.value = reduce ? to : withSpring(to, { ...motion.spring, velocity });
    passing(to);
    setIndex(to);
    indexRef.current = to;
  };

  // the value or the palette changed outside (a re-render, a pick from the list): the chosen colour comes to the centre, no reset to 0
  const keySig = keys.join("|");
  useEffect(() => {
    if (dragging.current) return;
    const to = indexAfterChange(keys, value, indexRef.current);
    if (to !== indexRef.current) goTo(to);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, keySig]);

  const pan = usePanGesture({
    runOnJS: true,
    enabled: n > 1,
    // a sideways drag turns the row; an up-and-down one is the page's scroll
    activeOffsetX: [-component.sheetBodySlop, component.sheetBodySlop],
    failOffsetY: [-component.sheetBodySlop, component.sheetBodySlop],
    onActivate: () => {
      dragging.current = true;
      start.current = pos.value;
    },
    onUpdate: (e) => {
      const at = dragPos(start.current, e.translationX, SPACING, n);
      pos.value = at;
      // a tick on every card passed, and the cards around the finger drawn — as an iOS wheel
      passing(at);
    },
    onDeactivate: (e) => {
      dragging.current = false;
      draggedAt.current = Date.now();
      const at = dragPos(start.current, e.translationX, SPACING, n);
      goTo(snapIndex(at, e.velocityX, SPACING, n, { reduceMotion: reduce }), -e.velocityX / SPACING);
    },
  });

  const cur = colors[index];
  const chosen = chosenIndex(keys, value);
  // chosen in the list but not on the arc («Без покраски», the special group): said in words above the row
  const other = value != null && chosen < 0 ? all.find((x) => x.key === value)?.label : undefined;
  const where = a11yPosition(index, n);
  const pos1 = { n: String(where.n), of: String(where.of) };
  const said = cur ? t("ui.arcPicker.a11y", { name: cur.label, ...pos1 }) : t("ui.arcPicker.none");
  const [from, to] = drawWindow(near, n);
  const keyNav =
    Platform.OS === "web"
      ? ({
          onKeyDown: (e: { key: string; preventDefault: () => void }) => {
            const go = e.key === "ArrowRight" ? index + 1 : e.key === "ArrowLeft" ? index - 1 : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : null;
            if (go == null) return;
            e.preventDefault();
            goTo(go);
          },
        } as object)
      : null;

  return (
    <View testID={testID} style={{ gap: space[2] }}>
      <View testID={`${testID}-state`} style={{ alignItems: "center" }}>
        <T v="caption" tone="mut" tabular>
          {chosen >= 0 ? t("ui.arcPicker.pos", pos1) : `${t("ui.arcPicker.pos", pos1)} · ${other ? t("ui.arcPicker.other", { name: other }) : t("ui.arcPicker.none")}`}
        </T>
      </View>
      <GestureDetector gesture={pan}>
        <View
          testID={`${testID}-row`}
          accessible
          focusable
          accessibilityRole="adjustable"
          accessibilityLabel={title}
          accessibilityValue={{ text: said }}
          aria-valuetext={said}
          accessibilityHint={t("ui.arcPicker.hint")}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) => goTo(index + (e.nativeEvent.actionName === "increment" ? 1 : -1))}
          onLayout={(e) => setHalfW(e.nativeEvent.layout.width / 2)}
          {...keyNav}
          style={{ height: rowH, alignItems: "center", overflow: "hidden" }}
        >
          {colors.map((x, i) =>
            i >= from && i <= to ? (
              <ArcCard key={x.key} i={i} pos={pos} color={x} chosen={i === chosen} onPress={() => (Date.now() - draggedAt.current < motion.durSlow ? undefined : goTo(i))} testID={`${testID}-card-${x.key}`} />
            ) : null,
          )}
        </View>
      </GestureDetector>
      <View style={{ alignItems: "center", gap: space[1] }}>
        {cur ? (
          <Button
            label={t("ui.arcPicker.choose", { name: cur.label })}
            disabled={index === chosen}
            onPress={() => {
              haptics.selection();
              onChange(cur.key);
            }}
            testID={`${testID}-choose`}
          />
        ) : null}
        <Button variant="ghost" icon="list" label={t("ui.arcPicker.all")} onPress={() => setListOpen(true)} testID={`${testID}-all`} />
      </View>
      <PickerSheet
        visible={listOpen}
        title={title}
        items={colorItems(all)}
        value={value}
        search={all.length >= component.select.searchFrom}
        onSelect={(k) => {
          setListOpen(false);
          // a pick in the list is a choice (as in `ColorField`); a palette colour also comes to the centre
          onChange(k);
        }}
        onClose={() => setListOpen(false)}
        testID={`${testID}-list`}
      />
    </View>
  );
}

function ArcCard<K extends string>({ i, pos, color, chosen, onPress, testID }: { i: number; pos: SharedValue<number>; color: ColorChoice<K>; chosen: boolean; onPress: () => void; testID: string }) {
  const { c } = useTheme();
  const { t } = useI18n();
  const look = useAnimatedStyle(() => {
    const p = cardPose(i - pos.value, GEO, { minScale: A.minScale });
    return {
      opacity: p.opacity,
      zIndex: Math.round(100 - Math.abs(i - pos.value) * 10),
      transform: [{ translateX: p.x }, { translateY: p.y }, { rotate: `${p.rotateDeg}deg` }, { scale: p.scale }],
    };
  });
  // the name stays level while its card turns (design-reviewer: a turned small name reads worse over the shoulder)
  const level = useAnimatedStyle(() => ({ transform: [{ rotate: `${-cardPose(i - pos.value, GEO).rotateDeg}deg` }] }));
  return (
    <Animated.View style={[{ position: "absolute", top: TOP, width: A.card.w, height: A.card.h }, look]}>
      <Press
        testID={testID}
        onPress={onPress}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={{
          flex: 1,
          borderRadius: radius.card,
          backgroundColor: c.surf,
          borderWidth: chosen ? component.selectedBorder : component.hairline,
          borderColor: chosen ? c.ink : c.bd,
          padding: space[2],
          gap: space[2],
        }}
      >
        <View
          testID={color.hex ? "arc-swatch" : "arc-swatch-empty"}
          style={{
            height: A.swatch.h,
            borderRadius: radius.inner,
            borderWidth: component.hairline,
            borderColor: c.bdField,
            backgroundColor: color.hex ?? c.surf2,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {color.hex ? null : (
            <T v="caption" tone="mut">
              {t("ui.arcPicker.noSample")}
            </T>
          )}
        </View>
        <Animated.View style={level}>
          <T v="body" w="semibold" center numberOfLines={2}>
            {color.label}
          </T>
        </Animated.View>
        {chosen ? <CheckMark placement="corner" testID={`${testID}-check`} /> : null}
      </Press>
    </Animated.View>
  );
}
