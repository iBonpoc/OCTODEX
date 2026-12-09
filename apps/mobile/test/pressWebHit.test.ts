import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { component } from "@octo/design-tokens";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Pressable: () => null, Text: () => null, View: () => null }));
vi.mock("react-native-reanimated", () => ({ default: { View: () => null }, useAnimatedStyle: () => ({}), useReducedMotion: () => false, useSharedValue: () => ({ value: 1 }), withSpring: () => 1, withTiming: () => 1 }));
vi.mock("react-native-svg", () => ({ default: () => null, Defs: () => null, G: () => null, Mask: () => null, Path: () => null }));
vi.mock("@/theme/ThemeProvider", () => ({ useTheme: () => ({ c: {} }) }));

import { hitSlopFor, webHitPad } from "@/ui/primitives";

/** #3902 (rule 3): on the web `hitSlop` does nothing — `Press` draws the slop itself, so the zone is 44 there too */
describe("Press: the touch zone on the web (#3902)", () => {
  it("a small control gets a layer out to 44 on every side", () => {
    const hit = component.button.hit;
    expect(hit).toBe(44);
    for (const v of [component.help.visible, component.chip.h, 24, 32, 36, 40]) {
      const pad = webHitPad(v);
      expect(pad, `visible ${v}`).not.toBeNull();
      expect(v + 2 * (pad ?? 0), `visible ${v}: the zone`).toBe(hit);
      expect(pad).toBe(hitSlopFor(v).top); // the same slop the phone gets
    }
  });
  it("a control of 44 and more, or with no visible height, gets nothing", () => {
    expect(webHitPad(44)).toBeNull();
    expect(webHitPad(48)).toBeNull();
    expect(webHitPad(undefined)).toBeNull();
  });
  it("Press draws the layer on the web only, under the content (guards the guard)", () => {
    const src = readFileSync(new URL("../src/ui/primitives.tsx", import.meta.url), "utf8");
    const body = src.slice(src.indexOf("export function Press("));
    expect(body).toMatch(/Platform\.OS === "web" \? webHitPad\(visibleHeight\)/);
    const zone = body.indexOf('testID="press-hit-zone"');
    const content = body.indexOf("<Animated.View");
    expect(zone).toBeGreaterThan(0);
    expect(zone).toBeLessThan(content); // first child: painted under the visible control, the look does not change
    expect(body.slice(zone, zone + 200)).toMatch(/position: "absolute", top: -webPad, bottom: -webPad, left: -webPad, right: -webPad/);
  });
});
