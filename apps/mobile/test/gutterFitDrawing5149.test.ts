import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { work } from "../src/modules/gutters/canvas/labels";
import { fitDrawing, frameView, keepFit } from "../src/modules/gutters/canvas/fitDrawing";
import type { Scene, View } from "../src/modules/gutters/canvas/scene";
import type { Drawing } from "../src/modules/gutters/geometry";
import { DEMO_HOUSES, demoHouseOf } from "./fixtures/gutterHouses";
import { fitIn, fitOf, sceneOf } from "./fixtures/gutterCanvasView";

/** #5149: «Весь чертёж» — what is said of a house as it opens, and how many layouts of the words it costs (a layout of a big house is ~10 ms) */
const PHONE = { w: 390, h: 844 }, TABLET = { w: 820, h: 1180 }, DESK = { w: 1280, h: 900 };
const mute = (d: Drawing, x: Scene) => d.runs.filter((r) => !/\d+′/.test(x.labels.find((l) => l.id === `len:${r.id}`)?.text ?? "")).length;

describe("the whole drawing (canvas/fitDrawing.ts)", () => {
  // the crowded house of 19 short walls: some wait for a zoom (before #5149: 9 / 3 / 3 of them)
  const wait: Record<string, number> = { "390 h14": 3, "1280 h14": 1 };
  it.each([PHONE, TABLET, DESK])("15 houses at $w: every wall says its length, nothing is cut by the edge", (s) => {
    for (const h of DEMO_HOUSES) {
      const d = demoHouseOf(h), x = sceneOf(d, fitOf(d, s), s);
      expect(mute(d, x), h).toBeLessThanOrEqual(wait[`${s.w} ${h}`] ?? 0);
      expect(x.labels.filter((l) => l.x - l.w / 2 < 0 || l.x + l.w / 2 > s.w).map((l) => l.text), h).toEqual([]);
      // a word of a wall without its length says nothing: «эт 2» alone read as the length of the mark beside it
      expect(x.labels.filter((l) => l.id.startsWith("len:") && !/\d+′/.test(l.text)).map((l) => l.text), h).toEqual([]);
      // a mark's words lie on no corner's sign
      for (const m of x.ds) for (const c of x.corners) {
        const [l, r] = m.pill?.more ?? [0, 0], R = 11;
        expect(c.at[0] > m.at[0] - R - l && c.at[0] < m.at[0] + R + r && Math.abs(c.at[1] - m.at[1]) < R, `${h} ${m.id}`).toBe(false);
      }
    }
  });
  it("the words' cost: a few layouts to open a house, a crowded one — no more than 16", () => {
    for (const h of DEMO_HOUSES) for (const s of [PHONE, TABLET, DESK]) {
      work.layouts = 0;
      fitOf(demoHouseOf(h), s);
      expect(work.layouts, `${h} ${s.w}`).toBeLessThanOrEqual(h === "h14" ? 16 : 10);
    }
  });
  it("no words (the layer is off) or no lines: no scene is asked for", () => {
    work.layouts = 0;
    fitOf(demoHouseOf("h04"), PHONE, { words: false });
    fitOf({ runs: [], downspouts: [] } as unknown as Drawing, PHONE);
    expect(work.layouts).toBe(0);
  });
});

describe("a finger drags a part (#5149: 485 ms a frame on the phone)", () => {
  /** the renders of the canvas, as DrawScreen does them */
  const canvas = (d0: Drawing) => {
    const kept = keepFit((d: Drawing) => fitDrawing(fitIn(d, PHONE)));
    let view: View | null = null, cuts: Scene["cuts"];
    return (drawing: Drawing, settled: Drawing, touched: boolean) => {
      work.layouts = 0;
      const f = frameView({ view, touched, drawing, settled, fit: kept }), moving = drawing !== settled;
      view = f.view;
      const x = sceneOf(drawing, view!, PHONE, moving && cuts ? { cuts } : {});
      if (!moving) cuts = x.cuts;
      return { ...f, layouts: work.layouts };
    };
  };
  const moved = (d: Drawing, i: number): Drawing => ({ ...d, downspouts: d.downspouts.map((x, n) => (n ? x : { ...x, atIn: x.atIn + i })) });
  it.each(["h04", "h08", "h14"] as const)("%s: one layout of the words a frame; the whole is counted when the finger is up", (h) => {
    const d0 = demoHouseOf(h), frame = canvas(d0);
    const v0 = frame(d0, d0, false).view;
    for (let i = 1; i <= 10; i++) {
      const f = frame(moved(d0, i), d0, true);
      expect(f.layouts, `frame ${i}`).toBe(1);
      expect(f.view).toBe(v0);
      expect(f.away).toBe(false);
    }
    const d1 = moved(d0, 10);
    expect(frame(d1, d1, true).view).toBe(v0);
    // nothing changed: nothing is counted again but the scene itself
    expect(frame(d1, d1, true).layouts).toBeLessThanOrEqual(6);
  });
  it("the canvas asks through them", () => {
    const src = readFileSync(new URL("../src/modules/gutters/draw/DrawScreen.tsx", import.meta.url), "utf8");
    expect(src).toMatch(/frameView\(\{ view, touched: touched\.current, drawing, settled, fit:/);
    expect(src).toMatch(/moving && restCuts\.current \? \{ cuts: restCuts\.current \}/);
    // (the one left is the press on «Весь рисунок»)
    expect(src.match(/\bfit\(drawing,/g)).toHaveLength(1);
  });
});
