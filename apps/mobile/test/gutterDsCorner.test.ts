/**
 * #2287 (founder 20.11: «если у меня жолоб с углом, то я не могу передвинуть даунспот за угол… он у меня не может через угол
 * перепрыгнуть»; replaces 08.11 «it slides along its own run only»; spec 33-gutters-canvas П43): a downspout dragged past its
 * gutter's end where another gutter of the storey joins it goes over to that gutter — С1–С4 of the spec.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { computeGutterParts } from "@octo/estimating-engine";
import { DS_JOIN_DEAD_IN, finishStroke, moveDs } from "../src/modules/gutters/canvas/edit";
import { DEFAULT_DS_ATTRS } from "../src/modules/gutters/canvas/model";
import { toMeasurement, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "../src/modules/gutters/geometry";

const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const run = (id: string, a: P, b: P, over: Partial<DrawnRun["attrs"]> = {}): DrawnRun => ({ id, a, b, attrs: { ...attrs, ...over } });
const ds = (id: string, runId: string, atIn: number, extra: Partial<DrawnDownspout> = {}): DrawnDownspout => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn, ...extra }) as DrawnDownspout;
/** an L: «a» 20 ft along x to the corner (240, 0), «b» 20 ft down from it; the downspout on «a» */
const L = (over: Partial<DrawnRun["attrs"]> = {}, bOver: Partial<DrawnRun["attrs"]> = {}): Drawing => ({
  runs: [run("a", [0, 0], [240, 0], over), run("b", [240, 0], [240, 240], bOver)],
  downspouts: [ds("d1", "a", 120)],
});
const d1 = (d: Drawing) => d.downspouts.find((x) => x.id === "d1")!;

describe("#2287 С1: past the corner — over to the next gutter", () => {
  it("dragged round the corner: «b», atIn along «b», no jump (it stands under the finger)", () => {
    const d = moveDs(L(), "d1", [245, 60]);
    expect(d1(d)).toMatchObject({ runId: "b", atIn: 60 });
  });
  it("the joint is the other end of the next gutter (its b): atIn counted along it from its start", () => {
    const d: Drawing = { runs: [run("a", [0, 0], [240, 0]), run("b", [240, 240], [240, 0])], downspouts: [ds("d1", "a", 120)] };
    expect(d1(moveDs(d, "d1", [245, 60]))).toMatchObject({ runId: "b", atIn: 180 });
  });
  it("a straight join (no corner): over too", () => {
    const d: Drawing = { runs: [run("a", [0, 0], [240, 0]), run("b", [240, 0], [480, 0])], downspouts: [ds("d1", "a", 120)] };
    expect(d1(moveDs(d, "d1", [300, 2]))).toMatchObject({ runId: "b", atIn: 60 });
  });
  it("moved by hand: no more `auto`", () => {
    const d = L();
    d.downspouts[0] = { ...d.downspouts[0]!, auto: true };
    expect(d1(moveDs(d, "d1", [245, 60])).auto).toBeUndefined();
  });
  it("the lift keeps it there; a cancelled drag puts it back on «a»", () => {
    const g = { kind: "ds", id: "d1", before: L() } as unknown as Parameters<typeof finishStroke>[0];
    const nr = { id: "n", attrs: { ...attrs } } as Parameters<typeof finishStroke>[5];
    expect(d1(finishStroke(g, L(), [245, 60], 1, false, nr))).toMatchObject({ runId: "b", atIn: 60 });
    expect(d1(finishStroke(g, L(), [245, 60], 1, true, nr))).toMatchObject({ runId: "a", atIn: 120 });
  });
});

describe("#2287 С2: at the joint itself — stays at its own end (no back and forth)", () => {
  it(`under ${DS_JOIN_DEAD_IN}″ along the next gutter: at the end of «a»`, () => {
    expect(d1(moveDs(L(), "d1", [250, DS_JOIN_DEAD_IN - 1]))).toMatchObject({ runId: "a", atIn: 240 });
    expect(d1(moveDs(L(), "d1", [250, DS_JOIN_DEAD_IN]))).toMatchObject({ runId: "b", atIn: DS_JOIN_DEAD_IN });
  });
  it("past the end but away from the next gutter: at the end of «a»", () => {
    expect(d1(moveDs(L(), "d1", [300, -40]))).toMatchObject({ runId: "a", atIn: 240 });
  });
  it("a free end (an end cap): at the end, as before", () => {
    expect(d1(moveDs(L(), "d1", [-50, 0]))).toMatchObject({ runId: "a", atIn: 0 });
  });
});

describe("#2287 С3: never to another storey, never across a split corner", () => {
  it("the next gutter is on the 2nd storey: stays at the end", () => {
    expect(d1(moveDs(L({}, { story: 2 }), "d1", [245, 60]))).toMatchObject({ runId: "a", atIn: 240 });
  });
  it("«Разъединить угол» (openEnds): stays at the end", () => {
    const d = L({ openEnds: { b: true } }, { openEnds: { a: true } });
    expect(d1(moveDs(d, "d1", [245, 60]))).toMatchObject({ runId: "a", atIn: 240 });
  });
});

describe("#2287 С4: the way back", () => {
  it("from «b» back round the corner onto «a»", () => {
    const there = moveDs(L(), "d1", [245, 60]);
    expect(d1(moveDs(there, "d1", [180, -3]))).toMatchObject({ runId: "a", atIn: 180 });
  });
});

describe("#2287: the parts are counted from the new gutter (outlet, elbows, the stick)", () => {
  it("moved over to a 6″ gutter: the same parts as a downspout put on it right there", () => {
    const moved = moveDs(L({ size: "5" }, { size: "6" }), "d1", [245, 60]);
    const put: Drawing = { ...L({ size: "5" }, { size: "6" }), downspouts: [ds("d1", "b", 60)] };
    const parts = (d: Drawing) => computeGutterParts(toMeasurement(d)).parts.map((p) => `${p.key}=${p.qty}`).sort();
    expect(parts(moved)).toEqual(parts(put));
    const before = parts(L({ size: "5" }, { size: "6" }));
    // the outlet is the new gutter's (another size), not the old one's
    expect(parts(moved).filter((k) => k.startsWith("outlet."))).not.toEqual(before.filter((k) => k.startsWith("outlet.")));
  });
});
