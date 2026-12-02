import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, type SharedValue } from "react-native-reanimated";
import { component, motion, radius, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { useI18n } from "@/i18n";
import { Button } from "./controls";
import { colorItems, type ColorChoice } from "./colorField";
import { haptics } from "./haptics";
import { PickerSheet } from "./pickerSheet";
import { Press, T } from "./primitives";
import { a11yPosition, arcSpacing, cardPose, clampIndex, dragPos, indexAfterChange, snapIndex, VISIBLE_STEPS, type ArcGeometry } from "./arcPickerRule";

const A = component.arcPicker;
const GEO: ArcGeometry = { radius: A.arc.radius, stepDeg: A.stepDeg };
const SPACING = arcSpacing(GEO);

/**
 * The arc colour picker (DS §9б.6а; sample S20 «Arc carousel», founder 29.11 #3218: «показать свою палитру цветов клиенту… вот такая
 * карусель»; 02.12 #3479). Large colour cards on an arc: a swipe turns the row, the card in the centre is the chosen colour; a tap on a
 * side card brings it to the centre. Every card has the colour's name under its sample (rule 2, 3rd exception — only in a colour choice).
 * «All colours» opens the same list as `ColorField` (with search from 13) — the way for a long palette and for VoiceOver users. The
 * screen reader hears one adjustable control: «Цвет: <name>, N из M», swipe up / down to change. Reduced motion: no inertia, at once.
 * The math is `arcPickerRule.ts` (unit-tested, rule 27а).
 */
export function ArcColorPicker<K extends string>({
  colors,
  value,
  onChange,
  title,
  testID = "arc-picker",
}: {
  colors: ColorChoice<K>[];
  value: K | null | undefined;
  onChange: (k: K) => void;
  /** the title of the «all colours» list (the field's label: «Цвет») */
  title: string;
  testID?: string;
}) {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const keys = colors.map((x) => x.key);
  const n = colors.length;
  const [index, setIndex] = useState(() => indexAfterChange(keys, value, 0));
  const indexRef = useRef(index);
  indexRef.current = index;
  const pos = useSharedValue(index);
  const start = useRef(index);
  const dragging = useRef(false);
  const [listOpen, setListOpen] = useState(false);

  const goTo = (i: number, o: { velocity?: number; tell?: boolean } = {}) => {
    const to = clampIndex(i, n);
    pos.value = reduce ? to : withSpring(to, { ...motion.spring, velocity: o.velocity ?? 0 });
    if (to !== indexRef.current) {
      setIndex(to);
      indexRef.current = to;
      haptics.selection();
    }
    if (o.tell !== false && colors[to] && colors[to].key !== value) onChange(colors[to].key);
  };

  // the value or the palette changed outside (a re-render, a pick from the list): the same colour stays in the centre, no reset to 0
  const keySig = keys.join("|");
  useEffect(() => {
    if (dragging.current) return;
    const to = indexAfterChange(keys, value, indexRef.current);
    if (to !== indexRef.current || Math.round(pos.value) !== to) {
      setIndex(to);
      indexRef.current = to;
      pos.value = reduce ? to : withSpring(to, motion.spring);
    }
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
      pos.value = dragPos(start.current, e.translationX, SPACING, n);
    },
    onDeactivate: (e) => {
      dragging.current = false;
      const at = dragPos(start.current, e.translationX, SPACING, n);
      goTo(snapIndex(at, e.velocityX, SPACING, n, { reduceMotion: reduce }), { velocity: -e.velocityX / SPACING });
    },
  });

  const cur = colors[index];
  const where = a11yPosition(index, n);
  const said = cur ? t("ui.arcPicker.a11y", { name: cur.label, n: String(where.n), of: String(where.of) }) : title;

  return (
    <View testID={testID} style={{ gap: space[3] }}>
      <GestureDetector gesture={pan}>
        <View
          testID={`${testID}-row`}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={said}
          accessibilityHint={t("ui.arcPicker.hint")}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) => goTo(index + (e.nativeEvent.actionName === "increment" ? 1 : -1))}
          style={{ height: A.row.h, alignItems: "center", overflow: "hidden" }}
        >
          {colors.map((x, i) =>
            Math.abs(i - index) <= VISIBLE_STEPS + 1 ? (
              <ArcCard key={x.key} i={i} pos={pos} color={x} chosen={i === index} onPress={() => goTo(i)} testID={`${testID}-card-${x.key}`} />
            ) : null,
          )}
        </View>
      </GestureDetector>
      <View style={{ alignItems: "center" }}>
        <Button variant="ghost" size="sm" icon="list" label={t("ui.arcPicker.all")} onPress={() => setListOpen(true)} testID={`${testID}-all`} />
      </View>
      <PickerSheet
        visible={listOpen}
        title={title}
        items={colorItems(colors)}
        value={cur?.key}
        search={n >= component.select.searchFrom}
        onSelect={(k) => {
          setListOpen(false);
          goTo(keys.indexOf(k));
        }}
        onClose={() => setListOpen(false)}
        testID={`${testID}-list`}
      />
    </View>
  );
}

function ArcCard<K extends string>({ i, pos, color, chosen, onPress, testID }: { i: number; pos: SharedValue<number>; color: ColorChoice<K>; chosen: boolean; onPress: () => void; testID: string }) {
  const { c } = useTheme();
  const look = useAnimatedStyle(() => {
    const p = cardPose(i - pos.value, GEO, { minScale: A.minScale });
    return {
      opacity: p.opacity,
      zIndex: Math.round(100 - Math.abs(i - pos.value) * 10),
      transform: [{ translateX: p.x }, { translateY: p.y }, { rotate: `${p.rotateDeg}deg` }, { scale: p.scale }],
    };
  });
  return (
    <Animated.View style={[{ position: "absolute", top: space[2], width: A.card.w, height: A.card.h }, look]}>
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
          testID={color.hex ? "arc-swatch" : undefined}
          style={{
            height: A.swatch.h,
            borderRadius: radius.inner,
            borderWidth: component.hairline,
            borderColor: c.bd,
            backgroundColor: color.hex ?? c.surf2,
          }}
        />
        <T v="caption" w="semibold" center numberOfLines={2}>
          {color.label}
        </T>
      </Press>
    </Animated.View>
  );
}
