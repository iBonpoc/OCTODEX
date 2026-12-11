/**
 * #4212 «Соединить углом» (spec 79 §5.1, С36–С40): the two ends of «Концы почти сходятся» go to the point where their lines cross — the
 * corner `findCorners` then finds; the hint is gone. No corner (almost one line), too far, backwards, a duplicate — no join.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => undefined } }));
import { joinEnds } from "@/modules/gutters/canvas/edit";
import { drawingChecks } from "@/modules/gutters/canvas/checks";
import { DEFAULT_DS_ATTRS } from "@/modules/gutters/canvas/model";
import { findCorners, runLengthIn, toMeasurement, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "@/modules/gutters/geometry";

const at = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const run = (id: string, a: P, b: P, extra: Partial<DrawnRun> = {}): DrawnRun => ({ id, a, b, attrs: { ...at }, ...extra });
const ds = (id: string, runId: string, atIn: number): DrawnDownspout => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn }) as DrawnDownspout;
const near = (d: Drawing) => drawingChecks(d, 40).filter((h) => h.code === "near_corner");
const join = (d: Drawing) => {
  const h = near(d)[0]!;
  return joinEnds(d, [h.runIds[0]!, h.runIds[1]!], [h.ends![0], h.ends![1]]);
};

describe("unit:gutterJoin — «Соединить углом» (#4212)", () => {
  it("С36: a right angle drawn short of its corner — both ends meet at the crossing, the corner is found, the hint gone", () => {
    const d: Drawing = { runs: [run("a", [0, 0], [234, 0]), run("b", [240, 8], [240, 200])], downspouts: [] };
    expect(near(d)).toHaveLength(1);
    expect(findCorners(d)).toHaveLength(0);
    const j = join(d)!;
    expect(j.runs.map((r) => [r.a, r.b])).toEqual([[[0, 0], [240, 0]], [[240, 0], [240, 200]]]);
    expect(findCorners(j)).toHaveLength(1);
    expect(near(j)).toHaveLength(0);
    // the estimate gets the corner (only by the contractor's press)
    expect(toMeasurement(j).corners).toHaveLength(1);
    expect(toMeasurement(d).corners).toHaveLength(0);
  });

  it("С37: a bay (135°) overshot by one end — the crossing too", () => {
    const d: Drawing = { runs: [run("a", [0, 0], [250, 0]), run("b", [246, 6], [346, 106])], downspouts: [] };
    const j = join(d)!;
    expect(j).not.toBeNull();
    const c = findCorners(j);
    expect(c).toHaveLength(1);
    expect(c[0]!.kind).toBe("bay");
  });

  it("С38: the tape's length stays; a downspout stays on its gutter", () => {
    const d: Drawing = { runs: [run("a", [0, 0], [234, 0], { lengthIn: 242 }), run("b", [246, 8], [246, 200])], downspouts: [ds("x", "b", 190)] };
    const j = join(d)!;
    expect(j.runs[0]!.lengthIn).toBe(242);
    expect(runLengthIn(j.runs[1]!)).toBe(200);
    expect(j.downspouts[0]!.atIn).toBe(190);
    const k = join({ ...d, downspouts: [ds("x", "a", 240)] })!;
    expect(k.downspouts[0]!.atIn).toBe(240); // the typed 242 is the gutter's length
  });

  it("С39: ends almost in one line are no corner — no join", () => {
    const d: Drawing = { runs: [run("a", [0, 0], [200, 0]), run("b", [210, 2], [400, 4])], downspouts: [] };
    expect(near(d)).toHaveLength(1);
    expect(join(d)).toBeNull();
  });

  it("С40: the crossing beyond the hint's reach, or behind a gutter's other end — no join", () => {
    // a short gutter (reach 12″) and one at 24°: the ends 11″ apart, but their lines cross 19″ back from A's end
    const far: Drawing = { runs: [run("a", [0, 0], [48, 0]), run("b", [52, 10], [152, 54])], downspouts: [] };
    expect(near(far)).toHaveLength(1);
    expect(join(far)).toBeNull();
    // the crossing would lie behind A's start
    expect(joinEnds({ runs: [run("a", [0, 0], [100, 0]), run("b", [-30, 10], [-30, 200])], downspouts: [] }, ["a", "b"], [0, 0])).toBeNull();
    expect(joinEnds({ runs: [run("a", [0, 0], [100, 0])], downspouts: [] }, ["a", "zz"], [1, 0])).toBeNull();
  });
});
