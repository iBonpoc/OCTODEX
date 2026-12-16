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
import { docCards, docKeep, docNote, docSection, docSigs, docTable } from "./docBlocks";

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
  /** what to do: name, quantity, description — never a price; `material` — a thing to bring, not work (#4319: two lists) */
  lines: { name: string; qty: string; unit?: string; description?: string; material?: boolean }[];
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
    ? own.map((l) => {
        const item = db.catalog.find((c) => c.id === l.catalogItemId);
        return { name: l.name, qty: l.quantity, unit: item?.unit || undefined, description: l.description || undefined, material: item?.kind === "material" || undefined };
      })
    : (est?.lines ?? [])
        .filter((l) => !l.optional || !!docOf(l.name)?.selected)
        .map((l) => {
          const d = docOf(l.name);
          return { name: l.name, qty: l.qty, unit: d?.unit || undefined, description: d?.description || undefined, material: d?.group === "material" || undefined };
        });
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

/**
 * The paper itself — only what `workOrderData` let in, from the document blocks (#4319, DS §19.2а): three cards — the job (when,
 * crew), the address (access, the gate code), the people (the client, the office) — then the work and the materials, each line with
 * a box to tick, the checklist, the notes, and two signatures: the crew's «done» and the client's «accepted».
 */
export function workOrderHtml(w: WorkOrder, company: PortalData["company"], opts: DocOpts & { lang: DocLang }): string {
  const t = tFor(opts.lang);
  const when = w.when
    ? `${docDay(w.when.start)} · ${w.when.allDay ? "" : `${docTime(w.when.start)}–${docTime(end(w.when.start, w.when.minutes))}`}`.replace(/ · $/, "")
    : undefined;
  const cards = docCards([
    { label: t("wo.job"), lines: [w.title, when, w.crew.length ? `${t("wo.crew")}: ${w.crew.join(", ")}` : undefined] },
    {
      label: t("wo.address"),
      lines: [w.address || t("wo.none"), w.access, w.gate ? `${t("wo.gate")}: ${w.gate}` : undefined, w.gateLater ? t("wo.gateLater") : undefined],
    },
    {
      label: t("wo.contact"),
      lines: [w.contact ? `${t("wo.client")}: ${[w.contact.name, w.contact.phone?.replace(/-/g, "\u2011").replace(/ /g, "\u00a0")].filter(Boolean).join(" · ")}` : undefined, w.office ? `${t("wo.office")}: ${w.office}` : undefined],
    },
  ]);
  const head = ["", t("wo.item"), t("wo.qty")];
  const rows = (ls: WorkOrder["lines"]) => ls.map((l) => ({ cells: ["☐", l.name, [l.qty, l.unit].filter(Boolean).join(" ")], sub: l.description }));
  const work = w.lines.filter((l) => !l.material);
  const mats = w.lines.filter((l) => l.material);
  // the checklist is short and goes whole: never a heading and one item on a page and the rest on the next (design review #4384)
  const checklist = w.checklist.length ? docKeep(docSection(t("wo.checklist")), docTable({ rows: w.checklist.map((i) => ({ cells: [i.done ? "☑" : "☐", i.label] })), big: true })) : "";
  const body = [
    cards,
    docSection(t("wo.lines")),
    work.length ? docTable({ head, right: 1, rows: rows(work), big: true }) : `<p class="mut">${esc(t("wo.none"))}</p>`,
    mats.length ? docSection(t("wo.materials")) + docTable({ head, right: 1, rows: rows(mats), big: true }) : "",
    w.notes.length ? checklist : "",
    // #4384: the last section stays with the signatures — they never stand alone on a page
    docKeep(
      w.notes.length ? docNote(t("wo.notes"), w.notes.join("\n\n")) : checklist,
      docSigs([
        { label: t("wo.signCrew"), date: `${t("wo.signDate")}:` },
        { label: t("wo.signClient"), date: `${t("wo.signDate")}:` },
      ]),
    ),
  ].join("\n");
  const title = [`${t("wo.title")} ${w.number ?? ""}`.trim(), w.visitDay ? docDay(w.visitDay) : ""].filter(Boolean).join(" · ");
  // #4295: the head says the office's line — the crew calls the office, not the owner's cell from the «on documents» contacts
  const headCo = w.office ? { ...company, contacts: [], phone: w.office } : company;
  return docPage({ title, meta: [t("wo.noPrices")], footer: [title, company.name].filter(Boolean).join(" · "), company: headCo, body, opts });
}
