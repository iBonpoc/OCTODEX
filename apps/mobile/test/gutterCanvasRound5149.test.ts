import { describe, expect, it } from "vitest";
import { dragDs, liftTarget } from "../src/modules/gutters/canvas/edit";
import { fitKey, sidesKey } from "../src/modules/gutters/canvas/fitDrawing";
import { storeyGroups, toPlan } from "../src/modules/gutters/canvas/scene";
import { dsGrab, underFinger } from "../src/modules/gutters/canvas/touch";
import type { Drawing } from "../src/modules/gutters/geometry";
import { readFileSync } from "node:fs";
import { normAngle } from "../src/modules/gutters/canvas/viewRotate";
import { DEMO_HOUSES, demoHouseOf } from "./fixtures/gutterHouses";
import { fitOf, sceneOf } from "./fixtures/gutterCanvasView";

/** #5149, the last review of the canvas: the finger on a mark, the compass's round, «эт N» */
const PHONE = { w: 390, h: 844 }, TABLET = { w: 820, h: 1180 }, DESK = { w: 1280, h: 900 };
const VIEWS = [PHONE, TABLET, DESK];

describe("what is under the finger (canvas/touch.ts)", () => {
  const d = demoHouseOf("h04"), view = fitOf(d, PHONE), x = sceneOf(d, view, PHONE), tol = 22 / view.k;
  const all = x.signs.ds.filter((m) => !m.hidden && !m.group), said = x.labels.filter((l) => l.kind === "ds" && !l.id.startsWith("group:"));
  it("a small mark is taken by a finger's width round it — for a tap, a drag and a hold alike (#5521)", () => {
    expect(all.length).toBeGreaterThan(0);
    for (const m of all) {
      const at: [number, number] = [m.at[0] + 6, m.at[1] + 6], p = toPlan(view, at), h = underFinger(d, x, at, at, p, tol);
      expect(h).toEqual({ kind: "ds", id: m.id });
      expect(liftTarget(d, p, tol, h)).toEqual({ kind: "ds", id: m.id });
    }
  });
  it("the words beside a mark are the downspout too, «2 DS» — the nearer of the group; a handle — its end", () => {
    expect(said.length).toBeGreaterThan(0);
    for (const l of said) expect(underFinger(d, x, [l.x, l.y], [l.x, l.y], toPlan(view, [l.x, l.y]), 1)).toEqual({ kind: "ds", id: l.id.slice(l.id.indexOf(":") + 1) });
    for (const g of x.signs.groups) { const l = x.labels.find((q) => q.id === g.id); if (l) { const h = underFinger(d, x, [l.x, l.y], [l.x, l.y], toPlan(view, [l.x, l.y]), 1); expect(h?.kind === "ds" && g.of.some((m) => m.id === h.id)).toBe(true); } }
    const r = d.runs[0]!.id, held = sceneOf(d, view, PHONE, { selected: r });
    for (const h of held.signs.handles) { const at = [h.at[0], h.at[1]] as [number, number]; expect(underFinger(d, held, at, at, toPlan(view, at), tol)).toEqual({ kind: "end", id: r, end: h.end }); }
    expect(held.signs.handles.length).toBeGreaterThan(0);
  });
  it("dragged off its middle it does not jump: the finger where it was put — the downspout where it was", () => {
    for (const m of all) {
      const p = toPlan(view, [m.at[0] + 5, m.at[1] + 5]), was = d.downspouts.find((s) => s.id === m.id)!, now = dragDs({ id: m.id, before: d, off: dsGrab(d, m.id, p) }, p).downspouts.find((s) => s.id === m.id)!;
      expect(now.runId).toBe(was.runId);
      expect(Math.abs(now.atIn - was.atIn)).toBeLessThan(1);
    }
  });
  it("a hidden layer is not taken", () => {
    const l = said[0]!, at: [number, number] = [l.x, l.y];
    expect(underFinger({ ...d, downspouts: [] }, x, at, at, toPlan(view, at), tol)?.kind).not.toBe("ds");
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

it.each(VIEWS)("$w: every connected group above the 1st storey says «эт N», and only with a length", (s) => {
  const lost: string[] = [];
  for (const h of DEMO_HOUSES) {
    const d = demoHouseOf(h), x = sceneOf(d, fitOf(d, s), s);
    for (const g of storeyGroups(d)) if (!g.some((id) => /\d+′[\s\S]*эт \d/.test([x.labels.find((l) => l.id === `len:${id}`)].map((l) => l?.rows?.join(" ") ?? l?.text ?? "")[0]!))) lost.push(h);
  }
  expect(lost).toEqual([]);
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
  expect(src.match(/\bunder\(/g)).toHaveLength(7); // …the ring of a finger that stood (#5707); a tap in «Смотреть», which only says how to change it (#5546); with the aim on — a tap, and a slow finger on a part, which is a tap and no way of the sheet (#5523)
  expect(src).not.toMatch(/\bhitTest\(/);
});
