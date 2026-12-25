/**
 * The head of a client's document as the server gives it: the letterhead, the place, and (#5384) what was kept of them when the client
 * signed. Pure, without react-native and the client of Supabase: the load (repo.ts) and the client's pages (portal.ts) read it alike.
 */
import { addressRest, storedAddress } from "@/features/addressLine";
import type { SignedHead } from "@/data/types";
import type { PortalData } from "./portal";

export type RawCompany = {
  name?: string; phone?: string; email?: string; website?: string; address?: string; logo?: string; color?: string; terms?: string; terms_by_lang?: unknown; license?: string; timezone?: string;
  licenses?: { kind: string; number: string; classes?: string[] }[];
  contacts?: { name: string; title?: string; phone?: string; email?: string }[];
};
export type RawPlace = { address?: string; city?: string; state?: string; zip?: string };

/** the letterhead the server gives a client's page (app.client_letterhead) — the estimate's and the signed change order's (#5330) */
export function companyFromRaw(c: RawCompany | undefined): PortalData["company"] {
  // a list that is not one is no list: a bad letterhead never takes the client's page down
  const list = <T,>(x: T[] | undefined): T[] => (Array.isArray(x) ? x.filter((v) => !!v && typeof v === "object") : []);
  return {
    name: c?.name ?? "", phone: c?.phone, email: c?.email, website: c?.website,
    address: c?.address || undefined, logo: c?.logo, color: c?.color, terms: c?.terms,
    timezone: c?.timezone || undefined,
    licenses: list(c?.licenses).map((l) => ({ kind: l.kind, number: l.number, classes: Array.isArray(l.classes) ? l.classes : [] })),
    contacts: list(c?.contacts),
  };
}

/** where the work is (app.client_job_place). #5331: the server's «—» is no address — not on the client's page, nor in the PDF */
export function placeFromRaw(p: RawPlace | undefined): PortalData["property"] {
  const at = storedAddress({ street: p?.address, city: p?.city, state: p?.state, zip: p?.zip });
  return { address: at.address, city: addressRest(at.address, at.city) };
}

/** #5384: the server's `signed_copy` (its head; a change order's has the job's title) → what the PDF prints; no company or no place in it — none, never half of it */
export function signedHeadFrom(x: unknown): SignedHead | undefined {
  if (!x || typeof x !== "object") return undefined;
  const r = x as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v : undefined);
  const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
  if (!object(r.company) || !text(r.company.name) || !object(r.property)) return undefined;
  // the server writes null for a field that was empty
  const filled = (v: Record<string, unknown>) => Object.fromEntries(Object.entries(v).filter(([, y]) => y !== null));
  const { logo: _logo, terms: _terms, ...company } = companyFromRaw(filled(r.company) as RawCompany);
  return {
    number: text(r.number), title: text(r.title ?? r.job_title), clientName: text(r.customer_name),
    company, property: placeFromRaw(filled(r.property) as RawPlace),
    lang: r.doc_language === "es" || r.doc_language === "ru" ? r.doc_language : "en",
  };
}
