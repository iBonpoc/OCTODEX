/**
 * #5522 (stage 0, §2 and §6; the founder's answer to question 51 «Делай как правильно»): a downspout taken off or put on in a signed drawing → the change
 * order by itself. Nine plain downspouts of one storey, the demo prices of the stage 0 table. The same documents go to the server in T827 (core_rls.sql).
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { readFileSync } from "node:fs";
import { type CustomSettings } from "@octo/estimating-engine";
import type { CatalogItem, ChangeOrder, ChangeOrderLine, DB, Estimate } from "../src/data/types";
import { boughtAlready } from "../src/features/changeOrder/signedChange";
import { toElements } from "../src/modules/gutters/canvas/model";
import { type Drawing } from "../src/modules/gutters/geometry";
import { gutterSignedChange, type DrawingEdit } from "../src/modules/gutters/signedChange";
import { drain, house, less, NINE, catalogOf, CATALOG, make, key, word, TAX, NO_LABOR, TEN, world, edit, D3, said, run, agree, total, type Got } from "./support/signedHouse";

describe("unit:gutterSignedChange5522 — the table of stage 0", () => {
  it("А: D3 taken off — −$148.00 by the signed prices, the $0 fasteners listed", () => {
    const db = world(), g = run(db);
    expect(total(db)).toBe(241200);
    const s = said(g);
    expect(s).toMatchObject({ downspout: expect.anything(), elbow: [-3, 900], outlet: [-1, 800], ds_strap_made: [-2, 350] });
    expect(g.lines.filter((l) => l.unitPriceCents === -700 || l.unitPriceCents === -3600).map((l) => [Number(l.quantity), l.unit, l.unitPriceCents])).toEqual([[10, "ft", -700], [1, "ea", -3600]]);
    expect(g.lines.filter((l) => l.unitPriceCents === 0 && /screw=8x0.5/.test((l.made as { key: string }).key)).reduce((a, l) => a + Number(l.quantity), 0)).toBe(12);
    expect([g.amountCents, g.taxCents, g.keepMaxCents, g.checks, g.left, g.drifted, g.ready]).toEqual([-14800, 0, 14800, [], [], false, true]);
    expect(g.lines.every((l) => l.made?.role === "part" && l.made.off && l.made.out!.join() === "d3")).toBe(true);
    expect(g.lines.filter((l) => l.item).every((l) => l.item!.out)).toBe(true);
  });
  it.each([
    ["Б: tax 10.25 % on all", { tax: TAX }, 265923, -16317, -1517],
    ["Б2: on the materials alone", { tax: NO_LABOR }, null, -15948, -1148],
    ["В: 10 % discount and tax", { tax: TAX, discount: TEN }, 239331, -14685, -1365],
    ["Г: $100 discount and tax — the $100 stays", { tax: TAX, discount: { kind: "fixed", cents: 10000 } }, 254898, -16317, -1517],
  ] as const)("%s", (_, settings, was, sum, taxCents) => {
    const db = world({ settings: settings as Partial<CustomSettings> });
    if (was) expect(total(db)).toBe(was);
    expect(run(db)).toMatchObject({ amountCents: sum, taxCents });
  });
  it("В: the discount is a line of its own in the client's language; labour not taxed — two of them", () => {
    const g = run(world({ settings: { tax: TAX, discount: TEN } }));
    expect(g.lines.at(-1)).toMatchObject({ id: "discount", name: "Estimate discount 10%", quantity: "1", unitPriceCents: 1480, taxable: true, made: { role: "discount" } });
    const two = run(world({ settings: { tax: NO_LABOR, discount: TEN } }));
    expect(two.lines.slice(-2).map((l) => [l.id, l.name, l.unitPriceCents, l.taxable])).toEqual([["discount", "Estimate discount 10%", 1120, true], ["discount0", "Estimate discount 10% · not taxed", 360, false]]);
    expect(two.amountCents).toBe(-(10080 + 1033 + 3240));
  });
  it("an exempt client: no tax", () => {
    const db = world({ settings: { tax: TAX } }), id = db.jobs[0]!.customerId;
    expect(run({ ...db, customers: db.customers.map((c) => (c.id === id ? { ...c, taxExempt: true } : c)) }).amountCents).toBe(-14800);
  });
  it("into a drain: other pieces — elbow −2, offset −1, adapter −1, screws −14", () => {
    const d = house(9, { 3: drain }), g = run(world({ lines: make(d), signed: { m: d } }), [edit(less(d, "d3"), d)]);
    expect(said(g)).toMatchObject({ elbow: [-2, 900], offset: [-1, 1100], drain_adapter: [-1, 1100] });
    expect(g.lines.filter((l) => /screw=8x0.5/.test((l.made as { key: string }).key)).reduce((a, l) => a + Number(l.quantity), 0)).toBe(14);
  });
});

describe("unit:gutterSignedChange5522 — whose price and how many", () => {
  it("С4: the price list went up — the estimate's price", () => {
    const g = run(world({ catalog: CATALOG.map((c) => ({ ...c, priceCents: 99900, costCents: 99900 })) }));
    expect(g.amountCents).toBe(-14800);
  });
  it("С5: elbows typed 20, the outlet's line deleted — elbow −3, no outlet, and that is told", () => {
    const lines = make(NINE).filter((l) => !/part=outlet/.test(key(l))).map((l) => (/part=elbow/.test(key(l)) ? { ...l, quantity: "20", unitPriceCents: 950 } : l)), g = run(world({ lines }));
    expect(said(g)).toMatchObject({ elbow: [-3, 950] });
    expect(said(g)).not.toHaveProperty("outlet");
    expect(g.left.map((x) => [word(x.key), x.why])).toEqual([["outlet", "no_line"]]);
    expect(g.amountCents).toBe(-(14800 - 800 + 150));
  });
  it("typed less than comes off — no more than was signed; all nine off — the whole signed quantity, also typed above the count", () => {
    const typed = (q: string) => world({ lines: make(NINE).map((l) => (/part=elbow/.test(key(l)) ? { ...l, quantity: q } : l)) });
    expect(said(run(typed("2")))).toMatchObject({ elbow: [-2, 900] });
    const none = [edit(house(0))];
    for (const q of ["20", "30"]) expect(said(run(typed(q), none))).toMatchObject({ elbow: [-Number(q), 900] });
  });
  it("С6: three options, the second signed, one of two extras taken — its prices, the extra not taken stays out", () => {
    const at = (id: string, f: number) => ({ id, name: id, lines: make(NINE).map((l) => ({ ...l, unitPriceCents: l.unitPriceCents * f })) });
    const two = at("b", 2);
    two.lines = two.lines.map((l) => (/part=(outlet|elbow)/.test(key(l)) ? { ...l, optional: true, selected: true } : l));
    const elbow = two.lines.find((l) => /part=elbow/.test(key(l)))!;
    const g = run(world({ options: [at("a", 1), two, at("c", 3)], approval: { optionId: "b", addonIds: [elbow.id] } }));
    expect(said(g)).toMatchObject({ elbow: [-3, 1800] });
    expect(g.left.map((x) => [word(x.key), x.why])).toEqual([["outlet", "not_taken"]]);
    expect(g.amountCents).toBe(-(14800 - 800) * 2);
  });
  it("a line hidden from the client is not in his document, one with a price is", () => {
    const hide = (re: RegExp) => make(NINE).map((l) => (re.test(key(l)) ? { ...l, clientVisible: false as const } : l));
    const all = run(world()).lines.length;
    expect(run(world({ lines: hide(/part=screw/) })).lines.every((l) => !/part=screw/.test((l.made as { key: string }).key))).toBe(true);
    expect(run(world({ lines: hide(/part=screw/) })).lines.length).toBeLessThan(all);
    expect(run(world({ lines: hide(/part=elbow/) })).amountCents).toBe(-14800);
  });
  it("a line whose unit a person changed is told, not guessed", () => {
    const g = run(world({ lines: make(NINE).map((l) => (/part=elbow/.test(key(l)) ? { ...l, unit: "box", quantity: "3" } : l)) }));
    expect(g.left.map((x) => [word(x.key), x.why])).toEqual([["elbow", "unit"]]);
    expect(g.amountCents).toBe(-(14800 - 2700));
  });
  it("the settings changed since the signature — said at the line, the count is not put in place of the signed one", () => {
    const g = run(world({ company: { use: { joints: { outlet: { rivets: 9, sealant: 5 } } } } }));
    expect(g.checks.length).toBeGreaterThan(0);
    expect(new Set(g.checks.map((c) => c.why))).toEqual(new Set(["recounted"]));
    expect(g.amountCents).toBe(-14800);
    // the signed drawing is not on the phone: every line is to be looked at
    const gone = run(world({ revisions: false }));
    expect(gone.checks).toHaveLength(gone.lines.length);
  });
  it("an older estimate is counted by the rules it was written with", () => {
    const g = run(world({ lines: make(NINE, { v: "15" }) }), D3);
    expect(g.checks.filter((c) => c.why === "recounted")).toEqual([]);
    const eight = new Map(make(house(9), { v: "15" }).map((l) => [key(l), Number(l.quantity)])), after = new Map(make(less(NINE, "d3"), { v: "15" }).map((l) => [key(l), Number(l.quantity)]));
    for (const l of g.lines) { const k = (l.made as { key: string }).key; expect(Number(l.quantity), k).toBeCloseTo(eight.get(k)! - (after.get(k) ?? 0), 4); }
  });
  it("two measurements, both with a D3: only the one it was taken off", () => {
    const lines = [...make(NINE), ...make(NINE, { m: "m2" }).map((l) => ({ ...l, unitPriceCents: l.unitPriceCents * 2 }))], db = world({ lines, signed: { m: NINE, m2: NINE } });
    expect(run(db).amountCents).toBe(-14800);
    expect(run(db, [edit(less(NINE, "d3"), NINE, "m2")]).amountCents).toBe(-29600);
    expect(run(db, [...D3, edit(less(NINE, "d3"), NINE, "m2")]).amountCents).toBe(-44400);
  });
});

describe("unit:gutterSignedChange5522 — several, added, again", () => {
  it("two and three at once: −$296, −$444", () => {
    expect(run(world(), [edit(less(NINE, "d3", "d5"))]).amountCents).toBe(-29600);
    expect(run(world(), [edit(less(NINE, "d1", "d3", "d5"))]).amountCents).toBe(-44400);
  });
  it("С15: D10 put on — the signed prices, without the estimate's discount (#3856)", () => {
    const g = run(world({ settings: { tax: TAX, discount: TEN } }), [edit(house(10))]);
    expect(g.amountCents).toBe(16317);
    expect(g.lines.some((l) => l.made?.role === "discount")).toBe(false);
    expect([g.keepMaxCents, g.in, g.out]).toEqual([0, [{ of: "m", ids: ["d9"] }], []]);
    expect(g.lines.every((l) => l.unitPriceCents >= 0 && !l.item?.out)).toBe(true);
  });
  it("С15: of another size — its pieces are not in the estimate: today's price with a mark; no price — it is to be put first", () => {
    const big = { ...house(10, { 9: { size: "3x4" } }) }, priced = CATALOG.map((c) => ({ ...c, priceCents: 1234, costCents: undefined, placeholder: false }) as unknown as CatalogItem);
    const g = run(world({ catalog: priced }), [edit(big)]);
    expect(g.checks.some((c) => c.why === "today")).toBe(true);
    expect(g.ready).toBe(true);
    const without = run(world({ catalog: catalogOf(NINE) }), [edit(big)]);
    expect(without.checks.some((c) => c.why === "no_price")).toBe(true);
    expect(without.ready).toBe(false);
  });
  it("С16: D3 off, D10 on, in one go — one document of $0 that says what for what; another kind — the difference", () => {
    const swap: Drawing = less(house(10), "d3"), g = run(world({ settings: { tax: TAX, discount: TEN } }), [edit(swap)]);
    expect([g.amountCents, g.taxCents, g.ready]).toEqual([0, 0, true]);
    const elbows = g.lines.filter((l) => /part=elbow/.test((l.made as { key?: string }).key ?? ""));
    expect(elbows.map((l) => [l.quantity, l.unitPriceCents])).toEqual([["3", -900], ["3", 900]]);
    expect(g.lines[0]!.made).toMatchObject({ out: ["d3"], in: ["d9"] });
    const other = less(house(10, { 9: drain }), "d3"), o = run(world(), [edit(other)]);
    expect(said(o)).toMatchObject({ elbow: [-1, 900] });
  });
  it("#5701: another colour after the signature is no change for the client (the founder 01.01: the colour is only a specification) — alone no document, beside a real change only that one, at the signed price", () => {
    const paint = (d: Drawing, color: string, on: (id: string) => boolean = () => true): Drawing => ({ ...d, runs: d.runs.map((r) => (on(r.id) ? { ...r, attrs: { ...r.attrs, color } } : r)), downspouts: d.downspouts.map((x) => (on(x.id) ? { ...x, color } : x)) }) as Drawing;
    const typed = world({ settings: { tax: TAX }, lines: make(NINE).map((l) => (/part=gutter\|/.test(`${key(l)}|`) ? { ...l, unitPriceCents: 5000 } : l)) });
    for (const on of [undefined, (id: string) => ["r1", "r2", "d1"].includes(id)]) for (const color of ["brown", "black"]) {
      expect(gutterSignedChange(typed, "J", [edit(paint(NINE, color, on))])).toBeNull();
      // taken off as well: what it was without the colour, to the cent, nothing to look at
      const plain = run(typed, D3), g = run(typed, [edit(paint(less(NINE, "d3"), color, on))]);
      expect([g.amountCents, g.taxCents, g.checks, g.left, g.ready, g.drifted]).toEqual([plain.amountCents, plain.taxCents, plain.checks, plain.left, plain.ready, plain.drifted]);
      // changed before this edit, without the client: not the signed drawing's change either
      const later = run(typed, [edit(paint(less(NINE, "d3"), color, on), paint(NINE, color, on))]);
      expect([later.amountCents, later.drifted]).toEqual([plain.amountCents, false]);
      // longer and of another colour: the signed line's price
      const long = (d: Drawing): Drawing => ({ ...d, runs: d.runs.map((r) => (r.id === "r1" ? { ...r, b: [600, 600] } : r)) }) as Drawing;
      const longer = run(typed, [edit(paint(long(NINE), color, on))]);
      expect(longer.lines.filter((l) => l.unit === "ft" && Math.abs(l.unitPriceCents) === 5000).map((l) => Number(l.quantity))).toEqual([10]);
      expect(longer.amountCents).toBe(run(typed, [edit(long(NINE))]).amountCents);
    }
    // the signed drawing is not on this phone: by the signed lines — now and at the next edit
    const gone = { ...typed, moduleData: world({ revisions: false }).moduleData! }, brown = paint(NINE, "brown");
    expect(gutterSignedChange(gone, "J", [edit(brown)])).toBeNull();
    expect(run(gone, [edit(less(brown, "d3"), brown)]).amountCents).toBe(run(gone, D3).amountCents);
  });
  it("#5701: what is drawn since is of the new colour and at the signed price; agreed, in a third colour and taken off — the same back", () => {
    const paint = (d: Drawing, color: string, on: (id: string) => boolean = () => true): Drawing => ({ ...d, runs: d.runs.map((r) => (on(r.id) ? { ...r, attrs: { ...r.attrs, color } } : r)), downspouts: d.downspouts.map((x) => (on(x.id) ? { ...x, color } : x)) }) as Drawing;
    const db = world(), ten = house(10), white = run(db, [edit(ten)]), brown = paint(ten, "brown"), added = run(db, [edit(brown, paint(NINE, "brown"))]);
    expect(white.amountCents).toBe(14800);
    expect([added.amountCents, added.checks, added.ready]).toEqual([white.amountCents, white.checks, white.ready]);
    const after = agree(db, added), black = paint(ten, "black", (id) => id === "d9");
    expect(gutterSignedChange(after, "J", [edit(black, brown)])).toBeNull();
    expect(run(after, [edit(less(black, "d9"), black)]).amountCents).toBe(-14800);
    // an extra in a third colour the client did not take is nobody's price, wherever it stands; a part with no line has none in another colour either
    const extra = make(NINE).map((l) => ({ ...l, id: `x-${l.id}`, optional: true, unitPriceCents: 1, source: { ...l.source!, key: l.source!.key.replace(/color=[^|]*/, "color=gray") } }));
    const own = make(NINE);
    for (const ls of [[...extra, ...own], [...own, ...extra]]) expect(run(world({ lines: ls as never }), [edit(brown, paint(NINE, "brown"))]).amountCents).toBe(14800);
    const noElbow = world({ lines: own.filter((l) => !/part=elbow/.test(key(l))) });
    expect(run(noElbow, [edit(brown, paint(NINE, "brown"))]).amountCents).toBe(run(noElbow, [edit(ten)]).amountCents);
    // the signed one taken off and back in another colour
    const off = agree(db, run(db, D3));
    expect(run(off, [edit(paint(NINE, "brown", (id) => id === "d3"), less(NINE, "d3"))]).amountCents).toBe(14800);
    // signed while the colour was not chosen: the choice is no change
    const open = { ...NINE, runs: NINE.runs.map((r) => ({ ...r, attrs: { ...r.attrs, tbd: "color" } })), downspouts: NINE.downspouts.map((x) => ({ ...x, tbd: "color" })) } as Drawing;
    const was = world({ lines: make(open), signed: { m: open } });
    const sums = ["white", "brown"].map((color) => {
      const chosen = paint(NINE, color), saved = { ...was, moduleData: { gutters: { ...(was.moduleData!.gutters as object), elements: toElements(chosen, "m") } } } as unknown as DB;
      expect(gutterSignedChange(saved, "J", [edit(chosen, open)]), color).toBeNull();
      return run(saved, [edit(less(chosen, "d3"), chosen)]).amountCents;
    });
    expect(sums[0]).toBeLessThan(0);
    expect(sums[1]).toBe(sums[0]);
    // another metal is another part: as before this rule
    const copper = { ...NINE, downspouts: NINE.downspouts.map((x) => (x.id === "d3" ? { ...x, material: "copper", color: undefined, finish: "natural" } : x)) } as Drawing;
    expect(run(db, [edit(copper)]).lines.length).toBeGreaterThan(0);
  });
  it("С17: moved, the quantities are the same — no document", () => {
    const moved: Drawing = { ...NINE, downspouts: NINE.downspouts.map((x) => (x.id === "d3" ? { ...x, atIn: 90 } : x)) };
    expect(gutterSignedChange(world(), "J", [edit(moved)])).toBeNull();
    expect(gutterSignedChange(world(), "J", [edit(NINE)])).toBeNull();
  });
  it("С16: D3 agreed, then D5 — counted from the drawing without D3; two are the same as both at once, to a cent of rounding", () => {
    const db = world({ settings: { tax: TAX, discount: TEN } }), one = run(db), after = agree(db, one), second = run(after, [edit(less(NINE, "d3", "d5"), less(NINE, "d3"))]);
    expect([one.amountCents, second.amountCents]).toEqual([-14685, -14685]);
    expect(second.id).not.toBe(one.id);
    expect([second.drifted, second.checks]).toEqual([false, []]);
    expect(Math.abs(run(db, [edit(less(NINE, "d3", "d5"))]).amountCents + 29370)).toBeLessThanOrEqual(1);
  });
  it("С13: put back later — exactly what came off, the discount with it; then off again — another document", () => {
    const db = world({ settings: { tax: TAX, discount: TEN } }), one = run(db), after = agree(db, one), back = run(after, [edit(NINE, less(NINE, "d3"))]);
    expect(back.amountCents).toBe(14685);
    const again = run(agree(after, back));
    expect(again.amountCents).toBe(-14685);
    expect(new Set([one.id, back.id, again.id]).size).toBe(3);
  });
  it("typed 5 elbows: D3 takes 3, D5 what is left — never more than the client still owes", () => {
    const db = world({ lines: make(NINE).map((l) => (/part=elbow/.test(key(l)) ? { ...l, quantity: "5" } : l)) }), one = run(db);
    expect(said(run(agree(db, one), [edit(less(NINE, "d3", "d5"), less(NINE, "d3"))]))).toMatchObject({ elbow: [-2, 900] });
  });
  it("D10 added for free («за наш счёт»), then taken off — $0 back, not the signed price; D3 — still the signed", () => {
    const db = world(), add = run(db, [edit(house(10))]), free = add.lines.map((l) => ({ ...l, unitPriceCents: 0 }));
    const after = agree(db, { ...add, lines: free, amountCents: 0 });
    expect(run(after, [edit(NINE, house(10))]).amountCents).toBe(0);
    expect(run(after, [edit(less(house(10), "d3"), house(10))]).amountCents).toBe(-14800);
    expect(run(after, [edit(less(NINE, "d3"), house(10))]).amountCents).toBe(-14800);
  });
  it("a minus made by hand before: no more than what is left of the item, and it is said", () => {
    const elbow = make(NINE).find((l) => /part=elbow/.test(key(l)))!;
    const co = (q: string): ChangeOrder => ({ id: "h", jobId: "J", status: "approved", amountCents: -1, taxCents: 0, lines: [{ id: "x", name: elbow.name, quantity: q, unitPriceCents: -900, item: { id: elbow.catalogItemId!, unit: "ea", out: true } }] });
    const g = run(world({ changeOrders: [co("3")] }));
    expect(said(g)).toMatchObject({ elbow: [-3, 900] });
    expect(g.checks.map((c) => c.why)).toEqual(["by_hand"]);
    expect(said(run(world({ changeOrders: [co("26")] })))).toMatchObject({ elbow: [-1, 900] });
  });
  it("review 2: taken off by hand and put back by hand — nothing is written off: D3 takes its 3 elbows, nothing to look at", () => {
    const elbow = make(NINE).find((l) => /part=elbow/.test(key(l)))!;
    const co = (id: string, q: string, out: boolean): ChangeOrder => ({ id, jobId: "J", status: "approved", amountCents: -1, taxCents: 0, lines: [{ id: "x", name: elbow.name, quantity: q, unitPriceCents: out ? -900 : 900, item: { id: elbow.catalogItemId!, unit: "ea", ...(out ? { out: true as const } : {}) } }] });
    const g = run(world({ changeOrders: [co("h1", "26", true), co("h2", "26", false)] }));
    expect([said(g).elbow, g.checks]).toEqual([[-3, 900], []]);
    expect(said(run(world({ changeOrders: [co("h1", "26", true), co("h2", "1", false)] })))).toMatchObject({ elbow: [-2, 900] });
  });
  it("review 3: a copy of a line of another kind — the tax of its own kind, not of the first line's", () => {
    const lines = make(NINE).flatMap((l) => (/part=elbow/.test(key(l)) ? [{ ...l, quantity: "1", group: "labor" as const }, { ...l, id: "copy", quantity: "26" }] : [l]));
    const g = run(world({ lines, settings: { tax: NO_LABOR } })), elbows = g.lines.filter((l) => /part=elbow/.test((l.made as { key: string }).key));
    expect(elbows.map((l) => [l.quantity, l.taxable, (l.made as { line?: string }).line === "copy"])).toEqual([["1", false, false], ["2", true, true]]);
  });
  it("a part the estimate has no line of, added and taken off again — taxed as it was agreed", () => {
    const big = house(10, { 9: { size: "3x4" } }), w = world({ settings: { tax: NO_LABOR }, catalog: CATALOG.map((c) => ({ ...c, priceCents: 1234 })) }), add = run(w, [edit(big)]);
    expect(run(agree(w, add), [edit(NINE, big)]).amountCents).toBe(-add.amountCents);
  });
  it("a draft, sent or declined change is no agreement", () => {
    const db = world(), one = run(db);
    for (const status of ["draft", "sent", "declined"] as const) expect(run(agree(db, one, { status })).amountCents, status).toBe(-14800);
  });
  it("С18: changed after the signature, before the lock — counted from what it was before «Изменить», and it is said", () => {
    const before = less(NINE, "d7"), g = run(world(), [edit(less(before, "d3"), before)]);
    expect([g.amountCents, g.drifted]).toEqual([-14800, true]);
  });
  it("С10: the same edit on two devices is one document; another job, another downspout — another", () => {
    const a = run(world()), b = run(world({ settings: { tax: TAX } }));
    expect(a.id).toBe(b.id);
    expect(a.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5/);
    expect(run(world(), [edit(less(NINE, "d5"))]).id).not.toBe(a.id);
    // his own draft of it opened again
    expect(run(agree(world(), a, { status: "draft" })).id).toBe(a.id);
    expect(run(agree(world(), a, { status: "declined" })).id).not.toBe(a.id);
  });
});

describe("unit:gutterSignedChange5522 — kept for the materials, bought already", () => {
  const db = world({ settings: { tax: TAX, discount: TEN } });
  it("0 by itself; $50.00 of −$146.85; all of it — $0; more — no plus", () => {
    expect(run(db)).toMatchObject({ keptCents: 0, keepMaxCents: 13320 });
    const k = run(db, D3, { keepCents: 5000 });
    expect(k).toMatchObject({ keptCents: 5000, amountCents: -9173 });
    expect(k.lines.at(-1)).toMatchObject({ id: "keep", name: "Kept for materials", unitPriceCents: 5000, taxable: true, made: { role: "keep" } });
    for (const keepCents of [13320, 14685, 1e9]) expect(run(db, D3, { keepCents })).toMatchObject({ keptCents: 13320, amountCents: 0, taxCents: 0 });
    expect(run(db, [edit(house(10))], { keepCents: 5000 })).toMatchObject({ keptCents: 0, amountCents: 16317 });
  });
  /** a chain: each edit agreed, then the next; what the client pays for all of them */
  const chain = (start: DB, ...steps: [DrawingEdit, number?][]) => steps.reduce((x, [e, keepCents = 0]) => { const g = run(x.db, [e], { keepCents }); return { db: agree(x.db, g), sum: x.sum + g.amountCents, tax: x.tax + g.taxCents, last: g }; }, { db: start, sum: 0, tax: 0, last: null as unknown as Got });
  const OFF = less(NINE, "d3"), OFF2 = less(NINE, "d3", "d5");
  it("review 1: D3 off with $50 kept, D3 back — the client pays the estimate, no more: the $50 goes back too, once", () => {
    for (const settings of [{ tax: TAX, discount: TEN }, { tax: NO_LABOR, discount: TEN }, { tax: TAX }, {}, { tax: TAX, discount: { kind: "fixed", cents: 10000 } }] as Partial<CustomSettings>[]) for (const keep of [5000, 1, 1e9]) {
      const x = chain(world({ settings }), [edit(OFF), keep], [edit(NINE, OFF)]);
      expect([x.sum, x.tax], JSON.stringify([settings, keep])).toEqual([0, 0]);
      expect(x.last.lines.filter((l) => l.made?.role === "keep").every((l) => l.unitPriceCents < 0 && /^back0?$/.test(l.id))).toBe(true);
      // …and again from the start: nothing of the first time is left
      expect(chain(x.db, [edit(OFF)], [edit(NINE, OFF)]).sum).toBe(0);
      expect(chain(x.db, [edit(OFF), 700], [edit(NINE, OFF)]).sum).toBe(0);
    }
  });
  it("review 1: two off with $50 kept, one back — a half of it; the other back — the rest", () => {
    const one = chain(db, [edit(OFF2), 5000], [edit(less(NINE, "d5"), OFF2)]);
    expect(one.last.lines.find((l) => l.id === "back")).toMatchObject({ name: "Kept for materials, credited back", unitPriceCents: -2500, taxable: true, made: { role: "keep" } });
    const two = chain(one.db, [edit(NINE, less(NINE, "d5"))]);
    expect(two.last.lines.find((l) => l.id === "back")).toMatchObject({ unitPriceCents: -2500 });
    expect(Math.abs(one.sum + two.sum)).toBeLessThanOrEqual(1);
  });
  it("review 1: kept twice, by two changes; another downspout put on — of what was kept nothing goes back unless its parts do", () => {
    const x = chain(db, [edit(OFF), 5000], [edit(OFF2, OFF), 3000], [edit(NINE, OFF2)]);
    expect(x.last.lines.find((l) => l.id === "back")).toMatchObject({ unitPriceCents: -8000 });
    expect(Math.abs(x.sum)).toBeLessThanOrEqual(1);
    const third = run(chain(db, [edit(OFF), 5000]).db, [edit(OFF2, OFF)]);
    expect(third.lines.some((l) => l.id === "back")).toBe(false);
  });
  it("review 1: a downspout added since, off with $20 kept, on again — as it was, without the estimate's discount", () => {
    const TEN_DS = house(10), x = chain(db, [edit(TEN_DS)], [edit(NINE, TEN_DS), 2000], [edit(TEN_DS)]);
    expect([x.sum, x.last.lines.some((l) => l.made?.role === "discount")]).toEqual([16317, false]);
  });
  it("what is with the supplier of what comes off: all, a part, none", () => {
    const g = run(db), pipe = g.lines.find((l) => l.unit === "ft")!, item = { ...CATALOG[0]!, id: pipe.item!.id, name: "Downspout", unit: "ft" };
    const bought = (need: string, ordered: string) => boughtAlready([{ item, need, ordered }], g.lines).map((x) => [x.name, x.qty, x.unit]);
    expect(bought("90", "90")).toEqual([["Downspout", "10", "ft"]]);
    expect(bought("90", "84")).toEqual([["Downspout", "4", "ft"]]);
    expect(bought("90", "80")).toEqual([]);
    expect(bought("90", "0")).toEqual([]);
  });
  it("costs only for who sees them", () => {
    const lines = make(NINE).map((l) => ({ ...l, unitCostCents: 100 })), d = world({ lines });
    expect(run(d).lines.some((l) => "unitCostCents" in l)).toBe(false);
    expect(run(d, D3, { costs: true }).lines.every((l) => l.unitCostCents === 100)).toBe(true);
  });
  it("nothing is counted: not signed, no estimate, a change whose prices did not come to this phone", () => {
    for (const est of [{ status: "sent" }, { status: "awaiting_countersign" }] as Partial<Estimate>[]) expect(gutterSignedChange(world({ est }), "J", D3)).toBeNull();
    expect(gutterSignedChange({ ...world(), estimates: [] }, "J", D3)).toBeNull();
    expect(gutterSignedChange(agree(world(), run(world()), { priceHidden: true }), "J", D3)).toBeNull();
  });
});

/** the documents the server counts in T827: the very lines of these cases, one JSON a row — a line changed here is red until it is there too */
describe("unit:gutterSignedChange5522 — the server's copy (T827)", () => {
  const sql = readFileSync(new URL("../../../supabase/tests/core_rls.sql", import.meta.url), "utf8");
  const doc = (g: Got) => JSON.stringify(g.lines.map((l: ChangeOrderLine) => ({ id: l.id, name: "x", quantity: l.quantity, unitPriceCents: l.unitPriceCents, taxable: !!l.taxable })));
  const S = (settings: object) => world({ settings });
  it.each([
    ["А", () => run(world())], ["Б2", () => run(S({ tax: NO_LABOR }))], ["В", () => run(S({ tax: TAX, discount: TEN }))], ["В2", () => run(S({ tax: NO_LABOR, discount: TEN }))],
    ["К", () => run(S({ tax: TAX, discount: TEN }), D3, { keepCents: 5000 })], ["К0", () => run(S({ tax: TAX, discount: TEN }), D3, { keepCents: 1e9 })],
    ["КВ", () => { const w = S({ tax: TAX, discount: TEN }); return run(agree(w, run(w, D3, { keepCents: 5000 })), [edit(NINE, less(NINE, "d3"))]); }],
    ["Ц", () => { const w = S({ tax: TAX, discount: TEN }), ten = house(10), one = agree(w, run(w, [edit(ten)])); return run(agree(one, run(one, [edit(less(ten, "d3"), ten)], { keepCents: 5000 })), [edit(NINE, less(ten, "d3"))]); }],
    ["З", () => run(S({ tax: TAX, discount: TEN }), [edit(less(house(10, { 9: drain }), "d3"))])],
  ])("%s", (id, of) => { const g = of(); expect(sql).toContain(`('${id}', ${g.amountCents}, ${g.taxCents}, '${doc(g)}')`); });
});
