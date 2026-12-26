/**
 * The slider (GORIX-DS А6.4, #3557): one number by a pull — a share, a transparency — where the eye follows what changes, not the figure.
 * A track with the part done in `ink`, a knob of the switch's shape (rule 1: a square with the role's radius), the whole height 44 answers:
 * a tap anywhere takes the knob there, a sideways pull moves it; a finger that goes up or down from it scrolls the page and changes nothing (#5358). `onChange` — every step under the finger, `onEnd` — let go: what is kept.
 * The keys of the web: arrows — a step, Page — ten, Home / End — the ends (sliderRule.ts).
 */
import { useRef, useState } from "react";
import { Platform, View } from "react-native";
import { GestureDetector, usePanGesture, useSimultaneousGestures, useTapGesture } from "react-native-gesture-handler";
import { component, radius, size, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { webTouch } from "./dragTouch";
import { haptics } from "./haptics";
import { knobAt, keyValue, onStep, valueAt, type Range } from "./sliderRule";
import { toggleShape } from "./toggleShape";

const KNOB = space[6];
const TRACK = space[1];
const SLOP = component.sheetBodySlop;
/** a finger may rest on the track before it lets go: still a tap, ms */
const REST = 60_000;

export function Slider({ value, min = 0, max = 100, step = 1, label, valueText, onChange, onEnd, disabled, testID }: Partial<Range> & { value: number; label: string; /** the value in words, for a screen reader: «40 %» */ valueText: string; onChange: (v: number) => void; onEnd?: (v: number) => void; disabled?: boolean; testID?: string }) {
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const r: Range = { min, max, step };
  const last = useRef(value);
  const cb = useRef({ onChange, onEnd, r, w });
  cb.current = { onChange, onEnd, r, w };
  const put = (v: number) => {
    if (v === last.current) return;
    if (v === cb.current.r.min || v === cb.current.r.max) haptics.selection();
    last.current = v;
    cb.current.onChange(v);
  };
  const pan = usePanGesture({
    runOnJS: true,
    enabled: !disabled,
    activeOffsetX: [-SLOP, SLOP],
    failOffsetY: [-SLOP, SLOP],
    // @ts-expect-error RNGH takes it (`allowedNativeProps`), its config type does not say so
    touchAction: webTouch("pan-y"),
    onActivate: (e) => { last.current = value; put(valueAt(e.x, cb.current.w, KNOB, cb.current.r)); },
    onUpdate: (e) => put(valueAt(e.x, cb.current.w, KNOB, cb.current.r)),
    onDeactivate: () => cb.current.onEnd?.(last.current),
  });
  const set = (v: number | null) => {
    if (v === null || disabled) return;
    last.current = value;
    put(v);
    onEnd?.(v);
  };
  const tap = useTapGesture({
    runOnJS: true,
    enabled: !disabled,
    maxDistance: SLOP,
    maxDuration: REST,
    // @ts-expect-error as above
    touchAction: webTouch("pan-y"),
    onActivate: (e) => set(valueAt(e.x, cb.current.w, KNOB, cb.current.r)),
  });
  const both = useSimultaneousGestures(pan, tap);
  const at = knobAt(value, w, KNOB, r);
  return (
    <GestureDetector gesture={both}>
      <View
        testID={testID}
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ min, max, now: value, text: valueText }}
        // RN Web drops `accessibilityValue` (as in `arcColorPicker`)
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={valueText}
        accessibilityState={{ disabled: !!disabled }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => set(onStep(value + (e.nativeEvent.actionName === "increment" ? step : -step), r))}
        {...(Platform.OS === "web"
          ? ({ tabIndex: disabled ? -1 : 0, onKeyDown: (e: { key: string; preventDefault: () => void }) => { const v = keyValue(e.key, value, r); if (v !== null) { e.preventDefault(); set(v); } } } as object)
          : {})}
        style={{ height: size.hitMin, justifyContent: "center", opacity: disabled ? component.dimOpacity : 1 }}
      >
        <View pointerEvents="none" style={{ height: TRACK, borderRadius: radius.checkbox, backgroundColor: c.trackOff, overflow: "hidden" }}>
          <View style={{ width: at + KNOB / 2, height: TRACK, backgroundColor: c.ink }} />
        </View>
        <View pointerEvents="none" style={{ position: "absolute", left: at, width: KNOB, height: KNOB, borderRadius: toggleShape({ h: KNOB, knob: KNOB }).knob, backgroundColor: c.ink, borderWidth: component.hairline, borderColor: c.bg }} />
      </View>
    </GestureDetector>
  );
}
