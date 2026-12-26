/**
 * #5173 «Лист для бригады» (docs/specs/91): what the sheet says of a plain and a hard house, the things to take = the supplier order's
 * count, nothing about money for any role, the gate code no wider than today, the plan that loses no gutter, one-line texts in RU/EN/ES.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { computeGutterParts, GUTTER_PARTS_VERSION } from "@octo/estimating-engine";
import { makeSeed } from "../src/data/seed";
import type { DB, Estimate, Role } from "../src/data/types";
import { docPrim, ownSheetSvg, sheetSvg } from "../src/features/docPages";
import { tFor } from "../src/i18n/translate";
import { crewCardPlan, crewPlan } from "../src/modules/gutters/crew/crewPlan";
import { crewSheet, colorText, spans } from "../src/modules/gutters/crew/crewSheet";
import { markKey, marksOf, withMark } from "../src/modules/gutters/crew/crewMarks";
import { crewSheetHtml } from "../src/modules/gutters/crew/crewPdf";
import { likeGutters } from "../src/modules/gutters/crew/ownWork";
import gutters from "../src/modules/gutters/module";
import { linesFromParts } from "../src/modules/gutters/estimate";
import { toMeasurement, type Drawing } from "../src/modules/gutters/geometry";
import { gutterPurchaseLines, jobMeasurements } from "../src/modules/gutters/purchase";
import { matchAttrs, matchKey, partName } from "../src/modules/gutters/prices";
import { DEFAULT_PALETTE, rulesOfVersion } from "../src/modules/gutters/settings";
import { anchor, setRuler, shownPlan, waitingPlan } from "../src/modules/gutters/canvas/planSide";
import type { Underlay } from "../src/modules/gutters/canvas/underlay";
import { planBounds } from "../src/modules/gutters/canvas/underlayPlace";
import { shotSheet } from "../src/modules/gutters/canvas/planCorners";
import { complex, simple, withDrawing } from "./gutterCrewSheetFixture";

const t = tFor("ru");
const company = { name: "Demo Co", phone: "", address: "", contacts: [], licenses: [] } as unknown as Parameters<typeof crewSheetHtml>[1];
const NOW = Date.parse("2026-12-25T20:00:00Z");
/** a job of its own with a visit of the tech today; nothing of the seed's lines in it */
function base(d?: Drawing, over: Partial<{ start: string; techId: string }> = {}): DB {
  const db = makeSeed();
  const job = { ...db.jobs[0]!, id: "jc", number: "1042", title: "Gutters", propertyId: "p1", customerId: "c1", estimateId: undefined, status: "scheduled" as const };
  const tech = over.techId ?? db.me;
  const v = { ...db.visits.find((x) => x.jobId)!, id: "vc", jobId: "jc", leadId: undefined, propertyId: undefined, techId: tech, assigneeIds: [tech], start: over.start ?? "2026-12-25T21:00:00Z", closed: false, step: "scheduled" as const };
  const out = {
    ...db,
    jobs: [...db.jobs, job],
    visits: [...db.visits.filter((x) => x.jobId && x.jobId !== "jc" && db.jobs.find((j) => j.id === x.jobId)?.propertyId !== "p1"), v],
    jobLines: (db.jobLines ?? []).filter((l) => l.jobId !== "jc"),
    properties: db.properties.map((p) => (p.id === "p1" ? { ...p, gateCode: "4512", accessNotes: "Калитка слева" } : p)),
    notes: [{ id: "n1", subjectType: "job", subjectId: "jc", body: "Не наступать на клумбу", visibility: "team", pinned: false, authorId: db.me, at: "2026-12-01T10:00:00Z" }],
    moduleData: {},
  } as unknown as DB;
  // the estimate made of the drawing, not signed yet: the sheet follows the drawing
  return d ? withEstimate(withDrawing(out, d, "p1"), d, undefined, { status: "sent" }) : out;
}
type Line = ReturnType<typeof linesFromParts>[number] & { optional?: boolean; selected?: boolean };
type EstOver = { version?: string; status?: string; addonIds?: string[]; mid?: string; d2?: { d: Drawing; mid: string } };
/** an approved estimate of the drawing: the module's own lines; `edit` — what a person changed in them */
function withEstimate(db: DB, d: Drawing, edit: (l: Line[]) => unknown[] = (l) => l, o: EstOver = {}): DB {
  let n = 0;
  const of = (x: Drawing, mid: string) => linesFromParts(computeGutterParts(toMeasurement(x), rulesOfVersion(db.company?.modules?.gutters?.settings, o.version ?? "16")).parts, [], (p) => String(p.key), () => `l${n++}`, undefined, mid, undefined, o.version ?? "16") as Line[];
  const lines = edit([...of(d, o.mid ?? "gm-crew"), ...(o.d2 ? of(o.d2.d, o.d2.mid) : [])]), status = o.status ?? "approved";
  const est = {
    ...db.estimates[0]!, id: "ec", status, lines: [], approval: status === "approved" ? { optionId: "o1", addonIds: o.addonIds ?? [] } : undefined,
    doc: { ...db.estimates[0]!.doc, options: [{ id: "o1", name: "A", lines }] },
  } as unknown as Estimate;
  return { ...db, estimates: [...db.estimates.filter((e) => e.id !== "ec"), est], jobs: db.jobs.map((j) => (j.id === "jc" ? { ...j, estimateId: "ec" } : j)) };
}
const keyOf = (l: unknown) => String((l as Line).source?.key);
/** a person's own line of the estimate */
const own = (name: string, quantity: string, group = "material", unit = "ea") => ({ id: `own-${name}`, group, name, quantity, unit, unitPriceCents: 5000 });
const see = (db: DB, role: Role = "director", tr = t) => crewSheet(db, "jc", { role, mode: "demo", me: db.me }, tr, NOW)!;
const short = (rows: { mark: string; text: string; value: string }[]) => rows.map((r) => `${r.mark.replace(/\u00a0/g, " ")} | ${r.text} | ${r.value}`);

describe("the sheet's words", () => {
  it("a plain house: what comes off, what goes up", () => {
    const h = see(base(simple())).houses[0]!;
    expect(short(h.strip)).toEqual(["№ 1–4 | Старые gutters | ≈140′", "D1–D4 | Старые downspouts | 4 шт"]);
    expect(short(h.put)).toEqual([
      "№ 1–4 | Gutter 5″ K-Style, Aluminum, White | ≈140′",
      "D1, D2 | Downspout 2×3, White, высота ≈10′ → внизу splash block | 2 шт",
      "D3, D4 | Downspout 2×3, White, высота ≈10′ → внизу extension 4′ | 2 шт",
      "Углы | Miter: режем и складываем на месте | 4 шт",
    ]);
    expect(h.legend).toBe("Номер в круге — gutter · D — downspout");
  });
  it("a hard house: a gutter that only comes off, end caps, splash guards, the corners", () => {
    const h = see(base(complex())).houses[0]!;
    expect(short(h.strip)).toEqual(["№ 1–19 | Старые gutters | ≈380′", "№ 20 | Только снять, новый не ставим | ≈18′", "D1–D10 | Старые downspouts | 10 шт"]);
    expect(short(h.put)).toEqual([
      "№ 1–19 | Gutter 5″ K-Style, Aluminum, White | ≈380′",
      "D1–D4 | Downspout 2×3, White, высота ≈10′ → внизу в drain | 4 шт",
      "D5–D10 | Downspout 2×3, White, высота ≈10′ → внизу splash block | 6 шт",
      "E | End cap на открытых концах № 19 | 2 шт",
      "G | Splash guard во внутренних углах | 7 шт",
      "Углы | Miter: режем и складываем на месте | 18 шт",
    ]);
    expect(h.legend).toBe("Номер в круге — gutter · D — downspout · E — end cap · G — splash guard · пунктир — только снять");
  });
  it("a second storey is told apart, a new gutter is not «old», nothing to take off — no such list", () => {
    const d = simple();
    d.runs = d.runs.map((r, i) => ({ ...r, attrs: { ...r.attrs, tearOff: undefined, ...(i > 1 ? { story: 2 } : {}) } })) as Drawing["runs"];
    d.downspouts = d.downspouts.map((x) => ({ ...x, tearOff: undefined }));
    const h = see(base(d)).houses[0]!;
    expect(h.strip).toEqual([]);
    expect(short(h.put)[0]).toMatch(/№ 1, 2 .*, этаж 1 \| ≈70′/);
    expect(h.legend).toContain("двойная линия — этаж 2");
  });
  it("a colour not chosen is said in words (#5333), never as a chosen one", () => {
    const d = simple();
    d.runs = d.runs.map((r) => ({ ...r, attrs: { ...r.attrs, tbd: "color" } })) as Drawing["runs"];
    d.downspouts = d.downspouts.map((x) => ({ ...x, color: undefined }));
    const put = short(see(base(d)).houses[0]!.put);
    expect(put[0]).toBe("№ 1–4 | Gutter 5″ K-Style, Aluminum, цвет не выбран | ≈140′");
    expect(put[1]).toContain("Downspout 2×3, цвет не выбран");
    expect(colorText(t, { color: "TBD" })).toBe("цвет не выбран");
  });
  it("numbers in a row are a span", () => {
    expect(spans([3, 1, 2, 7, 9, 10], "D")).toBe("D1–D3, D7, D9, D10");
  });
});

describe("what to take along", () => {
  const take = (db: DB, role: Role = "director") => see(db, role).take;
  const of = (db: DB) => Object.fromEntries(take(db)[0]!.rows.map((r) => [r.id, r.value]));
  it("a plain house: one group today, the counts of the engine", () => {
    const g = take(base(simple()));
    expect(g.map((x) => [x.key, x.kind, x.title])).toEqual([["own", "own", "Взять с собой"]]);
    const by = g[0]!.rows.map((r) => `${r.title} | ${r.value}`);
    expect(by[0]).toBe("Coil 5″ K-Style, White | 145′");
    expect(by.join("\n")).toMatch(/2×3 Square Downspout × 10′, White \| 5 шт/);
    expect(by.join("\n")).toMatch(/Splash Block.* \| 2 шт/i);
    expect(by.join("\n")).toMatch(/Hanger.* \| 74 шт/);
    // the things bought instead of the foot: no «gutter» and no «downspout» by the foot of the client's price
    expect(g[0]!.rows.some((r) => /^both:.*part=(gutter|downspout)\b/.test(r.id))).toBe(false);
  });
  it("the bought parts are the supplier order's, one for one", () => {
    const d = complex(), db = withEstimate(base(d), d);
    const parts = computeGutterParts(toMeasurement(d), rulesOfVersion(db.company?.modules?.gutters?.settings, "16")).parts.filter((p) => p.use === "purchase" && p.kind === "material");
    // the price list has an item for each: the order then names every one of them
    const catalog = parts.map((p, i) => {
      const head = p.key.split(".")[0]!;
      const { buy: _b, stickIn: _s, ...a } = matchAttrs(p) as Record<string, string>;
      const stock = head === "coil" || head === "dsstick";
      return { id: `it${i}`, kind: "material", name: p.key, unit: stock ? "ft" : p.unit, priceCents: 1, attributes: stock ? { ...a, part: head === "coil" ? "gutter" : "downspout" } : matchAttrs(p) };
    });
    const db2 = { ...db, catalog } as unknown as DB;
    const order = gutterPurchaseLines(db2.jobs.find((j) => j.id === "jc")!, db2, db2.moduleData!.gutters);
    const mine = of(db2);
    const idOf = (p: (typeof parts)[number]) => `buy:${p.key.split(".")[0]}:${matchKey(p)}`;
    parts.forEach((p, i) => {
      const line = order.find((l) => l.catalogItemId === `it${i}`);
      expect(line, p.key).toBeTruthy();
      const ask = p.key.startsWith("dsstick") ? Number(line!.qty) / 10 : Number(line!.qty);
      expect(Number.parseInt(mine[idOf(p)]!), p.key).toBe(Math.ceil(ask));
    });
    expect(parts.map((p) => p.key.split(".")[0])).toEqual(expect.arrayContaining(["coil", "dsstick", "paint"]));
    expect(Object.keys(mine).filter((k) => k.startsWith("buy:")).sort()).toEqual(parts.map(idOf).sort());
  });
  it("the estimate's own quantity: changed by hand — kept, a line taken out or not chosen — not taken along", () => {
    const d = simple(), db = base(d);
    const plain = of(withEstimate(db, d));
    const hanger = Object.keys(plain).find((k) => /^both:.*part=hanger/.test(k))!, block = Object.keys(plain).find((k) => /^both:.*part=splash_block/.test(k))!, ext = Object.keys(plain).find((k) => /^both:.*part=extension/.test(k))!;
    expect(plain[hanger]).toBe("74 шт");
    const edited = of(withEstimate(db, d, (ls) => ls.flatMap((l) => {
      const k = keyOf(l);
      if (/part=hanger/.test(k)) return [{ ...l, quantity: "80" }];
      if (/part=splash_block/.test(k)) return [];
      if (/part=extension/.test(k)) return [{ ...l, optional: true, selected: true }];
      return [l];
    })));
    expect(edited[hanger]).toBe("80 шт");
    expect(edited[block]).toBeUndefined();
    expect(edited[ext]).toBeUndefined();
  });
  it("end caps by their side; a splash guard bent of the coil is not a thing to take", () => {
    const db = base(complex());
    expect(take(db)[0]!.rows.find((r) => /End Cap/.test(r.title))).toMatchObject({ value: "1 / 1" });
    const guard = (x: DB) => take(x)[0]!.rows.filter((r) => /Splash Guard/.test(r.title)).map((r) => r.value);
    const rule = (on: boolean) => ({ ...db, company: { ...db.company, modules: { ...db.company?.modules, gutters: { ...db.company?.modules?.gutters, settings: { rules: { splashCoil: on } } } } } }) as unknown as DB;
    expect(guard(rule(true))).toEqual([]);
    expect(guard(rule(false))).toEqual(["7 шт"]);
  });
  it("a material a person wrote himself is there by his own words", () => {
    const db = base(simple());
    db.jobLines = [...(db.jobLines ?? []), { id: "x1", jobId: "jc", position: 0, name: "Лестница 24′", quantity: "1", unitPriceCents: 0, taxable: false, totalCents: 0, material: true }];
    expect(take(db)[0]!.rows.at(-1)).toMatchObject({ title: "Лестница 24′", value: "1 шт" });
  });
});

describe("who sees what", () => {
  it("no money for any role: not in the data, not on the paper — with an estimate full of prices behind the job", () => {
    const d = complex();
    const db = withEstimate(base(d), d, (ls) => ls.map((l) => ({ ...l, unitPriceCents: 98765, unitCostCents: 54321 })));
    for (const role of ["director", "dispatcher", "tech"] as Role[]) {
      const x = see(db, role);
      expect(JSON.stringify(x), role).not.toMatch(/Cents|price|cost|margin|\$/i);
      for (const lang of ["ru", "en", "es"] as const) {
        const html = crewSheetHtml(see(db, role, tFor(lang)), company, lang);
        expect(html).not.toMatch(/\$|987[.,]65|98765|543[.,]21|54321/);
        expect(html).not.toMatch(/mod\.gutters\./);
      }
    }
  });
  it("a tech's phone has no price list and no prices: his list is the office's own", () => {
    const d = complex(), db = withEstimate(base(d), d);
    const bare = { ...db, catalog: [], estimates: db.estimates.map((e) => (e.id === "ec" ? JSON.parse(JSON.stringify(e, (k, v) => (/Cents$|^catalogItemId$/.test(k) ? undefined : v))) : e)) } as DB;
    expect(see(bare, "tech")).toEqual(see(db, "tech"));
    expect(see(bare, "tech").take).toEqual(see(db, "director").take);
  });
  it("the gate code: the visit's day — the assigned tech sees it, a week ahead — not yet; the paper never has it", () => {
    const today = see(base(simple()), "tech");
    expect(today.head.gate).toBe("4512");
    const html = crewSheetHtml(today, company, "ru");
    expect(html).not.toContain("4512");
    expect(html).toContain("Код — в приложении.");
    const later = see(base(simple(), { start: "2027-01-08T16:00:00Z" }), "tech");
    expect(later.head.gate).toBeUndefined();
    expect(later.head.gateLater).toBe(true);
    expect(JSON.stringify(later)).not.toContain("4512");
  });
  it("not his job — no sheet", () => {
    const db = base(simple(), { techId: "m-nobody" });
    db.jobs = db.jobs.map((j) => (j.id === "jc" ? { ...j, techId: undefined, assigneeIds: [] } : j)) as DB["jobs"];
    expect(crewSheet(db, "jc", { role: "tech", mode: "demo", me: db.me }, t, NOW)).toBeNull();
  });
  it("no drawing — no plan and no invented rows", () => {
    expect(see(base())).toMatchObject({ none: "drawing", houses: [], take: [] });
  });
});

describe("the crew does what is sold (review of #5434)", () => {
  const rows = (db: DB, role: Role = "director") => see(db, role).take[0]!.rows.map((x) => `${x.title} | ${x.value}`);
  const text = (db: DB) => JSON.stringify(see(db).houses.map((h) => [h.strip, h.put]));
  const plan = (db: DB) => JSON.stringify(see(db).houses.map((h) => crewPlan(h.drawing, { w: 560, lengths: true }, h)!.items));
  const isDs = (l: Line) => /part=(downspout|outlet|elbow|splash_block|extension)|work=(tearoff_ds|downspout)/.test(keyOf(l));
  it("the client's choice of add-ons is `approval.addonIds`, whatever the sender ticked", () => {
    const d = simple();
    const some = (ids: (l: Line[]) => string[], selected: boolean) => {
      let picked: string[] = [];
      const make = (ls: Line[]) => { picked = ids(ls); return ls.map((l) => (/part=extension/.test(keyOf(l)) ? { ...l, optional: true, selected } : l)); };
      withEstimate(base(d), d, make);
      return rows(withEstimate(base(d), d, make, { addonIds: picked })).filter((x) => /Extension/i.test(x)).length;
    };
    expect(some((ls) => ls.filter((l) => /part=extension/.test(keyOf(l))).map((l) => l.id), false)).toBe(1);
    expect(some(() => [], true)).toBe(0);
  });
  it("downspouts taken out of the estimate: not put up, not taken off, nothing of them to take, no D on the plan — the numbers of the rest stay", () => {
    const d = simple(), db = withEstimate(base(d), d, (ls) => ls.filter((l) => !isDs(l)));
    expect(see(db).byEstimate).toBeUndefined();
    expect(text(db)).not.toMatch(/ownspout|D1/);
    expect(text(db)).toMatch(/№\u00a01–4/);
    expect(plan(db)).not.toContain('"D1"');
    expect(rows(db).join("\n")).not.toMatch(/Downspout|Strap|Elbow|Outlet|Splash Block|Extension/i);
  });
  it("downspouts as an add-on the client declined — the same as taken out", () => {
    const d = simple(), db = withEstimate(base(d), d, (ls) => ls.map((l) => (isDs(l) ? { ...l, optional: true, selected: true } : l)));
    expect(text(db)).not.toMatch(/ownspout/);
    expect(plan(db)).not.toContain('"D1"');
  });
  it("tear-off not sold — nothing to take off; the new gutters stay", () => {
    const d = simple(), db = withEstimate(base(d), d, (ls) => ls.filter((l) => !/work=(tearoff|haul)/.test(keyOf(l))));
    expect(see(db).houses[0]!.strip).toEqual([]);
    expect(see(db).houses[0]!.put.length).toBeGreaterThan(2);
    expect(see(db).byEstimate).toBeUndefined();
  });
  it("gutter guards sold by the foot are taken along; declined — neither put up nor taken", () => {
    const d = simple();
    d.runs = d.runs.map((x) => ({ ...x, attrs: { ...x.attrs, guardsIn: 480, guardType: "mesh" } })) as Drawing["runs"];
    const isG = (l: Line) => /guard/.test(keyOf(l));
    const sold = withEstimate(base(d), d), not = withEstimate(base(d), d, (ls) => ls.map((l) => (isG(l) ? { ...l, optional: true } : l)));
    expect(rows(sold).join("\n")).toMatch(/guard/i);
    expect(text(sold)).toMatch(/guard/i);
    expect(rows(not).join("\n")).not.toMatch(/guard/i);
    expect(text(not)).not.toMatch(/guard/i);
  });
  it("the drawing changed after the signature (White → Bronze): the estimate's own lines, nothing lost, one banner", () => {
    const d = simple(), now = simple();
    now.runs = now.runs.map((x) => ({ ...x, attrs: { ...x.attrs, color: "bronze" } })) as Drawing["runs"];
    now.downspouts = now.downspouts.map((x) => ({ ...x, color: "bronze" }));
    const signed = withEstimate(withDrawing(base(d), now, "p1"), d);
    const s = see(signed);
    expect(s.byEstimate!.length).toBeGreaterThan(3);
    expect(s.houses[0]).toMatchObject({ strip: [], put: [] });
    // every material line of the estimate is there
    const est = signed.estimates.find((e) => e.id === "ec")!.doc!.options[0]!.lines.filter((l) => l.group === "material" && Number(l.quantity) > 0);
    for (const l of est) expect(s.take[0]!.rows.map((x) => x.title), l.name).toContain(l.name);
    expect(JSON.stringify(s.take)).not.toMatch(/Bronze|бронз/i);
    expect(JSON.stringify(s)).not.toMatch(/Cents|\$/);
  });
  it("half of the gutter sold (140′ → 70′), work written by hand — by the estimate", () => {
    const d = simple(), half = withEstimate(base(d), d, (ls) => ls.map((l) => (/part=gutter/.test(keyOf(l)) ? { ...l, quantity: "70" } : l)));
    expect(see(half).byEstimate!.find((x) => x.value === "70′")).toBeTruthy();
    const hand = withEstimate(base(d), d, (ls) => [...ls, own("Gutter repair at the back", "12", "labor", "ft")]);
    expect(see(hand).byEstimate!.find((x) => x.mark === "Gutter repair at the back")).toMatchObject({ value: "12′" });
    // a small thing's quantity changed — only its row
    expect(see(withEstimate(base(d), d, (ls) => ls.map((l) => (/part=hanger/.test(keyOf(l)) ? { ...l, quantity: "80" } : l)))).byEstimate).toBeUndefined();
  });
  it("a signed estimate as it was made: by the drawing, the lines of an older key too; a line gone from the drawing stays", () => {
    const d = simple(), old = (l: Line) => ({ ...l, source: { ...(l.source as object), key: keyOf(l).split("|").filter((x) => !/^(color|story)=/.test(x)).join("|") } });
    expect(see(withEstimate(base(d), d)).byEstimate).toBeUndefined();
    const s = see(withEstimate(base(d), d, (ls) => ls.map(old)));
    expect(s.byEstimate).toBeUndefined();
    expect(s.houses[0]!.put.length).toBeGreaterThan(2);
    const gone = withEstimate(base(d), d, (ls) => [...ls, { ...ls.find((l) => /part=hanger/.test(keyOf(l)))!, id: "lg", name: "Corner bracket", quantity: "3", source: { module: "gutters", measurementId: "gm-crew", key: "ea|part=bracket", gone: true } }]);
    expect(rows(gone)).toContain("Corner bracket | 3 шт");
  });
  it("a person's own line of the same name is added, not lost; one of an option not chosen says nothing", () => {
    const d = simple();
    let name = "";
    const db = withEstimate(base(d), d, (ls) => { const h = ls.find((l) => /part=hanger/.test(keyOf(l)))!; name = h.name; return [...ls, own(h.name, "6"), { ...own("Leaf net", "2"), optional: true }]; });
    db.jobLines = [...(db.jobLines ?? []), { id: "x1", jobId: "jc", position: 0, name: "Leaf net", quantity: "5", unitPriceCents: 0, taxable: false, totalCents: 0, material: true }];
    expect(name).toBeTruthy();
    expect(rows(db).find((x) => /Hanger/.test(x))).toMatch(/80 шт/);
    expect(rows(db)).toContain("Leaf net | 5 шт");
  });
  it("the feet add up to what is written on the plan; a gutter drawn twice is counted once", () => {
    const d = simple();
    // 4 × 10.4′: 41.6 → 42, the crew adds 10 + 10 + 10 + 10
    d.runs = d.runs.map((x, i) => ({ ...x, a: [i * 400, 0], b: [i * 400 + 125, 0] })) as Drawing["runs"];
    d.downspouts = [];
    expect(short(see(base(d)).houses[0]!.put)[0]).toMatch(/≈40′$/);
    const two = simple();
    two.runs = [...two.runs, { ...two.runs[0]!, id: "copy" }];
    expect(short(see(base(two)).houses[0]!.put)[0]).toMatch(/№ 1–4 .*≈140′$/);
  });
  it("no estimate, or one of another drawing or none — no sheet, no button (a tap repair on the same address)", () => {
    const db = base(simple());
    const place = (x: DB) => placeOf(x).map((a) => a.id);
    expect(place(db)).toEqual(["crew"]);
    for (const estimateId of [undefined, "e5"]) {
      const tap = { ...db, jobs: db.jobs.map((j) => (j.id === "jc" ? { ...j, estimateId } : j)) } as DB;
      expect(see(tap)).toMatchObject({ none: "drawing", houses: [], take: [] });
      expect(place(tap)).toEqual(["measure"]);
    }
    const hidden = { ...db, estimates: db.estimates.filter((e) => e.id !== "ec") } as DB;
    expect(see(hidden, "tech")).toMatchObject({ none: "estimate", houses: [], take: [] });
  });
  it("a visit whose drawing was made on the lead: the same sheet", () => {
    const db = base(simple());
    const g = db.moduleData!.gutters as { measurements: { propertyId: unknown; leadId: unknown }[] };
    g.measurements = g.measurements.map((m) => ({ ...m, propertyId: null, leadId: "l1" }));
    expect(see(db).houses).toHaveLength(1);
    expect(placeOf(db, "visit").map((a) => a.id)).toEqual(["crew"]);
  });
  it("not signed — said so; signed — not", () => {
    const d = simple();
    expect(see(base(d)).unsigned).toBe(true);
    expect(see(withEstimate(base(d), d)).unsigned).toBe(false);
    expect(crewSheetHtml(see(base(d)), company, "ru")).toContain("Смета ещё не подписана");
  });
  it("change orders: the approved ones only, no money, on the paper too", () => {
    const d = simple(), db = withEstimate(base(d), d);
    const co = (id: string, status: string, name: string) => ({ id, jobId: "jc", seq: 1, number: id, status, amountCents: 77700, taxCents: 0, lines: [{ id: "a", name, quantity: "2", unitPriceCents: 38850 }, { id: "b", name: "Not taken", quantity: "1", unitPriceCents: 100, isOptional: true, selected: false }] });
    db.changeOrders = [co("CO-7", "approved", "Extra downspout"), co("CO-8", "sent", "Not agreed")] as unknown as DB["changeOrders"];
    const s = see(db, "tech");
    expect(short(s.changes)).toEqual(["Extra downspout | CO-7 | Кол-во: 2"]);
    expect(JSON.stringify(s)).not.toMatch(/777|388|Cents/);
    const html = crewSheetHtml(s, company, "ru");
    expect(html).toContain("Изменения заказа");
    expect(html).not.toMatch(/Not agreed|Not taken|\$/);
  });
  it("an open colour is «not chosen» in every coloured row, never White; rows of one thing are one", () => {
    const d = simple();
    d.runs = d.runs.map((x) => ({ ...x, attrs: { ...x.attrs, tbd: "color" } })) as Drawing["runs"];
    d.downspouts = d.downspouts.map((x) => ({ ...x, tbd: "color" })) as Drawing["downspouts"];
    const s = see(base(d));
    const said = (x: typeof s) => JSON.stringify([x.houses.map((h) => [h.strip, h.put]), x.take], (k, v) => (k === "id" ? undefined : v));
    expect(said(s)).not.toMatch(/White|Белый|TBD/i);
    // signed with the colour still open: the same, and the two do not «differ»
    const signed = see(withEstimate(base(d), d, undefined, { version: GUTTER_PARTS_VERSION }));
    expect(signed.byEstimate).toBeUndefined();
    const list = (x: typeof s) => x.take[0]!.rows.map((q) => `${q.title}|${q.note ?? ""}|${q.value}`);
    expect(list(signed)).toEqual(list(s));
    expect(said(signed)).toBe(said(s));
    const titles = s.take[0]!.rows.map((x) => `${x.title}|${x.note ?? ""}`);
    expect(titles.filter((x) => /цвет не выбран/.test(x)).length).toBeGreaterThan(3);
    expect(new Set(titles).size).toBe(titles.length);
  });
  it("a colour chosen after the signature (#5333) is the sold one, as in the supplier's order; still not chosen — by the estimate's words, no two things in one row", () => {
    const open = (tbd: string) => { const d = simple(); d.runs = d.runs.map((x) => ({ ...x, attrs: { ...x.attrs, tbd } })) as Drawing["runs"]; d.downspouts = d.downspouts.map((x) => ({ ...x, tbd })) as Drawing["downspouts"]; return d; };
    const bronze = simple();
    bronze.runs = bronze.runs.map((x) => ({ ...x, attrs: { ...x.attrs, color: "bronze" } })) as Drawing["runs"];
    bronze.downspouts = bronze.downspouts.map((x) => ({ ...x, color: "bronze" }));
    const s = see(withEstimate(withDrawing(base(open("color")), bronze, "p1"), open("color")));
    expect(s.byEstimate).toBeUndefined();
    expect(short(s.houses[0]!.put)[0]).toBe("№ 1–4 | Gutter 5″ K-Style, Aluminum, Bronze | ≈140′");
    expect(s.take[0]!.rows[0]).toMatchObject({ title: "Coil 5″ K-Style, Bronze", value: "145′" });
    // the size chosen after: its fittings are not in the estimate yet — the banner, every line with its own words
    const size = see(withEstimate(withDrawing(base(open("size")), simple(), "p1"), open("size")));
    expect(size.byEstimate!.every((x) => !!x.mark)).toBe(true);
    expect(size.take[0]!.rows.map((x) => x.value)).toEqual(expect.arrayContaining(["140′", "40′"]));
  });
  it("two houses: each with its name and its own numbers, one list to take", () => {
    const a = simple(), b = simple();
    let db = base(a);
    const one = db.moduleData!.gutters as { measurements: object[]; elements: object[] };
    const two = withDrawing(db, b, "p1", "gm-2").moduleData!.gutters as typeof one;
    db = { ...db, moduleData: { gutters: { measurements: [...one.measurements, { ...two.measurements[0], label: "Гараж" }], elements: [...one.elements, ...two.elements] } } };
    const s = see(withEstimate(db, a, undefined, { d2: { d: b, mid: "gm-2" } }));
    expect(s.houses.map((h) => h.label).sort()).toEqual(["Гараж", "Дом 1"]);
    for (const h of s.houses) expect(short(h.put)[0]).toMatch(/^№ 1–4 .*≈140′$/);
    expect(s.take[0]!.rows.find((x) => /^Coil/.test(x.title))!.value).toBe("290′");
  });
  it("one piece is «1 pc», not «1 pcs»", () => {
    const db = base(complex());
    db.jobLines = [...(db.jobLines ?? []), { id: "x1", jobId: "jc", position: 0, name: "Ladder", quantity: "1", unitPriceCents: 0, taxable: false, totalCents: 0, material: true }];
    expect(see(db, "director", tFor("en")).take[0]!.rows.find((x) => x.title === "Ladder")!.value).toBe("1 pc");
  });
  it("tech and office: one list on every signed estimate", () => {
    const d = complex(), db = withEstimate(base(d), d, (ls) => ls.map((l) => (isDs(l) ? { ...l, optional: true, selected: true } : l)));
    expect(see(db, "tech").take).toEqual(see(db, "director").take);
    expect(see(db, "tech").houses).toEqual(see(db, "director").houses);
  });
});

describe("a banner rather than a wrong number (second review of #5434)", () => {
  const qty = (re: RegExp, quantity: string) => (ls: Line[]) => ls.map((l) => (re.test(keyOf(l)) ? { ...l, quantity } : l));
  const drop = (re: RegExp) => (ls: Line[]) => ls.filter((l) => !re.test(keyOf(l)));
  /** «Дублировать», then the first one is deleted: the copy keeps no mark of the module */
  const unmark = (re: RegExp, keep = false) => (ls: Line[]) => ls.flatMap((l) => { if (!re.test(keyOf(l))) return [l]; const { source: _x, ...copy } = l; return [...(keep ? [l] : []), { ...copy, id: `${l.id}-copy` }]; });
  const by = (edit: (l: Line[]) => unknown[], d = simple(), now = d) => see(withEstimate(now === d ? base(d) : withDrawing(base(d), now, "p1"), d, edit));
  it("1: a work's quantity is held against the drawing — tear-off of a half, of the downspouts, any other work", () => {
    expect(by((l) => l).byEstimate).toBeUndefined();
    for (const [re, q] of [[/work=tearoff(\||$)/, "70"], [/work=tearoff_ds/, "20"], [/work=install/, "70"], [/work=downspout/, "2"], [/work=corner_cut/, "2"]] as const) expect(by(qty(re, q)).byEstimate, String(re)).toBeDefined();
    expect(by(qty(/work=tearoff(\||$)/, "70")).byEstimate!.find((x) => /tearoff/.test(x.mark) && x.value === "70′")).toBeTruthy();
  });
  it("1: tear-off marked on more gutters after the signature — never the new number", () => {
    const was = simple(), now = simple();
    was.runs = was.runs.map((x, i) => (i < 2 ? x : { ...x, attrs: { ...x.attrs, tearOff: undefined } })) as Drawing["runs"];
    const s = by((l) => l, was, now);
    expect(s.byEstimate).toBeDefined();
    expect(s.houses[0]!.strip).toEqual([]);
  });
  it("1: a work sold with nothing on the drawing to do it on, a declined work of a sold thing", () => {
    expect(by(drop(/work=tearoff/)).byEstimate!.some((x) => /haul/.test(x.mark))).toBe(true);
    expect(by((ls) => ls.map((l) => (/work=install/.test(keyOf(l)) ? { ...l, optional: true } : l))).byEstimate).toBeDefined();
    expect(by(drop(/part=gutter\b/)).byEstimate).toBeDefined();
  });
  it("2: the gutter's line lost the module's mark (a copy, the first one deleted) — by the estimate, never «no new one goes up»", () => {
    for (const re of [/part=gutter\b/, /part=downspout/, /part=end_cap/, /part=splash_block/, /work=tearoff/]) {
      const d = complex(), s = by(unmark(re), d);
      expect(s.byEstimate, String(re)).toBeDefined();
      expect(JSON.stringify(s) + crewSheetHtml(s, company, "ru")).not.toContain("новый не ставим");
      const est = withEstimate(base(d), d, unmark(re)).estimates.find((e) => e.id === "ec")!.doc!.options[0]!.lines.filter((l) => !l.source);
      for (const l of est) expect([...s.byEstimate!.map((x) => x.mark), ...s.take[0]!.rows.map((x) => x.title)], l.name).toContain(l.name);
    }
    // every work of the gutter with no mark
    const all = by(unmark(/part=gutter\b|work=install/));
    expect(all.byEstimate!.map((x) => x.value)).toContain("140′");
    // a copy beside the first one is a second amount of the same thing
    expect(by(unmark(/part=gutter\b/, true)).byEstimate).toBeDefined();
    expect(by(unmark(/part=splash_block/, true)).byEstimate).toBeDefined();
  });
  it("2: a gutter line really taken out, nothing of a person's own there — the old one only comes off", () => {
    const s = by(drop(/part=(gutter|end_cap|splash_guard|downspout|outlet|elbow|splash_block|extension)\b|work=(install|corner_cut|downspout)/));
    expect(s.byEstimate).toBeUndefined();
    expect(JSON.stringify(s.houses[0]!.strip)).toContain("новый не ставим");
    // … and with a line of his own it may be that very gutter: nothing is said for him
    const GONE = [/part=(gutter|end_cap|splash_guard|downspout|outlet|elbow|splash_block|extension)\b|work=(install|corner_cut|downspout)/, /work=(tearoff|tearoff_ds|haul)/, /part=end_cap/, /part=downspout\b|work=(downspout|tearoff_ds)/];
    for (const name of ["5″ K-Style Aluminum White, 140 ft", "6 inch white, front and back", "New seamless, from the list", "From the list", "City permit", "Ladder 24′"])
      for (const re of GONE) for (const [group, unit] of [["material", "ft"], ["labor", "ea"]] as const) for (const role of ["office", "tech"]) {
        const x = by((ls) => { const e = [...drop(re)(real(ls)), own(name, "1", group, unit)]; return role === "tech" ? asTech()(e) : e; }, re.source.includes("cap") ? complex() : simple()), what = `${name} ${re} ${group} ${unit} ${role}`;
        expect(x.byEstimate, what).toBeDefined();
        expect(JSON.stringify(x) + crewSheetHtml(x, company, "ru"), what).not.toMatch(/новый не ставим|не трогаем/);
        expect([...x.byEstimate!.map((r) => r.mark), ...(x.take[0]?.rows ?? []).map((r) => r.title)], what).toContain(name);
      }
  });
  /** the lines as a technician's phone gets them: `source` by the server's white list (app.estimate_doc_no_prices), no price, no catalog item */
  const KEYS = ["module", "key", "measurementId", "revisionId", "at", "engineVersion", "variant", "section", "qty", "unit", "gone", "keepName", "name"];
  const asTech = (keys = KEYS) => (ls: unknown[]) => (ls as Line[]).map((l) => ({
    ...Object.fromEntries(Object.entries(l).filter(([k]) => ["id", "name", "description", "group", "quantity", "unit", "optional", "selected", "clientVisible", "sectionId"].includes(k))),
    unitPriceCents: 0, ...(l.source ? { source: Object.fromEntries(Object.entries(l.source).filter(([k]) => keys.includes(k))) } : {}),
  }));
  /** the names as the module really gives them, not the parts' keys */
  const real = (ls: Line[]) => {
    const parts = [simple(), complex()].flatMap((d) => computeGutterParts(toMeasurement(d), rulesOfVersion(undefined, "16")).parts);
    return ls.map((l) => { const x = parts.find((q) => matchKey(q) === keyOf(l)), name = x ? partName(tFor("en"), x) : l.name; return { ...l, name, source: { ...(l.source as object), name } } as Line; });
  };
  const rename = (re: RegExp, name: string) => (ls: Line[]) => ls.map((l) => (re.test(keyOf(l)) ? { ...l, name } : l));
  /** every word of the sheet and of its paper, without the ids */
  const allText = (x: ReturnType<typeof see>) => JSON.stringify(x, (k, v) => (["id", "drawing", "nos", "head"].includes(k) ? undefined : v)) + crewSheetHtml(x, company, "ru").replace(/<style>[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>/g, "");
  const GUTTER = /part=gutter\b/, OF_GUTTER = /part=(gutter|downspout|elbow|outlet|extension|end_cap|splash_guard|hanger|screw|ds_strap|splash_block)\b/;
  it("a line by another name — a rename or «Заменить», nobody can tell: the estimate's words everywhere, no colour, metal or size of ours; the office and a technician, with the module's name and without", () => {
    const colours = [...DEFAULT_PALETTE.map((x) => tFor("en")(`mod.gutters.attr.c.${x}` as Parameters<typeof t>[0]).replace(/^mod\.gutters.*\./, "")), "Satin", "Wicker", "Royal Brown", "Dark Bronze", "Charcoal", "Moonlit Fjord"].filter((x) => !/white/i.test(x));
    const names = [...colours.map((c) => `Gutter ${c}`), "6″ Half Round Copper", "Box gutter 7", "Жёлоб полукруглый медный", "Front of the house"];
    expect(names.length).toBeGreaterThan(20);
    for (const keys of [undefined, KEYS, KEYS.filter((k) => k !== "name")]) for (const name of names) {
      // the gutter and everything of its colour go by the new name; what stays by the module's says no colour of the old one
      const s = by((ls) => { const x = real(ls).map((l) => (OF_GUTTER.test(keyOf(l)) ? { ...l, name: GUTTER.test(keyOf(l)) ? name : `Item ${l.id}` } : l)); return keys ? asTech(keys)(x) : x; });
      const what = `${name}, ${keys ? (keys.includes("name") ? "tech" : "tech, no name") : "office"}`;
      expect(s.byEstimate, what).toBeUndefined();
      expect(short(s.houses[0]!.put)[0], what).toBe(`№ 1–4 | ${name} | ≈140′`);
      expect(s.take[0]!.rows.find((x) => x.title === name), what).toMatchObject({ value: "140′" });
      expect(allText(s), what).not.toMatch(/White|Белый|K-Style|5″|2×3|Aluminum|Coil/);
      expect(crewSheetHtml(s, company, "ru"), what).toContain(name);
    }
    // the gutter alone: its own row and its own thing to take; the paint and the screws of a colour that is still sold keep it
    const one = by((ls) => real(ls).map((l) => (GUTTER.test(keyOf(l)) ? { ...l, name: "Gutter Satin" } : l)));
    expect(JSON.stringify(one.houses[0]!.put.filter((x) => /^gutter/.test(x.id)))).not.toMatch(/White|5″|K-Style/);
    expect(one.take[0]!.rows.some((x) => /^Coil/.test(x.title))).toBe(false);
    // the office and a technician read the same
    const satin = (ls: Line[]) => real(ls).map((l) => (GUTTER.test(keyOf(l)) ? { ...l, name: "Gutter Satin" } : l));
    expect(by((ls) => asTech()(satin(ls)))).toEqual(by(satin));
  });
  it("another name of a work: in its row; with no row of its own — in «Также по смете»; another unit or no name — the banner", () => {
    const s = by((ls) => real(ls).map((l) => (/work=tearoff(\||$)/.test(keyOf(l)) ? { ...l, name: "Take the old ones down" } : /work=install/.test(keyOf(l)) ? { ...l, name: "Hang by hand" } : l)));
    expect(s.byEstimate).toBeUndefined();
    expect(short(s.houses[0]!.strip)[0]).toBe("№ 1–4 | Take the old ones down | ≈140′");
    expect(short(s.also)).toEqual(["Hang by hand |  | 140′"]);
    for (const x of [{ unit: "ea" }, { name: "" }]) expect(by((ls) => real(ls).map((l) => (GUTTER.test(keyOf(l)) ? { ...l, ...x } : l))).byEstimate, JSON.stringify(x)).toBeDefined();
    expect(allText(s)).not.toContain("по смете: «");
  });
  it("an honest estimate has no banner: a plain and a hard house, a permit, one price for all, a renamed line — for the office and for a technician", () => {
    const permit = (ls: Line[]) => [...ls, own("City permit", "1", "service"), own("Dumpster 10 yd", "1", "service"), own("Ladder 24′", "1")];
    const allIn = drop(/work=(install|corner_cut|downspout|haul)/);
    const honest: [string, (ls: Line[]) => unknown[]][] = [
      ["as it was made", (l) => l], ["a permit, a dumpster, a ladder", permit], ["one price for all", allIn], ["one price and a permit", (l) => permit(allIn(l))],
      ["renamed gutter", rename(/part=gutter\b/, "White gutters, front and back 140 ft")], ["renamed in Russian", rename(/part=gutter\b/, "Жёлоб белый 5″ по всему дому")], ["renamed install", rename(/work=install/, "Hang new gutters")],
      ["renamed tear-off", rename(/work=tearoff(\||$)/, "Remove old gutters")], ["renamed downspout", rename(/part=downspout/, "Downspout 2x3 white, 2nd story")],
    ];
    for (const d of [simple(), complex()]) for (const [what, edit] of honest) for (const role of ["office", "tech"]) {
      const s = by((ls) => { const x = edit(real(ls)); return role === "tech" ? asTech()(x) : x; }, d);
      expect(s.byEstimate, `${what}, ${role}`).toBeUndefined();
      expect(s.houses[0]!.put.length, what).toBeGreaterThan(2);
    }
    const s = by((ls) => permit(real(ls)));
    expect(short(s.also)).toEqual(["City permit |  | 1 шт", "Dumpster 10 yd |  | 1 шт"]);
    expect(s.take[0]!.rows.map((x) => x.title)).toContain("Ladder 24′");
    const html = crewSheetHtml(s, company, "ru");
    expect(html).toContain("Также по смете");
    expect(html).not.toMatch(/\$|5000/);
    // a renamed line: the estimate's words, not the sheet's
    expect(short(by((ls) => rename(/part=gutter\b/, "White gutters, front")(real(ls))).houses[0]!.put)[0]).toBe("№ 1–4 | White gutters, front | ≈140′");
  });
  it("not sold and a line of his own that may be it — the banner stays; a work declined by the client is not «one price for all»", () => {
    const noOff = drop(/work=(tearoff|tearoff_ds|haul)/);
    for (const name of ["Remove old gutters", "Снять старое", "Demo", "Haul away", "Extra gutters at the garage, lifetime warranty", "Quitar lo viejo"]) for (const group of ["labor", "service", "material"]) expect(by((ls) => [...noOff(real(ls)), own(name, "1", group)]).byEstimate, `${name} ${group}`).toBeDefined();
    expect(by((ls) => [...real(ls), own("Install gutters at the garage", "1", "labor")]).byEstimate).toBeDefined();
    expect(by((ls) => real(ls).map((l) => (/work=install/.test(keyOf(l)) ? { ...l, optional: true } : l))).byEstimate).toBeDefined();
  });
  it("a person's own line: one word about the gutters is enough, whatever else it says", () => {
    expect(["City permit", "Dumpster", "Ladder", "Разрешение города", "Контейнер", "Permit fee", "40 feet lift", "Contenedor", "Skylight installation"].filter((x) => likeGutters(x))).toEqual([]);
    expect(["Extra gutters, lifetime warranty", "Gutter permit", "Tear off", "New downspout", "Leaf guard", "Монтаж желобов", "Водосток, гарантия", "Вывоз", "Bajante nuevo", "Quitar canalón"].filter((x) => !likeGutters(x))).toEqual([]);
  });
  it("a length read off a photo (#3557) is never ±1′: said which gutters, the feet to take are «≈», the paper too", () => {
    const d = simple(), tape = by((ls) => real(ls));
    expect(tape.byPhoto).toBeUndefined();
    expect(crewSheetHtml(tape, company, "ru")).toContain("Длины примерные, ±1′");
    expect(tape.take[0]!.rows.find((x) => /^Coil/.test(x.title))!.value).toBe("145′");
    d.runs = d.runs.map((x, i) => (i < 2 ? { ...x, byPhoto: true as const } : x)) as Drawing["runs"];
    for (const role of ["office", "tech"]) {
      const s = by((ls) => (role === "tech" ? asTech()(real(ls)) : real(ls)), d), html = crewSheetHtml(s, company, "ru");
      expect(s.byEstimate).toBeUndefined();
      expect(s.byPhoto).toBe("№\u00a01, 2");
      expect(s.take[0]!.rows.find((x) => /^Coil/.test(x.title))!.value).toBe("≈\u00a0145′");
      // a count is no length
      expect(s.take[0]!.rows.filter((x) => /шт/.test(x.value) && x.value.includes("≈"))).toEqual([]);
      expect(html).toContain("Длины сняты по фото, приблизительно");
      expect(html).not.toContain("±1′");
    }
  });
  it("the ruler of the photo corrected after the signature: the drawing is another one — by the estimate", () => {
    const wait = waitingPlan("0b6f1c2e-5d1a-4f6e-9b1a-2c3d4e5f6a7b", shotSheet(1)!), [p, q] = planBounds(shownPlan(wait));
    const u = setRuler(wait, 720, { a: [p![0], p![1]], b: [p![0] + (q![0] - p![0]) / 10, p![1]] })!.underlay, d = anchor(simple(), { runs: [], downspouts: [] } as unknown as Drawing, u);
    const put = (underlay: Underlay) => { const db = withEstimate(withDrawing(base(d), d, "p1"), d, (ls) => real(ls)), g = db.moduleData!.gutters as { measurements: object[] }; return { ...db, moduleData: { ...db.moduleData, gutters: { ...g, measurements: g.measurements.map((m) => ({ ...m, underlay })) } } } as DB; };
    expect(see(put(u)).byEstimate).toBeUndefined();
    const s = see(put(setRuler(u, 900)!.underlay));
    expect(s.byEstimate!.map((x) => x.value)).toContain("140′");
    expect(s.byPhoto).toBe("№\u00a01–4");
  });
  it("2: told by the estimate, the plan is only the place: all of it, nothing on it «not touched»", () => {
    const s = by(unmark(/part=gutter\b|work=install/));
    expect(s.houses[0]!.idle.size).toBe(0);
    expect(s.houses[0]!.drawing.runs.every((x) => x.attrs.install !== false)).toBe(true);
    expect(s.houses[0]!.legend).not.toMatch(/не трогаем|только снять/);
  });
  it("3: a change order without its prices (a technician's): add or take out — the office says; the quantity with no unit is not «pcs»", () => {
    const d = simple(), db = withEstimate(base(d), d);
    const co = (hidden: boolean) => [{ id: "co", jobId: "jc", seq: 7, number: "CO-7", status: "approved", amountCents: 0, taxCents: 0, ...(hidden ? { priceHidden: true, amountHidden: true } : {}), lines: [{ id: "a", name: "Gutter guard", quantity: "20", unitPriceCents: hidden ? 0 : -900 }, { id: "b", name: "Extra downspout", quantity: "2", unit: "ea", unitPriceCents: hidden ? 0 : 900 }] }] as unknown as DB["changeOrders"];
    const tech = see({ ...db, changeOrders: co(true) }, "tech"), office = see({ ...db, changeOrders: co(false) });
    expect(short(tech.changes)).toEqual(["Gutter guard | CO-7 | Кол-во: 20", "Extra downspout | CO-7 | 2 шт"]);
    expect(tech.changesAsk).toBe(true);
    expect(crewSheetHtml(tech, company, "ru")).toContain("Добавить или убрать — уточните в офисе");
    expect(short(office.changes)).toEqual(["Gutter guard | CO-7 · убрать | Кол-во: 20", "Extra downspout | CO-7 | 2 шт"]);
    expect(office.changesAsk).toBeUndefined();
    expect(crewSheetHtml(office, company, "ru")).not.toContain("уточните в офисе");
  });
  it("5: two houses, the drawing of one is not on this phone — by the estimate, its lines too; not signed yet — the same", () => {
    const d = simple();
    for (const status of ["approved", "sent"]) {
      const s = see(withEstimate(base(d), d, undefined, { status, d2: { d: complex(), mid: "gm-lost" } }), "tech");
      expect(s.houses).toHaveLength(1);
      expect(s.byEstimate!.map((x) => x.value), status).toEqual(expect.arrayContaining(["140′", "380′"]));
      expect(s.unsigned).toBe(status === "sent");
    }
  });
  it("6: end caps and splash guards: one number in «put up» and in «bring»", () => {
    const s = by(qty(/part=end_cap/, "3"), complex());
    expect(s.byEstimate).toBeUndefined();
    expect(s.houses[0]!.put.find((x) => x.id === "cap")!.value).toBe("3 шт");
    expect(s.take[0]!.rows.find((x) => /End Cap/.test(x.title))!.value).toBe("3 шт");
    expect(by(drop(/part=end_cap/), complex()).houses[0]!.put.some((x) => x.id === "cap")).toBe(false);
  });
  it("6: the supplier's order reads the option as the sheet does: a job of three options signed for the second", () => {
    const d = simple(), db = withEstimate(base(d), d), est = db.estimates.find((e) => e.id === "ec")!;
    const o = est.doc!.options[0]!, two = { ...est, approval: undefined, doc: { ...est.doc!, options: [o, { ...o, id: "o2" }] } };
    expect(jobMeasurements({ estimates: [est] }, { estimateId: "ec" })).toEqual(["gm-crew"]);
    expect(jobMeasurements({ estimates: [two] } as Pick<DB, "estimates">, { estimateId: "ec" })).toEqual([]);
  });

  /**
   * The main guard: whatever a person does to a signed estimate, the sheet either says exactly what is sold or shows the banner with the
   * estimate's lines. The check below reads the sheet's rows and the estimate's lines only — nothing of the module's own reasoning.
   */
  it("any edit of a signed estimate: the sheet tells what is sold, or the banner stands", () => {
    let seed = 5173;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)]!;
    type Any = Line & { was?: string };
    const guarded = () => { const d = simple(); d.runs = d.runs.map((x) => ({ ...x, attrs: { ...x.attrs, guardsIn: 480, guardType: "mesh" } })) as Drawing["runs"]; return d; };
    const two = () => { const d = simple(); d.runs = d.runs.map((x, i) => (i > 1 ? { ...x, attrs: { ...x.attrs, color: "bronze", tearOff: undefined } } : x)) as Drawing["runs"]; return d; };
    const houses = [simple(), complex(), guarded(), two()].map((d) => ({ d, db: base(d) }));
    const group = [/part=(downspout|outlet|elbow|splash_block|extension|ds_|strap)|work=(tearoff_ds|downspout)/, /work=(tearoff|tearoff_ds|haul)/, /guard/, /part=(gutter|end_cap|splash_guard)\b|work=(install|corner_cut)/, /color=bronze/];
    const edits: ((ls: Any[]) => Any[])[] = [
      (ls) => { const l = pick(ls); const q = pick([0.5, 1.5, 2])!; return ls.map((x) => (x === l ? { ...x, quantity: String(Math.max(1, Math.round(Number(x.quantity) * q))) } : x)); },
      (ls) => { const l = pick(ls); return ls.filter((x) => x !== l); },
      (ls) => { const l = pick(ls), { source: _x, ...c } = l; return ls.flatMap((x) => (x === l ? [x, { ...c, id: `${l.id}c` } as Any] : [x])); },
      (ls) => { const l = pick(ls), { source: _x, ...c } = l; return ls.map((x) => (x === l ? ({ ...c, id: `${l.id}d` } as Any) : x)); },
      (ls) => [...ls, own(`Own ${Math.floor(rnd() * 1e6)}`, String(1 + Math.floor(rnd() * 9)), pick(["material", "material", "labor", "service"]), pick(["ea", "ft"])) as unknown as Any],
      (ls) => { const l = pick(ls); return ls.map((x) => (x === l ? { ...x, optional: true } : x)); },
      (ls) => { const re = pick(group); return ls.filter((x) => !re.test(keyOf(x))); },
      (ls) => { const l = pick(ls); return ls.map((x) => (x === l ? { ...x, name: `Another ${l.id}` } : x)); },
      // only other words for the same thing; a permit; one price for all
      (ls) => { const l = pick(ls); return ls.map((x) => (x === l ? { ...x, name: `${x.name} (front)` } : x)); },
      (ls) => [...ls, own(`Permit ${"abcdefgh"[Math.floor(rnd() * 8)]}${Math.floor(rnd() * 1e6)}`, "1", pick(["labor", "service"])) as unknown as Any],
      (ls) => ls.filter((x) => !/work=(install|corner_cut|downspout|haul|guard_install)/.test(keyOf(x))),
      // the gutters taken out and sold by a line of his own, called anything
      (ls) => [...ls.filter((x) => !/part=(gutter|end_cap|splash_guard|downspout|outlet|elbow|splash_block|extension)\b|work=(install|corner_cut|downspout)/.test(keyOf(x))), own(`${pick(["5″ K-Style Aluminum White, 140 ft", "6 inch white, front and back", "From the list", "City permit", "Всё по списку"])} ${Math.floor(rnd() * 1e6)}`, "1", pick(["material", "labor", "service"]), pick(["ea", "ft"])) as unknown as Any],
    ];
    /** what the drawing itself only takes off, all of it sold */
    const onlyOff = new Map(houses.map((h) => [h, short(see(withEstimate(h.db, h.d), "tech").houses[0]!.strip).filter((x) => x.includes("новый не ставим"))]));
    const num = (v: string) => v.split("/").reduce((n, x) => n + (Number.parseFloat(x.replace(/[^\d.]/g, "")) || 0), 0);
    let plain = 0, banner = 0;
    for (let i = 0; i < 400; i++) {
      const h = pick(houses), n = 1 + Math.floor(rnd() * 3);
      let lines: Any[] = [];
      const db = withEstimate(h.db, h.d, (ls) => { lines = ls as Any[]; for (let k = 0; k < n && lines.length > 1; k++) lines = pick(edits)(lines); return lines; });
      const s = see(db, "tech"), what = `${i}: ${JSON.stringify(lines.map((l) => [l.name, l.quantity, l.optional ?? false, !!l.source]))}`;
      const sold = lines.filter((l) => !l.optional), rowsOf = s.take[0]?.rows ?? [];
      if (s.byEstimate) {
        banner++;
        for (const o of s.houses) expect([o.strip, o.put], what).toEqual([[], []]);
        expect(JSON.stringify(s), what).not.toContain("новый не ставим");
        for (const l of sold) {
          const at = l.group !== "material" || l.unit === "ft" ? s.byEstimate.filter((x) => x.mark === l.name).map((x) => num(x.value)) : rowsOf.filter((x) => x.title === l.name).map((x) => num(x.value));
          const all = sold.filter((x) => x.name === l.name).reduce((a, x) => a + Number(x.quantity), 0);
          expect(at.reduce((a, x) => a + x, 0), `${l.name} ${what}`).toBeCloseTo(all, 1);
        }
        continue;
      }
      plain++;
      const { strip, put } = s.houses[0]!;
      // «no new one goes up», «not touched»: never by our guess beside a line of a person's own
      if (sold.some((l) => !l.source)) {
        expect(short(strip).filter((x) => x.includes("новый не ставим")).every((x) => onlyOff.get(h)!.includes(x)), what).toBe(true);
        expect(s.houses[0]!.idle.size, what).toBe(0);
        const paper = crewSheetHtml(s, company, "ru");
        if (!onlyOff.get(h)!.length) expect(paper, what).not.toContain("новый не ставим");
        expect(paper, what).not.toContain("не трогаем");
      }
      const told = (rs: typeof put, re: RegExp, word?: RegExp) => rs.filter((x) => re.test(x.id) && (!word || word.test(x.text))).reduce((a, x) => a + num(x.value), 0);
      const says = (re: RegExp) => sold.filter((l) => re.test(keyOf(l))).reduce((a, l) => a + Number(l.quantity), 0);
      const same = (a: number, b: number, tol: number, w: string) => expect(Math.abs(a - b), `${w}: the sheet ${a}, the estimate ${b} — ${what}`).toBeLessThanOrEqual(tol);
      const feet = h.d.runs.length / 2 + 1;
      same(told(put, /^gutter-/), says(/part=gutter\b/), feet, "gutter");
      // a work with no line at all is in the price of its part
      const listed = (re: RegExp) => lines.some((l) => re.test(keyOf(l)));
      if (listed(/work=install\b/)) same(told(put, /^gutter-/), says(/work=install\b/), feet, "install");
      same(told(put, /^gutter-/, /, Bronze/), sold.filter((l) => /part=gutter\b/.test(keyOf(l)) && /color=bronze/.test(keyOf(l)) && l.name === l.source!.name).reduce((a, l) => a + Number(l.quantity), 0), feet, "bronze gutter");
      same(told(strip, /^off-(\d|only)/), says(/work=tearoff(\||$)/), feet, "tear-off");
      same(told(strip, /^off-ds/) * 10, says(/work=tearoff_ds/), 1, "tear-off of downspouts");
      same(told(put, /^guard-/), says(/part=guard_run/), feet, "guards");
      if (listed(/work=downspout\b/)) same(told(put, /^ds-/), says(/work=downspout\b/), 0, "downspouts");
      same(told(put, /^ds-/) * 10, says(/part=downspout\b/), 1, "downspouts by the foot");
      // the foot's word is the sheet's or its line's own name
      const foot = (part: string, w: string) => { const names = sold.filter((l) => keyOf(l).includes(`part=${part}`) && l.source && l.name !== l.source.name).map((l) => l.name); return new RegExp([w, ...names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))].join("|")); };
      same(told(put, /^ds-/, foot("splash_block", "splash block")), says(/part=splash_block/), 0, "splash blocks");
      same(told(put, /^ds-/, foot("extension", "extension")), sold.some((l) => /part=extension/.test(keyOf(l))) ? told(put, /^ds-/, foot("extension", "extension")) || -1 : 0, 0, "extensions");
      same(told(put, /^cap$/), says(/part=end_cap/), 0, "end caps");
      same(told(put, /^splash$/), says(/part=splash_guard/), 0, "splash guards");
      if (listed(/work=corner_cut/)) same(told(put, /^miter-/), says(/work=corner_cut/), 0, "corners");
      if (listed(/work=haul/)) expect(strip.length > 0, `haul ${what}`).toBe(says(/work=haul/) > 0);
      // every work of his own is said by his words, and is no work on the gutters; a renamed line's words stand on the sheet
      for (const l of sold.filter((x) => !x.source && x.group !== "material")) {
        expect(s.also.filter((x) => x.mark === l.name).reduce((n, x) => n + num(x.value), 0), `${l.name} ${what}`).toBe(sold.filter((x) => x.name === l.name).reduce((n, x) => n + Number(x.quantity), 0));
        expect(l.name, what).not.toMatch(/gutter|downspout|guard|tear|haul/i);
      }
      // a line by another name: nothing of its thing is said in the sheet's words
      for (const l of sold.filter((x) => x.source && x.name !== x.source.name && Number(x.quantity) > 0)) {
        const k = keyOf(l), rs = /part=gutter\b/.test(k) ? put.filter((x) => /^gutter-/.test(x.id) && !lines.some((y) => y !== l && /part=gutter\b/.test(keyOf(y)) && y.name === y.source!.name)) : /part=downspout\b/.test(k) ? put.filter((x) => /^ds-/.test(x.id)) : [];
        expect(JSON.stringify(rs), `${l.name} ${what}`).not.toMatch(/White|Bronze|5″|2×3|K-Style|Aluminum/);
        if (/part=(gutter|downspout)\b/.test(k)) expect(rowsOf.some((x) => (/part=gutter\b/.test(k) ? /^Coil/ : /× 10′/).test(x.title) && (x.title.includes(/color=bronze/.test(k) ? "Bronze" : "White"))), `${l.name} ${what}`).toBe(false);
      }
      for (const l of sold.filter((x) => x.source && x.name !== x.source.name && Number(x.quantity) > 0)) expect(JSON.stringify([strip, put, s.also, rowsOf]), `${l.name} ${what}`).toContain(l.name);
      // the list to take: the client's pieces in the estimate's quantity, a person's own by his words
      for (const l of sold.filter((x) => x.group === "material" && x.unit !== "ft")) {
        const row = rowsOf.find((x) => x.title === l.name) ?? rowsOf.find((x) => x.id === `both:${keyOf(l)}`) ?? rowsOf.find((x) => sold.some((y) => y.source && y.name === l.name && x.id === `both:${keyOf(y)}`));
        const mates = sold.filter((x) => x.name === l.name).reduce((a, x) => a + Number(x.quantity), 0);
        // what only hangs a thing nobody bought goes with it (the straps of a declined downspout); a guard bent of the coil is in the coil
        const small = sold.some((x) => x.name === l.name && x.source) && !/part=(gutter|downspout|guard_run|end_cap|splash_block|extension)\b/.test(sold.filter((x) => x.name === l.name).map(keyOf).join()) && !(told(put, /^ds-/) && told(put, /^gutter-/));
        // (his own copy of it stays, by its own quantity)
        if (small && row && num(row.value) === Math.ceil(sold.filter((x) => x.name === l.name && !x.source).reduce((a, x) => a + Number(x.quantity), 0))) continue;
        if (row || !(small || /part=splash_guard/.test(keyOf(l)))) expect(row && num(row.value), `${l.name} ${what}`).toBe(Math.ceil(mates));
      }
      for (const l of lines.filter((x) => x.optional || false)) if (!sold.some((x) => x.name === l.name)) expect(rowsOf.some((x) => x.title === l.name), `${l.name} is not sold ${what}`).toBe(false);
    }
    // both happen, or the guard guards nothing
    expect(plain).toBeGreaterThan(60);
    expect(banner).toBeGreaterThan(60);
  });
});

/** what the module puts on the job and on its visit */
const placeOf = (db: DB, at: "job" | "visit" = "job") => {
  const j = db.jobs.find((x) => x.id === "jc")!, est = db.estimates.find((e) => e.id === j.estimateId);
  return gutters.places![at]!({ role: "director", jobId: "jc", propertyId: j.propertyId, ...(j.estimateId ? { estimateId: j.estimateId } : {}), ...(est ? { estimate: est } : {}), ...(at === "visit" ? { visitId: "vc" } : {}) }, db.moduleData!.gutters);
};

describe("the plan", () => {
  const words = (p: { items: { t: string; s?: string }[] }) => p.items.filter((i) => i.t === "s" || i.t === "x").map((i) => i.s);
  it("every gutter has its number and its length, on the paper and over the whole phone", () => {
    for (const d of [simple(), complex()]) for (const o of [{ w: 560, maxH: 260, lengths: true, most: 1.15 }, { w: 300, lengths: true, tall: true, most: 1.3 }]) {
      const p = crewPlan(d, o)!, w = words(p);
      d.runs.forEach((_, i) => expect(w, `№ ${i + 1}`).toContain(String(i + 1)));
      d.downspouts.forEach((_, i) => expect(w).toContain(`D${i + 1}`));
      expect(p.noRoom, JSON.stringify(o)).toEqual([]);
      expect(w.filter((x) => x?.startsWith("≈")).length).toBe(d.runs.length);
      for (const it of p.items) for (const v of Object.values(it)) if (typeof v === "number") expect(Number.isFinite(v)).toBe(true);
    }
  });
  it("every sign is as big as the others («G» too); two open ends at one point are two letters apart", () => {
    const p = crewPlan(complex(), { w: 560, lengths: true })!;
    expect(p.items.filter((i) => i.t === "s" && i.s === "G").every((i) => i.t === "s" && i.fs >= 11)).toBe(true);
    const d = simple();
    d.runs = [{ ...d.runs[0]!, id: "x", a: [0, 0], b: [240, 0] }, { ...d.runs[0]!, id: "y", a: [260, 0], b: [500, 0] }] as Drawing["runs"];
    d.downspouts = [];
    const e = crewPlan(d, { w: 318, lengths: true })!.items.filter((i) => i.t === "s" && i.s === "E") as { x: number; y: number }[];
    expect(e).toHaveLength(4);
    e.forEach((a, i) => e.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(8)));
  });
  it("in the card: a plain house with its lengths, a wide one turned, the numbers only", () => {
    expect(crewCardPlan(simple(), 318, 280)).toMatchObject({ lengths: true, plan: { turned: false } });
    const c = crewCardPlan(complex(), 318, 280)!;
    expect(c).toMatchObject({ lengths: false, plan: { turned: true } });
    expect(words(c.plan).some((x) => x?.startsWith("≈"))).toBe(false);
    // a tablet and a desktop: as the house stands, with its lengths
    expect(crewCardPlan(complex(), 560, 280, false)).toMatchObject({ lengths: true, plan: { turned: false, noRoom: [] } });
  });
  it("a gutter too crowded for its length is not lost: its number stands on it, the length is said in words", () => {
    const d = simple();
    // forty short gutters side by side
    d.runs = Array.from({ length: 40 }, (_, i) => ({ ...d.runs[0]!, id: `s${i}`, a: [i * 6, 0], b: [i * 6, 24] })) as Drawing["runs"];
    d.downspouts = [];
    const p = crewPlan(d, { w: 318, lengths: true })!;
    expect(new Set(words(p).filter((w) => /^\d+$/.test(w ?? ""))).size).toBe(40);
    expect(words(p).filter((w) => w?.startsWith("≈")).length + p.noRoom.length).toBe(40);
  });
  it("the crew's shapes are the company's own: a client's page never draws them", () => {
    const p = crewPlan(simple(), { w: 318, lengths: true })!;
    const own = p.items.filter((i) => i.t === "b" || i.t === "s");
    expect(own.length).toBeGreaterThan(0);
    expect(own.every((i) => docPrim(i) === null)).toBe(true);
    expect(sheetSvg(p)).not.toContain("D1");
    expect(ownSheetSvg(p)).toContain(">D1<");
    expect(ownSheetSvg({ w: 1, h: 1, items: [{ t: "s", x: 0, y: 0, fs: 1, s: "<b>" }] })).toContain("&lt;b&gt;");
  });
});

it("a tick stands on the thing and its quantity: more is asked — it is not loaded yet", () => {
  const was = { id: "both:x", value: "74 шт" };
  const m = withMark([], "a", markKey(was), true);
  expect(marksOf(m, "a").has(markKey(was))).toBe(true);
  expect(marksOf(m, "a").has(markKey({ ...was, value: "80 шт" }))).toBe(false);
});

it("the ticks: by job, the last twenty jobs", () => {
  let m = withMark([], "a", "x", true);
  m = withMark(m, "b", "y", true);
  expect([...marksOf(m, "a")]).toEqual(["x"]);
  expect([...marksOf(withMark(m, "a", "x", false), "a")]).toEqual([]);
  for (let i = 0; i < 30; i++) m = withMark(m, `j${i}`, "x", true);
  expect(m.length).toBe(20);
});
