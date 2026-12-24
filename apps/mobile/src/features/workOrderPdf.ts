/**
 * #4260 «Наряд» — the job's PDF for the crew and a subcontractor (founder 12.12, #4093 п.4): where, how to get in, whom to call,
 * what to do, the checklist and the notes — and NO money at all: no sums, no unit prices, no cost, no margin, no totals, for any role.
 * In the crew's language (#4901: `language` — the first of the crew whose app language is known), else the maker's (as the module crew
 * PDF). What the maker may not see stays out: the gate code only by `canSeeGateCode` (a tech or sales only on a visit there today or
 * tomorrow — else «on the visit day»), the client's phone only to a role that sees the job's client, other people's private notes never.
 * Pure: `workOrderData` decides what goes in (tested, `test/workOrderPdf.test.ts`); `workOrderHtml` only draws it.
 */
import { joinAddress } from "@/features/addressLine";
import type { DB, ID, Role } from "@/data/types";
import type { Mode } from "@/data/store";
import { findJob } from "@/data/jobs";
import { canSeeJob } from "@/features/access";
import { linesOf } from "@/features/jobLines";
import { canSeeGateCode } from "@/features/properties";
import { memberName } from "@/features/team";
import type { PortalData } from "@/cloud/portal";
import { tFor, type DocLang } from "@/i18n/translate";
import { docDay, docPageLabel, docTime, type DocOpts } from "./docPdf";
import { getZone, zonedFormat } from "./zone";
import { block, esc, keyBlock, mapLink, parties, sheetPage, sheetTable, telLink } from "./docSheet";

/** a ticked box's mark */
const CHECK = `<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 5.5 4 8 8.5 2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`;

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
  /** #4901 (rule 7: to the crew — the worker's language): the language of the first of the crew whose language is known
   *  (Member.language — their app's); none — the paper is in the language of the one who prints it */
  language?: DocLang;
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
        return { name: l.name, qty: l.quantity, unit: l.unit || item?.unit || undefined, description: l.description || undefined, material: l.material || item?.kind === "material" || undefined };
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
  const crewIds = next ? next.assigneeIds ?? (next.techId ? [next.techId] : []) : [];
  // #4901: a stable order — the visit's lead tech first, then the crew as listed; the first whose language is known
  const langOrder = next ? [...new Set([...(next.techId ? [next.techId] : []), ...crewIds])] : [];
  const crewLanguage = langOrder.map((id) => db.members.find((m) => m.id === id)?.language).find((l): l is DocLang => !!l);
  return {
    number: j.number,
    title: j.title,
    address: joinAddress(p?.address, p?.city) ?? "",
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
    crew: crewIds.map((id) => memberName(db, id, "—")).filter((x): x is string => !!x),
    ...(crewLanguage ? { language: crewLanguage } : {}),
    office: db.company?.phone?.trim() || undefined,
    visitDay: asked ? asked.start : undefined,
  };
}

const end = (start: string, minutes: number) => new Date(new Date(start).getTime() + minutes * 60_000).toISOString();

/**
 * #4852 PR4 (DS §19.2б): the paper itself, v7 — the work family, black on white; only what `workOrderData` let in. The key block —
 * when (the day, the window, the crew); the address with the access and the gate code, and whom to call (links); the work and the
 * materials, each line with a box to tick; the checklist; the notes; two signatures — the crew's «done» and the client's «accepted»
 * — kept with the last section. No money anywhere.
 */
export function workOrderHtml(w: WorkOrder, company: PortalData["company"], opts: DocOpts & { lang: DocLang }): string {
  const t = tFor(opts.lang);
  const window = w.when && !w.when.allDay ? `${docTime(w.when.start)}–${docTime(end(w.when.start, w.when.minutes))}` : "";
  const crew = w.crew.length ? `${esc(t("wo.crew"))}: <b>${esc(w.crew.join(", "))}</b>` : "";
  // the day with its weekday, as the purchase order's (design and CRM review), in the paper's language on the company's day
  const day = (iso: string) => `${zonedFormat(getZone(), { weekday: "short" }, opts.lang).format(new Date(iso))}, ${docDay(iso)}`;
  // the job's name is a line of the key block — never the big figure (a long name would leave the sheet; code review)
  const lines = [`<div class="due"><b>${esc(w.title)}</b></div>`, window ? `<div class="due">${esc(window)}</div>` : "", crew ? `<div class="due">${crew}</div>` : ""].join("");
  const key = keyBlock({ label: t("doc.wo.when"), fig: w.when ? day(w.when.start) : t("doc.wo.notScheduled"), lines });
  const place = [
    w.address ? mapLink([w.address]) : esc(t("wo.none")),
    w.access ? esc(w.access) : "",
    w.gate ? `${esc(t("wo.gate"))}: <b>${esc(w.gate)}</b>` : "",
    w.gateLater ? `<span class="s">${esc(t("wo.gateLater"))}</span>` : "",
  ].filter(Boolean).join("<br>");
  const people = [
    w.contact ? `${esc(t("wo.client"))}: ${esc(w.contact.name)}${w.contact.phone ? ` &nbsp;·&nbsp; ${telLink(w.contact.phone)}` : ""}` : "",
    w.office ? `${esc(t("wo.office"))}: ${telLink(w.office)}` : "",
  ].filter(Boolean).join("<br>");
  const box = (done = false) => `<span class="box">${done ? CHECK : ""}</span>`;
  const table = (ls: WorkOrder["lines"]) =>
    sheetTable({
      cols: ["c", "", "q"],
      head: ["", t("wo.item"), t("wo.qty")],
      num: 1,
      cls: "flush",
      rows: ls.map((l) => ({ cells: [box(), `${esc(l.name)}${l.description ? `<div class="d">${esc(l.description)}</div>` : ""}`, esc([l.qty, l.unit].filter(Boolean).join(" "))] })),
    });
  const work = w.lines.filter((l) => !l.material);
  const mats = w.lines.filter((l) => l.material);
  const checklist = w.checklist.length
    ? block(t("wo.checklist"), sheetTable({ cols: ["c", ""], head: ["", ""], num: 0, cls: "flush", rows: w.checklist.map((i) => ({ cells: [box(i.done), esc(i.label)] })) }))
    : "";
  const notes = w.notes.length ? block(t("wo.notes"), `<div class="txt">${esc(w.notes.join("\n\n"))}</div>`) : "";
  // CRM review: a name to read under every signature — «print name and sign»
  const sig = (label: string) =>
    `<div class="sig"><div class="ln"></div><div class="ln"></div><div class="s">${esc(label)}<br>${esc(t("doc.wo.printSign"))}</div><div class="s">${esc(t("wo.signDate"))}</div></div>`;
  const signatures = block(t("doc.wo.signoff"), `<div class="sigs">${sig(t("wo.signCrew"))}${sig(t("wo.signClient"))}</div>`);
  // #4384: the last section stays with the signatures — they never stand alone on a page
  const last = notes || checklist;
  const title = [w.number, w.visitDay ? docDay(w.visitDay) : ""].filter(Boolean).join(" · ");
  // #4295: the head says the office's line — the crew calls the office, not the owner's cell from the «on documents» contacts
  const headCo = w.office ? { ...company, contacts: [], phone: w.office } : company;
  return sheetPage({
    lang: opts.lang,
    kind: t("wo.title"),
    number: title || undefined,
    dateLine: t("wo.noPrices"),
    company: headCo,
    pageLabel: docPageLabel(t),
    family: "work",
    blocks: [
      key,
      parties([[t("wo.address"), place || esc(t("wo.none"))], [t("wo.contact"), people || esc(t("wo.none"))]]),
      block(t("wo.lines"), work.length ? table(work) : `<p class="s">${esc(t("wo.none"))}</p>`, "flow"),
      mats.length ? block(t("wo.materials"), table(mats), "flow") : "",
      notes ? checklist : "",
      `<div class="end">${last}${signatures}</div>`,
    ],
  });
}
