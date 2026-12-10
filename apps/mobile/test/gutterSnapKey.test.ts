/**
 * #1258 (debts of the drawing screen, #3995; review #1240): what the hand feels and what the drawing does are ONE decision.
 * 1) A line being drawn: the tick comes from `drawSnap` (with a hysteresis — a snap held is left only past 1.5 × its window); the
 *    ghost and the release came from `endAt` (no hysteresis): at 1.2 × the window the tick said «held», the release gave an unjoined
 *    line. Now both end by the tick's key (`endByKey`).
 * 2) A corner moved: a side remembers WHICH magnet holds it (`keys`), not only «held» — pulled from 0° straight onto the step of 45°
 *    (one frame, a quick finger) it got no tick: «held» stayed true. Exact tick counts (rule 27: the math of a gesture, unit-tested).
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { cornerTick, drawSnap, drawTick, endAt, endByKey, finishStroke, moveCorner, type CornerHold } from "../src/modules/gutters/canvas/edit";
import type { Drawing, DrawnRun, P } from "../src/modules/gutters/geometry";

const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const run = (id: string, a: P, b: P): DrawnRun => ({ id, a, b, attrs });
const at = (deg: number, len: number, from: P): P => [from[0] + len * Math.cos((deg * Math.PI) / 180), from[1] + len * Math.sin((deg * Math.PI) / 180)];
const TOL = 20;

describe("a line ends where its tick said (#1258 №1)", () => {
  // another gutter's free end at (400, 0); the line is drawn from (0, 300)
  const d: Drawing = { runs: [run("G", [400, 0], [800, 0])], downspouts: [] };
  const a: P = [0, 300];
  const E: P = [400, 0];
  it("the finger comes within the window (tick), then rests at 1.2 × it: still held — the ghost and the release on that end", () => {
    let key: string | null = null, ticks = 0;
    for (const p of [[300, 100], [395, 5], [400 + TOL * 1.2, 0]] as P[]) {
      const k = drawSnap(d, a, p, TOL, undefined, key);
      if (drawTick(k, key)) ticks++;
      key = k;
    }
    expect(key).toBe("e:400,0");
    expect(ticks).toBe(1);
    const p: P = [400 + TOL * 1.2, 0];
    expect(endByKey(a, p, key)).toEqual(E);
    expect(endAt(d, a, p, TOL)).not.toEqual(E); // the old rule: no hysteresis — an unjoined line under a «held» tick
    const next = finishStroke({ kind: "line", a }, d, p, TOL, false, { id: "N", attrs }, key);
    expect(next.runs.find((r) => r.id === "N")!.b).toEqual(E);
  });
  it("a step of 45°: the finger's length along the step; no key — where the finger is; a bad key — the finger's point", () => {
    expect(endByKey([0, 0], [100, 3], "s:0")).toEqual([100, 0]);
    expect(endByKey([0, 0], [3, 100], "s:90")).toEqual([0, 100]);
    expect(endByKey([0, 0], [70.4, 71.6], null)).toEqual([70, 72]);
    expect(endByKey([0, 0], [5, 6], "e:x,y")).toEqual([5, 6]);
  });
  it("without a key the release keeps the old rule (callers that give none)", () => {
    const p: P = [395, 5];
    expect(finishStroke({ kind: "line", a }, d, p, TOL, false, { id: "N", attrs }).runs.find((r) => r.id === "N")!.b).toEqual(endAt(d, a, p, TOL));
  });
});

describe("a corner's side remembers which magnet holds it (#1258 №2)", () => {
  /** the corner at (310, 290): side A from (0,0), side B from (200, 600) */
  const W = (): Drawing => ({ runs: [run("A", [0, 0], [310, 290]), run("B", [310, 290], [200, 600])], downspouts: [] });
  const ID = "c:A:B";
  /** a quick finger: side A at 3° (held at 0°), the next frame at 43° — straight onto the step of 45°, no free frame between */
  const path = [at(3, 400, [0, 0]), at(43, 420, [0, 0])];
  it("the side's key is the step it is on: 0, then 45", () => {
    const one = moveCorner(W(), ID, path[0]!)!;
    expect(one.keys[0]).toBe(0);
    const two = moveCorner(W(), ID, path[1]!, one.keys)!;
    expect(two.keys[0]).toBe(45);
    expect(two.held[0]).toBe(true);
  });
  it("a tick on each magnet entered: 2 — the old «held: true» gave 1 (the move from 0° to 45° was silent)", () => {
    const count = (byKeys: boolean) => {
      let prev: [CornerHold, CornerHold] = [false, false];
      let ticks = 0;
      for (const p of path) {
        const mv = moveCorner(W(), ID, p, prev)!;
        const next = byKeys ? mv : { held: mv.held, end: mv.end };
        if (cornerTick(next, { held: prev })) ticks++;
        prev = byKeys ? mv.keys : mv.held;
      }
      return ticks;
    };
    expect(count(true)).toBe(2);
    expect(count(false)).toBe(1);
  });
  it("the wider window to leave is the held magnet's only: held at 0°, a free step of 45° is entered at its own width", () => {
    const enter = at(45 - 9, 400, [0, 0]); // 9° off 45°: outside the entering window (7°), inside 1.5 × it
    // held at 0°: the step of 45° is not held by that (the side's own direction, 43°, may catch it — never the wider 45° window)
    expect(moveCorner(W(), ID, enter, [0, false])!.keys[0]).not.toBe(45);
    expect(moveCorner(W(), ID, enter, [45, false])!.keys[0]).toBe(45); // held at 45° already: kept
  });
  it("the touch holds both (`true`): no tick on the first frames, as before", () => {
    const mv = moveCorner(W(), ID, [310, 290], [true, true])!;
    expect(cornerTick(mv, { held: [true, true] })).toBe(false);
  });
});
