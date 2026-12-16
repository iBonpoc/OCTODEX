import { describe, expect, it } from "vitest";
import { DEFAULT_SIZE, PROFILES, SIZES_BY_PROFILE } from "../src/modules/gutters/canvas/attrs";
import { choicesFor, newRunAttrs } from "../src/modules/gutters/settings";
import { changeRun } from "../src/modules/gutters/canvas/attrs";

// #4402 (founder 14.12: «Да, давай дадим 4, 5, 6, 7, 8»): every profile offers 4–8″; the company's settings narrow the list
describe("gutter sizes 4–8″ (#4402)", () => {
  it("every profile offers 4, 5, 6, 7, 8", () => {
    for (const p of PROFILES) expect(SIZES_BY_PROFILE[p]).toEqual(["4", "5", "6", "7", "8"]);
  });
  it("the company's «не ставим» list narrows the sizes of a profile", () => {
    expect(choicesFor({}).offer.sizes.k).toEqual(["4", "5", "6", "7", "8"]);
    const ch = choicesFor({ off: { sizes: { k: ["6", "4"] } } } as never);
    expect(ch.offer.sizes.k).toEqual(["5", "7", "8"]);
  });
  it("a gutter of 4″ stays 4″ on another profile (the size is on every one)", () => {
    const ch = choicesFor({});
    const a = { ...newRunAttrs(ch), profile: "k" as const, size: "4" };
    expect(changeRun(a, { profile: "box" }, ch).size).toBe("4");
    expect(changeRun(a, { profile: "euro" }, ch).size).toBe("4");
  });
  it("the starting size of a gutter stays what it was (K 5″, fascia and box 6″) — 4″ is only in the list, never the default", () => {
    const ch = choicesFor({});
    expect(ch.run.size).toBe("5");
    expect(DEFAULT_SIZE).toEqual({ k: "5", half_round: "5", fascia: "6", box: "6", euro: "5" });
  });
});

// the engine counts a 4″ gutter as any other size: parts by size, the coil without a blank width (none known for 4″ — no invented number)
import { computeGutterParts } from "@octo/estimating-engine";
import { sampleJob } from "../src/modules/gutters/prices";
describe("a 4″ gutter in the engine (#4402)", () => {
  it("counts hangers, wedges and the coil for 4″; the coil carries no blank width (rule 33: «нет цены» is said by the estimate, never $0 passed off as a price)", () => {
    const job = sampleJob({});
    const four = { ...job, runs: job.runs.map((r) => ({ ...r, size: "4", profile: "k" as const })), corners: job.corners.map((c) => ({ ...c, size: "4" })) };
    const parts = computeGutterParts(four).parts;
    const coil = parts.find((p) => p.attrs.buy === "coil");
    expect(coil?.attrs.size).toBe("4");
    expect(coil && "blankIn" in coil.attrs).toBe(false);
    expect(parts.some((p) => p.attrs.part === "hanger" && p.attrs.size === "4")).toBe(true);
  });
});
