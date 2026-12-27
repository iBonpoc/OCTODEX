/**
 * The rows of the one client picker (#3247, founder 01.12 in #3247: «Для кого замер?» — the same picker as the new estimate's):
 * a client's row per address (as the estimate picks a client AND a property; one row per client where the address is a step of its own, #5511), a lead without a client yet (when the caller
 * takes leads), each with its mark «Клиент» / «Лид»; the recent ones first — the client of today's visit, then whoever was worked
 * with last (a visit, an estimate saved or sent, a lead received); the search also reads what is not shown: the phone's digits
 * (from 3 digits, any part), the company. Pure: no React, no store (unit-tested).
 */
import { joinAddress } from "@/features/addressLine";
import type { DB } from "@/data/types";
import { pickMatches } from "@/ui/pickerMatch";
import { townOf } from "./properties";
import { canServe, leadOfProspect } from "./clients";

export interface PickRow {
  /** the PickerSheet key: a property id (a client at an address), `client:<id>` (no property yet, #5331) or `lead:<id>` */
  key: string;
  kind: "client" | "lead";
  label: string;
  /** «Клиент · недавний · 2207 Ocean Park Blvd, Santa Monica» — the mark, «недавний», the address */
  subtitle: string;
  /** read by the search, not shown: the phone (its digits), the company */
  match: string;
  recent: boolean;
  customerId?: string;
  propertyId?: string;
  leadId?: string;
  /** #5511: one row for all his addresses — the line that names the one the search found him by */
  foundBy?: (q: string) => string | undefined;
}

const t0 = (iso: string | undefined) => (iso ? Date.parse(iso) || 0 : 0);
const isToday = (ms: number, now: number) => new Date(ms).toDateString() === new Date(now).toDateString();

export function pickRows(db: DB, opts: { leads: boolean; now: number; recentN?: number; words: { client: string; lead: string; recent: string; /** #5331: given — the clients without a property are listed too, with these words */ noAddress?: string; /** #5511: given — ONE row per client, whatever his addresses are (the address is asked next): «3 адреса» */ addresses?: (n: number) => string } }): PickRow[] {
  const { now, words } = opts;
  const recentN = opts.recentN ?? 5;
  const custOfProp = new Map(db.properties.map((p) => [p.id, p.customerId]));
  // when the person last worked with each client: a visit that has begun, an estimate saved or sent
  const last = new Map<string, number>();
  const bump = (cid: string | undefined, ms: number) => {
    if (cid && ms && ms <= now && ms > (last.get(cid) ?? 0)) last.set(cid, ms);
  };
  let visitNow: { cid: string; ms: number } | null = null;
  for (const v of db.visits) {
    const cid = v.propertyId ? custOfProp.get(v.propertyId) : undefined;
    const ms = t0(v.start);
    bump(cid, ms);
    // today's visit that has begun (the one going on now in the Plan): its client is the first of the recent
    if (cid && ms <= now && isToday(ms, now) && (!visitNow || ms > visitNow.ms)) visitNow = { cid, ms };
  }
  for (const e of db.estimates) bump(e.customerId, Math.max(t0(e.savedAt), t0(e.lastSentAt), t0(e.sentAt)));
  const leadMs = (l: DB["leads"][number]) => t0(l.receivedAt);
  // #4841: a prospect is its lead (not a client row): the lead stays in the list, with the client it has
  const prospectIds = new Set(db.customers.filter((c) => leadOfProspect(db, c)).map((c) => c.id));
  const leads = opts.leads ? db.leads.filter((l) => !l.customerId || prospectIds.has(l.customerId)) : [];
  // the recent: today's visit's client first, then by the last work (clients and leads together)
  const ranked = [
    ...[...last.entries()].map(([id, ms]) => ({ id: `c:${id}`, ms: visitNow?.cid === id ? Number.MAX_SAFE_INTEGER : ms })),
    ...leads.map((l) => ({ id: `l:${l.id}`, ms: Math.min(leadMs(l), now) })),
  ]
    .filter((x) => x.ms > 0)
    .sort((a, b) => b.ms - a.ms)
    .slice(0, recentN);
  const rank = new Map(ranked.map((x, i) => [x.id, i]));
  const sub = (mark: string, recent: boolean, place: string) => [mark, recent ? words.recent : "", place].filter(Boolean).join(" · ");
  const rows: PickRow[] = [];
  for (const c of words.addresses ? db.customers : []) {
    if (c.mergedIntoId || !canServe(db, c.id) || prospectIds.has(c.id)) continue;
    const recent = rank.has(`c:${c.id}`);
    const at = db.properties.filter((p) => p.customerId === c.id).map((p) => joinAddress(p.address, townOf(p)) ?? "");
    const place = at.length > 1 ? words.addresses!(at.length) : at[0] || (words.noAddress ?? "");
    // the search still finds him by any of his addresses
    rows.push({ key: `client:${c.id}`, kind: "client", label: c.name, subtitle: sub(words.client, recent, place), match: [c.phone, c.companyName, ...at].filter(Boolean).join(" "), recent, customerId: c.id,
      ...(at.length > 1 ? { foundBy: (q: string) => { const by = pickMatches(c.name, q) ? undefined : at.find((x) => pickMatches(x, q)); return by && sub(words.client, recent, by); } } : {}) });
  }
  for (const p of words.addresses ? [] : db.properties) {
    const c = db.customers.find((x) => x.id === p.customerId);
    if (!c || !canServe(db, c.id) || prospectIds.has(c.id)) continue;
    const recent = rank.has(`c:${c.id}`);
    rows.push({ key: p.id, kind: "client", label: c.name, subtitle: sub(words.client, recent, (joinAddress(p.address, p.city) ?? "")), match: [c.phone, c.companyName].filter(Boolean).join(" "), recent, customerId: c.id, propertyId: p.id });
  }
  if (words.noAddress && !words.addresses) {
    const placed = new Set(custOfProp.values());
    for (const c of db.customers) {
      if (placed.has(c.id) || c.mergedIntoId || !canServe(db, c.id) || prospectIds.has(c.id)) continue;
      const recent = rank.has(`c:${c.id}`);
      rows.push({ key: `client:${c.id}`, kind: "client", label: c.name, subtitle: sub(words.client, recent, words.noAddress), match: [c.phone, c.companyName].filter(Boolean).join(" "), recent, customerId: c.id });
    }
  }
  for (const l of leads) {
    const recent = rank.has(`l:${l.id}`);
    rows.push({ key: `lead:${l.id}`, kind: "lead", label: l.name, subtitle: sub(words.lead, recent, l.address ?? ""), match: l.phone ?? "", recent, leadId: l.id });
  }
  // the recent in their order first (rule: newest work on top), then everyone by name
  const order = (r: PickRow) => rank.get(r.kind === "lead" ? `l:${r.leadId}` : `c:${r.customerId}`) ?? Number.MAX_SAFE_INTEGER;
  return rows.sort((a, b) => order(a) - order(b) || a.label.localeCompare(b.label));
}
