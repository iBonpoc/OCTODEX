/** #5521 (founder 30.12.2026: «когда я нажимаю на эндкапы… выбирается Gutters, а именно эндкапа не выбирается»; «красным морганием… что именно выбралось»): an end is picked by itself, and what
 *  lights red is the very part that was picked */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("react-native-svg", () => ({ default: "Svg", G: "G", Line: "Line", Rect: "Rect" }));
vi.mock("react-native-reanimated", () => ({ default: { View: "View" } }));
vi.mock("@/theme/ThemeProvider", () => ({ useTheme: () => ({}) }));
import { drawing, drawSign } from "@octo/design-tokens";
import { lineBox, pickShape } from "../src/modules/gutters/canvas/PickFlash";
import { DEFAULT_DS_ATTRS } from "../src/modules/gutters/canvas/model";
import { buildScene, fitView } from "../src/modules/gutters/canvas/scene";
import { setCapOff } from "../src/modules/gutters/canvas/edit";
import type { Drawing, DrawnDownspout, DrawnRun } from "../src/modules/gutters/geometry";

const run = (id: string, a: [number, number], b: [number, number]) => ({ id, a, b, attrs: { profile: "k", size: "5", material: "aluminum", color: "white", story: 2, hanger: "hidden" } }) as DrawnRun;
const D: Drawing = { runs: [run("a", [0, 0], [432, 0]), run("b", [432, 0], [432, 240])], downspouts: [{ ...DEFAULT_DS_ATTRS, id: "d", runId: "a", atIn: 168 } as DrawnDownspout] };
const vp = { w: 390, h: 600 }, view = fitView(D.runs.flatMap((r) => [r.a, r.b]), vp, 40);
const sc = (o: object, d = D) => buildScene(d, { view, viewport: vp, fontSize: 14, padX: 4, dsPad: 7, dsText: (n: number) => `D${n}`, storyText: (n: number) => `${n}`, ...o } as Parameters<typeof buildScene>[1]);
const px = (q: [number, number]) => [q[0] * view.k + view.ox, q[1] * view.k + view.oy];

describe("an end picked by itself", () => {
  for (const [what, d] of [["with its cap", D], ["bare", setCapOff(D, "a", 0, true)]] as const)
    it(`${what}: the ring is round the end; the gutter is not picked, only this end's handle is there`, () => {
      const s = sc({ selected: null, pickedEnd: { id: "a", end: 0 } }, d);
      expect(s.runs.some((r) => r.selected)).toBe(false);
      expect(Math.hypot(s.signs.end!.at[0] - px([0, 0])[0]!, s.signs.end!.at[1] - px([0, 0])[1]!)).toBeLessThan(1);
      expect(s.signs.handles.map((x) => `${x.runId}${x.end}`)).toEqual(["a0"]);
      expect(pickShape(s, "a", null)).toMatchObject({ kind: "ring", at: s.signs.end!.at });
    });
  it("the gutter picked by its line: no ring round an end", () => expect(sc({ selected: "a" }).signs.end).toBeUndefined());
});

describe("what lights red", () => {
  it("a downspout — round its mark; a corner — round it; a gutter — along its line; nothing — nothing", () => {
    const s = sc({ selected: "d" }), d = s.signs.ds[0]!;
    expect(pickShape(s, "d", null)).toMatchObject({ kind: "ring", at: d.at, half: (d.size + drawSign.ring) / 2 });
    expect(pickShape(s, null, s.corners[0]!.id)).toMatchObject({ kind: "ring", at: s.signs.corners[0]!.at });
    expect(pickShape(s, "a", null)).toMatchObject({ kind: "line" });
    expect(pickShape(s, null, null)).toBeNull();
  });
  it("round a gutter: an outline along it, turned with it, not a stroke over it", () => {
    const o = lineBox({ kind: "line", a: [10, 10], b: [10, 110] });
    expect([o.at, o.deg]).toEqual([[10, 60], 90]);
    expect(o.x).toBeGreaterThan(50);
    expect(o.y).toBeGreaterThan(drawing.runW / 2 + drawSign.pickFlashW);
  });
  it("once and short: under half a second (the founder: «слишком долго моргает»)", () => expect(drawSign.pickFlashMs).toBeLessThan(500));
});
