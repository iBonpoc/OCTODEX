/** Company profile ↔ database rows (companies, company_secrets, company_licenses, company_contacts). */
import { DOC_LANGS } from "@/i18n/translate";
import type { Address, Company, CompanyContact, CompanyLicense, EntityType, LicenseKind, PayWay, PayWayKind, SalesTaxSetting } from "@/data/types";
import { validZone } from "@/features/zone";
import { cleanTerms, termsByLangFrom } from "@/features/estimateTerms";
import { salesTaxOf } from "@/features/estimateTax";

type Row = Record<string, unknown>;
const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const opt = (v: unknown) => (v === null || v === undefined || v === "" ? undefined : String(v));
const addr = (r: Row, p: string): Address => ({ line1: s(r[`${p}line1`]), city: s(r[`${p}city`]), state: s(r[`${p}state`]), zip: s(r[`${p}zip`]) });

/** «Срок оплаты счетов» (#3866): whole days 0..90 (the server's own clamp in change_order_approve_as); junk — 0 */
export const invoiceDueDaysOf = (v: unknown): number => {
  const n = typeof v === "string" && /^\d{1,2}$/.test(v) ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n > 0 ? Math.min(n, 90) : 0;
};
const dueDaysFrom = (v: unknown): { invoiceDueDays?: number } => (v === undefined || v === null ? {} : { invoiceDueDays: invoiceDueDaysOf(v) });

/** #5154: the sales tax of new estimates; a stored one without a right rate — not a setting */
const salesTaxFrom = (v: unknown): { salesTax?: SalesTaxSetting } => {
  const r = v as { enabled?: unknown; rate_ppm?: unknown } | null | undefined;
  const s = salesTaxOf(r && typeof r === "object" ? { enabled: r.enabled, ratePpm: r.rate_ppm } : undefined);
  return s ? { salesTax: s } : {};
};
/** written only by the save that changed it (`salesTaxChanged`): a phone with an old copy that saves the hours never turns another
 *  admin's tax back on. Keys a newer version put beside it stay */
const salesTaxToDb = (c: Company, stored: Row, changed?: boolean) => {
  const s = changed ? salesTaxOf(c.estimate.salesTax) : undefined;
  const was = (stored.estimate_settings as Row | null | undefined)?.sales_tax;
  return s ? { sales_tax: { ...(was && typeof was === "object" && !Array.isArray(was) ? was : {}), enabled: s.enabled, rate_ppm: s.ratePpm } } : {};
};

export function companyFromDb(r: Row, ein: string | undefined, licenses: Row[], contacts: Row[]): Company {
  const brand = (r.brand ?? {}) as { logo?: string; color?: string };
  const contract = (r.contract_settings ?? {}) as { insurance?: Company["insurance"]; cancel_email?: string };
  const est = (r.estimate_settings ?? {}) as { valid_days?: number; deposit_bps?: number | null; terms?: string; terms_by_lang?: unknown; sales_tax?: unknown };
  // #1304 (rule 16, step 1): the defaults by language; a row the migration has not reached (or an older phone wrote) — the
  // old single text is the English one
  const byLang = termsByLangFrom(est.terms_by_lang);
  if (est.terms_by_lang === undefined && !byLang.en && typeof est.terms === "string" && est.terms.trim()) byLang.en = cleanTerms(est.terms)!.trim();
  const pay = (r.payment_settings ?? {}) as { zelle?: string; check_payable_to?: string; invoice_due_days?: unknown; methods?: unknown };
  const onb = (r.onboarding_state ?? {}) as { skipped?: string[] };
  const mailing = addr(r, "mailing_address_");
  return {
    id: s(r.id),
    name: s(r.name),
    dba: opt(r.dba),
    legalName: opt(r.legal_name),
    entityType: (opt(r.entity_type) as EntityType | undefined) ?? undefined,
    ein,
    phone: opt(r.phone),
    email: opt(r.email),
    website: opt(r.website),
    address: addr(r, "address_"),
    mailingAddress: mailing.line1 ? mailing : undefined,
    timezone: s(r.timezone) || "America/Los_Angeles",
    docLanguage: DOC_LANGS.find((x) => x === r.doc_language) ?? "en",
    // #2410: the developer's company — its modules have no term; set by the server only, never written back (companyToDb)
    ...(r.developer_account === true ? { developerAccount: true } : {}),
    brand: { logo: brand.logo, color: brand.color },
    insurance: contract.insurance ?? {},
    cancelEmail: contract.cancel_email,
    leadSettings: (r.lead_settings as Company["leadSettings"] | null) ?? undefined,
    leadDefaultAssigneeId: opt(r.lead_default_assignee_id) ?? null,
    scheduleSettings: (r.schedule_settings as Company["scheduleSettings"] | null) ?? undefined,
    businessHours: (r.business_hours as Company["businessHours"] | null) ?? undefined,
    estimate: { validDays: est.valid_days ?? 15, depositBps: est.deposit_bps === undefined ? 1000 : est.deposit_bps, terms: est.terms, termsByLang: byLang, ...salesTaxFrom(est.sales_tax) },
    payment: { zelle: pay.zelle, checkPayableTo: pay.check_payable_to, ...dueDaysFrom(pay.invoice_due_days), ...payWaysFrom(pay.methods) },
    licenses: licenses.map(licenseFromDb),
    contacts: contacts.sort((a, b) => Number(a.position ?? 0) - Number(b.position ?? 0)).map(contactFromDb),
    skipped: onb.skipped ?? [],
  };
}

// ---- #4858: the company's ways to be paid (payment_settings.methods) ----------------------------------------------------
const PAY_WAY_KINDS: readonly PayWayKind[] = ["zelle", "venmo", "cash_app", "paypal", "check", "other"];
/** the same shape the server checks (app.pay_ways_ok): a bad way is left out, never a crash; at most 12 */
export function payWaysFrom(v: unknown): { ways?: PayWay[] } {
  if (!Array.isArray(v)) return {};
  const seen = new Set<string>();
  const ways: PayWay[] = [];
  for (const w of v) {
    if (!w || typeof w !== "object") continue;
    const o = w as Record<string, unknown>;
    const kind = PAY_WAY_KINDS.find((k) => k === o.kind);
    const id = typeof o.id === "string" ? o.id : "";
    if (!kind || !id || id.length > 40 || seen.has(id) || typeof o.on !== "boolean") continue;
    const label = typeof o.label === "string" ? cleanPayText(o.label, 40) || undefined : undefined;
    if (kind === "other" && !label) continue;
    seen.add(id);
    ways.push({ id, kind, on: o.on, ...(typeof o.handle === "string" && cleanPayText(o.handle, 120) ? { handle: cleanPayText(o.handle, 120) } : {}), ...(kind === "other" ? { label } : {}) });
    if (ways.length === 12) break;
  }
  return { ways };
}
/** a text the client sees, as the server takes it (app.pay_text / the CHECKs of 20261220140000): control characters, line
 *  and paragraph separators and invisible direction marks become one space; trimmed; cut to max characters without splitting
 *  an emoji (a lone surrogate in JSON the server refuses). One refused way would drop the whole company.save or a payment. */
export function cleanPayText(v: string | undefined, max: number): string {
  const one = (v ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]+/g, " ").trim();
  return Array.from(one).slice(0, max).join("").trim();
}

/** #4858, rule 16: the old field typed on a screen that does not know the list yet (or saved by an older phone) differs from the
 *  list's first switched-on way of that kind — the typed one wins, into the list: that way gets it, or a new switched-on way is
 *  added; cleared — that way is switched off. Never a silent «Saved» that keeps the old handle. */
function withOldField(ways: PayWay[], kind: "zelle" | "check", typed: string | undefined): PayWay[] {
  const want = cleanPayText(typed, 120);
  const i = ways.findIndex((w) => w.kind === kind && w.on && cleanPayText(w.handle, 120));
  const now = i >= 0 ? cleanPayText(ways[i].handle, 120) : "";
  if (want === now) return ways;
  if (!want) return ways.map((w, j) => (j === i ? { ...w, on: false } : w));
  if (i >= 0) return ways.map((w, j) => (j === i ? { ...w, handle: want } : w));
  const used = new Set(ways.map((w) => w.id));
  let id = `${kind}-1`;
  for (let k = 2; used.has(id); k++) id = `${kind}-${k}`;
  return [...ways, { id, kind, handle: want, on: true }];
}

/** what goes to payment_settings: the list (when the phone has one) and the old keys — from the list's first switched-on
 *  Zelle / check (older phones and the server's fallback read them, rule 16); no list — the old keys as typed. Only what the
 *  server takes (app.pay_ways_ok): ids 1–40 and unique, «Other» with its name, ≤ 12, clean text. */
export function payWaysToDb(p: Company["payment"]): Row {
  const n = (v: string | undefined) => (v && v.trim() ? v.trim() : null);
  if (!p.ways) return { zelle: n(p.zelle), check_payable_to: n(p.checkPayableTo) };
  const ways = withOldField(withOldField(p.ways, "zelle", p.zelle), "check", p.checkPayableTo);
  const ids = new Set<string>();
  const methods = ways
    .filter((w) => {
      const ok = !!w.id && w.id.length <= 40 && !ids.has(w.id) && (w.kind !== "other" || !!cleanPayText(w.label, 40));
      if (ok) ids.add(w.id);
      return ok;
    })
    .slice(0, 12)
    .map((w) => ({ id: w.id, kind: w.kind, on: w.on, handle: cleanPayText(w.handle, 120) || null, ...(w.kind === "other" ? { label: cleanPayText(w.label, 40) } : {}) }));
  const first = (k: PayWayKind) => methods.find((w) => w.kind === k && w.on && w.handle)?.handle ?? null;
  return { methods, zelle: first("zelle"), check_payable_to: first("check") };
}

const licenseFromDb = (r: Row): CompanyLicense => ({
  id: s(r.id), kind: s(r.kind) as LicenseKind, number: s(r.number), classes: (r.classes as string[] | null) ?? [],
  expiresOn: opt(r.expires_on), onDocuments: r.on_documents !== false,
});
const contactFromDb = (r: Row): CompanyContact => ({
  id: s(r.id), name: s(r.name), title: opt(r.title), phone: opt(r.phone), email: opt(r.email), isPrimary: !!r.is_primary, onDocuments: r.on_documents !== false,
});

/** jsonb columns of `companies` that companyToDb merges with what is stored: company.save must read all of them first,
 *  or a save from one screen wipes what another saved (П4a review: schedule_settings, business_hours, lead_settings). */
export const COMPANY_STORED_COLUMNS = ["brand", "contract_settings", "estimate_settings", "payment_settings", "onboarding_state", "lead_settings", "schedule_settings", "business_hours"] as const;

/** #1304 (rule 16, step 1): the defaults by language and, for older phones, the old single key = the English one; a company
 *  without termsByLang (an older build's queued op) writes only the old key — the server's trigger moves it to en */
function termsToDb(c: Company): Row {
  if (!c.estimate.termsByLang) {
    const t = cleanTerms(c.estimate.terms)?.trim();
    return { terms: t || null };
  }
  const by = termsByLangFrom(c.estimate.termsByLang);
  return { terms_by_lang: by, terms: by.en ?? null };
}

/** Columns of `companies` (jsonb settings are merged with what is already stored). */
export function companyToDb(c: Company, stored: Row, tzChanged?: boolean, salesTaxChanged?: boolean) {
  const n = (v: string | undefined) => (v && v.trim() ? v.trim() : null);
  return {
    name: c.name.trim(),
    dba: n(c.dba),
    legal_name: n(c.legalName),
    entity_type: c.entityType ?? null,
    phone: n(c.phone),
    email: n(c.email),
    website: n(c.website),
    address_line1: n(c.address.line1), address_city: n(c.address.city), address_state: n(c.address.state), address_zip: n(c.address.zip),
    mailing_address_line1: n(c.mailingAddress?.line1), mailing_address_city: n(c.mailingAddress?.city),
    mailing_address_state: n(c.mailingAddress?.state), mailing_address_zip: n(c.mailingAddress?.zip),
    // the zone only when it was chosen on «Расписание» and the phone knows it (docs/specs/22 §1.3): a long-offline phone
    // saving the name does not overwrite another admin's new zone; the server refuses an unknown one (22023 = permanent:
    // the whole company.save would be dropped from the queue with the other settings)
    ...(zoneToSend(c.timezone, stored.timezone, tzChanged) ? { timezone: c.timezone } : {}),
    doc_language: c.docLanguage ?? "en",
    brand: { ...((stored.brand as Row) ?? {}), logo: c.brand.logo ?? null, color: c.brand.color ?? null },
    contract_settings: { ...((stored.contract_settings as Row) ?? {}), insurance: c.insurance, cancel_email: n(c.cancelEmail) },
    estimate_settings: { ...((stored.estimate_settings as Row) ?? {}), valid_days: c.estimate.validDays, deposit_bps: c.estimate.depositBps, ...termsToDb(c), ...salesTaxToDb(c, stored, salesTaxChanged) },
    // #3866: the terms only when the phone knows them (an older build's op never resets another admin's choice)
    payment_settings: { ...((stored.payment_settings as Row) ?? {}), ...payWaysToDb(c.payment), ...(c.payment.invoiceDueDays !== undefined ? { invoice_due_days: invoiceDueDaysOf(c.payment.invoiceDueDays) } : {}) },
    onboarding_state: { ...((stored.onboarding_state as Row) ?? {}), skipped: c.skipped },
    // whom new leads go to: not here — company.save sends it by its own request (assigneeToSend, Р-7)
    lead_settings: { ...((stored.lead_settings as Row) ?? {}), ...(c.leadSettings ?? {}) },
    schedule_settings: { ...((stored.schedule_settings as Row) ?? {}), ...(c.scheduleSettings ?? {}) },
    // hours: the days the phone has win, the stored ones stay; no hours on the phone — the stored ones stay (null = defaults)
    business_hours: c.businessHours ? { ...((stored.business_hours as Row) ?? {}), ...c.businessHours } : ((stored.business_hours as Row | null | undefined) ?? null),
  };
}

export const licenseToDb = (l: CompanyLicense, companyId: string) => ({
  id: l.id, company_id: companyId, kind: l.kind, number: l.number.trim(), classes: l.classes, expires_on: l.expiresOn || null, on_documents: l.onDocuments,
});
export const contactToDb = (c: CompanyContact, companyId: string, position: number) => ({
  id: c.id, company_id: companyId, name: c.name.trim(), title: c.title || null, phone: c.phone || null, email: c.email || null,
  is_primary: c.isPrimary, on_documents: c.onDocuments, position,
});

/** Р-7: company.save sends the default lead assignee only when this save chose it (`assigneeChanged`); an older op
 *  without the flag — only when it differs from the stored one; absent on the phone (an old cache) — never. null = the owner. */
export const assigneeToSend = (want: string | null | undefined, stored: unknown, assigneeChanged?: boolean): boolean =>
  want !== undefined && (assigneeChanged === undefined ? (want ?? null) !== (stored ?? null) : assigneeChanged);

/** company.save sends the zone only when it was chosen (`tzChanged`) and this phone knows it (docs/specs/22 §1.3).
 *  An op queued by an older build has no flag: then — as before — when it differs from the stored one. */
export const zoneToSend = (tz: string | undefined, stored: unknown, tzChanged?: boolean): boolean =>
  !!tz && validZone(tz) && (tzChanged === undefined ? tz !== stored : tzChanged);
