import { describe, expect, it } from "vitest";
import { motion } from "@octo/design-tokens";
import { focusPlan } from "../src/ui/fieldFocus";

// #691 (founder 09.11): the length sheet opened on an iPhone without the number selected. Before: the input's own
// autoFocus on every platform (lost while the sheet slides in) and no selection by hand.
describe("a field that opens in a sheet takes the focus (#691)", () => {
  it("iOS / Android: no own autoFocus — focus once the sheet is up, select all by hand", () => {
    for (const os of ["ios", "android"]) {
      expect(focusPlan(os, { autoFocus: true, selectOnFocus: true })).toEqual({ autoFocus: false, focusAfterMs: motion.durSlow + motion.durPress, selectByHand: true, retryAfterMs: null });
    }
  });
  it("the web: the input's own autoFocus and select on focus, and one look again once the window is up (#3928)", () => {
    expect(focusPlan("web", { autoFocus: true, selectOnFocus: true })).toEqual({ autoFocus: true, focusAfterMs: null, selectByHand: false, retryAfterMs: motion.durSlow });
    expect(focusPlan("web", { autoFocus: true, readOnly: true }).retryAfterMs).toBeNull();
    expect(focusPlan("web", {}).retryAfterMs).toBeNull();
  });
  it("read-only or no autoFocus: no focus", () => {
    expect(focusPlan("ios", { autoFocus: true, readOnly: true }).focusAfterMs).toBeNull();
    expect(focusPlan("ios", {}).focusAfterMs).toBeNull();
    expect(focusPlan("ios", { selectOnFocus: true }).selectByHand).toBe(true);
  });
});

// #2469: the late select (a moment after the focus) never takes what was typed since — «150» over a price stays «150», «12» over
// «1» stays «12» (a keystroke counts, not the text: «1» typed over «1» leaves the same text)
import { lateSelectOk } from "../src/ui/fieldFocus";
describe("the late select (#2469)", () => {
  it("selects again while nothing has been typed since the focus", () => {
    expect(lateSelectOk(false, true)).toBe(true);
  });
  it("never after a key was typed — even one that left the same text («1» over «1»)", () => {
    expect(lateSelectOk(true, true)).toBe(false);
  });
  it("never once the field has lost the focus", () => {
    expect(lateSelectOk(false, false)).toBe(false);
  });
});

// #3928 (09.12.2026): on the site the length window faded in and the focus stayed on its backdrop «Закрыть»: the field was hidden at its
// autoFocus, the Modal's focus trap took the first button. The field takes the focus back only from nowhere or from the backdrop.
import { autoFocusLost } from "../src/ui/fieldFocus";
describe("the web's autoFocus lost to the backdrop (#3928)", () => {
  const seen = (o: Partial<{ tag: string; role: string | null; text: string; coversWindow: boolean }>) => ({ tag: "BUTTON", role: "button", text: "", coversWindow: false, ...o });
  it("nowhere (the page) — lost", () => {
    expect(autoFocusLost(null)).toBe(true);
    expect(autoFocusLost(seen({ tag: "BODY", role: null }))).toBe(true);
  });
  it("the backdrop: a button with no words over the whole window — lost", () => {
    expect(autoFocusLost(seen({ coversWindow: true }))).toBe(true);
  });
  it("the person's own choice is kept: another field, a button with words, a small icon button", () => {
    expect(autoFocusLost(seen({ tag: "INPUT", role: null }))).toBe(false);
    expect(autoFocusLost(seen({ text: "Применить", coversWindow: true }))).toBe(false);
    expect(autoFocusLost(seen({}))).toBe(false);
  });
});

it("#5571: typed in and left — the focus is not taken back", () => {
  expect(autoFocusLost(null)).toBe(true);
  expect(autoFocusLost(null, true)).toBe(false);
});
