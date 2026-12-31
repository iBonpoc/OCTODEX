/** #5522, path Б: the drawing is what is stored with the agreed change orders over it (canvas/agreed.ts). The «yes» is the change of the drawing */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import type { DB } from "../src/data/types";
import { changeOrderFromRow } from "../src/cloud/repo";
import { localChangeOrderPortal } from "../src/cloud/changeOrderPortal";
import { jobMaterialRows } from "../src/features/jobMaterials";
import { changeOrderHtml } from "../src/features/docPdf";
import type { Agreed } from "../src/modules/gutters/canvas/agreed";
import { toElements, type ElementRow } from "../src/modules/gutters/canvas/model";
import { makeModuleStore } from "../src/modules/gutters/canvas/moduleStore";
import { partNos } from "../src/modules/gutters/canvas/partNo";
import { drawingOf, rowsIn } from "../src/modules/gutters/canvas/readDrawing";
import { gutterData, type GutterData, loadGutters, replayGutters, storedData } from "../src/modules/gutters/data";
import type { Drawing } from "../src/modules/gutters/geometry";
import { measurementState } from "../src/modules/gutters/measurements";
import { gutterPurchaseLines } from "../src/modules/gutters/purchase";
import { agree, D3, edit, house, key, less, NINE, run, word, world } from "./support/signedHouse";

const now = (db: DB, m = "m") => drawingOf(gutterData(db), m);
const ds = (db: DB) => now(db).downspouts.map((x) => x.id).sort();
const numbers = (db: DB) => { const d = now(db), n = partNos(d).ds; return d.downspouts.map((x) => n.get(x.id)); };
const put = (db: DB, f: (g: GutterData) => Partial<GutterData>): DB => { const g = storedData(db); return { ...db, moduleData: { gutters: { ...g, ...f(g) } } } as DB; };
const write = (db: DB, id: string, f: (e: ElementRow) => ElementRow) => put(db, (g) => ({ elements: g.elements.map((e) => (e.id === id ? f(e) : e)) }));
const agreedD3 = () => { const db = world(); return agree(db, run(db)); };
/** what the server's reader says of the agreed ones: the same document, no change order beside it (a technician has only its status) */
const told = (db: DB, over: Partial<Agreed> = {}): Agreed[] => (db.changeOrders ?? []).flatMap((c) => c.lines.flatMap((l) => (l.made?.role === "part" ? (l.made.after ?? []) : [])).map((a) => ({ gone: [], add: [], set: [], ...(a as object), co: c.id, status: c.status, at: c.approvedAt ?? "", seq: 1, ...over }) as Agreed));
/** the canvas's store over a phone's data; the ops it sent */
const phone = (db0: DB) => {
  const s = { db: db0, ops: [] as { kind: string; payload: Record<string, unknown> }[], moduleOp: (_: string, c: { kind: string; payload: Record<string, unknown>; apply: (d: DB) => DB }) => { s.ops.push(c); s.db = c.apply(s.db); return () => {}; } };
  return s;
};
const draw = async (s: ReturnType<typeof phone>, next: (d: Drawing) => Drawing) => {
  const st = makeModuleStore(() => s, "m"), v = (await st.load())!, was = now(s.db), rows = toElements(next(was), "m"), had = toElements(was, "m");
  const on = new Set(rows.map((e) => e.id));
  await st.save(v.m, { save: rows.filter((e) => JSON.stringify(e) !== JSON.stringify(had.find((x) => x.id === e.id))), remove: had.filter((e) => !on.has(e.id)).map((e) => e.id) }, rows);
};
const moved = (d: Drawing, id: string, atIn: number): Drawing => ({ ...d, downspouts: d.downspouts.map((x) => (x.id === id ? { ...x, atIn } : x)) });

describe("unit:gutterAgreed5522 — agreed is drawn", () => {
  it("D3 off: agreed — off the drawing at once, the elements are untouched; the numbers of the others stay", () => {
    const db = agreedD3();
    expect(ds(world())).toContain("d3");
    expect(ds(db)).toEqual(["d0", "d1", "d2", "d4", "d5", "d6", "d7", "d8"]);
    expect(storedData(db).elements).toHaveLength(18);
    expect(numbers(db)).toEqual([1, 2, 3, 5, 6, 7, 8, 9]);
  });
  it("refused by the server, taken back, declined, only sent: the drawing is as before, nothing to clean", () => {
    const db = world(), g = run(db);
    for (const status of ["draft", "sent", "declined"] as const) expect(now(agree(db, g, { status }))).toEqual(now(db));
    const yes = agree(db, g);
    expect(now({ ...yes, changeOrders: [] })).toEqual(now(db));
  });
  it("one state — one answer (screens compare by identity); nothing agreed — the very data", () => {
    const db = agreedD3(), plain = world();
    expect(gutterData(db)).toBe(gutterData(db));
    expect(gutterData(plain)).toBe(plain.moduleData!.gutters);
  });
  it("the purchase, the papers and the canvas read the same drawing", () => {
    const db = agreedD3(), need = (x: DB) => new Map(jobMaterialRows(x, "J", gutterPurchaseLines(x.jobs[0]!, x, x.moduleData!.gutters).map((l) => ({ ...l, module: "gutters" })) as never).map((r) => [r.item.name, [r.need, r.two]] as const));
    expect(drawingOf(rowsIn(db.moduleData!.gutters, db.changeOrders), "m")).toEqual(now(db));
    const was = need(world()), is = need(db);
    const at = (m: typeof was, w: RegExp) => [...m].find(([name]) => w.test(name))![1][0];
    expect([/^Downspout\s·/, /^Elbow\sA/, /^Outlet/, /^Gutter\s·/].map((w) => [at(was, w), at(is, w)])).toEqual([["90", "80"], ["27", "24"], ["9", "8"], ["363", "363"]]);
  });
  it("two in a row: the second counts from the drawing without D3; a new one gets the next number, never D4's", () => {
    let db = agreedD3();
    const nine = now(db), plus: Drawing = { ...nine, downspouts: [...nine.downspouts, { ...house(10).downspouts[9]! }] };
    db = agree(db, run(db, [edit(plus, nine)]));
    expect(ds(db)).toEqual(["d0", "d1", "d2", "d4", "d5", "d6", "d7", "d8", "d9"]);
    expect(numbers(db)).toEqual([1, 2, 3, 5, 6, 7, 8, 9, 10]);
    // …and D3 put back by the third document stands, with its number
    const ten = now(db), back: Drawing = { ...ten, downspouts: [...ten.downspouts, NINE.downspouts[3]!] };
    db = agree(db, run(db, [edit(back, ten)]));
    expect(ds(db)).toContain("d3");
    expect(partNos(now(db)).ds.get("d3")).toBe(4);
  });
  it("both made from the old drawing: a changed D3 does not come back over the document that took it off", () => {
    const db = world(), off = run(db), other = run(db, [edit(house(9, { 3: { size: "3x4" } }))]);
    expect(ds(agree(agree(db, off), other))).not.toContain("d3");
    // the other way round: changed first, then off
    expect(ds(agree(agree(db, other), off))).not.toContain("d3");
    expect(now(agree(db, other)).downspouts.find((x) => x.id === "d3")!.size).toBe("3x4");
  });
  it("a gutter gone takes its downspout along", () => {
    const db = world(), cut = { ...NINE, runs: NINE.runs.filter((r) => r.id !== "r3"), downspouts: NINE.downspouts.filter((x) => x.runId !== "r3") };
    const yes = agree(db, run(db, [edit(cut)]));
    expect([now(yes).runs.length, ds(yes).length]).toEqual([8, 8]);
  });
});

describe("unit:gutterAgreed5522 — what is written later", () => {
  it("a late write of D3 — moved with no network, by an old build, the whole drawing saved again: D3 is off", () => {
    const db = agreedD3();
    expect(ds(write(db, "d3", (e) => ({ ...e, geom: { ...e.geom, atIn: 200 } })))).not.toContain("d3");
    // an old build writes the rows it has, all of them
    expect(ds(put(db, () => ({ elements: toElements(moved(NINE, "d3", 200), "m") })))).not.toContain("d3");
    // …even deleted and written again
    const gone = put(db, (g) => ({ elements: g.elements.filter((e) => e.id !== "d3") }));
    expect(ds(put(gone, (g) => ({ elements: [...g.elements, toElements(NINE, "m").find((e) => e.id === "d3")!] })))).not.toContain("d3");
  });
  it("a late write of a changed part by one that did not know: as agreed", () => {
    const db = world(), yes = agree(db, run(db, [edit(house(9, { 3: { size: "3x4" } }))]));
    const late = write(yes, "d3", (e) => ({ ...e, geom: { ...e.geom, atIn: 200 } }));
    expect(now(late).downspouts.find((x) => x.id === "d3")).toMatchObject({ size: "3x4", atIn: 60 });
  });
  it("the drawing saved over the agreed one, D3 not touched: D3 stays off, the edit stands, nobody's number moves", async () => {
    const yes = agreedD3(), s = phone(put(yes, () => ({ agreed: told(yes) })));
    await draw(s, (d) => moved(d, "d5", 200));
    expect(ds(s.db)).not.toContain("d3");
    expect(now(s.db).downspouts.find((x) => x.id === "d5")!.atIn).toBe(200);
    expect(numbers(s.db)).toEqual([1, 2, 3, 5, 6, 7, 8, 9]);
    // every row says which document it was drawn over; the second edit writes its own row only
    expect(storedData(s.db).elements.every((e) => (e.attrs.co as string[]).length === 1)).toBe(true);
    const n = s.ops.length;
    await draw(s, (d) => moved(d, "d5", 210));
    expect(s.ops.slice(n).filter((o) => o.kind === "element.save")).toHaveLength(1);
    expect(now(s.db).downspouts.find((x) => x.id === "d5")!.atIn).toBe(210);
  });
  it("a part the client agreed to, changed or deleted later by a person: the later word stands", async () => {
    const db = world(), other = agree(db, run(db, [edit(house(10, { 3: { size: "3x4" } }))]));
    const s = phone(other);
    await draw(s, (d) => ({ ...moved(d, "d3", 200), downspouts: moved(d, "d3", 200).downspouts.filter((x) => x.id !== "d9") }));
    expect(ds(s.db)).not.toContain("d9");
    expect(now(s.db).downspouts.find((x) => x.id === "d3")).toMatchObject({ size: "3x4", atIn: 200 });
    // …the read from the server with these ops still waiting — the same
    const read = { ...storedData(other), agreed: told(other) };
    const again = s.ops.reduce<unknown>((g, o) => replayGutters(g, o), read);
    expect(ds({ ...other, moduleData: { gutters: again } } as DB)).toEqual(ds(s.db));
  });
  it("nothing agreed: a save is as it was — no mark, no more rows", async () => {
    const s = phone(world());
    await draw(s, (d) => moved(d, "d5", 200));
    expect(s.ops.filter((o) => o.kind === "element.save").map((o) => [(o.payload.e as ElementRow).id, "co" in (o.payload.e as ElementRow).attrs])).toEqual([["d5", false]]);
  });
});

describe("unit:gutterAgreed5522 — the last agreed document that touched the part decides", () => {
  const back = (db: DB, id: string, from: Drawing) => { const is = now(db); return agree(db, run(db, [edit({ ...is, downspouts: [...is.downspouts, from.downspouts.find((x) => x.id === id)!] }, is)])); };
  const off = (db: DB, id: string) => { const is = now(db); return agree(db, run(db, [edit(less(is, id), is)])); };
  /** the server has answered for every agreed one */
  const sure = (db: DB) => put(db, () => ({ agreed: told(db) }));
  it("D3 off, D3 back, then D5 moved by hand: D3 stands, with its number, and stays after the read", async () => {
    const db = sure(back(agreedD3(), "d3", NINE)), s = phone(db);
    await draw(s, (d) => moved(d, "d5", 200));
    expect(ds(s.db)).toHaveLength(9);
    expect(partNos(now(s.db)).ds.get("d3")).toBe(4);
    await draw(s, (d) => moved(d, "d3", 210));
    expect(now(s.db).downspouts.find((x) => x.id === "d3")!.atIn).toBe(210);
    // a technician's phone: the server tells the rows the stored one knows of by their ids alone
    const his = put({ ...s.db, changeOrders: [] }, (g) => ({ agreed: g.agreed!.map((a) => ({ ...a, add: a.add!.map((r) => ({ id: r.id })) })) }));
    expect(now(his).downspouts.find((x) => x.id === "d3")!.atIn).toBe(210);
    expect(ds(his)).toHaveLength(9);
    // …and off once more: off
    expect(ds(off(s.db, "d3"))).not.toContain("d3");
  });
  it("settled between: D3 off, the drawing edited (its row is deleted), D3 back — with its own number, not the next one", async () => {
    const s = phone(sure(agreedD3()));
    await draw(s, (d) => moved(d, "d5", 200));
    expect(storedData(s.db).elements.some((e) => e.id === "d3")).toBe(false);
    const db = back(s.db, "d3", NINE);
    expect(partNos(now(db)).ds.get("d3")).toBe(4);
    expect(new Set(partNos(now(db)).ds.values()).size).toBe(9);
  });
  it("a new D9 on, off, on again, then D5 moved: it stands; deleted by hand — it does not come back", async () => {
    const ten = house(10), one = agree(world(), run(world(), [edit(ten)])), s = phone(sure(back(off(one, "d9"), "d9", ten)));
    expect(ds(s.db)).toContain("d9");
    await draw(s, (d) => moved(d, "d5", 200));
    expect(ds(s.db)).toContain("d9");
    await draw(s, (d) => less(d, "d9"));
    expect(ds(s.db)).not.toContain("d9");
    expect(ds(put({ ...s.db, changeOrders: [] }, (g) => ({ dropped: undefined, agreed: g.agreed!.map((a) => ({ ...a, add: a.add!.map((r) => ({ id: r.id })) })) })))).not.toContain("d9");
  });
});

describe("unit:gutterAgreed5522 — an edit knows only what was on its screen, and what the server has", () => {
  const sized = (db: DB) => run(db, [edit(house(9, { 5: { size: "3x4" } }))]);
  it("agreed while the canvas is open: the old screen's save does not come over it", async () => {
    const db = world(), s = phone(db), st = makeModuleStore(() => s, "m"), v = (await st.load())!;
    const next = agree(db, sized(db)), later = agree(next, run(next));
    s.db = put(later, () => ({ agreed: told(later) }));
    const row = toElements(moved(NINE, "d5", 200), "m").find((e) => e.id === "d5")!;
    await st.save(v.m, { save: [row], remove: [] }, toElements(moved(NINE, "d5", 200), "m"));
    expect(now(s.db).downspouts.find((x) => x.id === "d5")).toMatchObject({ size: "3x4" });
    expect(ds(s.db)).not.toContain("d3");
    expect(s.ops.some((o) => o.kind === "element.save" && "co" in (o.payload.e as ElementRow).attrs)).toBe(false);
  });
  it("a «yes» the server has not taken yet goes into no row: refused — D3 is back, the hand's edit stands", async () => {
    const s = phone(agreedD3());
    await draw(s, (d) => moved(d, "d5", 200));
    expect(ds(s.db)).not.toContain("d3");
    expect(s.ops.filter((o) => o.kind.startsWith("element.")).map((o) => [o.kind, (o.payload.e as ElementRow | undefined)?.id])).toEqual([["element.save", "d5"]]);
    const refused = { ...s.db, changeOrders: [] };
    expect(ds(refused)).toHaveLength(9);
    expect(now(refused).downspouts.find((x) => x.id === "d5")!.atIn).toBe(200);
    // …and so do the numbers: none of the refused document's is left on the row
    expect(numbers(refused)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    // …and the drawing says that this edit has nobody's consent: «Изменён после подписи» (the list, the card)
    const m = { ...storedData(refused).measurements[0]!, propertyId: "p" };
    expect(measurementState(refused, m, true)).toMatchObject({ state: "signed", changed: true });
    expect(measurementState(agreedD3(), { ...storedData(agreedD3()).measurements[0]!, propertyId: "p" }, true)).toMatchObject({ state: "signed", changed: false });
  });
  it("not taken yet, and its part edited or deleted by hand: the hand's word stands when the server says yes", async () => {
    const db = world(), yes = agree(db, run(db, [edit(house(10, { 5: { size: "3x4" } }))])), s = phone(yes);
    await draw(s, (d) => less(moved(d, "d5", 200), "d9"));
    const taken = put(s.db, () => ({ agreed: told(yes), dropped: undefined }));
    expect(now(taken).downspouts.find((x) => x.id === "d5")).toMatchObject({ size: "3x4", atIn: 200 });
    // the server is told of D9 by a row with the mark, deleted
    const d9 = s.ops.filter((o) => (o.payload.e as ElementRow | undefined)?.id === "d9" || o.payload.id === "d9");
    expect(d9.map((o) => o.kind)).toEqual(["element.save", "element.remove"]);
    expect((d9[0]!.payload.e as ElementRow).attrs.co).toEqual([yes.changeOrders![0]!.id]);
  });
  it("the server says the document does nothing to this drawing (its author may not): the phone takes its word", () => {
    const db = agreedD3();
    expect(now(put(db, () => ({ agreed: told(db).map((a) => ({ ...a, gone: [] })) })))).toEqual(now(world()));
  });
  it("one answer for one state, also when two lists of change orders are read in turn", () => {
    const db = agreedD3(), other = { ...db, changeOrders: [] }, a = gutterData(db), b = gutterData(other);
    expect([gutterData(db) === a, gutterData(other) === b]).toEqual([true, true]);
  });
});

describe("unit:gutterAgreed5522 — the technician's phone", () => {
  const bare = (db: DB, status: "sent" | "approved"): DB => ({ ...db, changeOrders: (db.changeOrders ?? []).map((c) => ({ ...c, status, priceHidden: true, lines: c.lines.map(({ made: _m, ...l }) => l) })) });
  it("the server's word beside the drawing: D3 is off without a change order that says it", () => {
    const db = agreedD3();
    const his = put({ ...db, changeOrders: [] }, () => ({ agreed: told(db) }));
    expect(ds(his)).not.toContain("d3");
    // both know it — once
    expect(now(put(db, () => ({ agreed: told(db) })))).toEqual(now(db));
  });
  it("the client signs on his phone with no network: off at once; refused — back", () => {
    const db = agreedD3(), sent = put(bare(db, "sent"), () => ({ agreed: told(db, { status: "sent", at: "" }) }));
    expect(ds(sent)).toContain("d3");
    expect(ds({ ...sent, changeOrders: bare(db, "approved").changeOrders! })).not.toContain("d3");
  });
  it("read: the server's rows by a list; a server without the reader — as before; a broken row — left out", async () => {
    const db = agreedD3(), g = storedData(db), live = async (t: string) => (t === "gutter_measurements" ? g.measurements : g.elements.map((e) => ({ ...e, measurement_id: e.measurementId }))) as unknown as Record<string, unknown>[];
    const got = await loadGutters({ live, companyId: "co", rpc: async (fn) => (fn === "gutter_agreed_changes" ? [...told(db), { co: 1 }] : null) as unknown as Record<string, unknown>[] });
    expect(got.agreed).toHaveLength(1);
    expect(ds({ ...db, changeOrders: [], moduleData: { gutters: got } } as DB)).not.toContain("d3");
    expect((await loadGutters({ live, companyId: "co", rpc: async () => null })).agreed).toBeUndefined();
  });
});

describe("unit:gutterAgreed5522 — the document", () => {
  it("the drawing's part stands in one line, once, through the server's row and back", () => {
    const g = run(world(), D3), after = g.lines.filter((l) => l.made?.role === "part" && l.made.after);
    expect(after).toHaveLength(1);
    expect(after[0]!.made).toMatchObject({ after: [{ of: "m", gone: ["d3"] }] });
    expect(changeOrderFromRow({ id: g.id, job_id: "J", doc: { lines: g.lines }, status: "approved" }).lines.find((l) => l.id === after[0]!.id)!.made).toEqual(after[0]!.made);
    expect(word(key({ source: { key: "part=elbow" } }))).toBe("elbow");
  });
  it("neither the client's page nor the PDF has a word of it", () => {
    const db0 = world(), db = agree(db0, run(db0, [edit(house(10))])), co = db.changeOrders![0]!;
    expect(JSON.stringify(co)).toContain('"after"');
    for (const text of [JSON.stringify(localChangeOrderPortal(db, `demo-${co.id}`, "Co", true)), changeOrderHtml(db, co, { name: "Co", contacts: [], licenses: [] } as never, { lang: "en" })]) expect(text).not.toMatch(/"after"|"gone"|"geom"|runId|atIn/);
  });
});
