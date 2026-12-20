import { useEffect, useRef, useState, type ReactNode } from "react";
import { Platform, View } from "react-native";
import { component, motion } from "@octo/design-tokens";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { T } from "./primitives";
import { tipShows } from "./tooltipRules";

/**
 * `useTooltip` — the one hover tip of the app (DS Б6, Н-51; #4864; was a copy in `ToolButton`): the control's word over (or under) it,
 * `component.tip` (13, padding 8 / 4, up to 220 wide, gap 6), `ov` plate with the hairline. A mouse shows it after `motion.tipDelayMs` 500 and it
 * goes at once on leaving; a keyboard focus shows it at once; a phone shows none by hover (no mouse). `longPress()` is the touch way (the canvas
 * toolbar): the tip stays `motion.longPressMs × 3`. Put `events` on the control (web props) and `bubble` inside the same box.
 */
export function useTooltip(label: string, opts: { below?: boolean; size: number }) {
  const { c } = useTheme();
  const { device } = useDevice();
  const [hovered, setHovered] = useState(false);
  const [focusedByKey, setFocusedByKey] = useState(false);
  const [touched, setTouched] = useState(false);
  const wait = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // a finger tap fires an emulated mouseenter with no mouseleave: the mouse events right after a touch are not a mouse
  const lastTouch = useRef(0);
  useEffect(() => () => { if (wait.current) clearTimeout(wait.current); if (touchTimer.current) clearTimeout(touchTimer.current); }, []);
  const web = Platform.OS === "web";
  const events = web
    ? ({
        onTouchStart: () => {
          lastTouch.current = Date.now();
        },
        onMouseEnter: () => {
          if (Date.now() - lastTouch.current < component.tip.touchIgnoreMs) return;
          if (wait.current) clearTimeout(wait.current);
          wait.current = setTimeout(() => setHovered(true), motion.tipDelayMs);
        },
        onMouseLeave: () => {
          if (wait.current) clearTimeout(wait.current);
          setHovered(false);
        },
        // a key focus only (a mouse press also focuses: `:focus-visible` tells them apart)
        onFocus: (e: { currentTarget?: { matches?: (s: string) => boolean } }) => setFocusedByKey(!!e.currentTarget?.matches?.(":focus-visible")),
        onBlur: () => setFocusedByKey(false),
        // Esc puts the tip away (WCAG 1.4.13)
        onKeyDown: (e: { key?: string }) => {
          if (e.key !== "Escape") return;
          if (wait.current) clearTimeout(wait.current);
          setHovered(false);
          setFocusedByKey(false);
        },
      } as object)
    : {};
  const longPress = () => {
    setTouched(true);
    if (touchTimer.current) clearTimeout(touchTimer.current);
    touchTimer.current = setTimeout(() => setTouched(false), motion.longPressMs * 3);
  };
  const shown = tipShows(device, { hovered, focusedByKey, touched });
  const bubble: ReactNode = shown ? (
    <View
      pointerEvents="none"
      testID="tooltip"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        position: "absolute",
        [opts.below ? "top" : "bottom"]: opts.size + component.tip.gap,
        alignSelf: "center",
        maxWidth: component.tip.max,
        paddingVertical: component.tip.py,
        paddingHorizontal: component.tip.px,
        borderRadius: component.tip.radius,
        backgroundColor: c.ov,
        borderWidth: component.hairline,
        borderColor: c.bd,
      }}
    >
      <T v="caption" w="semibold" style={{ fontSize: component.tip.fs }}>{label}</T>
    </View>
  ) : null;
  return { events, longPress, bubble };
}
