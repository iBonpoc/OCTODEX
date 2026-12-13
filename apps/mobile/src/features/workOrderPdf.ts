/**
 * #4260 «Наряд» — the job's PDF for the crew and a subcontractor (founder 12.12, #4093 п.4): where, how to get in, whom to call,
 * what to do, the checklist and the notes — and NO money at all: no sums, no unit prices, no cost, no margin, no totals, for any role.
 * In the language of the app of the one who makes it (the crew's paper; the company has no per-member language — as the module crew
 * PDF). What the maker may not see stays out: the gate code only by `canSeeGateCode` (a tech or sales only on a visit there today or
 * tomorrow — else «on the visit day»), the client's phone only to a role that sees the job's client, other people's private notes never.
 * Pure: `workOrderData` decides what goes in (tested, `test/workOrderPdf.test.ts`); `workOrderHtml` only draws it.
 */
import type { DB, ID, Role } from "@/data/types";
import type { Mode } from "@/data/store";
import { findJob } from "@/data/jobs";
import { canSeeJob } from "@/features/access";
import { linesOf } from "@/features/jobLines";
import { canSeeGateCode } from "@/features/properties";
import { memberName } from "@/features/team";
import type { PortalData } from "@/cloud/portal";
import { tFor, type DocLang } from "@/i18n/translate";
import { docDay, docPage, docTime, esc, type DocOpts } from "./docPdf";

export interface WorkOrder {
  number?: string;
  title: string;
  address: string;
  /** the property's access note (not a secret: the job screen shows it to everyone on the job) */
  access?: string;
  /** the gate code — only when the maker may see it; `gateLater` — there is one, but not for this maker yet */
  gate?: string;
  gateLater: boolean;
  contact?: { name: string; phone?: string };
  /** what to do: name, quantity, description — never a price */
  lines: { name: string; qty: string; unit?: string; description?: string }[];
  checklist: { label: string; done: boolean }[];
  notes: string[];
  /** the visit's window and its crew: the one asked for (#4295: «Наряд» from the visit), else the job's next open one */
  when?: { start: string; minutes: number; allDay: boolean };
  crew: string[];
  /** #4295: the paper is one visit's (from its «⋯») — its day goes into the title, so two visits' papers do not read the same */
  visitDay?: string;
  /** #4295: the office's phone (the company's own line), not the first «on documents» contact (often the owner's cell) */
  office?: string;
}

/** what goes into the job's «Наряд» for this role; null — the role may not see the job */
export function workOrderData(db: DB, jobId: ID, who: { role: Role; mode: Mode; me: ID; visitId?: ID }, now = Date.now()): WorkOrder | null {
  const role = who.role;
  const j = findJob(db, jobId);
  if (!j || !canSeeJob(db, who, j.id)) return null;
  const p = db.properties.find((x) => x.id === j.propertyId);
  const c = db.customers.find((x) => x.id === (j.customerId ?? p?.customerId));
  const est = j.estimateId ? db.estimates.find((e) => e.id === j.estimateId) : undefined;
  // the job's own lines; a job from an estimate — the estimate's lines the client took (an optional one not taken is not work)
  // the unit always beside the quantity (design review: «20» of what — the subcontractor orders by it): a job line's from its catalog
  // item, an estimate line's from the estimate's document (the same line by name)
  const own = linesOf(db, j.id);
  const docLines = (est?.doc?.options ?? []).flatMap((o) => o.lines);
  const docOf = (name: string) => docLines.find((l) => l.name === name);
  const lines = own.length
    ? own.map((l) => ({ name: l.name, qty: l.quantity, unit: db.catalog.find((c) => c.id === l.catalogItemId)?.unit || undefined, description: l.description || undefined }))
    : (est?.lines ?? [])
        .filter((l) => !l.optional || !!docOf(l.name)?.selected)
        .map((l) => ({ name: l.name, qty: l.qty, unit: docOf(l.name)?.unit || undefined, description: docOf(l.name)?.description || undefined }));
  const visits = db.visits.filter((v) => v.jobId === j.id && !v.closed).sort((a, b) => a.start.localeCompare(b.start));
  // #4295: from a visit — that visit (its window, crew, checklist), even a closed one; it must be the job's
  const asked = who.visitId ? db.visits.find((v) => v.id === who.visitId && v.jobId === j.id) : undefined;
  const next = asked ?? visits[0];
  const gateOk = !!p && canSeeGateCode(db, role, p.id, now);
  return {
    number: j.number,
    title: j.title,
    address: [p?.address, p?.city].filter(Boolean).join(", "),
    access: p?.accessNotes?.trim() || undefined,
    gate: p?.gateCode && gateOk ? p.gateCode : undefined,
    gateLater: !!p?.gateCode && !gateOk,
    // the job's client: whoever sees the job sees its client's phone (the job screen calls it) — `canSeeJob` above
    contact: c ? { name: c.name, phone: c.phone || undefined } : undefined,
    lines,
    checklist: (next?.checklist ?? []).map((i) => ({ label: i.label, done: i.done })),
    // the team's notes on the job, pinned first; a private note is its author's only — never on a paper for the crew
    notes: db.notes
      .filter((n) => n.subjectType === "job" && n.subjectId === j.id && n.visibility === "team")
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.at.localeCompare(b.at))
      .map((n) => n.body.trim())
      .filter(Boolean),
    when: next ? { start: next.start, minutes: next.durationMin, allDay: !!next.allDay } : undefined,
    crew: (next ? next.assigneeIds ?? (next.techId ? [next.techId] : []) : []).map((id) => memberName(db, id, "—")).filter((x): x is string => !!x),
    office: db.company?.phone?.trim() || undefined,
    visitDay: asked ? asked.start : undefined,
  };
}

const end = (start: string, minutes: number) => new Date(new Date(start).getTime() + minutes * 60_000).toISOString();

/** the paper itself — only what `workOrderData` let in */
export function workOrderHtml(w: WorkOrder, company: PortalData["company"], opts: DocOpts & { lang: DocLang }): string {
  const t = tFor(opts.lang);
  const section = (title: string, inner: string) => `<h2>${esc(title)}</h2>${inner}`;
  const when = w.when
    ? `${docDay(w.when.start)} · ${w.when.allDay ? "" : `${docTime(w.when.start)}–${docTime(end(w.when.start, w.when.minutes))}`}`.replace(/ · $/, "")
    : "";
  const body = `
<p><b>${esc(w.title)}</b></p>
${section(t("wo.address"), `<p>${esc(w.address || t("wo.none"))}</p>`)}
${w.access || w.gate || w.gateLater ? section(t("wo.access"), `<p>${[w.access ? esc(w.access) : "", w.gate ? `<b>${esc(t("wo.gate"))}: ${esc(w.gate)}</b>` : "", w.gateLater ? esc(t("wo.gateLater")) : ""].filter(Boolean).join("<br>")}</p>`) : ""}
${w.contact ? section(t("wo.contact"), `<p>${esc(w.contact.name)}${w.contact.phone ? ` · ${esc(w.contact.phone)}` : ""}</p>`) : ""}
${when || w.crew.length ? section(t("wo.when"), `<p>${[when, w.crew.length ? `${esc(t("wo.crew"))}: ${esc(w.crew.join(", "))}` : ""].filter(Boolean).join("<br>")}</p>`) : ""}
${section(
  t("wo.lines"),
  w.lines.length
    ? `<table class="big"><tr><td></td><td class="r mut">${esc(t("wo.qty"))}</td></tr>${w.lines
        .map((l) => `<tr><td>${esc(l.name)}${l.description ? `<br><span class="mut">${esc(l.description)}</span>` : ""}</td><td class="r">${esc([l.qty, l.unit].filter(Boolean).join(" "))}</td></tr>`)
        .join("")}</table>`
    : `<p class="mut">${esc(t("wo.none"))}</p>`,
)}
${w.checklist.length ? section(t("wo.checklist"), `<table class="big">${w.checklist.map((i) => `<tr><td>${i.done ? "☑" : "☐"} ${esc(i.label)}</td></tr>`).join("")}</table>`) : ""}
${w.notes.length ? section(t("wo.notes"), w.notes.map((n) => `<p>${esc(n).replace(/\n/g, "<br>")}</p>`).join("")) : ""}
<div class="sigs"><div class="sig"><div class="line"></div><div class="mut">${esc(t("wo.signLine"))}</div></div><div class="sig"><div class="line"></div><div class="mut">${esc(t("wo.signDate"))}</div></div></div>`;
  const title = [`${t("wo.title")} ${w.number ?? ""}`.trim(), w.visitDay ? docDay(w.visitDay) : ""].filter(Boolean).join(" · ");
  // #4295: the head says the office's line — the crew calls the office, not the owner's cell from the «on documents» contacts
  const head = w.office ? { ...company, contacts: [], phone: w.office } : company;
  return docPage({ title, meta: [t("wo.noPrices")], footer: [title, company.name].filter(Boolean).join(" · "), company: head, body, opts });
}
