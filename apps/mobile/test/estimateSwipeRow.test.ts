import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, type ReactElement, type ReactNode } from "react";
// @ts-expect-error — the app has no types of react-dom; only its server render is used, to draw the row without a phone
import { renderToStaticMarkup } from "react-dom/server";

/**
 * #5146 п.2 (founder 23.12: «нужно ждать, чтобы отменить это. Или снова включить»): the buttons under a row must work again as soon
 * as the person opens it again. The closing spring of the library says «closed» only when it runs to its end — a new drag over a
 * closing row cuts it short, and the lock stayed shut. The row is drawn with a stand-in swipeable that keeps its callbacks.
 */
let swipeable: Record<string, any> = {};
vi.mock("react-native", () => ({ Dimensions: { get: () => ({ height: 800 }) }, Platform: { OS: "ios" }, View: "div" }));
vi.mock("react-native-gesture-handler/ReanimatedSwipeable", () => ({
  default: (props: Record<string, any>) => {
    swipeable = props;
    return null;
  },
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: "div" },
  runOnJS: (f: unknown) => f,
  useAnimatedStyle: () => ({}),
  useReducedMotion: () => false,
  useSharedValue: (v: unknown) => ({ value: v }),
  withSequence: () => 0,
  withTiming: () => 0,
}));
vi.mock("@/features/estimate/swipeHint", () => ({ HINT_LEFT: 1, HINT_RIGHT: 1, swipedByHand: () => {} }));
vi.mock("@/theme/ThemeProvider", () => ({ useTheme: () => ({ c: { status: { bad: {} } } }) }));
vi.mock("@/ui/primitives", () => ({ Icon: () => null, Press: () => null, T: () => null }));

const { SwipeRow } = await import("@/features/estimate/SwipeRow");

const acted = vi.fn();
const press = () => {
  const box = swipeable.renderLeftActions() as ReactElement<{ children: ReactElement<{ onPress: () => void }>[] }>;
  box.props.children[0]!.props.onPress();
};

beforeEach(() => {
  acted.mockClear();
  renderToStaticMarkup(createElement(SwipeRow, { left: [{ key: "hide", label: "Hide", icon: "eye" }], right: [], onAct: acted, children: null as ReactNode }));
});

describe("the buttons of a swiped estimate row", () => {
  it("#1286: a second press before the row has closed does nothing", () => {
    press();
    press();
    expect(acted).toHaveBeenCalledTimes(1);
  });
  it("work again after the row has closed", () => {
    press();
    swipeable.onSwipeableClose();
    press();
    expect(acted).toHaveBeenCalledTimes(2);
  });
  it("#5146: work when the row is opened again before its closing ran to the end (no «closed» comes)", () => {
    press();
    swipeable.onSwipeableWillOpen();
    press();
    expect(acted).toHaveBeenCalledTimes(2);
  });
});
