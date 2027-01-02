/** #5546: the flag of a downspout in the hand — where it stands and what it says; the mark in the hand keeps its size (it was 28 px, red before) */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { drawSign } from "@octo/design-tokens";
import { flagAt, flagWay } from "../src/modules/gutters/draw/flagAt";
import { buildScene, fitView } from "../src/modules/gutters/canvas/scene";
import { DEFAULT_DS_ATTRS } from "../src/modules/gutters/canvas/model";
import type { Drawing, DrawnDownspout } from "../src/modules/gutters/geometry";

const flag = { w: 150, h: 48 }, free = { l: 8, t: 80, r: 382, b: 700 };
const at = (p: readonly [number, number], not?: typeof free) => flagAt(p, flag, free, drawSign.flagPole, drawSign.flagSide, 12, not);
/** the flag is whole in the free place and clear of a finger (44 across) on the mark */
const clear = (p: readonly [number, number], f: ReturnType<typeof at>) => {
  expect(f.left).toBeGreaterThanOrEqual(free.l); expect(f.left + flag.w).toBeLessThanOrEqual(free.r);
  expect(f.top).toBeGreaterThanOrEqual(free.t); expect(f.top + flag.h).toBeLessThanOrEqual(free.b);
  expect(f.left < p[0] + 22 && f.left + flag.w > p[0] - 22 && f.top < p[1] + 22 && f.top + flag.h > p[1] - 22).toBe(false);
};

describe("where the flag stands", () => {
  it("up, on its stick, flying right; at the right edge — left", () => {
    expect(at([100, 400])).toMatchObject({ way: "up", left: 100, top: 400 - 64 - 48, to: [100, 288], from: [100, 388] });
    expect(at([350, 400])).toMatchObject({ way: "up", left: 200 });
  });
  it("no room above: at the top beside the finger, on the roomier side", () => {
    expect(at([100, 120])).toMatchObject({ way: "side", left: 140, top: 80 });
    expect(at([330, 120])).toMatchObject({ way: "side", left: 330 - 40 - 150, top: 80 });
  });
  it("no room beside either: under the mark", () => expect(at([195, 120])).toMatchObject({ way: "down", top: 184 }));
  it("never on the compass", () => {
    const compass = { l: 100, t: 280, r: 280, b: 340 }, f = at([100, 400], compass);
    expect(f.left < compass.r && f.left + flag.w > compass.l && f.top < compass.b && f.top + flag.h > compass.t).toBe(false);
  });
  it("anywhere on the canvas: whole, and not under the finger", () => {
    for (let x = 10; x <= 380; x += 10) for (let y = 90; y <= 690; y += 10) clear([x, y], at([x, y]));
  });
});

describe("what it says", () => {
  it("both ends in the order they are on the screen; together — the gutter", () => {
    expect(flagWay([0, 0], [360, 0], 246, 432)).toEqual({ arrows: ["←", "→"], near: [246, 186] });
    expect(flagWay([360, 0], [0, 0], 246, 432)).toEqual({ arrows: ["←", "→"], near: [186, 246] });
    expect(flagWay([0, 300], [0, 0], 100.4, 360)).toEqual({ arrows: ["↑", "↓"], near: [260, 100] });
    expect(flagWay([0, 0], [360, 0], 500, 432).near).toEqual([432, 0]);
  });
});

it("the mark in the hand is as big as at rest, and its word is not said twice", () => {
  const d: Drawing = { runs: [{ id: "a", a: [0, 0], b: [432, 0], attrs: { profile: "k", size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" } }], downspouts: [{ ...DEFAULT_DS_ATTRS, id: "d", runId: "a", atIn: 168 } as DrawnDownspout] };
  const vp = { w: 390, h: 600 };
  const sc = (lift: Parameters<typeof buildScene>[1]["lift"]) => buildScene(d, { view: fitView(d.runs.flatMap((r) => [r.a, r.b]), vp, 40), viewport: vp, fontSize: 14, padX: 4, dsPad: 7, dsText: (n: number) => `D${n}`, storyText: (n: number) => `${n}`, lift } as Parameters<typeof buildScene>[1]);
  const [rest, held] = [sc(null), sc({ kind: "ds", id: "d" })];
  expect(held.signs.ds[0]!.size).toBe(rest.signs.ds[0]!.size);
  expect(held.labels.some((l) => l.id === "ds:d")).toBe(false);
});
