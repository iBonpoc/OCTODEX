/**
 * #5314 (two old mistakes, a wrong order today): what the person picked for the downspout in «Новый чертёж» / «Для новых» is what is drawn —
 * the gutter's colour and the 3×4 of a 6″ gutter (#767) come only where nothing was picked.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => {} } }));
import { DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { addDownspout } from "../src/modules/gutters/canvas/edit";
import { commitAuto } from "../src/modules/gutters/canvas/autoDs";
import { dsFor, likeElement, newDefaultsFromJson, patchDs, patchRun, runFor, type NewDefaults } from "../src/modules/gutters/canvas/toolDefaults";
import { choicesFor } from "../src/modules/gutters/settings";
import type { Drawing } from "../src/modules/gutters/geometry";

const ch = choicesFor({}); // the company set no downspout size itself
const line = (nd: NewDefaults): Drawing => ({ runs: [{ id: "r", a: [0, 0], b: [240, 0], attrs: runFor(ch, 1, nd) }], downspouts: [] });
const put = (nd: NewDefaults) => addDownspout(line(nd), "d", [60, 0], 36, dsFor(ch, nd) as never, ch).downspouts[0]!;
/** by the program, as the first gutter of a drawing is drawn */
const auto = (nd: NewDefaults) => { let n = 0; return commitAuto(line(nd), { runs: [], downspouts: [] }, false, { spacingIn: 480, edgeIn: 36, attrs: dsFor(ch, nd) as never, ch, newId: () => `a${n++}` }).downspouts[0]!; };
const white6 = patchRun(ch, patchRun(ch, {}, { size: "6" }), { finish: "painted", color: "white" });

describe("the downspout as picked in the window (#5314)", () => {
  it("a colour of its own stays: Brown on a White gutter — put by hand and by the program", () => {
    const nd = patchDs(ch, white6, { finish: "painted", color: "brown" });
    expect([put(nd).color, auto(nd).color]).toEqual(["brown", "brown"]);
  });
  it("bare (Mill) picked on a painted gutter stays bare", () => {
    expect(put(patchDs(ch, white6, { finish: "mill" })).finish).toBe("mill");
  });
  it("2×3 picked on a 6″ gutter stays 2×3, though the company set no size — by hand and by the program", () => {
    const nd = patchDs(ch, white6, { size: "2x3" });
    expect([put(nd).size, auto(nd).size]).toEqual(["2x3", "2x3"]);
  });
  it("both survive the measurement's own store (server, another phone)", () => {
    const nd = patchDs(ch, patchDs(ch, white6, { size: "2x3" }), { finish: "painted", color: "brown" });
    const s = put(newDefaultsFromJson(JSON.parse(JSON.stringify(nd)))!);
    expect([s.size, s.color]).toEqual(["2x3", "brown"]);
  });
  it("White picked by its name stays White when the gutter becomes Brown; «Как у gutter» follows it", () => {
    const brown = (nd: NewDefaults) => patchRun(ch, nd, { finish: "painted", color: "brown" });
    const named = patchDs(ch, white6, { finish: "painted", color: "white" });
    expect(put(brown(named)).color).toBe("white");
    expect(put(brown(patchDs(ch, named, { finish: "painted", color: "white", chosen: "@run" }))).color).toBe("brown");
  });
  it("«Новые — так же»: a colour that is not its gutter's goes to the next ones; its gutter's own follows the next gutter", () => {
    const run = { ...DEFAULT_RUN_ATTRS, finish: "painted" as const, color: "white" };
    const like = (color: string) => likeElement(ch, patchRun(ch, {}, { finish: "painted", color: "black" }), { kind: "ds", attrs: { ...dsFor(ch), finish: "painted", color }, run });
    expect([put(like("brown")).color, put(like("white")).color]).toEqual(["brown", "black"]);
  });
  it("nothing picked — as before: the gutter's colour, 3×4 on 6″; another kind picked forgets the size of the old one", () => {
    expect(put(white6)).toMatchObject({ size: "3x4", color: "white" });
    const back = patchDs(ch, patchDs(ch, patchDs(ch, white6, { size: "2x3" }), { shape: "round" }), { shape: "rect" });
    expect(put(back).size).toBe("3x4");
  });
  it("the note of what was picked stays with «для новых», never on a drawn downspout", () => {
    expect("chosen" in put(patchDs(ch, white6, { size: "2x3" }))).toBe(false);
  });
  it("«Новые — так же» of a downspout with another elbow: 2×3 and White picked before stay picked — the next one on a Brown 6″ gutter", () => {
    const picked = patchDs(ch, patchDs(ch, {}, { size: "2x3" }), { finish: "painted", color: "white" });
    const run5 = { ...DEFAULT_RUN_ATTRS, size: "5", finish: "painted" as const, color: "white" };
    const like = likeElement(ch, picked, { kind: "ds", attrs: { ...dsFor(ch), size: "2x3", finish: "painted", color: "white", elbows: [{ style: "B", qty: 2 }] }, run: run5 });
    expect(like.ds!.elbows).toEqual([{ style: "B", qty: 2 }]);
    expect(put(patchRun(ch, like, { size: "6", finish: "painted", color: "brown" }))).toMatchObject({ size: "2x3", color: "white" });
    // a value the sample changed to its gutter's own is no pick any more
    const now = likeElement(ch, patchDs(ch, {}, { finish: "painted", color: "brown" }), { kind: "ds", attrs: { ...dsFor(ch), finish: "painted", color: "white" }, run: run5 });
    expect(now.ds!.chosen).toBeUndefined();
  });
  it("Brown → copper → aluminum: the colour went with the copper, its note too — the gutter's colour again, not Mill; Mill picked stays", () => {
    const round = (nd: NewDefaults) => put(patchDs(ch, patchDs(ch, nd, { material: "copper" }), { material: "aluminum" }));
    expect(round(patchDs(ch, white6, { finish: "painted", color: "brown" }))).toMatchObject({ finish: "painted", color: "white" });
    expect(round(patchDs(ch, white6, { finish: "mill" })).finish).toBe("mill");
  });
  it("a drawn downspout that carries the note (an older build copied it) never passes it on", () => {
    const run = { ...DEFAULT_RUN_ATTRS, size: "6", finish: "painted" as const, color: "white" };
    const nd = likeElement(ch, {}, { kind: "ds", attrs: { ...dsFor(ch), size: "3x4", finish: "painted", color: "white", chosen: "size color" }, run });
    expect(nd.ds!.chosen).toBeUndefined();
  });
});
