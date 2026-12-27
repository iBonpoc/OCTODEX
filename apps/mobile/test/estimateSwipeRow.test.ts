import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, type ReactNode } from "react";
// @ts-expect-error — the app has no types of react-dom; only its server render is used, to draw the row without a phone
import { renderToStaticMarkup } from "react-dom/server";
import { fullSwipeRuns } from "@/features/estimateRows";

/**
 * The swipe of an estimate row, drawn with a stand-in swipeable that keeps its props:
 * - #5146 (founder 26.12: «провести пальцем слева направо… позиция скрылась»): there is one on the web under a finger, none with a
 *   mouse; a full swipe right runs «Скрыть» of a $0 line and «Показать», never «Скрыть» of a priced one;
 * - #5146 п.2: the buttons under a row work again as soon as the person opens it again. The closing spring of the library says
 *   «closed» only when it runs to its end — a new drag over a closing row cuts it short, and the lock stayed shut.
 */
let swipeable: Record<string, any> | null = null;
let presses: Record<string, () => void> = {};
const env = { os: "ios", fine: false };
vi.mock("react-native", () => ({
  Dimensions: { get: () => ({ height: 800 }) },
  Platform: {
    get OS() {
      return env.os;
    },
  },
  View: "div",
}));
vi.mock("react-native-gesture-handler/ReanimatedSwipeable", () => ({
  default: (props: Record<string, any>) => {
    swipeable = props;
    return null;
  },
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: "div" },
  runOnJS: (f: unknown) => f,
  useAnimatedReaction: () => {},
  useAnimatedStyle: () => ({}),
  useReducedMotion: () => false,
  useSharedValue: (v: unknown) => ({ value: v }),
  withSequence: () => 0,
  withTiming: () => 0,
}));
vi.mock("@/features/estimate/swipeHint", () => ({ HINT_LEFT: 1, HINT_RIGHT: 1, swipedByHand: () => {} }));
vi.mock("@/features/SortableList", () => ({ useRowCover: () => null }));
vi.mock("@/theme/ThemeProvider", () => ({ useTheme: () => ({ c: { status: { bad: {} } } }) }));
vi.mock("@/ui/pointer", () => ({ finePointer: () => env.fine }));
vi.mock("@/ui/haptics", () => ({ haptics: { light: () => {} } }));
vi.mock("@/ui/primitives", () => ({
  Icon: () => null,
  T: () => null,
  Press: (p: { testID: string; onPress: () => void }) => {
    presses[p.testID] = p.onPress;
    return null;
  },
}));

const { SwipeRow } = await import("@/features/estimate/SwipeRow");

const acted = vi.fn();
const draw = () => {
  swipeable = null;
  renderToStaticMarkup(createElement(SwipeRow, { left: [{ key: "hide", label: "Hide", icon: "eye", full: true, testID: "hide" }], right: [], onAct: acted, children: null as ReactNode }));
};
const press = () => {
  presses = {};
  renderToStaticMarkup(swipeable!.renderLeftActions(null, { value: 0 }));
  presses.hide!();
};

beforeEach(() => {
  env.os = "ios";
  env.fine = false;
  acted.mockClear();
});

describe("where an estimate row can be swiped (#5146)", () => {
  it.each([
    ["ios", false, true],
    ["web", false, true],
    ["web", true, false],
  ])("%s, mouse %s → swipe %s", (os, fine, swipe) => {
    env.os = os;
    env.fine = fine;
    draw();
    expect(!!swipeable).toBe(swipe);
  });
  it("a full swipe right: «Скрыть» only of a $0 line, «Показать» always, nothing else", () => {
    expect(fullSwipeRuns("hide", { unitPriceCents: 0 })).toBe(true);
    expect(fullSwipeRuns("hide", { unitPriceCents: 100 })).toBe(false);
    expect(fullSwipeRuns("show", { unitPriceCents: 100 })).toBe(true);
    expect(fullSwipeRuns("delete", { unitPriceCents: 0 })).toBe(false);
    expect(fullSwipeRuns("replace", { unitPriceCents: 0 })).toBe(false);
  });
});

describe("the buttons of a swiped estimate row", () => {
  beforeEach(draw);
  it("#1286: a second press before the row has closed does nothing", () => {
    press();
    press();
    expect(acted).toHaveBeenCalledTimes(1);
  });
  it("work again after the row has closed", () => {
    press();
    swipeable!.onSwipeableClose();
    press();
    expect(acted).toHaveBeenCalledTimes(2);
  });
  it("#5146: work when the row is opened again before its closing ran to the end (no «closed» comes)", () => {
    press();
    swipeable!.onSwipeableWillOpen();
    press();
    expect(acted).toHaveBeenCalledTimes(2);
  });
});
