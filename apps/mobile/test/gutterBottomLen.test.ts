/**
 * #4158 (founder 10.12: «когда я выбираю внизу extension, то оно должно спросить, сколько feet extension будет»): a bottom with a length —
 * extension, flex extension, drain — gets the company's length (4 ft by default) written out when it is picked or a new downspout takes it,
 * and the window asks for it under «Низ». Before it no screen set `bottom.lengthIn`: a flex or a drain went into the estimate as 0 ft.
 */
import { describe, expect, it } from "vitest";
import { computeGutterParts, DEFAULT_GUTTER_RULES, downspoutLengthIn } from "@octo/estimating-engine";
import { addDownspout, addRun } from "../src/modules/gutters/canvas/edit";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { BOTTOM_HAS_LEN, BOTTOM_LEN_FT, bottomLenFt, bottomPicked, choicesFor, newDsAttrs, readRules, RULE_NUMS } from "../src/modules/gutters/settings";
import { toMeasurement, type Drawing } from "../src/modules/gutters/geometry";
import type { DsAttrs } from "../src/modules/gutters/canvas/attrs";

const run = addRun({ runs: [], downspouts: [] }, "r1", [0, 0], [240, 0], DEFAULT_RUN_ATTRS);
const withDs = (attrs: DsAttrs): Drawing => addDownspout(run, "d1", [120, 0], 36, attrs);
const bottomFt = (d: Drawing, part: string) => {
  const line = computeGutterParts(toMeasurement(d)).parts.find((p) => p.section === "ds_bottom" && p.attrs.part === part);
  return line ? Number(line.qty) : 0;
};

describe("the length of a downspout's bottom (#4158)", () => {
  it("С1. the money: a new downspout with the company's bottom «Flex extension» — 4 ft for the crew, one piece in the estimate (#4191)", () => {
    const ch = choicesFor({ ds: { bottom: "flex" } });
    expect(ch.ds.bottomLenFt).toBe(4);
    const a = newDsAttrs(ch);
    expect(a.bottom).toEqual({ kind: "flex", lengthIn: 48 });
    // #4191 (founder 12.12: «Гибкий удлинитель штуками»): one piece, its length the crew's only
    expect(bottomFt(withDs({ ...DEFAULT_DS_ATTRS, ...a }), "flex")).toBe(1);
    // #5457: a drain has no length and no feet in the estimate — its adapter only
    const d = newDsAttrs(choicesFor({ ds: { bottom: "drain", bottomLenFt: 10 } }));
    expect(d.bottom).toEqual({ kind: "drain" });
    expect([bottomFt(withDs({ ...DEFAULT_DS_ATTRS, ...d }), "drain"), bottomFt(withDs({ ...DEFAULT_DS_ATTRS, ...d }), "drain_adapter")]).toEqual([0, 1]);
  });
  it("С2. picked in the window: a kind with a length takes the company's length, keeps one already typed; a kind with none drops it", () => {
    const none = { kind: "none" as const };
    expect(bottomPicked(none, "flex", 4)).toEqual({ kind: "flex", lengthIn: 48 });
    expect(bottomPicked({ kind: "flex", lengthIn: 72 }, "drain", 4)).toEqual({ kind: "drain" });
    expect(bottomPicked({ kind: "extension", lengthIn: 72, color: "white" }, "splash_block", 4)).toEqual({ kind: "splash_block", color: "white" });
    expect([...BOTTOM_HAS_LEN].sort()).toEqual(["extension", "flex"]);
    // an old drawing's drain with a length: no feet of it either
    expect(bottomFt(withDs({ ...DEFAULT_DS_ATTRS, bottom: { kind: "drain", lengthIn: 72 } }), "drain")).toBe(0);
  });
  it("С3. the field: feet to a half foot, 0.5–50; empty — no length; anything else is said, not written", () => {
    expect([bottomLenFt("4"), bottomLenFt("2.5"), bottomLenFt("2,5"), bottomLenFt("3.3"), bottomLenFt("")]).toEqual([4, 2.5, 2.5, 3.5, null]);
    expect([bottomLenFt("0"), bottomLenFt("51"), bottomLenFt("x")]).toEqual(["bad", "bad", "bad"]);
  });
  it("С4. the company's length: whole feet 1–20, 4 by default; out of range — the default", () => {
    expect(BOTTOM_LEN_FT).toMatchObject({ min: 1, max: 20, def: 4 });
    expect([choicesFor({ ds: { bottomLenFt: 0 } }).ds.bottomLenFt, choicesFor({ ds: { bottomLenFt: 2.5 } }).ds.bottomLenFt, choicesFor({ ds: { bottomLenFt: 8 } }).ds.bottomLenFt]).toEqual([4, 4, 8]);
  });
  it("С4. not the rule «Добавлять к каждому downspout» (dsExtensionIn): it stays 0 by default, the bottom's length does not touch it nor the pipe", () => {
    expect(RULE_NUMS.dsExtensionIn.def).toBe(0);
    expect(DEFAULT_GUTTER_RULES.dsExtensionIn).toBe(0);
    expect(readRules({ ds: { bottom: "extension", bottomLenFt: 8 } }).dsExtensionIn).toBe(0);
    const ds = toMeasurement(withDs({ ...DEFAULT_DS_ATTRS })).downspouts[0]!;
    const pipe = downspoutLengthIn(ds, 1, DEFAULT_GUTTER_RULES);
    expect(downspoutLengthIn({ ...ds, bottom: { kind: "extension", lengthIn: 96 } }, 1, DEFAULT_GUTTER_RULES)).toBe(pipe);
    expect(downspoutLengthIn({ ...ds, bottom: { kind: "flex", lengthIn: 96 } }, 1, DEFAULT_GUTTER_RULES)).toBe(pipe);
  });
});
