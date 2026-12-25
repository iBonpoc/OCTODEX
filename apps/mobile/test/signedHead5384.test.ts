/**
 * unit:signedHead5384 — #5384: the PDF of a signed estimate and of a signed change order prints the letterhead, the address, the names and
 * the language of the day the client signed (server: `signed_copy`, 20261226360000 and 20261226420000; db tests T807, T811), not today's cards.
 * Red before the change: today's company, address and client stood in the PDF. Test data.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const rows: Record<string, Record<string, unknown>[]> = {};
const cols: Record<string, string[]> = {};
/** a server before the migration: these columns do not exist */
let missing: RegExp | undefined;
let reader: Record<string, unknown>[] = [];
function builder(answer: (sel: string) => unknown) {
  const b: Record<string, unknown> = {};
  let sel = "";
  for (const m of ["eq", "is", "order", "limit", "in", "not", "range", "gte"]) b[m] = () => b;
  b.select = (c: string) => ((sel = c ?? ""), b);
  b.then = (ok: (r: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(answer(sel)).then(ok, bad);
  return b;
}
let code = "42703";
/** a row as PostgREST gives it: only the columns asked for; «name:col->key» — a part of a jsonb column under its own name */
const asked = (r: Record<string, unknown>, sel: string) =>
  Object.fromEntries(sel.split(",").map((c) => c.trim()).map((c) => {
    const part = /^(\w+):(\w+)->(\w+)$/.exec(c);
    return part ? [part[1]!, (r[part[2]!] as Record<string, unknown> | null | undefined)?.[part[3]!] ?? null] : [c, r[c] ?? null];
  }));
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("../src/cloud/client", () => ({
  supabase: {
    from: (t: string) =>
      builder((sel) => {
        (cols[t] ??= []).push(sel);
        return /approvals$/.test(t) && missing?.test(sel) ? { data: null, error: { message: "column does not exist", code } } : { data: (rows[t] ?? []).map((r) => (/approvals$/.test(t) ? asked(r, sel) : r)), error: null };
      }),
    rpc: (fn: string) => builder(() => ({ data: fn === "sales_change_order_signatures" ? reader : [], error: null })),
  },
}));
import { asSigned, companyForPortal, fromRaw, portalFromEstimate } from "../src/cloud/portal";
import { signedHeadFrom } from "../src/cloud/signedHead";
import { loadCompanyDB } from "../src/cloud/repo";
import { changeOrderHtml } from "../src/features/docPdf";
import { estimateFileName, estimateHtml } from "../src/features/estimatePdf";
import { withoutTechPrices } from "../src/data/techCache";
import { clientSigned, reopened } from "../src/features/estimateSign";
import type { DB, EstimateDoc } from "../src/data/types";
import { DEFAULT_TAX } from "@octo/estimating-engine";

const ME = "u-1";
const LOGO = "data:image/png;base64,TODAY";
const company = { name: "Kept Gutters", legal_name: null, phone: "5550199999", email: null, website: null, license: null, address: "9 Old St, Albany, NY 12207", color: null, timezone: "America/New_York", licenses: [{ kind: "cslb", number: "7654321", classes: [] }] };
const property = { address: "7 Kept Ave", city: "Troy", state: "NY", zip: "12180" };
const signedCopy = { number: "EST-0012", title: "Kept title", customer_name: "Ann Kept", company, property, doc_language: "en" };
const coCopy = { company: { ...company, name: "Kept CO Company" }, property, job_title: "Kept job", doc_language: "en" };
const KEPT = ["Kept Gutters", "9 Old St", "7654321", "7 Kept Ave", "Kept title", "Ann Kept", '<html lang="en">', "TODAY"];
const TODAY = ["Today Gutters", "1 Today St", "12 Today Ave", "Today title", "Bob Today"];
const has = (h: string, yes: string[], no: string[]) => {
  for (const x of yes) expect(h, x).toContain(x);
  for (const x of no) expect(h, x).not.toContain(x);
};
const doc = {
  v: 2, settings: { tax: DEFAULT_TAX, deposit: { kind: "none" } }, terms: "Own terms",
  options: [{ id: "o-1", name: "Only", lines: [{ id: "l-1", name: "Gutter", quantity: "10", unit: "ft", unitPriceCents: 1500, group: "labor", taxable: false }] }],
} as unknown as EstimateDoc;
const approval = { id: "a-1", estimate_id: "e-1", version_id: "v-1", option_id: "o-1", decision: "approved", party: "customer", signer_name: "Ann Kept", channel: "portal", signature_svg: "M1 1 L9 9", signed_at: "2026-12-10T04:30:00Z", selection: { addon_ids: [], total: 15000, deposit: 0 } };

const load = async (role = "office"): Promise<DB> => {
  rows.memberships = [{ user_id: ME, role, status: "active", users: { full_name: "Me" } }];
  const db = await loadCompanyDB("co-1", ME);
  // the company's card as it is today
  return { ...db, company: { ...db.company!, name: "Today Gutters", dba: undefined, address: { line1: "1 Today St", city: "Troy" }, licenses: [], contacts: [], brand: { logo: LOGO }, docLanguage: "es", estimate: { terms: "" } } as unknown as DB["company"] };
};
const office = async (role?: string) => {
  const db = await load(role);
  const p = asSigned(portalFromEstimate(db, db.estimates[0]!, "x"));
  return { db, p, html: estimateHtml(p, { lang: p.lang }) };
};
const coPdf = (db: DB) => changeOrderHtml(db, db.changeOrders![0]!, companyForPortal(db, "x"), { lang: "es" });

beforeEach(() => {
  missing = undefined;
  code = "42703";
  for (const k of Object.keys(cols)) delete cols[k];
  rows.companies = [{ id: "co-1", name: "Today Gutters", doc_language: "es" }];
  rows.customers = [{ id: "c-1", display_name: "Bob Today", status: "active" }];
  rows.contacts = [{ id: "p-1", customer_id: "c-1", name: "Bob Today", is_primary: true, phone: "+13235550111", email: "bob@today.test" }];
  rows.properties = [{ id: "pr-1", customer_id: "c-1", address_line1: "12 Today Ave", address_city: "Troy" }];
  rows.estimates = [{ id: "e-1", customer_id: "c-1", property_id: "pr-1", number: "EST-0012", title: "Today title", status: "approved", current_version_id: "v-1", sent_version_id: "v-1", created_by: ME }];
  rows.estimate_versions = [{ id: "v-1", estimate_id: "e-1", sent_at: "2026-12-09T00:00:00Z", locked_at: "2026-12-09T00:00:00Z", calc_inputs: doc, totals: { total: 15000 } }];
  rows.estimate_approvals = [{ ...approval, signed_copy: signedCopy }];
  rows.jobs = [{ id: "j-1", customer_id: "c-1", property_id: "pr-1", estimate_id: "e-1", title: "Today title", status: "scheduled", contract_total_cents: 15000, created_by: ME }];
  rows.change_orders = [{ id: "co-a", job_id: "j-1", number: "CO-0001", seq: 1, amount_cents: 1000, tax_cents: 0, status: "approved", approval_method: "on_site", approved_at: "2026-12-11T20:00:00Z", doc: { lines: [{ id: "x", name: "Board", quantity: "1", unitPriceCents: 1000 }] } }];
  rows.change_order_approvals = [{ id: "ca-1", change_order_id: "co-a", channel: "on_site", signer_name: "Ann Kept", signed_copy: coCopy }];
  reader = [{ id: "co-a", channel: "on_site", paper: coCopy }];
});

describe("unit:signedHead5384 — the estimate", () => {
  it("С1 the office: every card changed after the signature — the PDF is of the day it was signed; today's logo and the client's phone", async () => {
    const { p, html } = await office();
    has(html, [...KEPT, "bob@today.test"], TODAY);
    expect(estimateFileName(p)).toBe("EST-0012 Kept");
  });
  it("С1 the client's page: the PDF of that day, the page itself of today", () => {
    const d = fromRaw({
      number: "EST-0012", title: "Today title", status: "awaiting_countersign", doc, doc_language: "es",
      company: { name: "Today Gutters", address: "1 Today St", logo: LOGO }, customer: { name: "Bob Today" }, property: { address: "12 Today Ave" },
      approval: { option_id: "o-1", signer_name: "Ann Kept", signed_at: "2026-12-10T04:30:00Z", signature_svg: "M1 1 L9 9" }, signed_copy: signedCopy,
    });
    expect([d.company.name, d.title, d.customer.name, d.property.address, d.lang]).toEqual(["Today Gutters", "Today title", "Bob Today", "12 Today Ave", "es"]);
    const paper = asSigned(d);
    has(estimateHtml(paper, { lang: paper.lang }), KEPT, TODAY);
  });
  it("С3 none kept, or not whole — today's cards, never half of it", async () => {
    for (const bad of [undefined, null, "x", [], {}, { ...signedCopy, company: null }, { ...signedCopy, company: { name: " " } }, { ...signedCopy, property: null }]) {
      expect(signedHeadFrom(bad), JSON.stringify(bad)).toBeUndefined();
      rows.estimate_approvals = [{ ...approval, signed_copy: bad }];
      has((await office()).html, ["Today Gutters", "1 Today St", "12 Today Ave", "Today title", "Bob Today", '<html lang="es">'], ["Kept Gutters", "7 Kept Ave"]);
    }
  });
  it("С4 opened again: the old signature's head is not on the new document", async () => {
    rows.estimates![0]!.status = "draft";
    has((await office()).html, ["Today Gutters"], ["Kept Gutters", "7 Kept Ave"]);
  });
  it("С4 signed again: the head of the new signature — or none when it has none, never the old one's; the company's own row is not it", async () => {
    const again = { ...approval, id: "a-2", signed_at: "2026-12-20T04:30:00Z", signed_copy: { ...signedCopy, title: "Second title", company: { ...company, name: "Second Gutters" } } };
    const theirs = { ...approval, id: "a-3", party: "contractor", signed_at: "2026-12-21T04:30:00Z", signer_user_id: ME };
    for (const both of [[{ ...approval, signed_copy: signedCopy }, again, theirs], [theirs, again, { ...approval, signed_copy: signedCopy }]]) {
      rows.estimate_approvals = both;
      has((await office()).html, ["Second Gutters", "Second title"], ["Kept Gutters", "Kept title", "Today Gutters"]);
      rows.estimate_approvals = both.map((a) => (a.id === "a-2" ? { ...a, signed_copy: null } : a));
      has((await office()).html, ["Today Gutters"], ["Kept Gutters", "Second Gutters"]);
    }
  });
  it("С4 on the phone, no network: opened again and signed anew — nothing of the old head", async () => {
    const db = await load();
    const id = db.estimates[0]!.id;
    const waiting = { ...db, estimates: db.estimates.map((e) => ({ ...e, status: "awaiting_countersign" as const, countersign: undefined })) };
    expect(waiting.estimates[0]!.approval!.signedHead).toBeTruthy();
    const again = clientSigned(reopened(waiting, id), id, { optionId: "o-1", addonIds: [], signerName: "Ann Again", signature: "M2 2 L9 9", channel: "on_site" }, { jobId: "j-9", invoiceId: "i-9" }, "2026-12-20T04:30:00Z", "tok");
    expect(again.estimates[0]!.approval!.signerName).toBe("Ann Again");
    has(estimateHtml(asSigned(portalFromEstimate(again, again.estimates[0]!, "x")), { lang: "en" }), ["Today Gutters", "Ann Again"], ["Kept Gutters"]);
  });
  it("С5 an office person made a technician: the head leaves the phone with the prices", async () => {
    const db = await load();
    const tech = withoutTechPrices({ ...db, estimates: db.estimates.map((e) => ({ ...e, createdBy: "u-2" })) }, "tech");
    expect([db.estimates[0]!.approval!.signedHead, db.changeOrders![0]!.signedHead].every(Boolean)).toBe(true);
    expect([tech.estimates[0]!.approval!.signedHead, tech.changeOrders![0]!.signedHead]).toEqual([undefined, undefined]);
  });
  it("С7 a server before the migration: read without the column; another failure fails the load", async () => {
    missing = /signed_copy/;
    has((await office()).html, ["Today Gutters"], ["Kept Gutters"]);
    expect(cols.estimate_approvals).toHaveLength(2);
    code = "57014";
    await expect(load()).rejects.toBeTruthy();
  });
});

describe("unit:signedHead5384 — the change order", () => {
  it("С2 the office: the letterhead, the place, the job, the name and the language of the day it was signed", async () => {
    has(coPdf(await load()), ["Kept CO Company", "9 Old St", "7654321", "7 Kept Ave", "Kept job", "Ann Kept", '<html lang="en">', "TODAY", "bob@today.test"], TODAY);
  });
  it("С2 the day it was signed — by the clock of the company then, as on the client's copy, not by today's", async () => {
    rows.change_orders![0]!.approved_at = "2026-12-12T05:30:00Z";
    rows.change_order_approvals![0]!.signed_copy = { ...coCopy, company: { ...coCopy.company, timezone: "Asia/Tokyo" } };
    has(coPdf(await load()), ["12/12/2026"], ["12/11/2026"]);
  });
  it("С2 the salesman: the same head from his reader; the client's name is of today", async () => {
    has(coPdf(await load("sales")), ["Kept CO Company", "7 Kept Ave", "Kept job", "Bob Today", '<html lang="en">'], ["Today Gutters", "12 Today Ave", "Today title"]);
  });
  it("С3 by word, signed before it was kept, an older server — today's cards", async () => {
    rows.change_order_approvals = [{ id: "ca-1", change_order_id: "co-a", channel: "on_site", signer_name: "Ann Kept" }];
    has(coPdf(await load()), ["Today Gutters", "12 Today Ave", "Bob Today", '<html lang="es">'], ["Kept", "7 Kept Ave"]);
    reader = [{ id: "co-a", channel: "on_site" }];
    const sales = await load("sales");
    expect(sales.changeOrders![0]!.signed).toBe(true);
    has(coPdf(sales), ["Today Gutters"], ["Kept"]);
    missing = /signed_copy/;
    rows.change_order_approvals = [{ id: "ca-1", change_order_id: "co-a", channel: "on_site", signer_name: "Ann Kept", signed_copy: coCopy }];
    const db = await load();
    expect(db.changeOrders![0]!.signed).toBe(true);
    has(coPdf(db), ["Today Gutters"], ["Kept"]);
    rows.change_order_approvals = [];
    missing = undefined;
    has(coPdf(await load()), ["Today Gutters"], ["Kept"]);
  });
});
