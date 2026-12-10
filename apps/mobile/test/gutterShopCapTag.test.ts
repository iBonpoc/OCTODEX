/**
 * #1374 п.2: an end cap that fits either end (half-round, box) has no hand in the engine, but the plan tags its ends A / B
 * all the same — its row on the material list carries the plan's tags of ITS caps, not an empty tag.
 */
import { describe, expect, it } from "vitest";
import type { Drawing } from "@/modules/gutters/geometry";
import { shopSheets } from "@/modules/gutters/view/shop";
import { shopModel } from "@/modules/gutters/view/shop/model";
import { materialRows } from "@/modules/gutters/view/shop/schedules";
import { ctxOf } from "./gutterShopFixture";

const run = (id: string, a: [number, number], b: [number, number], profile: string, lengthIn: number) => ({ id, a, b, lengthIn, attrs: { profile, size: "5", material: "aluminum", gauge: ".032", finish: "painted", color: "white", story: 1, mount: "fascia", hanger: "hidden" } });
const rowsOf = (d: Drawing, lang: "en" | "ru" | "es" = "en") => materialRows(ctxOf(d, lang), shopModel(d, 10)).filter((r) => /cap/i.test(r.item) || /заглушк|tapa/i.test(r.item));

describe("material list: the plan's tags on an end cap without a hand (#1374 п.2)", () => {
  it("a half-round gutter with two free ends: one row «A, B», the plan's words", () => {
    const d = { runs: [run("h", [0, 0], [240, 0], "half_round", 240)], downspouts: [] } as unknown as Drawing;
    const rows = rowsOf(d);
    expect(rows.map((r) => [r.tag, r.qty, r.basis])).toEqual([["A, B", "2 ea", "Plan tags A, B"]]);
  });
  it("ru and es say it in their words", () => {
    const d = { runs: [run("h", [0, 0], [240, 0], "half_round", 240)], downspouts: [] } as unknown as Drawing;
    expect(rowsOf(d, "ru").map((r) => [r.tag, r.basis])).toEqual([["A, B", "Метки A, B на плане"]]);
    expect(rowsOf(d, "es").map((r) => [r.tag, r.basis])).toEqual([["A, B", "Marcas A, B del plano"]]);
  });
  it("one free end of a half-round (the other on a corner): one tag, «Plan tag …»", () => {
    const d = { runs: [run("k", [0, 0], [240, 0], "k", 240), run("h", [240, 0], [240, 240], "half_round", 240)], downspouts: [] } as unknown as Drawing;
    const half = rowsOf(d).filter((r) => /Half Round/.test(r.item));
    expect(half.map((r) => [r.tag, r.qty, r.basis])).toEqual([["B", "1 ea", "Plan tag B"]]);
  });
  it("a K gutter keeps its hands apart: A and B, one row each", () => {
    const d = { runs: [run("k", [0, 0], [240, 0], "k", 240)], downspouts: [] } as unknown as Drawing;
    expect(rowsOf(d).map((r) => [r.tag, r.qty, r.basis])).toEqual([["A", "1 ea", "Plan tag A"], ["B", "1 ea", "Plan tag B"]]);
  });
  it("a K and a half-round in one measurement: the half-round row has only its own caps' tags", () => {
    const d = { runs: [run("k", [0, 0], [240, 0], "k", 240), run("h", [0, 400], [240, 400], "half_round", 240)], downspouts: [] } as unknown as Drawing;
    const rows = rowsOf(d);
    expect(rows.map((r) => r.tag).sort()).toEqual(["A", "A, B", "B"]);
    expect(rows.find((r) => r.tag === "A, B")!.qty).toBe("2 ea");
  });
});

describe("the sheet: two rings, not «A, B» in one (#1374 п.2)", () => {
  it("the half-round row's tags are two rings in the tag column, each its own letter", () => {
    const d = { runs: [run("h", [0, 0], [240, 0], "half_round", 240)], downspouts: [] } as unknown as Drawing;
    const svg = shopSheets(d, ctxOf(d)).drawings.slice(1).map((s) => s.svg()).join("");
    const words = [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((x) => x[1]);
    expect(words).not.toContain("A, B");
    expect(words).toEqual(expect.arrayContaining(["Plan tags A, B", "A", "B"]));
    expect((svg.match(/<circle/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });
});
