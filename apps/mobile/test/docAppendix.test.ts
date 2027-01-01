/**
 * unit:docAppendix — #4338 / #4319 PR-7 (founder 13.12: «полный список материалов должен быть в смете, в эстимейте, в инвойсе»): the «Materials»
 * appendix — what goes on the house, in the CLIENT's language, no prices, no order-only parts; the core prints a module's pages without
 * knowing the module; the invoice's switch is on by default, the estimate's off (#4495, founder #4496 «А»: one list); off means no appendix.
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
import type { DB, Estimate, Invoice } from "../src/data/types";
import { companyForPortal } from "../src/cloud/portal";
import { invoiceHtml } from "../src/features/docPdf";
import { pagesHtml } from "../src/features/docPages";
import { registerModule } from "../src/modules/registry";
import { toElements, DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { appendixDropped, appendixPage, gutterDocPages } from "../src/modules/gutters/docAppendix";
import { withPageId } from "../src/modules/gutters/estimateLink";
import { sampleJob } from "../src/modules/gutters/prices";
import { linesFromParts } from "../src/modules/gutters/estimate";
import { GUTTER_PARTS_VERSION } from "@octo/estimating-engine";
import { toMeasurement } from "../src/modules/gutters/geometry";
import { partName } from "../src/modules/gutters/prices";
import { toRulesOverride } from "../src/modules/gutters/settings";
import { estimatePages } from "../src/modules/gutters/view/clientPage";
import { tFor } from "../src/i18n/translate";

const parts = computeGutterParts(sampleJob({})).parts;
const cells = (p: NonNullable<ReturnType<typeof appendixPage>>) => (p.rows ?? []).flat().join(" | ");

describe("unit:docAppendix — the page", () => {
  it("what goes on the house: groups as one-word rows, rows «name · details · qty»; no prices", () => {
    const p = appendixPage("gutters:materials:m1", tFor("en"), parts)!;
    expect(p.title).toBe("Materials");
    expect(p.head).toEqual(["Item", "Details", "Qty"]);
    expect(p.rows!.some((r) => r.length === 1)).toBe(true);
    expect(p.rows!.filter((r) => r.length === 3).every((r) => r[0] && r[2])).toBe(true);
    expect(cells(p)).not.toContain("$");
  });
  it("the parts bought only for the supplier's order are not printed (coil, rivets, screws, paint)", () => {
    const purchase = parts.filter((p) => p.use === "purchase");
    expect(purchase.length).toBeGreaterThan(0);
    const all = appendixPage("x", tFor("en"), parts)!;
    const asked = appendixPage("x", tFor("en"), purchase);
    expect(asked, "only order-only parts → no page at all").toBeUndefined();
    expect(cells(all)).not.toMatch(/order only/i);
  });
  it("the work is not a material: no «install» rows in the appendix", () => {
    expect(parts.some((p) => p.kind === "labor")).toBe(true);
    expect(cells(appendixPage("x", tFor("en"), parts)!)).not.toMatch(/install/i);
  });
  it("the client's language: Russian and Spanish words", () => {
    expect(appendixPage("x", tFor("ru"), parts)!.title).toBe("Материалы");
    expect(appendixPage("x", tFor("es"), parts)!.head).toEqual(["Artículo", "Detalles", "Cant."]);
  });
});

describe("unit:docAppendix — the core prints a module's pages", () => {
  it("pagesHtml: a row of one word is a heading that spans the table", () => {
    const h = pagesHtml([{ id: "a", title: "Materials", w: 1, h: 1, items: [], head: ["Item", "Qty"], rows: [["Gutters"], ["Coil", "2"]] }]);
    expect(h).toContain(`<tr class="grp"><td colspan="2">Gutters</td></tr>`);
    expect(h).toContain("<td>Coil</td><td>2</td>");
  });
  it("invoiceHtml asks every module for its pages and prints them at the end — the core knows no trade", () => {
    registerModule({
      key: "testmod", titleKey: "mod.gutters.title", hintKey: "mod.gutters.hint", trialDays: 7, priceCentsMonthly: 0,
      docPages: (x) => [{ id: "t:1", title: `Appendix of ${x.job.id} in ${x.lang}`, w: 1, h: 1, items: [], head: ["A"], rows: [["B"]] }],
    });
    const db = makeSeed();
    const job = db.jobs.find((j) => j.customerId)!;
    const inv: Invoice = { id: "i", customerId: job.customerId!, jobId: job.id, kind: "final", number: "INV-1", totalCents: 1000, paidCents: 0, dueDate: "2026-12-30" };
    db.invoices = [inv];
    const h = invoiceHtml(db, inv, companyForPortal(db, "Acme"), { lang: "es" });
    expect(h).toContain(`Appendix of ${job.id} in es`);
    const en = invoiceHtml(db, inv, companyForPortal(db, "Acme"), { lang: "en" });
    expect(en.indexOf("Appendix of")).toBeGreaterThan(en.indexOf("Balance due"));
  });
  it("#4852: the invoice's appendix in the v7 sheet has the sheet's table look — heading, filled header row, rules, numbers right", () => {
    const db = makeSeed();
    const job = db.jobs.find((j) => j.customerId)!;
    const inv: Invoice = { id: "i", customerId: job.customerId!, jobId: job.id, kind: "final", number: "INV-1", totalCents: 1000, paidCents: 0, dueDate: "2026-12-30" };
    db.invoices = [inv];
    const css = invoiceHtml(db, inv, companyForPortal(db, "Acme"), { lang: "en" }).match(/<style>([\s\S]*?)<\/style>/)![1]!;
    expect(css).toMatch(/\.attach h2 \{[^}]*font-size: 12pt/);
    expect(css).toMatch(/\.attach th \{[^}]*background: #F2F3F5/);
    expect(css).toMatch(/\.attach td \{[^}]*border-bottom: 0\.75pt solid/);
    expect(css).toMatch(/\.attach \.grp td \{[^}]*font-weight: 600/);
    expect(css).toMatch(/\.attach \.r \{[^}]*text-align: right/);
  });
});

describe("unit:docAppendix — the invoice's pages and the switches", () => {
  const world = (settings?: unknown) => {
    const db = makeSeed();
    const job = db.jobs.find((j) => j.customerId)!;
    job.estimateId = "e1";
    db.estimates = [{ id: "e1", customerId: job.customerId!, propertyId: job.propertyId, title: "E", totalCents: 0, status: "approved",
      doc: { options: [{ id: "o1", name: "O", lines: [{ id: "l1", name: "Gutter", group: "material", quantity: "1", unit: "ft", unitPriceCents: 100, source: { module: "gutters", measurementId: "m1" } }] }] } } as unknown as Estimate];
    db.company = { ...db.company!, modules: { gutters: { enabled: true, unlimited: true, settings: (settings ?? {}) as Record<string, unknown>, rowVersion: 0 } } };
    const run = { id: "r1", a: [0, 0], b: [408, 0], lengthIn: 408, attrs: DEFAULT_RUN_ATTRS };
    const data = { elements: toElements({ runs: [run], downspouts: [] } as never, "m1") };
    return { db: db as DB, job, data };
  };
  it("on by default: one page for the job's measurement, in the client's language", () => {
    const { db, job, data } = world();
    const pages = gutterDocPages({ job, lang: "es" }, db, data);
    expect(pages).toHaveLength(1);
    expect(pages[0]!.title).toBe("Materiales");
    expect(cells(pages[0]!)).not.toContain("$");
  });
  it("a deposit invoice has no appendix; the length format of the company's settings is the estimate's too", () => {
    const { db, job, data } = world();
    expect(gutterDocPages({ job, lang: "en", invoiceKind: "deposit" }, db, data)).toEqual([]);
    expect(gutterDocPages({ job, lang: "en", invoiceKind: "final" }, db, data)).toHaveLength(1);
    const dec = world({ v: 1, lenFormat: "m" });
    const ft = gutterDocPages({ job: dec.job, lang: "en" }, dec.db, dec.data)[0]!.rows!.flat().join("|");
    const ftin = gutterDocPages({ job, lang: "en" }, db, data)[0]!.rows!.flat().join("|");
    expect(ft).not.toBe(ftin);
  });
  it("#5149: an invoice of an estimate signed on the older norms lists what was signed (2 tubes); a new estimate — by the new ones (1)", () => {
    // five separate gutters: 10 end caps, 10 sealant points — 8 a tube before version 15, 20 since
    const sealant = (engineVersion?: string, settings?: unknown) => {
      const w = world(settings);
      const src = w.db.estimates[0]!.doc!.options[0]!.lines[0]!.source as unknown as Record<string, unknown>;
      if (engineVersion) src.engineVersion = engineVersion;
      const runs = [0, 1, 2, 3, 4].map((i) => ({ id: `r${i}`, a: [0, i * 600], b: [408, i * 600], lengthIn: 408, attrs: DEFAULT_RUN_ATTRS }));
      const page = gutterDocPages({ job: w.job, lang: "en" }, w.db, { elements: toElements({ runs, downspouts: [] } as never, "m1") })[0]!;
      return page.rows!.find((r) => /sealant/i.test(r[0]!))?.[2];
    };
    const tubes = (n: number) => expect.stringMatching(new RegExp(`^${n}(\\D|$)`));
    expect(sealant("14")).toEqual(tubes(2));
    expect(sealant(undefined)).toEqual(tubes(2)); // lines older than the mark
    expect(sealant("15")).toEqual(tubes(1));
    // the company's own saved number wins for both
    expect(sealant("14", { v: 1, use: { pointsPerTube: 10 } })).toEqual(tubes(1));
    expect(sealant("15", { v: 1, use: { pointsPerTube: 5 } })).toEqual(tubes(2));
  });
  it("#5149 (К1): an invoice of an estimate signed before 10 ft a storey lists the downspouts that were signed — feet, sticks, joints; a new one — 40′", () => {
    // four plain one-storey downspouts bent on site: 80 ft in the estimates of version 14 and 15 (and of no version), 40 since 16
    const list = (engineVersion?: string, settings?: unknown) => {
      const w = world(settings);
      if (engineVersion) (w.db.estimates[0]!.doc!.options[0]!.lines[0]!.source as unknown as Record<string, unknown>).engineVersion = engineVersion;
      const run = { id: "r1", a: [0, 0], b: [1200, 0], lengthIn: 1200, attrs: DEFAULT_RUN_ATTRS };
      const downspouts = [1, 2, 3, 4].map((i) => ({ id: `d${i}`, runId: "r1", atIn: i * 200, shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", color: "white", bottom: { kind: "extension", lengthIn: 48 } }));
      const rows = gutterDocPages({ job: w.job, lang: "en" }, w.db, { elements: toElements({ runs: [run], downspouts } as never, "m1") })[0]!.rows!;
      return rows.filter((r) => /downspout|rivet|strap|screw|extension/i.test(r[0]!) && r[2]).map((r) => `${r[0]}: ${r[2]}`);
    };
    // the lines as the invoice had them before 10 ft a storey (frozen from main 8a748a4ec)
    const signed = (feet: number, zip: number) => [`2×3 Plain Square Downspout: ${feet}′`, "2×3 Downspout Extension: 4 ea", "2×3 Downspout Band: 8 ea", "5″ Hidden Hanger with Screw: 51 ea", `#8 × 1/2″ Zip Screw: ${zip} ea`, "#10 × 1 1/2″ Hanger Screw: 16 ea"];
    expect(list("14")).toEqual(signed(80, 100));
    expect(list(undefined)).toEqual(signed(80, 100));
    expect(list("15")).toEqual(signed(80, 88));
    expect(list("16")).toEqual(signed(40, 88));
    // rivets by the joint: the joints are the signed ones too (3 a downspout, 2 since)
    const byJoint = { v: 1, use: { dsJoin: "rivet" } };
    expect([list("15", byJoint), list("16", byJoint)].map((x) => x.find((y) => /rivet/i.test(y))?.match(/(\d+) ea$/)?.[1])).toEqual(["32", "24"]);
  });
  it("#3557: a gutter read off a photo — «≈» at its feet and one line in the client's language; the other gutter and a measured job — exact", () => {
    const run = (id: string, y: number, x: object = {}, attrs: object = {}) => ({ id, a: [0, y], b: [408, y], lengthIn: 408, attrs: { ...DEFAULT_RUN_ATTRS, ...attrs }, ...x });
    const page = (lang: "en" | "es", runs: object[]) => { const w = world(); return gutterDocPages({ job: w.job, lang }, w.db, { elements: toElements({ runs, downspouts: [] } as never, "m1") })[0]!; };
    const feet = (p: ReturnType<typeof page>) => p.rows!.filter((r) => /34/.test(r[2] ?? "")).map((r) => r[2]);
    const near = page("en", [run("a", 0, { byPhoto: true }), run("b", 600, {}, { color: "brown" })]);
    expect(near.note).toBe("Lengths measured from a photo, approximate");
    expect(feet(near).map((x) => x!.startsWith("≈")).sort()).toEqual([false, true]);
    expect(page("es", [run("a", 0, { byPhoto: true })]).note).toMatch(/aproximados/);
    const sure = page("en", [run("a", 0)]);
    expect([sure.note, feet(sure).some((x) => x!.includes("≈"))]).toEqual([undefined, false]);
  });
  it("«in the invoice» off — no appendix; a company without the module — none", () => {
    const off = world({ v: 1, use: { appendixInvoice: false } });
    expect(gutterDocPages({ job: off.job, lang: "en" }, off.db, off.data)).toEqual([]);
    const w = world();
    w.db.company = { ...w.db.company!, modules: {} };
    expect(gutterDocPages({ job: w.job, lang: "en" }, w.db, w.data)).toEqual([]);
  });
});

describe("unit:docAppendix — the estimate's document", () => {
  it("the page is put in the estimate's document by its id (replaced, not doubled), and taken out", () => {
    const page = appendixPage("x", tFor("en"), parts)!;
    const doc = { options: [], pages: [{ id: "gutters:m1", title: "Drawing", w: 1, h: 1, items: [] }] } as never;
    const one = withPageId(doc, "gutters:materials:m1", page) as { pages: { id: string }[] };
    expect(one.pages.map((p) => p.id)).toEqual(["gutters:m1", "gutters:materials:m1"]);
    const again = withPageId(one as never, "gutters:materials:m1", page) as { pages: { id: string }[] };
    expect(again.pages).toHaveLength(2);
    const gone = withPageId(one as never, "gutters:materials:m1", undefined) as { pages: { id: string }[] };
    expect(gone.pages.map((p) => p.id)).toEqual(["gutters:m1"]);
  });
});

describe("unit:docAppendix — never dropped in silence (rule 33)", () => {
  const page = (id: string) => ({ id, title: "P", w: 1, h: 1, items: [] });
  const est = (pages: unknown[]) => ({ doc: { options: [{ id: "o", name: "O", lines: ["m1", "m2", "m3"].map((m) => ({ id: m, name: "G", group: "material", quantity: "1", unit: "ft", unitPriceCents: 1, source: { module: "gutters", measurementId: m } })) }], pages } }) as never;
  const co = (settings?: unknown) => ({ company: { modules: { gutters: { enabled: true, unlimited: true, settings: settings ?? {}, rowVersion: 0 } } } }) as never;
  it("3 measurements: 3 drawings + the appendixes do not fit in 4 pages — the estimate says which one", () => {
    const e = est([page("gutters:m1"), page("gutters:m2"), page("gutters:m3"), page("gutters:materials:m1")]);
    expect(appendixDropped(e, co({ v: 1, use: { appendixEstimate: true } }))).toBe("m2");
  });
  it("room left, or every appendix there, or the setting off — nothing to say", () => {
    const on = co({ v: 1, use: { appendixEstimate: true } });
    expect(appendixDropped(est([page("gutters:m1")]), on)).toBeUndefined();
    expect(appendixDropped(est([page("gutters:materials:m1"), page("gutters:materials:m2"), page("gutters:materials:m3"), page("x")]), on)).toBeUndefined();
    // #4495: the estimate's appendix is off by default — a full document says nothing of it
    expect(appendixDropped(est([page("a"), page("b"), page("c"), page("d")]), co())).toBeUndefined();
    expect(appendixDropped(est([page("a"), page("b"), page("c"), page("d")]), co({ v: 1, use: { appendixEstimate: false } }))).toBeUndefined();
  });
});

/** #5571 (founder 31.12: «клиент видит Other»): a part of a line kept from the client is not named in the list */
describe("unit:docAppendix — a line hidden from the client (#5571)", () => {
  const ID = "m1", LIST = `gutters:materials:${ID}`;
  const run = { id: "r1", a: [0, 0], b: [1200, 0], lengthIn: 1200, attrs: DEFAULT_RUN_ATTRS };
  const downspouts = [{ id: "d1", runId: "r1", atIn: 200, shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", color: "white", bottom: { kind: "extension", lengthIn: 48 } }];
  const elements = toElements({ runs: [run], downspouts } as never, ID);
  type L = { id: string; name: string; bundled?: true; clientVisible?: boolean; unitPriceCents: number; group: string; source: { key: string; measurementId?: string } };
  /** the draft of the drawing, every material with a price; `hide` — how its lines are kept */
  const world = (hide: (l: L) => object = () => ({}), use: object = { appendixEstimate: true }) => {
    const db = makeSeed(), job = db.jobs.find((j) => j.customerId)!;
    db.company = { ...db.company!, modules: { gutters: { enabled: true, unlimited: true, settings: { v: 1, use } as never, rowVersion: 0 } } };
    const counted = computeGutterParts(toMeasurement({ runs: [run], downspouts } as never), toRulesOverride({ v: 1, use })).parts;
    let n = 0;
    const lines = linesFromParts(counted, [], (p) => partName(tFor("en"), p), () => `l${n++}`, "rev", ID, "2026-12-31T00:00:00Z", GUTTER_PARTS_VERSION)
      .map((l) => ({ ...l, unitPriceCents: 100 })).map((l) => ({ ...l, ...hide(l as unknown as L) })) as unknown as L[];
    job.estimateId = "e1";
    const row = { id: ID, propertyId: job.propertyId, title: "", status: "ready", accuracy: "tape", updatedAt: "2026-12-31T00:00:00Z" };
    const data = { measurements: [row], elements, revisions: [] };
    db.moduleData = { gutters: data } as never;
    const doc = { options: [{ id: "o1", name: "O", lines }], settings: {} };
    const est = { id: "e1", customerId: job.customerId!, propertyId: job.propertyId, title: "E", totalCents: 0, status: "draft", doc } as unknown as Estimate;
    db.estimates = [est];
    const invoice = (lang: "en" | "es" | "ru" = "en") => gutterDocPages({ job, lang }, db, data)[0];
    const full = appendixPage(LIST, tFor("en"), counted, "ftin", [run] as never)!;
    /** the draft saved with these pages, the lines as `to` */
    const saved = (pages: unknown[], to = lines) => { const d = { ...doc, options: [{ ...doc.options[0]!, lines: to }], pages } as never; return estimatePages(db, { ...est, doc: d }).pages?.find((p) => p.id === LIST); };
    return { db, est, lines, invoice, full, saved };
  };
  const isPart = (l: L) => !/work=/.test(l.source.key), isPipe = (l: L) => /part=downspout\b/.test(l.source.key), isGutter = (l: L) => /part=gutter\b/.test(l.source.key);
  const REST = ["Other materials", "", ""];

  it("hidden with a price: not in the invoice's list — one «Other materials» with no number, in his language; the rest as it was", () => {
    const open = world().invoice()!, w = world((l) => (isPipe(l) || isGutter(l) ? { bundled: true } : {})), page = w.invoice()!;
    const names = open.rows!.filter((r) => r.length === 3).map((r) => r[0]!), left = page.rows!.filter((r) => r.length === 3).map((r) => r[0]!);
    const gone = names.filter((n) => !left.includes(n));
    expect(gone).toHaveLength(2);
    expect(gone.sort()).toEqual(["Downspout", "Gutter"]);
    expect(page.rows!.at(-1)).toEqual(REST);
    expect(page.rows!.filter((r) => r[0] === REST[0])).toHaveLength(1);
    expect(left.filter((n) => n !== REST[0])).toEqual(names.filter((n) => !gone.includes(n)));
    expect(w.invoice("es")!.rows!.at(-1)![0]).toBe("Otros materiales");
    expect(w.invoice("ru")!.rows!.at(-1)![0]).toBe("Прочие материалы");
  });
  // #4338 «полный список материалов»: hidden at $0 is not hidden from the list — as before #5571
  const free = { unitPriceCents: 0, clientVisible: false };
  it("signed with a downspout and its extension hidden at $0: the invoice has the very list he signed", () => {
    const small = (l: L) => isPipe(l) || /part=extension\b/.test(l.source.key), w = world((l) => (small(l) ? free : {}));
    expect(w.lines.filter((l) => l.clientVisible === false)).toHaveLength(2);
    w.db.estimates = [{ ...w.est, status: "approved", approval: { optionId: "o1", addonIds: [], totalCents: 0 } } as unknown as Estimate];
    expect(w.invoice()!.rows).toEqual(world().invoice()!.rows);
    expect(w.invoice()!.rows).toEqual(w.full.rows);
  });
  it("one price for the job, every material hidden at $0: the whole list in the estimate and in the invoice", () => {
    const w = world((l) => (isPart(l) ? free : {}));
    expect(w.saved([w.full]), "saved again — the very list").toBe(w.full);
    expect(w.invoice()!.rows).toEqual(w.full.rows);
    w.db.moduleData = {} as never;
    expect(w.saved([w.full]), "the drawing is not on this phone").toBe(w.full);
  });
  it("one at $0, one with a price: only the second is not named", () => {
    const names = world((l) => (isPipe(l) ? free : isGutter(l) ? { bundled: true } : {})).invoice()!.rows!.filter((r) => r.length === 3).map((r) => r[0]);
    expect([names.includes("Downspout"), names.includes("Gutter"), names.at(-1)]).toEqual([true, false, REST[0]]);
  });
  it("all of them hidden — no list; only a work hidden — the list as it was", () => {
    expect(world((l) => (isPart(l) ? { bundled: true } : {})).invoice()).toBeUndefined();
    expect(world((l) => (isPart(l) ? {} : { bundled: true })).invoice()).toEqual(world().invoice());
  });
  it("the hidden line is of a size the drawing has no more: the gutter of now is not named either", () => {
    const w = world((l) => (isGutter(l) ? { bundled: true, source: { ...l.source, key: l.source.key.replace(/size=[^|]*/, "size=7") } } : {}));
    expect(w.invoice()!.rows!.some((r) => r.length === 3 && r[0] === "Gutter")).toBe(false);
    expect(w.invoice()!.rows!.at(-1)).toEqual(REST);
  });
  it("the estimate's own list follows the lines at every save: hidden, all hidden, shown again", () => {
    const { lines, full, saved, db, est } = world();
    expect(saved([full]), "nothing hidden — the very list").toBe(full);
    const some = lines.map((l) => (isPipe(l) ? { ...l, bundled: true as const } : l)), all = lines.map((l) => (isPart(l) ? { ...l, bundled: true as const } : l));
    const cut = saved([full], some)!;
    expect(cut.rows!.at(-1)).toEqual(REST);
    expect(cut.rows!.some((r) => r.length === 3 && r[0] === "Downspout")).toBe(false);
    expect(saved([cut], some), "saved again — the same").toEqual(cut);
    expect(saved([cut], lines)!.rows, "shown again").toEqual(full.rows);
    expect(saved([full], all)).toBeUndefined();
    db.estimates = [{ ...est, doc: { ...est.doc!, options: [{ ...est.doc!.options[0]!, lines: all as never }] } }];
    expect(saved([], lines)!.rows, "all shown again: the list is back").toEqual(full.rows);
    expect(appendixDropped({ doc: { ...est.doc!, options: [{ ...est.doc!.options[0]!, lines: all as never }], pages: [1, 2, 3, 4] as never } }, db), "no list of hidden lines is no list that did not fit").toBeUndefined();
  });
  it("the drawing is not on this phone: a list that may name what is hidden now goes; one already cut stays", () => {
    const { lines, full, saved, db, est } = world(), some = lines.map((l) => (isPipe(l) ? { ...l, bundled: true as const } : l)), cut = saved([full], some)!;
    db.moduleData = {} as never;
    expect(saved([full])).toBe(full);
    expect(saved([full], some)).toBeUndefined();
    db.estimates = [{ ...est, doc: { ...est.doc!, options: [{ ...est.doc!.options[0]!, lines: some as never }] } }];
    expect(saved([cut], some)).toBe(cut);
    // let go of the measurement: the line says no part any more
    expect(saved([full], some.map(({ source: _s, ...l }) => l) as never)).toBeUndefined();
  });
});
