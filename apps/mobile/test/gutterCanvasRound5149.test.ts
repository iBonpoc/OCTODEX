import { describe, expect, it } from "vitest";
import { dragDs, hitTest, liftTarget } from "../src/modules/gutters/canvas/edit";
import { fitKey, sidesKey } from "../src/modules/gutters/canvas/fitDrawing";
import { segmentHitsBox } from "../src/modules/gutters/canvas/labels";
import { kneePoints, storeyGroups, toPlan, type Scene } from "../src/modules/gutters/canvas/scene";
import { dsGrab, underFinger } from "../src/modules/gutters/canvas/touch";
import type { Drawing } from "../src/modules/gutters/geometry";
import { readFileSync } from "node:fs";
import { normAngle } from "../src/modules/gutters/canvas/viewRotate";
import { DEMO_HOUSES, demoHouseOf } from "./fixtures/gutterHouses";
import { fitOf, MARK_R, sceneOf } from "./fixtures/gutterCanvasView";

/** #5149, the last review of the canvas: the finger on a wide mark, the compass's round, the knees, «эт N», the desk */
const PHONE = { w: 390, h: 844 }, TABLET = { w: 820, h: 1180 }, DESK = { w: 1280, h: 900 };
const VIEWS = [PHONE, TABLET, DESK];

describe("what is under the finger (canvas/touch.ts)", () => {
  const d = demoHouseOf("h04"), view = fitOf(d, PHONE), x = sceneOf(d, view, PHONE), tol = 22 / view.k;
  // a mark with its length inside: held by its far edge, on the figures
  const wide = x.ds.filter((m) => m.pill && Math.max(...m.pill.more) > 25);
  const edge = (m: (typeof wide)[number]): [number, number] => { const [l, r] = m.pill!.more; return r >= l ? [m.at[0] + MARK_R + r - 2, m.at[1]] : [m.at[0] - MARK_R - l + 2, m.at[1]]; };
  it("a mark held by its figures is the downspout — for a tap, a drag and a hold alike", () => {
    expect(wide.length).toBeGreaterThan(0);
    for (const m of wide) {
      const at = edge(m), p = toPlan(view, at), h = underFinger(d, x.ds, at, p, tol, MARK_R);
      expect(h).toEqual({ kind: "ds", id: m.id });
      expect(liftTarget(d, p, tol, h)).toEqual({ kind: "ds", id: m.id });
    }
    // the plan alone (what the drag and the hold asked before) does not know the mark's width: the finger took a gutter or drew a new one
    expect(wide.some((m) => hitTest(d, toPlan(view, edge(m)), tol)?.kind !== "ds")).toBe(true);
  });
  it("dragged by its figures it does not jump: the finger where it was put — the downspout where it was", () => {
    for (const m of wide) {
      const p = toPlan(view, edge(m)), was = d.downspouts.find((s) => s.id === m.id)!, now = dragDs({ id: m.id, before: d, off: dsGrab(d, m.id, p) }, p).downspouts.find((s) => s.id === m.id)!;
      expect(now.runId).toBe(was.runId);
      expect(Math.abs(now.atIn - was.atIn)).toBeLessThan(1);
    }
  });
  it("off a mark — what the plan says; a hidden layer is not taken", () => {
    const m = wide[0]!, at = edge(m), p = toPlan(view, at);
    expect(underFinger({ ...d, downspouts: [] }, x.ds, at, p, tol, MARK_R)?.kind).not.toBe("ds");
  });
});

it.each(VIEWS)("$w: a full round of the compass comes back to the opening's view", (s) => {
  for (const h of ["h04", "h08", "h15"] as const) {
    const d = demoHouseOf(h), first = fitOf(d, s);
    let at = 0;
    const views = [1, 2, 3, 4].map(() => fitOf(d, s, { turn: (at = normAngle(at - Math.PI / 2) || 0) }));
    expect(at, "north is exactly 0 again").toBe(0);
    expect(views[3], h).toEqual(first);
    // …and a turned one is not a stamp
    for (const v of views.slice(0, 3)) expect(v.k, h).toBeGreaterThan(first.k * 0.4);
  }
});

const boxOf = (l: Scene["labels"][number]) => ({ x0: l.x - l.w / 2, x1: l.x + l.w / 2, y0: l.y - l.h / 2, y1: l.y + l.h / 2 });
it.each(VIEWS)("$w: no word lies on a knee of a downspout", (s) => {
  let knees = 0, none = 0;
  for (const h of DEMO_HOUSES) {
    const d = demoHouseOf(h), x = sceneOf(d, fitOf(d, s), s);
    for (const m of x.ds) if (m.elbows + m.offsets) {
      if (m.noKnee) { none++; continue; }
      knees++;
      const q = kneePoints(m, MARK_R).slice(1);
      for (const l of x.labels) expect(q.some((p, i) => i > 0 && segmentHitsBox(q[i - 1]!, p, boxOf(l))), `${h} ${m.id} under «${l.text}»`).toBe(false);
    }
  }
  expect(none / (knees + none)).toBeLessThan(0.1);
});

it.each(VIEWS)("$w: every connected group above the 1st storey says «эт N», and only with a length", (s) => {
  const lost: string[] = [];
  for (const h of DEMO_HOUSES) {
    const d = demoHouseOf(h), x = sceneOf(d, fitOf(d, s), s);
    for (const g of storeyGroups(d)) if (!g.some((id) => /\d+′[\s\S]*эт \d/.test([x.labels.find((l) => l.id === `len:${id}`)].map((l) => l?.rows?.join(" ") ?? l?.text ?? "")[0]!))) lost.push(h);
  }
  expect(lost).toEqual([]);
});

it("1280, h04: the desk has room — «№ 4 · 36′» and «№ 2» are written", () => {
  const d = demoHouseOf("h04"), x = sceneOf(d, fitOf(d, DESK), DESK), said = x.labels.map((l) => l.text).join(" | ");
  expect(said).toMatch(/№ 4 · 36′/);
  expect(said).toMatch(/№ 2 · /);
});

it("the whole view is not counted again for a colour, a pick or the same covers", () => {
  const d = demoHouseOf("h04"), painted = { ...d, runs: d.runs.map((r) => ({ ...r, attrs: { ...r.attrs, color: "white" } })) } as Drawing;
  expect(fitKey(painted)).toBe(fitKey(d));
  expect(fitKey({ ...d, downspouts: d.downspouts.slice(1) })).not.toBe(fitKey(d));
  expect(sidesKey({ t: 1, l: 2 })).toBe(sidesKey({ l: 2, t: 1 }));
  expect(sidesKey({ t: 1, l: 2 })).not.toBe(sidesKey({ t: 2, l: 1 }));
});

it("the canvas asks through them: the compass — the opening's fit; a tap, a drag and a hold — one answer", () => {
  const src = readFileSync(new URL("../src/modules/gutters/draw/DrawScreen.tsx", import.meta.url), "utf8");
  expect(src).toContain("setView(fit(d, s, end));");
  expect(src.match(/\bunder\(/g)).toHaveLength(3);
  expect(src).not.toMatch(/\bhitTest\(|\bpillAt\(/);
});
