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
import { computeGutterParts } from "@octo/estimating-engine";
import { makeSeed } from "../src/data/seed";
import type { DB, Estimate, Role } from "../src/data/types";
import { docPrim, ownSheetSvg, sheetSvg } from "../src/features/docPages";
import { tFor } from "../src/i18n/translate";
import { crewCardPlan, crewPlan } from "../src/modules/gutters/crew/crewPlan";
import { crewSheet, colorText, spans } from "../src/modules/gutters/crew/crewSheet";
import { marksOf, withMark } from "../src/modules/gutters/crew/crewMarks";
import { crewSheetHtml } from "../src/modules/gutters/crew/crewPdf";
import { linesFromParts } from "../src/modules/gutters/estimate";
import { toMeasurement, type Drawing } from "../src/modules/gutters/geometry";
import { gutterPurchaseLines } from "../src/modules/gutters/purchase";
import { matchAttrs } from "../src/modules/gutters/prices";
import { rulesOfVersion } from "../src/modules/gutters/settings";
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
  return d ? withDrawing(out, d, "p1") : out;
}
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

/** an approved estimate of the drawing: the module's own lines; `edit` — what a person changed in them */
function withEstimate(db: DB, d: Drawing, edit: (l: ReturnType<typeof linesFromParts>) => unknown[] = (l) => l): DB {
  const parts = computeGutterParts(toMeasurement(d)).parts;
  let n = 0;
  const lines = linesFromParts(parts, [], (p) => String(p.key), () => `l${n++}`, undefined, "gm-crew", undefined, "16");
  const est = { ...db.estimates[0]!, id: "ec", status: "approved", lines: [], approval: { optionId: "o1", addonIds: [] }, doc: { ...db.estimates[0]!.doc, options: [{ id: "o1", name: "A", lines: edit(lines) }] } } as unknown as Estimate;
  return { ...db, estimates: [...db.estimates, est], jobs: db.jobs.map((j) => (j.id === "jc" ? { ...j, estimateId: "ec" } : j)) };
}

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
    expect(g[0]!.rows.some((r) => /^(both|estimate):(gutter|ds)\./.test(r.id))).toBe(false);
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
    parts.forEach((p, i) => {
      const line = order.find((l) => l.catalogItemId === `it${i}`);
      expect(line, p.key).toBeTruthy();
      const ask = p.key.startsWith("dsstick") ? Number(line!.qty) / 10 : Number(line!.qty);
      expect(Number.parseInt(mine[`purchase:${p.key}`]!), p.key).toBe(Math.ceil(ask));
    });
    expect(parts.map((p) => p.key.split(".")[0])).toEqual(expect.arrayContaining(["coil", "dsstick", "paint"]));
    expect(Object.keys(mine).filter((k) => k.startsWith("purchase:")).sort()).toEqual(parts.map((p) => `purchase:${p.key}`).sort());
  });
  it("the estimate's own quantity: changed by hand — kept, a line taken out or not chosen — not taken along", () => {
    const d = simple(), db = base(d);
    const key = (l: unknown) => (l as { source: { section: string; key: string } }).source;
    const plain = of(withEstimate(db, d));
    const hanger = Object.keys(plain).find((k) => k.startsWith("both:hanger."))!, block = Object.keys(plain).find((k) => k.startsWith("both:bottom.splash_block"))!, ext = Object.keys(plain).find((k) => k.startsWith("both:bottom.extension"))!;
    expect(plain[hanger]).toBe("74 шт");
    const edited = of(withEstimate(db, d, (ls) => ls.flatMap((l) => {
      const k = key(l).key;
      if (/part=hanger/.test(k)) return [{ ...l, quantity: "80" }];
      if (/part=splash_block/.test(k)) return [];
      if (/part=extension/.test(k)) return [{ ...l, optional: true, selected: false }];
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
    expect(see(base())).toMatchObject({ houses: [], take: [] });
  });
});

describe("the plan", () => {
  const words = (p: { items: { t: string; s?: string }[] }) => p.items.filter((i) => i.t === "s" || i.t === "x").map((i) => i.s);
  it("every gutter has its number and its length, on the paper and over the whole phone", () => {
    for (const d of [simple(), complex()]) for (const o of [{ w: 560, maxH: 280, lengths: true }, { w: 390, lengths: true, tall: true }]) {
      const p = crewPlan(d, o)!, w = words(p);
      d.runs.forEach((_, i) => expect(w, `№ ${i + 1}`).toContain(String(i + 1)));
      d.downspouts.forEach((_, i) => expect(w).toContain(`D${i + 1}`));
      expect(p.noRoom, JSON.stringify(o)).toEqual([]);
      expect(w.filter((x) => x?.startsWith("≈")).length).toBe(d.runs.length);
      for (const it of p.items) for (const v of Object.values(it)) if (typeof v === "number") expect(Number.isFinite(v)).toBe(true);
    }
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

it("the ticks: by job, the last twenty jobs", () => {
  let m = withMark([], "a", "x", true);
  m = withMark(m, "b", "y", true);
  expect([...marksOf(m, "a")]).toEqual(["x"]);
  expect([...marksOf(withMark(m, "a", "x", false), "a")]).toEqual([]);
  for (let i = 0; i < 30; i++) m = withMark(m, `j${i}`, "x", true);
  expect(m.length).toBe(20);
});
