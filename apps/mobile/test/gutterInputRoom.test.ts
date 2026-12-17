/**
 * #2331 (the length window with the keyboard cut its «Далее / Отменить / Применить»): the input window's room (GORIX-DS Б1а). The window is
 * pinned under the safe area and only SHRINKS for the keyboard (iOS counts the «Далее» bar — the input accessory — in the keyboard's
 * frame): on the phones we support, upright, with the number pad up, it still holds its padding, one field of the body (the body scrolls)
 * and the row of buttons — so «Отменить / Применить» are never under the keys. iOS gives the keyboard's height before it slides in.
 */
import { describe, expect, it } from "vitest";
import { component, space } from "@octo/design-tokens";
import { inputRoom, keyboardEvents } from "../src/modules/gutters/draw/inputRoom";
import { NEST_OUTERS } from "../src/ui/nestedRadiusPairs";

// what must stay in view: the window's padding, one field of the body (the rest scrolls), the gap, the row of buttons
const need = NEST_OUTERS.inputWindow.pad * 2 + component.button.hit + space[3] + component.button.hit;
// upright phones: screen height, the safe area above, the number pad with the «Далее» bar (iOS frames them together)
const PHONES = [
  { name: "iPhone SE (375×667)", h: 667, top: 20, kb: 216 + 44 },
  { name: "iPhone 13 mini (375×812)", h: 812, top: 50, kb: 291 + 44 },
  { name: "iPhone 15 (390×844)", h: 844, top: 59, kb: 291 + 44 },
  { name: "iPhone 15 Pro Max (430×932)", h: 932, top: 59, kb: 301 + 44 },
  { name: "Android small (360×640)", h: 640, top: 24, kb: 260 },
];

describe("unit:gutterInputRoom — the input window keeps its buttons over the keyboard (#2331)", () => {
  for (const ph of PHONES)
    it(`${ph.name}: with the number pad up the window still holds a field and «Отменить / Применить»`, () => {
      const room = inputRoom(ph.h, ph.top, ph.kb);
      expect(room).toBeGreaterThanOrEqual(need);
      // and it ends above the keys: top inset + gap + room + gap = the keyboard's top
      expect(ph.top + space[6] + room + space[4]).toBe(ph.h - ph.kb);
    });
  it("no keyboard: the whole screen under the safe area", () => expect(inputRoom(844, 59, 0)).toBe(844 - 59 - space[6] - space[4]));
  it("a keyboard taller than the screen never gives a negative room", () => expect(inputRoom(400, 20, 600)).toBe(0));
  it("iOS sets the room before the keys slide in (will), Android and the web after (did)", () => {
    expect(keyboardEvents("ios")).toEqual({ show: "keyboardWillShow", hide: "keyboardWillHide" });
    expect(keyboardEvents("android")).toEqual({ show: "keyboardDidShow", hide: "keyboardDidHide" });
    expect(keyboardEvents("web")).toEqual({ show: "keyboardDidShow", hide: "keyboardDidHide" });
  });
});
