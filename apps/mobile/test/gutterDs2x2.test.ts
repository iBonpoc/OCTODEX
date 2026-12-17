/**
 * #495 а (founder 09.11, 17.12 #4583 «А»): 2×2 is among the rectangular downspout sizes — first in the list (by size), but a new
 * downspout of a company that set no size stays the usual 2×3 (the default is never «the first offered» by that alone).
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { changeDs, DEFAULT_DS_SIZE, DS_SIZES } from "../src/modules/gutters/canvas/attrs";
import { addDownspout } from "../src/modules/gutters/canvas/edit";
import { choicesFor as readChoices } from "../src/modules/gutters/settings";

describe("#495 а: a 2×2 downspout", () => {
  it("С1: 2×2 is offered first among the rectangular sizes", () => {
    expect(DS_SIZES.rect).toEqual(["2x2", "2x3", "3x4", "4x5"]);
  });
  it("С1: a company with no size of its own: a new downspout is 2×3, not 2×2", () => {
    expect(DEFAULT_DS_SIZE.rect).toBe("2x3");
    expect(readChoices({} as never).ds.size).toBe("2x3");
  });
  it("a company that chose 2×2: a new downspout is 2×2", () => {
    expect(readChoices({ ds: { size: "2x2" } } as never).ds.size).toBe("2x2");
  });
  it("a company that turned 2×3 off: the nearest LARGER offered (3×4, as before 2×2 came) — never the thinner 2×2 by its place in the list", () => {
    // `off` keeps the sizes turned OFF in the settings
    expect(readChoices({ off: { dsSizes: { rect: ["2x3", "4x5"] } } } as never).ds.size).toBe("3x4");
    // only smaller ones left: the largest of them
    expect(readChoices({ off: { dsSizes: { rect: ["2x3", "3x4", "4x5"] } } } as never).ds.size).toBe("2x2");
  });
  it("a company's settings stored before 2×2: 2×2 is offered (it is not among its turned-off sizes)", () => {
    expect(readChoices({ off: { dsSizes: { rect: ["4x5"] } } } as never).offer.dsSizes.rect).toEqual(["2x2", "2x3", "3x4"]);
  });
  // code review #4602: changing the kind round → rectangular took the first size of the list — 2×2 now
  it("С1: round → rectangular gives 2×3, not 2×2 — with no company, a company whose default is round, one with 2×3 off", () => {
    const round = { shape: "round", size: "3", material: "aluminum" } as never;
    expect(changeDs(round, { shape: "rect" }).size).toBe("2x3");
    expect(changeDs(round, { shape: "rect" }, readChoices({ ds: { shape: "round", size: "4" } } as never)).size).toBe("2x3");
    expect(changeDs(round, { shape: "rect" }, readChoices({ ds: { shape: "round" }, off: { dsSizes: { rect: ["2x3"] } } } as never)).size).toBe("3x4");
    // the company's own rectangular default still wins
    expect(changeDs(round, { shape: "rect" }, readChoices({ ds: { shape: "rect", size: "2x2" } } as never)).size).toBe("2x2");
  });
  it("С1: a 6″ gutter's new downspout is 3×4 for a company with no size of its own (the rule of 2×3 → 3×4 still meets 2×3)", () => {
    const ch = readChoices({} as never);
    const d = { runs: [{ id: "r", a: [0, 0], b: [240, 0], attrs: { profile: "k", size: "6", material: "aluminum", color: "white", story: 1, hanger: "hidden" } }], downspouts: [] } as never;
    const out = addDownspout(d, "x", [120, 0], 10, { shape: ch.ds.shape, size: ch.ds.size, material: "aluminum" } as never, ch);
    expect(out.downspouts[0]!.size).toBe("3x4");
  });
});
