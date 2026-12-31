/** #5550 (founder 30.12.2026: «демонтаж выбирался или посекционно, или на весь дом… если поставил на весь дом, то он весь выбирается»; a guard may cover a part): what the two
 *  fields of a gutter's window write, what one tap on a sign picks, «Удалить» and «Вернуть», the drawings made before, and what reaches the count */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {} }));
import { space } from "@octo/design-tokens";
import { computeGutterParts } from "@octo/estimating-engine";
import { setLength } from "../src/modules/gutters/canvas/edit";
import { DEFAULT_DS_ATTRS } from "../src/modules/gutters/canvas/model";
import { guardFeet } from "../src/modules/gutters/canvas/partKind";
import { buildScene, fitView } from "../src/modules/gutters/canvas/scene";
import { signAt, signWay } from "../src/modules/gutters/canvas/signs";
import { likeElement } from "../src/modules/gutters/canvas/toolDefaults";
import { clearSign, followHouse, guardScope, oldScope, partStart, restoreSign, setGuard, setOld, signRuns } from "../src/modules/gutters/canvas/workScope";
import { legendRows } from "../src/modules/gutters/draw/legendRows";
import { toMeasurement, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "../src/modules/gutters/geometry";
import { blueprint } from "../src/modules/gutters/view/blueprint";
import { tFor } from "../src/i18n/translate";
import { MODULE_CHOICES } from "../src/modules/gutters/settings";

const run = (id: string, a: P, b: P, more: object = {}) => ({ id, a, b, attrs: { profile: "k", size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden", ...more } }) as DrawnRun;
const ds = (id: string, runId: string, atIn: number, more: object = {}) => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn, ...more }) as DrawnDownspout;
const HOUSE: Drawing = {
  runs: [run("a", [0, 0], [360, 0]), run("b", [360, 0], [360, 240]), run("c", [360, 240], [0, 240])],
  downspouts: [ds("da", "a", 340), ds("db", "b", 120), ds("o", "a", 60, { outletOnly: true })],
};
const at = (d: Drawing, id: string) => d.runs.find((r) => r.id === id)!;
const old = (d: Drawing) => d.runs.map((r) => oldScope(r)).join(" ");
const guard = (d: Drawing) => d.runs.map((r) => guardScope(r)).join(" ");
const dsOld = (d: Drawing) => d.downspouts.map((x) => x.tearOff);
const parts = (d: Drawing) => computeGutterParts(toMeasurement(d)).parts;
const qty = (d: Drawing, key: RegExp) => parts(d).filter((p) => key.test(p.key)).reduce((s, p) => s + Number(p.qty), 0);
const sc = (d: Drawing, more: object = {}, vp = { w: 390, h: 640 }) => buildScene(d, {
  view: fitView(d.runs.flatMap((r) => [r.a, r.b]), vp, 60), viewport: vp, fontSize: 13, padX: space[1], dsPad: 12, dsText: (n: number) => `D${n}`, outletText: (n: number) => `O${n}`, storyText: (n: number) => `${n}`, dsLenText: () => "10′",
  signText: { guard: "guard", guardPart: (p: string, l: string) => `guard ${p} из ${l}`, splash: "sg", old: "снять старый", remove: "снять", drain: "drain", ext: (l: string) => l, group: (n: number) => `${n}` }, ...more,
} as unknown as Parameters<typeof buildScene>[1]);

describe("«Демонтаж»", () => {
  it("this gutter: only it, with its downspout; an outlet only has none", () => {
    const d = setOld(HOUSE, "a", "run");
    expect(old(d)).toBe("run none none");
    expect(dsOld(d)).toEqual([true, undefined, undefined]);
    expect(setOld(d, "a", "run")).toBe(d);
  });
  it("the whole house: every gutter and downspout; «none» or «this gutter» takes it off the rest", () => {
    const d = setOld(HOUSE, "a", "all");
    expect(old(d)).toBe("all all all");
    expect(dsOld(d)).toEqual([true, true, undefined]);
    expect(setOld(d, "b", "none")).toEqual(HOUSE);
    const one = setOld(d, "b", "run");
    expect(old(one)).toBe("none run none");
    expect(dsOld(one)).toEqual([undefined, true, undefined]);
  });
  it("put gutter by gutter: taken off this one, it stays on the others", () => {
    expect(old(setOld(setOld(setOld(HOUSE, "a", "run"), "b", "run"), "a", "none"))).toBe("none run none");
  });
  it("a downspout kept by hand stays kept when the whole house comes off, and when the house becomes this gutter", () => {
    const d = setOld(HOUSE, "a", "run"), kept = { ...d, downspouts: d.downspouts.map((x) => (x.id === "da" ? { ...x, tearOff: false } : x)) };
    const all = setOld(kept, "a", "all");
    expect(dsOld(all)[0]).toBe(false);
    expect(dsOld(setOld(all, "a", "run"))[0]).toBe(false);
  });
  it("«Только снять» is not touched", () => {
    const d = setOld({ ...HOUSE, runs: [...HOUSE.runs, run("x", [0, 400], [200, 400], { install: false })] }, "a", "all");
    expect(at(d, "x").attrs.tearOff).toBeUndefined();
    expect(setOld(d, "x", "none")).toBe(d);
  });
});

describe("«Guard»", () => {
  it("this gutter, a part, the whole house; the part begins with half and is never more than the gutter", () => {
    expect(at(setGuard(HOUSE, "a", "run"), "a").attrs).toMatchObject({ guardsIn: 360, guardBy: "run" });
    expect(at(setGuard(HOUSE, "a", "part"), "a").attrs).toMatchObject({ guardsIn: 180, guardBy: "part" });
    expect(at(setGuard(HOUSE, "a", "part", 999), "a").attrs.guardsIn).toBe(360);
    expect(partStart(run("s", [0, 0], [7, 0]))).toBe(7);
    const all = setGuard(HOUSE, "a", "all");
    expect(guard(all)).toBe("all all all");
    expect(guard(setGuard(all, "a", "part", 120))).toBe("part none none");
    expect(setGuard(all, "c", "none")).toEqual(HOUSE);
  });
  it("the feet follow the gutter: a whole one — always, a part — never past its end, and back with it", () => {
    expect(guardFeet([at(setLength(setGuard(HOUSE, "a", "run"), "a", 480), "a")])).toBe(40);
    const part = setGuard(HOUSE, "a", "part", 300), short = followHouse(part, setLength(part, "a", 240));
    expect(guardFeet([at(short, "a")])).toBe(20);
    expect(guardFeet([at(setLength(short, "a", 360), "a")])).toBe(25);
  });
});

it("a drawing made before: read as it stands, nothing in it changes", () => {
  const was: Drawing = { ...HOUSE, runs: [run("a", [0, 0], [360, 0], { tearOff: true, guardsIn: 360 }), run("b", [360, 0], [360, 240], { guardsIn: 60 }), run("c", [360, 240], [0, 240])] };
  expect(old(was)).toBe("run none none");
  expect(guard(was)).toBe("run part none");
  expect(signRuns(was, "guard", "a")).toEqual(["a"]);
  const moved = { ...was, runs: was.runs.map((r) => ({ ...r })) };
  expect(followHouse(was, moved)).toBe(moved);
});

describe("the sign", () => {
  it("the whole house is picked at once, a gutter by itself — alone", () => {
    expect(signRuns(setOld(HOUSE, "a", "all"), "old", "b")).toEqual(["a", "b", "c"]);
    expect(signRuns(setOld(setOld(HOUSE, "a", "run"), "b", "run"), "old", "b")).toEqual(["b"]);
    expect(signRuns(HOUSE, "old", "a")).toEqual([]);
  });
  it("«Удалить» takes only it off; «Вернуть» puts it back, what was drawn since stays", () => {
    const d = setGuard(setOld(HOUSE, "a", "all"), "b", "part", 120), ids = signRuns(d, "old", "a"), off = clearSign(d, "old", ids);
    expect([old(off), guard(off)]).toEqual(["none none none", "none part none"]);
    const since = { ...off, runs: [...off.runs, run("n", [0, 500], [100, 500])] }, back = restoreSign(since, d, "old", ids);
    expect(back.runs.slice(0, 3)).toEqual(d.runs);
    expect(back.downspouts).toEqual(d.downspouts);
    expect(back.runs[3]).toEqual(since.runs[3]);
    expect(restoreSign(clearSign(d, "guard", ["b"]), d, "guard", ["b"])).toEqual(d);
  });
  it("under the finger beside the gutter — the sign; on the line and on the house's side — not; the signs that are not picked are pale", () => {
    const d = setGuard(setOld(HOUSE, "a", "all"), "a", "part", 180), s = sc(d).signs, r = s.runs.find((x) => x.id === "a")!;
    const mid = (w: readonly (readonly number[])[]) => [(w[0]![0]! + w[1]![0]!) / 2, (w[0]![1]! + w[1]![1]!) / 2] as [number, number], m = mid([r.a, r.b]);
    expect(signAt(s, mid(signWay(r, "old")!), 22)).toEqual({ what: "old", id: "a" });
    const g = mid(signWay(r, "guard")!);
    expect(signAt(s, [g[0] + r.n[0], g[1] + r.n[1]], 22)).toEqual({ what: "guard", id: "a" });
    expect(signAt(s, m, 22)).toBeUndefined();
    expect(signAt(s, [m[0] - r.n[0] * 15, m[1] - r.n[1] * 15], 22)).toBeUndefined();
    const picked = sc(d, { pickedSign: { what: "old", ids: ["a", "b"] } }).signs.runs.map((x) => [x.src.sign, x.src.signPale]);
    expect(picked).toEqual([["old", true], ["old", true], [undefined, true]]);
  });
  it("a guard on a part says its feet by the gutter from any distance; a whole one — its word, nearer", () => {
    const far = { w: 300, h: 300 }, says = (d: Drawing) => sc(d, {}, far).labels.map((l) => l.text).join("|");
    expect(says(setGuard(HOUSE, "a", "part", 180))).toContain("guard 15′ из 30′");
    expect(says(setGuard(HOUSE, "a", "run"))).not.toContain("guard");
  });
});

it("on paper: how much of the gutter is under the guard; a whole one — its word", () => {
  const says = (d: Drawing) => JSON.stringify(blueprint(d, tFor("en"), { company: "Test Gutters LLC", address: "", date: "12/31/2026", rough: false }).items);
  expect(says(setGuard(HOUSE, "a", "part", 180))).toContain("guard 15′ of 30′");
  expect(says(setGuard(HOUSE, "a", "run"))).not.toContain("guard 30′");
});

it("the plate: the old gutters that come off — one figure, with those that only come off", () => {
  const rows = (d: Drawing) => legendRows(d.runs).filter((x) => x.key === "old" || x.key === "remove").map((x) => [x.key, x.ft]);
  const gone = run("x", [0, 400], [120, 400], { install: false });
  expect(rows(HOUSE)).toEqual([]);
  expect(rows({ ...HOUSE, runs: [...HOUSE.runs, gone] })).toEqual([["remove", 10]]);
  expect(rows({ ...HOUSE, runs: [...setOld(HOUSE, "a", "all").runs, gone] })).toEqual([["old", 90]]);
});

describe("what is drawn next", () => {
  it("a house «Весь дом»: a new gutter and its downspout are a part of it; marked one by one — they are not", () => {
    const more = (d: Drawing): Drawing => ({ runs: [...d.runs, run("n", [0, 240], [0, 0])], downspouts: [...d.downspouts, ds("dn", "n", 60)] });
    const all = setGuard(setOld(HOUSE, "a", "all"), "a", "all"), next = followHouse(all, more(all)), one = setOld(HOUSE, "a", "run");
    expect([old(next), guard(next), dsOld(next)[3]]).toEqual(["all all all all", "all all all all", true]);
    expect(old(followHouse(one, more(one)))).toBe("run none none none");
  });
  it("a downspout put or moved onto a gutter whose old one comes off", () => {
    const d = setOld(HOUSE, "a", "run");
    expect(dsOld(followHouse(d, { ...d, downspouts: [...d.downspouts, ds("n", "a", 200)] }))[3]).toBe(true);
    expect(dsOld(followHouse(d, { ...d, downspouts: d.downspouts.map((x) => (x.id === "db" ? { ...x, runId: "a" } : x)) }))[1]).toBe(true);
  });
  it("«Новые — так же» does not carry the removal or the guard unseen", () => {
    const d = setGuard(setOld(HOUSE, "a", "all"), "a", "all"), ch = MODULE_CHOICES;
    const nd = likeElement(ch, likeElement(ch, {}, { kind: "run", attrs: at(d, "a").attrs }), { kind: "ds", attrs: d.downspouts[0]!, run: at(d, "a").attrs });
    for (const k of ["tearOff", "tearOffBy", "guardsIn", "guardBy"]) expect(nd.run).not.toHaveProperty(k);
    expect(nd.ds).not.toHaveProperty("tearOff");
  });
});

describe("the count", () => {
  it("how it was put never reaches the engine; one removal of the old system, on one gutter or the house", () => {
    const d = setGuard(setOld(HOUSE, "a", "all"), "a", "all");
    for (const r of toMeasurement(d).runs) { expect(r).not.toHaveProperty("tearOffBy"); expect(r).not.toHaveProperty("guardBy"); }
    expect([HOUSE, setOld(HOUSE, "a", "run"), d].map((x) => qty(x, /^labor\.system_removal/))).toEqual([0, 1, 1]);
  });
  it("the same drawing marked the old way counts the same", () => {
    const now = setGuard(setOld(HOUSE, "a", "run"), "a", "part", 120);
    const was: Drawing = { runs: HOUSE.runs.map((r) => (r.id === "a" ? run("a", r.a, r.b, { tearOff: true, guardsIn: 120 }) : r)), downspouts: HOUSE.downspouts.map((x) => (x.id === "da" ? { ...x, tearOff: true } : x)) };
    expect(parts(now)).toEqual(parts(was));
  });
  it("guard feet: a part — its own, the whole house — all of it", () => {
    expect(toMeasurement(setGuard(HOUSE, "a", "part", 120)).runs.map((r) => r.guardsIn ?? 0)).toEqual([120, 0, 0]);
    expect(toMeasurement(setGuard(HOUSE, "a", "all")).runs.map((r) => r.guardsIn)).toEqual([360, 240, 360]);
  });
});
