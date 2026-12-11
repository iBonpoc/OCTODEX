/**
 * #4230 Б: the drawings of the order golden test (test/gutterSeqGolden.test.ts) — the founder's reference job and the hard one
 * (gutterShopFixture), the demo, and a corner between two different kinds (#4177 corner_mixed: the corner takes the FIRST gutter's stock).
 */
import type { Drawing } from "@/modules/gutters/geometry";
import { demoDrawing } from "@/modules/gutters/demo";
import { HARD, REF } from "./gutterShopFixture";

const k = { profile: "k", size: "5", material: "aluminum", gauge: ".027", finish: "painted", color: "white", story: 1, mount: "fascia", hanger: "hidden" } as const;
const hr = { profile: "half_round", size: "6", material: "aluminum", gauge: ".032", finish: "painted", color: "black", story: 1, mount: "fascia", hanger: "hidden" } as const;
const ds = { shape: "rect", size: "2x3", material: "aluminum", color: "white", bottom: { kind: "none" } } as const;

/** ids chosen so that the order by id differs from the order drawn: «z…» first, then «a…» */
export const MIXED = {
  runs: [
    { id: "z-run", a: [0, 0], b: [240, 0], lengthIn: 240, attrs: { ...k } },
    { id: "a-run", a: [240, 0], b: [240, 180], lengthIn: 180, attrs: { ...hr } },
    { id: "m-run", a: [240, 180], b: [0, 180], lengthIn: 240, attrs: { ...k, color: "brown" } },
  ],
  downspouts: [
    { id: "z-ds", runId: "z-run", atIn: 12, ...ds },
    { id: "a-ds", runId: "m-run", atIn: 200, ...ds, outletOnly: true },
    { id: "m-ds", runId: "a-run", atIn: 100, ...ds },
  ],
} as unknown as Drawing;

export const SEQ_GOLDEN: Record<string, () => Drawing> = { ref: () => structuredClone(REF), hard: () => structuredClone(HARD), demo: demoDrawing, mixed: () => structuredClone(MIXED) };
