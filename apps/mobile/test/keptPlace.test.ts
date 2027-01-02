/** #5172: the kept search and place come back only to a tab press, and only to the same company and person. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const load = () => import("../src/nav/keptPlace");
beforeEach(() => void vi.resetModules());

const left = async () => {
  const m = await load();
  m.shownPlace("a:", "/invoice");
  m.keepPlace("a:", "/invoice", { q: "oak" });
  m.keepPlace("a:", "/invoice", { y: 400 });
  return m;
};

describe("keptPlace", () => {
  it("a tab press gets the search and the place back, the query of the address aside", async () => {
    const m = await left();
    m.armPlace("/invoice?x=1");
    expect(m.placeFor("a:", "/invoice")).toEqual({ q: "oak", y: 400 });
    // a screen may ask twice before it is shown
    expect(m.placeFor("a:", "/invoice")).toEqual({ q: "oak", y: 400 });
  });

  it("opened another way — clean, and what was kept is gone", async () => {
    const m = await left();
    expect(m.placeFor("a:", "/invoice")).toEqual({ q: "", y: 0 });
    m.shownPlace("a:", "/invoice");
    m.armPlace("/invoice");
    expect(m.placeFor("a:", "/invoice")).toEqual({ q: "", y: 0 });
  });

  it("another company or person sees nothing", async () => {
    const m = await left();
    m.armPlace("/invoice");
    expect(m.placeFor("b:", "/invoice")).toEqual({ q: "", y: 0 });
  });

  it("a press that opened no new screen is used up", async () => {
    const m = await left();
    m.armPlace("/invoice");
    m.usedPress("/invoice");
    expect(m.placeFor("a:", "/invoice")).toEqual({ q: "", y: 0 });
  });

  it("the «0» of a list a tab has taken off is not a place; on the screen the top is", async () => {
    const m = await load();
    expect([m.isPlace(0, false), m.isPlace(400, false), m.isPlace(0, true), m.isPlace(400, true)]).toEqual([false, true, true, true]);
  });
});
