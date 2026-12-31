/** #5546 (founder 30.12.2026, #5521: one tap picks, two open the window): what a tap picks stays under the finger — its words stand where they stood, no other word gives way to what it says more;
 *  and a gutter's length leaves the place by a downspout's mark to its «D1» (e2e 4161) */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { drawSign, space } from "@octo/design-tokens";
import { DEFAULT_DS_ATTRS } from "../src/modules/gutters/canvas/model";
import { buildScene, fitView, type Scene } from "../src/modules/gutters/canvas/scene";
import type { Drawing, DrawnDownspout, DrawnRun, P } from "../src/modules/gutters/geometry";

const run = (id: string, a: P, b: P, story = 1) => ({ id, a, b, attrs: { profile: "k", size: "5", material: "aluminum", color: "white", story, hanger: "hidden" } }) as DrawnRun;
const ds = (id: string, runId: string, atIn: number, more: object = {}) => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn, ...more }) as DrawnDownspout;
const HOUSE: Drawing = {
  runs: [run("a", [0, 0], [432, 0]), run("b", [432, 0], [432, 360]), run("c", [432, 360], [0, 360])],
  downspouts: [ds("d1", "a", 168, { dsStyle: "plain" }), ds("d2", "b", 200, { dsStyle: "plain" }), ds("o1", "c", 168, { outletOnly: true })],
};
const sc = (d: Drawing, vp: { w: number; h: number }, more: object = {}, pad = 60) => buildScene(d, {
  view: fitView(d.runs.flatMap((r) => [r.a, r.b]), vp, pad), viewport: vp, fontSize: 13, padX: space[1], dsPad: 12, dsText: (n: number) => `D${n}`, outletText: (n: number) => `O${n}`, storyText: (n: number) => `${n}`,
  runText: (n: number, len: string) => `№ ${n} · ${len}`, dsLenText: () => "10′", fittingText: (f: { what: string; qty: number }) => `${f.qty} ${f.what}`, ...more,
} as Parameters<typeof buildScene>[1]);
/** the middle of the row that names the part (x — where its text starts, for a word that grows to a side) */
const nameAt = (s: Scene, id: string, name: RegExp) => { const l = s.labels.find((x) => x.id === id)!, rows = l.rows ?? [l.text], i = rows.findIndex((x) => name.test(x)); return { x0: l.x - l.w / 2, x1: l.x + l.w / 2, x: l.x, y: l.y + ((i + 0.5) / rows.length - 0.5) * l.h }; };

describe("a pick moves nothing from under the finger", () => {
  for (const vp of [{ w: 390, h: 640 }, { w: 820, h: 900 }]) {
    const was = sc(HOUSE, vp), kept = { kept: was.kept };
    for (const [id, part, name] of [["ds:d1", "d1", /^D1/], ["ds:d2", "d2", /^D2/], ["out:o1", "o1", /^O1/], ["len:a", "a", /36′/], ["len:b", "b", /30′/], ["len:c", "c", /36′/]] as const)
      it(`${vp.w}: ${part} picked — its own word stands where it stood`, () => {
        const p = nameAt(was, id, name), q = nameAt(sc(HOUSE, vp, { ...kept, selected: part }), id, name);
        expect(Math.abs(q.y - p.y)).toBeLessThan(1.5);
        expect(Math.min(Math.abs(q.x - p.x), Math.abs(q.x0 - p.x0), Math.abs(q.x1 - p.x1))).toBeLessThan(1);
      });
    it(`${vp.w}: a picked downspout says its elbows; no other word but one under its ring moves for them`, () => {
      const s = sc(HOUSE, vp, { ...kept, selected: "d1" }), m = s.signs.ds.find((x) => x.id === "d1")!, r = (m.size + drawSign.ring + 2) / 2 + 2;
      expect(s.labels.flatMap((l) => l.rows ?? [l.text]).some((x) => /bend|elbow/.test(x))).toBe(true);
      for (const l of was.labels) if (l.id !== "ds:d1") {
        const now = s.labels.find((x) => x.id === l.id), ringed = Math.abs(l.x - m.at[0]) < l.w / 2 + r && Math.abs(l.y - m.at[1]) < l.h / 2 + r;
        if (!ringed) expect([now?.x, now?.y], l.id).toEqual([l.x, l.y]);
      }
    });
  }
});

it("a downspout near the middle of a gutter: the length stands along, «D1» straight by its mark", () => {
  for (const at of [110, 120, 140]) {
    const s = sc({ runs: [run("a", [0, 0], [177, 0]), run("b", [0, 0], [0, -499])], downspouts: [ds("d", "a", at)] }, { w: 900, h: 900 }, {}, 120), l = s.labels.find((x) => x.id === "ds:d")!, m = s.signs.ds[0]!;
    expect(Math.abs(l.x - m.at[0]), `${at}″`).toBeLessThan(2);
    expect(s.labels.some((x) => x.id === "len:a")).toBe(true);
  }
});
