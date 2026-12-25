/** App lead fields → public.leads columns (only the fields present in the patch). Pure — tested in test/leads.test.ts. */
import { joinAddress } from "@/features/addressLine";
import type { Lead } from "@/data/types";

export type LeadPatch = Partial<
  Pick<Lead, "name" | "phone" | "phone2" | "phone2Label" | "email" | "preferredContact" | "language" | "address" | "city" | "state" | "zip" | "sourceId"
    | "serviceItemId" | "service" | "timeframe" | "timeframeDate" | "budgetCents" | "message" | "assigneeId"
    | "interest" | "snoozedUntil" | "snoozeReason" | "remindedAt" | "askAgainAt" | "serviceCategoryId">
>;

const COLS: Record<keyof LeadPatch, string> = {
  name: "contact_name",
  phone: "phone",
  phone2: "phone2",
  phone2Label: "phone2_label",
  email: "email",
  preferredContact: "preferred_contact",
  language: "language",
  address: "address_line1",
  city: "address_city",
  state: "address_state",
  zip: "address_zip",
  sourceId: "source_id",
  serviceItemId: "service_item_id",
  service: "service_requested",
  timeframe: "timeframe",
  timeframeDate: "timeframe_date",
  budgetCents: "budget_cents",
  message: "message",
  assigneeId: "assigned_to",
  interest: "interest",
  snoozedUntil: "snoozed_until",
  snoozeReason: "snooze_reason",
  remindedAt: "reminded_at",
  askAgainAt: "ask_again_at",
  serviceCategoryId: "service_category_id",
};

/** `isNew`: the columns of a new lead (lead.add) — every field goes, the budget too; else a change of `full`. */
export function leadCols(p: LeadPatch, full?: Pick<Lead, "address" | "city" | "state" | "zip"> & Partial<Pick<Lead, "budgetCents">>, isNew = false): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p) as [keyof LeadPatch, unknown][]) {
    if (!(k in COLS)) continue;
    out[COLS[k]] = v === "" || v === undefined ? null : v;
  }
  // keep the one-line address in sync for older readers (search, client page)
  if ("address" in p || "city" in p || "state" in p || "zip" in p) {
    const a = { ...full, ...p };
    out.address_text = joinAddress(a.address, a.city, [a.state, a.zip].filter(Boolean).join(" ")) ?? null;
  }
  if (out.contact_name === null) delete out.contact_name; // name is required
  // #4994: the server keeps the budget apart (lead_budgets); there null = «leave it» (an older build's form sends null on
  // every save, as it no longer sees the budget) and 0 = «no budget» — so an emptied budget goes as 0. The request form
  // sends the budget on every save: only a CHANGE of it goes (a budget not loaded yet must not be wiped by a 0); a new
  // lead's always goes (its `full` is itself — the change would be lost, review of the director 20.12)
  if ("budgetCents" in p) {
    const v = typeof p.budgetCents === "number" && p.budgetCents > 0 ? p.budgetCents : 0;
    if (!isNew && full && v === (full.budgetCents && full.budgetCents > 0 ? full.budgetCents : 0)) delete out.budget_cents;
    else out.budget_cents = v;
  }
  return out;
}

/** what a person types or picks in a lead; the rest (a snooze, a reminder, who it is given to) is no field of its form */
type LeadField = Exclude<keyof LeadPatch, "assigneeId" | "snoozedUntil" | "snoozeReason" | "remindedAt" | "askAgainAt">;
/** null — cleared */
export type LeadTyped = { [K in LeadField]?: LeadPatch[K] | null };
const NOT_TYPED: ReadonlySet<string> = new Set<Exclude<keyof LeadPatch, LeadField>>(["assigneeId", "snoozedUntil", "snoozeReason", "remindedAt", "askAgainAt"]);

/** #5387: what the columns of this edit hold now, before it */
export const leadWas = (patch: LeadPatch, l: Lead): Record<string, unknown> =>
  leadCols(Object.fromEntries(Object.keys(patch).map((k) => [k, l[k as keyof LeadPatch]])) as LeadPatch, undefined, true);

/** #5387: the columns of a queued op back to the fields they were made from (leadCols the other way) */
export function leadFields(cols: Record<string, unknown>): LeadTyped {
  const out: Record<string, unknown> = {};
  for (const [k, col] of Object.entries(COLS)) {
    if (!(col in cols) || NOT_TYPED.has(k)) continue;
    const v = cols[col];
    // #4994: the budget's 0 is «none», its null (an older build, on every save) is «leave it»
    if (k === "budgetCents" && v == null) continue;
    out[k] = v === undefined || (k === "budgetCents" && v === 0) ? null : v;
  }
  return out as LeadTyped;
}
