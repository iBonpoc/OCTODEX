/**
 * unit:techEstimates — #5146 PR 4 (founder 24.12: «Прятать от мастера цены»): a technician reads an estimate the office made and the
 * templates without prices. The tables give him his own and what the client signs on his phone; the rest — public.tech_estimate_*.
 *  - repo: only a technician asks the readers; a server before the migration (PGRST202) — the tables; another failure fails the load.
 *  - a price that did not come is not $0: nothing to sign or count from it, a template's line asks to check the price.
 *  - the phone's old copy is cleaned (data/techCache.ts); the change orders he may delete.
 * Red before the change. Test data.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const rows: Record<string, Record<string, unknown>[]> = {};
const readers: Record<string, { data: unknown; error: { message: string; code?: string } | null }> = {};
const called: string[] = [];
function builder(name: string, rpc = false) {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "is", "order", "limit", "in", "not", "range", "gte"]) b[m] = () => b;
  b.then = (ok: (r: unknown) => unknown, bad?: (e: unknown) => unknown) =>
    Promise.resolve(rpc ? (readers[name] ?? { data: [], error: null }) : { data: rows[name] ?? [], error: null }).then(ok, bad);
  return b;
}
vi.mock("../src/cloud/client", () => ({
  supabase: {
    from: (t: string) => builder(t),
    rpc: (fn: string) => {
      called.push(fn);
      return /^(tech|sales)_|^estimate_links$/.test(fn) ? builder(fn, true) : Promise.resolve({ data: null, error: null });
    },
  },
}));
import { loadCompanyDB } from "../src/cloud/repo";
import { changeOrderNotHis, changeOrderTax } from "../src/data/changeOrders";
import { TECH_PRICES, withoutTechPrices } from "../src/data/techCache";
import type { ChangeOrder, DB, Estimate, EstimateDoc } from "../src/data/types";
import { cardSteps } from "../src/features/changeOrder/changeOrderSheetRule";
import { contractTaxOf } from "../src/features/contractInvoice";
import { fromTemplate } from "../src/features/estimateTemplate";
import { officeEstimate } from "../src/features/techPrices";
import { workOrderData } from "../src/features/workOrderPdf";

const ME = "u-tech";
const READERS = ["tech_estimate_versions", "tech_estimate_options", "tech_estimate_line_items", "tech_estimate_approvals", "tech_estimate_templates"];
const as = (role: string) => (rows.memberships = [{ user_id: ME, role, status: "active", users: { full_name: "Test Person" } }]);
const priced = { options: [{ id: "o1", name: "Good", lines: [{ id: "l1", name: "Gutter", group: "material", quantity: "40", unit: "ft", unitPriceCents: 200 }] }],
  settings: { discount: { kind: "fixed", cents: 500 }, tax: { enabled: true, rateBps: 1000, groups: { service: true, labor: true, material: true } }, deposit: { kind: "pct", bps: 5000 } } };
const bare = { options: [{ id: "o1", name: "Good", lines: [{ id: "l1", name: "Gutter", group: "material", quantity: "40", unit: "ft" }] }],
  settings: { tax: priced.settings.tax } };
const give = (fn: string, ...docs: Record<string, unknown>[]) => (readers[fn] = { data: docs.map((d) => ({ id: d.id, doc: d })), error: null });

beforeEach(() => {
  for (const k of Object.keys(readers)) delete readers[k];
  for (const k of Object.keys(rows)) delete rows[k];
  called.length = 0;
  as("tech");
  rows.customers = [{ id: "c-1", display_name: "Test Client", status: "active" }];
  rows.properties = [{ id: "p-1", customer_id: "c-1", address_line1: "1 Test St", address_city: "Pasadena" }];
  rows.estimates = [
    { id: "e-office", number: "EST-1", customer_id: "c-1", property_id: "p-1", status: "approved", current_version_id: "v-1", sent_version_id: "v-1", created_by: "u-office" },
    { id: "e-mine", number: "EST-2", customer_id: "c-1", property_id: "p-1", status: "draft", current_version_id: "v-2", created_by: ME },
    { id: "e-sign", number: "EST-3", customer_id: "c-1", property_id: "p-1", status: "sent", current_version_id: "v-3", sent_version_id: "v-3", created_by: "u-office" },
  ];
  // what the tables give a technician: his own and the one to sign
  rows.estimate_versions = ["v-2", "v-3"].map((id) => ({ id, estimate_id: id === "v-2" ? "e-mine" : "e-sign", totals: { total: 9000, deposit: 4500 }, calc_inputs: priced, row_version: 1 }));
  give("tech_estimate_versions", { id: "v-1", estimate_id: "e-office", calc_inputs: bare, sent_at: "2026-12-20T20:00:00Z", row_version: 2 });
  give("tech_estimate_options", { id: "op-1", version_id: "v-1", name: "Good", position: 0 });
  give("tech_estimate_line_items", { id: "li-1", option_id: "op-1", name: "Gutter", quantity: 40, position: 0, client_visible: true });
  give("tech_estimate_approvals", { id: "a-1", estimate_id: "e-office", option_id: "o1", version_id: "v-1", decision: "approved", party: "customer", signer_name: "Test Client", signed_at: "2026-12-21T20:00:00Z", selection: { addon_ids: ["l9"], deposit: 4500 } });
  give("tech_estimate_templates", { id: "t-1", name: "Six inch", doc: { ...bare, settings: priced.settings, options: [{ id: "o1", name: "Good", lines: [
    { id: "l1", name: "Typed", group: "labor", quantity: "1", unit: "ea" }, { id: "l2", name: "From the list", group: "material", quantity: "2", unit: "ft", catalogItemId: "cat-1" },
    { id: "l3", name: "Free", group: "labor", quantity: "1", unit: "ea", unitPriceCents: 0 }] }] } });
});
const byId = (db: DB, id: string) => db.estimates.find((e) => e.id === id)!;

describe("repo: a technician's estimates", () => {
  it("the office's: marked, what and how much, the deposit he takes, no sum", async () => {
    const e = byId(await loadCompanyDB("co", ME), "e-office");
    expect(e).toMatchObject({ pricesHidden: true, totalCents: 0, depositCents: 4500, lines: [{ name: "Gutter", qty: "40" }], approval: { signerName: "Test Client", addonIds: ["l9"], depositCents: 4500 } });
    expect(e.approval!.taxCents).toBeUndefined();
    expect(e.doc!.options[0]!.lines[0]).toMatchObject({ id: "l1", name: "Gutter", quantity: "40", unit: "ft" });
    // the document has a whole shape: the screens and the engine read it without a crash
    expect(e.doc!.settings).toMatchObject({ discount: null, deposit: { kind: "none" }, tax: { enabled: true, rateBps: 1000 } });
  });

  it("his own and the one the client signs on his phone: whole, no mark", async () => {
    const db = await loadCompanyDB("co", ME);
    for (const id of ["e-mine", "e-sign"]) {
      expect(byId(db, id)).toMatchObject({ totalCents: 9000 });
      expect(byId(db, id).pricesHidden).toBeUndefined();
      expect(byId(db, id).doc!.options[0]!.lines[0]!.unitPriceCents).toBe(200);
    }
    expect(db.techPrices).toBe(TECH_PRICES);
  });

  it("a template: the price that did not come is named, a $0 line is $0", async () => {
    const [t] = (await loadCompanyDB("co", ME)).estimateTemplates!;
    expect(t).toMatchObject({ id: "t-1", hiddenPrices: ["l1", "l2"], doc: { settings: { deposit: { kind: "pct", bps: 5000 } } } });
  });

  it.each(["owner", "admin", "office", "sales"])("%s: the tables, no reader, no mark", async (role) => {
    as(role);
    rows.estimate_versions!.push({ id: "v-1", estimate_id: "e-office", totals: { total: 9000 }, calc_inputs: priced });
    rows.estimate_templates = [{ id: "t-2", name: "T", doc: priced }];
    const db = await loadCompanyDB("co", ME);
    for (const fn of READERS) expect(called).not.toContain(fn);
    expect(byId(db, "e-office")).toMatchObject({ totalCents: 9000 });
    expect(byId(db, "e-office").pricesHidden).toBeUndefined();
    expect(db.techPrices).toBeUndefined();
    expect(db.estimateTemplates![0]!.hiddenPrices).toBeUndefined();
  });

  it("a server before the migration (PGRST202): the tables, as before", async () => {
    for (const fn of READERS) readers[fn] = { data: null, error: { message: "Could not find the function", code: "PGRST202" } };
    rows.estimate_versions!.push({ id: "v-1", estimate_id: "e-office", totals: { total: 9000 }, calc_inputs: priced });
    rows.estimate_templates = [{ id: "t-2", name: "T", doc: priced }];
    const db = await loadCompanyDB("co", ME);
    expect(byId(db, "e-office").pricesHidden).toBeUndefined();
    expect(byId(db, "e-office").totalCents).toBe(9000);
    expect(db.estimateTemplates).toHaveLength(1);
  });

  it.each(READERS)("%s fails otherwise: the load fails, never an empty answer", async (fn) => {
    readers[fn] = { data: null, error: { message: "canceling statement due to statement timeout", code: "57014" } };
    await expect(loadCompanyDB("co", ME)).rejects.toBeTruthy();
  });
});

describe("a price that did not come is not $0", () => {
  const hidden = { id: "e-1", createdBy: "u-office", pricesHidden: true, doc: { ...bare, settings: { ...priced.settings } }, approval: { optionId: "o1", addonIds: [] } } as unknown as Estimate;
  const job = { id: "j-1", estimateId: "e-1", customerId: "c-1", amountCents: 9000 };
  it("the contract's tax is not known (null), not 0", () => {
    expect(contractTaxOf({ estimates: [hidden], jobLines: [], invoices: [] }, job)).toBeNull();
  });
  it("a change order of his own is counted with the estimate's rate (the server's sum is the same)", () => {
    expect(changeOrderTax({ jobs: [job], estimates: [hidden], customers: [] } as unknown as DB, "j-1")).toMatchObject({ enabled: true, ratePpm: 100000 });
  });
  it("hidden for whoever holds the phone, an office person before the first reload too", () => {
    expect(officeEstimate(hidden, { role: "director", me: "u-office" })).toBe(true);
    expect(officeEstimate({ createdBy: ME }, { role: "tech", me: ME })).toBe(false);
  });
  it("a new estimate from a template: the line of the price list takes its price, the other asks to check it", () => {
    const tpl = { ...priced, options: [{ id: "o1", name: "Good", lines: [{ id: "a", name: "Typed", group: "labor", quantity: "1", unit: "ea", unitPriceCents: 0 },
      { id: "b", name: "Listed", group: "material", quantity: "2", unit: "ft", unitPriceCents: 0, catalogItemId: "cat-1" }, { id: "c", name: "Free", group: "labor", quantity: "1", unit: "ea", unitPriceCents: 0 }] }] } as unknown as EstimateDoc;
    const r = fromTemplate(tpl, [{ id: "cat-1", kind: "material", name: "Listed", unit: "ft", priceCents: 300 }] as never, {}, false, false, ["a", "b"]);
    const [a, b, c] = r.doc.options[0]!.lines;
    expect(b!.unitPriceCents).toBe(300);
    expect(r.checkPrice).toEqual([a!.id]);
    expect(r.checkPrice).not.toContain(c!.id);
  });
});

describe("a change order he may delete", () => {
  const steps = (co: Partial<ChangeOrder>) => cardSteps({ status: "draft", signed: false, role: "tech", canWrite: true, showMoney: false, notHis: changeOrderNotHis(co) }).more;
  it("his own and one just made here — yes; the office's — no", () => {
    expect(steps({ priceHidden: true, mine: true })).toContain("delete");
    expect(steps({})).toContain("delete");
    expect(steps({ priceHidden: true })).not.toContain("delete");
  });
  it("the reader's answer is kept", async () => {
    rows.jobs = [{ id: "j-1", property_id: "p-1", title: "Job", status: "scheduled", contract_total_cents: 54000 }];
    give("tech_change_orders", { id: "co-1", job_id: "j-1", status: "draft", doc: { lines: [] }, mine: true }, { id: "co-2", job_id: "j-1", status: "draft", doc: { lines: [] } });
    expect((await loadCompanyDB("co", ME)).changeOrders!.map(changeOrderNotHis)).toEqual([false, true]);
  });
});

describe("the phone's old copy", () => {
  const est = (p: Partial<Estimate>): Estimate => ({ id: "e-1", createdBy: "u-office", customerId: "c-1", propertyId: "p-1", title: "E", totalCents: 9000, depositCents: 4500, status: "approved", marginPct: "0.4", doc: JSON.parse(JSON.stringify(priced)) as EstimateDoc,
    lines: [{ name: "Gutter", qty: "40", totalCents: 8000 }], ...p });
  const old = (more: Partial<DB> = {}): DB => ({
    me: ME, members: [{ id: ME, kind: "employee", canSignContracts: true }], catalog: [{ id: "cat-1", kind: "material", unit: "ft", priceCents: 300 }],
    jobs: [{ id: "j-1", customerId: "c-1", propertyId: "p-1", title: "J", status: "scheduled", amountCents: 9000, contractTaxCents: 800, estimateId: "e-1" }], visits: [], customers: [{ id: "c-1", name: "C" }], properties: [{ id: "p-1", customerId: "c-1", address: "1 Test St" }],
    estimates: [est({ approval: { optionId: "o1", addonIds: [], signerName: "C", signature: "", at: "", channel: "on_site", totalCents: 9000, depositCents: 4500, taxCents: 800 } }), est({ id: "e-draft", status: "draft" }), est({ id: "e-sign", status: "sent" }), est({ id: "e-mine", createdBy: ME })],
    estimateTemplates: [{ id: "t-1", name: "T", costs: { l1: 90 }, doc: JSON.parse(JSON.stringify(priced)) as EstimateDoc }],
    jobLines: [{ id: "jl", jobId: "j-2", position: 0, name: "Gutter", quantity: "4", unitPriceCents: 200, taxable: true, totalCents: 800, catalogItemId: "cat-1" }],
    changeOrders: [
      { id: "co-signed", jobId: "j-1", status: "approved", approvalMethod: "on_site", lines: [{ id: "a", name: "A", quantity: "1", unitPriceCents: 700, unitCostCents: 90 }], amountCents: 770, taxCents: 70 },
      { id: "co-draft", jobId: "j-1", status: "draft", lines: [{ id: "a", name: "A", quantity: "1", unitPriceCents: 700 }], amountCents: 770, taxCents: 70 },
      { id: "co-new", jobId: "j-1", status: "draft", local: true, lines: [{ id: "a", name: "A", quantity: "1", unitPriceCents: 100 }], amountCents: 100, taxCents: 0 }],
    activities: [{ id: "ac", subjectType: "job", subjectId: "j-1", kind: "edited", at: "", actorId: "", meta: { number: "CO-1", amount_cents: "770" } }],
    invoices: [], payments: [], expenses: [], creditNotes: [], notes: [], files: [], ...more,
  }) as unknown as DB;

  it("a technician's: no price of the office is left in it, what he needs stays", () => {
    const d = withoutTechPrices(old(), "tech");
    const by = (id: string) => d.estimates.find((e) => e.id === id)!;
    expect(by("e-1")).toMatchObject({ pricesHidden: true, totalCents: 0, depositCents: 4500, doc: { settings: { discount: null, tax: { rateBps: 1000 } } } });
    expect(by("e-draft")).toMatchObject({ pricesHidden: true });
    expect(by("e-draft").depositCents).toBeUndefined();
    // his own and the one the client signs now
    for (const id of ["e-sign", "e-mine"]) expect(by(id)).toMatchObject({ totalCents: 9000, doc: { options: [{ lines: [{ unitPriceCents: 200 }] }] } });
    expect(d.estimateTemplates![0]).toMatchObject({ hiddenPrices: ["l1"] });
    expect(d.jobLines![0]).toMatchObject({ priceHidden: true, unitPriceCents: 0, totalCents: 0, unit: "ft", material: true });
    expect(d.changeOrders).toMatchObject([{ amountHidden: true, amountCents: 0 }, { priceHidden: true, amountCents: 770 }, { local: true, amountCents: 100 }]);
    expect(d.activities[0]!.meta).toEqual({ number: "CO-1" });
    expect(contractTaxOf(d, d.jobs[0]!)).toBeNull();
    // nothing of the office's numbers anywhere but where they stay on purpose
    const rest = JSON.stringify({ ...d, estimates: [by("e-1"), by("e-draft")], jobs: [], catalog: [], changeOrders: [d.changeOrders![0]] });
    for (const n of ["9000", "8000", "unitCostCents", "\"unitPriceCents\":200", "\"unitPriceCents\":700", "\"800\"", "770", "0.4", "\"costs\""]) expect(rest).not.toContain(n);
  });
  it("once: a clean or freshly read copy is not touched; the office's and the demo's are never", () => {
    const d = withoutTechPrices(old(), "tech");
    expect(withoutTechPrices(d, "tech")).toBe(d);
    for (const role of ["owner", "admin", "office", "sales", "subcontractor", null]) { const o = old(); expect(withoutTechPrices(o, role)).toBe(o); }
  });
  it("the crew's paper and the document still open on it", () => {
    const d = withoutTechPrices(old({ visits: [{ id: "v", jobId: "j-1", assigneeIds: [ME], start: new Date().toISOString() }] as never }), "tech");
    expect(workOrderData(d, "j-1", { role: "tech", mode: "cloud", me: ME })!.lines).toMatchObject([{ name: "Gutter", qty: "40", unit: "ft", material: true }]);
  });
});
