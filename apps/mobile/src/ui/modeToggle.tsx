import { useEffect } from "react";
import { View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";
import { component, motion, radius } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { Press, T } from "./primitives";
import { useReadOnly } from "./readOnly";
import { flipsAnywhere, toggleBox } from "./modeToggleRules";
import { toggleShape } from "./toggleShape";

/**
 * The switch of a totals row (DS §8.7а, #2954 — founder 26.11: «маленький переключатель… такой же должен быть, как тоггловый
 * переключатель. Просто процент влево, вправо доллар. По центру серый выключенный»): a toggle track with one cell per position
 * (`component.modeToggle`), the knob in the chosen one. A value on («%», «$») — the yellow track (`acc`) and the dark knob with its
 * sign (`onAcc` ≈ 18:1, as `Toggle`); off — the grey track (`track`) and the grey knob in the middle. The signs of the other
 * positions stay written on the track. Each position is its own radio (a press there picks it; the screen reader reads a radio
 * group). #4416 (founder 15.12: «один сплошной хит бокс, а не только сама точка»): the toggle's own box is the press zone — the
 * track's width × 44, the track centred in it, the positions splitting it with no gap and nothing outside it (`modeToggleRules`);
 * three positions — the third under the finger, a press on the chosen one changes nothing (a segmented control); two (the tax) — a
 * switch: a press anywhere flips it (`flipsAnywhere`; crm-review of #4416 — off keeps an old «по видам» setting, on asks again).
 */
export function ModeToggle<K extends string>({
  items,
  value,
  off,
  onChange,
  label,
  testID,
}: {
  /** the positions from left to right, each with its short sign («%», «Выкл.» is read, not drawn, «$») */
  items: { key: K; label: string; sign?: string }[];
  value: K;
  /** the position that turns the value off: the grey knob, no sign */
  off: K;
  onChange: (k: K) => void;
  /** what the group is a choice of — read with it */
  label: string;
  /** each position `<testID>-<key>` */
  testID?: string;
}) {
  const { c } = useTheme();
  const ro = useReadOnly();
  const reduce = useReducedMotion();
  const { cell, h, knob } = component.modeToggle;
  const shape = toggleShape(component.modeToggle);
  const idx = Math.max(0, items.findIndex((i) => i.key === value));
  const on = value !== off;
  const inset = (cell - knob) / 2;
  // #4416: the box is the zone — inside its own bounds (iOS never gives a child a touch outside its parent's)
  const box = toggleBox(items.length);
  const top = (box.h - h) / 2;
  const x = useSharedValue(idx * cell);
  useEffect(() => {
    const to = idx * cell;
    x.value = reduce ? to : withSpring(to, motion.spring);
  }, [idx, cell, reduce, x]);
  const a = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const sign = items[idx]?.sign;
  const flip = flipsAnywhere(items.length);
  const other = items.find((i) => i.key !== value);
  const content = (
    <>
      {/* the track, centred in the box (drawn only: the presses are the zones over the whole box, below) */}
      <View pointerEvents="none" style={{ position: "absolute", left: 0, top, width: box.w, height: h, borderRadius: shape.track, borderWidth: 1, borderColor: c.bd, backgroundColor: on ? c.acc : c.track, justifyContent: "center" }}>
      {/* the signs of the positions, written on the track (the chosen one is under the knob, which carries it) */}
      <View pointerEvents="none" style={{ position: "absolute", left: -1, top: 0, bottom: 0, flexDirection: "row" }}>
        {items.map((i) => (
          <View key={i.key} style={{ width: cell, alignItems: "center", justifyContent: "center" }}>
            {i.key === off && on ? (
              // a value on: the middle «Выкл.» keeps a quiet mark, so the place to press to turn it off is seen (design review)
              // `onAccMut` (#4416 design review: `onAcc` at `dimOpacity` ≈ 2.5:1 — the one hint where «off» is, graphics want 3:1)
              <View style={{ width: component.modeToggle.dot, height: component.modeToggle.dot, borderRadius: radius.round.dot, backgroundColor: c.onAccMut }} />
            ) : null}
            {i.sign ? (
              // on the yellow track the sign of the other position is quieter (only the knob's sign reads as chosen — crm-reviewer), but
              // read: `onAccMut` ≈ 6:1 (#4416 design review: `onAcc` at `dimOpacity` was ≈ 2.5:1)
              <T v="caption" w="semibold" style={{ color: on ? c.onAccMut : c.mut }}>
                {i.sign}
              </T>
            ) : null}
          </View>
        ))}
      </View>
      <Animated.View pointerEvents="none" style={[{ position: "absolute", left: inset - 1, width: knob, height: knob, borderRadius: shape.knob, backgroundColor: on ? c.onAcc : c.mut, alignItems: "center", justifyContent: "center" }, a]}>
        {on && sign ? (
          <T v="body" w="semibold" style={{ color: c.acc }}>
            {sign}
          </T>
        ) : null}
      </Animated.View>
      </View>
      {flip ? (
        // the switch's halves: no press of their own (the whole box flips), they keep the ids and say which half is chosen (e2e)
        <View style={{ position: "absolute", left: 0, top: 0, width: box.w, height: box.h, flexDirection: "row" }}>
          {items.map((i) => (
            <View
              key={i.key}
              testID={testID ? `${testID}-${i.key}` : undefined}
              accessible={false}
              {...({ "aria-checked": i.key === value, "aria-disabled": ro } as object)}
              style={{ width: cell, height: box.h }}
            />
          ))}
        </View>
      ) : (
        // #4416: three positions — the zones fill the whole box, `cell` × 44 each, side by side, no gap, nothing past the box; a press on
        // the chosen one changes nothing
        <View style={{ position: "absolute", left: 0, top: 0, width: box.w, height: box.h, flexDirection: "row" }}>
          {items.map((i) => (
            <Press
              key={i.key}
              testID={testID ? `${testID}-${i.key}` : undefined}
              onPress={() => i.key !== value && onChange(i.key)}
              disabled={ro}
              accessibilityRole="radio"
              accessibilityState={{ selected: i.key === value, disabled: ro }}
              // web: a radio is read by aria-checked
              {...({ "aria-checked": i.key === value } as object)}
              accessibilityLabel={i.label}
              style={{ width: cell, height: box.h }}
            >
              {null}
            </Press>
          ))}
        </View>
      )}
    </>
  );
  // two positions: the whole box is ONE switch (a press anywhere flips it); three: a radio group of thirds. One element type per
  // toggle for its life (the count of positions never changes), so the knob's animation is never remounted
  return flip ? (
    <Press
      testID={testID}
      onPress={() => other && onChange(other.key)}
      disabled={ro}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on, disabled: ro }}
      {...({ "aria-checked": on } as object)}
      style={{ width: box.w, height: box.h }}
    >
      {content}
    </Press>
  ) : (
    <View testID={testID} accessibilityRole="radiogroup" accessibilityLabel={label} style={{ width: box.w, height: box.h }}>
      {content}
    </View>
  );
}

/** the toggle's whole width (the row decides one line or two by it) */
export const modeToggleW = (n: number): number => toggleBox(n).w;
