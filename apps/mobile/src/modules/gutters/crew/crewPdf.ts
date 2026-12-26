/**
 * #5173 «Лист для бригады» on paper: one A4 / Letter page for an ordinary house, two at most (docs/specs/91; e2e 5490 counts the pages).
 * The work family of the documents (black on white, DS §19.2б), in the crew's language; the same sheet as the screen (crewSheet.ts).
 * The gate code is NOT printed — «Код — в приложении»: a paper is left in a truck, and the app shows the code to whom it may.
 */
import { print as P } from "@octo/design-tokens";
import type { PortalData } from "@/cloud/portal";
import { docDay, docPageLabel, docTime } from "@/features/docPdf";
import { ownSheetSvg } from "@/features/docPages";
import { esc, mapLink, sheetPage, telLink } from "@/features/docSheet";
import { tFor, type DocLang } from "@/i18n/translate";
import { crewPlan } from "./crewPlan";
import { lengthNote, type CrewRow, type CrewSheet } from "./crewSheet";

/** the plan on the paper: units across the page and the tallest it may be; a house with longer lists gives them the room of its
 *  plan (a row — `PLAN_ROW` units), so that the last two lines never go to a page of their own */
const PLAN_W = 560, PLAN_H = 300, PLAN_LEAST = 230, PLAN_ROW = 10, ROWS = 6;
/** a unit of the plan is ~0.94 pt here: laid out by this much wider its smallest sign is still 9 pt (gutters.md §19а) */
const PLAN_MOST = 1.15;
const planH = (rows: number) => Math.max(PLAN_LEAST, PLAN_H - PLAN_ROW * Math.max(0, rows - ROWS));
const D = P.doc, mm = (n: number) => `${n}mm`, pt = (n: number) => `${n}pt`;
const CSS = `<style>
.cw h2{font-size:${pt(D.fontPt.small)};letter-spacing:.04em;text-transform:uppercase;margin:0 0 ${mm(D.headingGapMm / 2)}}
.cw section{margin-top:${mm(D.blockPadMm)};break-inside:avoid}
.cw .big{font-size:${pt(D.fontPt.heading)};font-weight:700}
.cw .note1{border:${pt(D.strongRulePt)} solid ${D.work.ink};padding:${mm(D.headingGapMm)} ${mm(D.blockPadMm)};font-weight:700;margin-top:${mm(D.blockPadMm)}}
.cw table{width:100%;border-collapse:collapse;margin:0}
.cw td{padding:${mm(D.cellPadMm / 2)} ${mm(D.headingGapMm)} ${mm(D.cellPadMm / 2)} 0;border-bottom:${pt(D.rulePt)} solid ${D.work.ink};vertical-align:top}
.cw td.n{width:${mm(D.wayLabelMm)};font-weight:700;text-align:left}
.cw td.v{text-align:right;white-space:nowrap;font-weight:700;padding-right:0}
.cw .take{column-count:3;column-gap:${mm(D.colGapMm / 2)}}
.cw .take div{display:flex;gap:${mm(D.headingGapMm / 2)};align-items:baseline;break-inside:avoid;font-size:${pt(D.fontPt.body)};padding:${mm(D.cellPadMm / 4)} 0}
.cw .take div span{flex:1;min-width:0}
.cw .take div b{white-space:nowrap}
.cw .bx{display:inline-block;box-sizing:border-box;flex:none;width:${mm(D.boxMm * 0.65)};height:${mm(D.boxMm * 0.65)};border:${pt(D.strongRulePt)} solid ${D.work.ink};vertical-align:middle;margin-right:${mm(D.headingGapMm / 2)}}
.cw .keep{break-inside:avoid}
.cw ul{margin:0;padding-left:${mm(D.boxMm)}}
</style>`;

export function crewSheetHtml(x: CrewSheet, company: PortalData["company"], lang: DocLang): string {
  const t = tFor(lang), h = x.head;
  const sec = (title: string, body: string) => (body ? `<section><h2>${esc(title)}</h2>${body}</section>` : "");
  /** the words the crew looks for — bold: the size, the colour, «only comes off» */
  const strong = (r: CrewRow) => (r.strong ?? []).reduce((h, w) => h.replace(esc(w), `<b>${esc(w)}</b>`), esc(r.text));
  // the estimate's own lines have no number: their name takes the width
  const lines = (rows: CrewRow[]) => (rows.length ? `<table>${rows.map((r) => `<tr><td><b>${esc(r.mark)}</b>${r.text ? ` · ${esc(r.text)}` : ""}</td><td class="v">${esc(r.value)}</td></tr>`).join("")}</table>` : "");
  const table = (rows: CrewRow[]) => (rows.length ? `<table>${rows.map((r) => `<tr><td class="n">${esc(r.mark)}</td><td>${strong(r)}</td><td class="v">${esc(r.value)}</td></tr>`).join("")}</table>` : "");
  const code = h.gate || h.gateLater ? t("mod.gutters.crew.codeInApp") : "";
  const access = [h.access, code].filter((w): w is string => !!w).map((w) => `<div>${esc(w)}</div>`).join("");
  const phone = (label: string, tel?: string) => (label || tel ? `<div>${[esc(label), tel ? `<b>${telLink(tel)}</b>` : ""].filter(Boolean).join(" · ")}</div>` : "");
  const when = h.when ? [docDay(h.when.start), h.when.allDay ? "" : docTime(h.when.start)].filter(Boolean).join(", ") : t("doc.wo.notScheduled");
  const top = `<div class="two"><div><h2>${esc(t("wo.address"))}</h2><div class="big">${h.address ? mapLink([h.address]) : esc(t("wo.none"))}</div>${phone(h.contact?.name ?? "", h.contact?.phone)}${h.office ? phone(t("wo.office"), h.office) : ""}</div>
<div><h2>${esc(t("wo.when"))}</h2><div class="big">${esc(when)}</div>${access ? `<section><h2>${esc(t("mod.gutters.crew.access"))}</h2>${access}</section>` : ""}</div></div>`;
  const houses = x.houses.map((o) => {
    const plan = crewPlan(o.drawing, { w: PLAN_W, maxH: planH(o.strip.length + o.put.length + (x.byEstimate?.length ?? 0) + x.also.length + x.changes.length), lengths: true, most: PLAN_MOST }, o);
    const lost = plan?.noRoom.length ? `<div class="s">${esc(t("mod.gutters.crew.noRoom", { list: plan.noRoom.map((r) => `№\u00a0${r.n} ≈${r.ft}′`).join(", ") }))}</div>` : "";
    return `${o.label ? `<section><div class="big">${esc(o.label)}</div></section>` : ""}${plan ? `<section>${ownSheetSvg(plan)}<div class="s">${esc(o.legend)}</div>${lost}</section>` : ""}${sec(t("mod.gutters.crew.strip"), table(o.strip))}${sec(t("mod.gutters.crew.put"), table(o.put))}`;
  }).join("");
  const notes = sec(t("wo.notes"), h.notes.length ? `<ul>${h.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : "");
  const take = x.take.map((g) => sec(g.title, `<div class="take">${g.rows.map((r) => `<div><i class="bx"></i><span>${esc([r.title, r.note].filter(Boolean).join(", "))}</span><b>${esc(r.value)}</b></div>`).join("")}</div>`)).join("");
  const note = (a: string, b: string) => `<div class="note1">${esc(a)}. ${esc(b)}</div>`;
  const box = [
    x.unsigned ? note(t("mod.gutters.crew.unsigned"), t("mod.gutters.crew.unsignedHint")) : "",
    x.byEstimate ? note(t("mod.gutters.crew.differs"), t("mod.gutters.crew.differsHint")) : "",
    note(lengthNote(t, x).title, lengthNote(t, x).hint),
  ].join("");
  const job = h.number ? t("mod.gutters.crew.job", { n: h.number }) : h.title;
  return sheetPage({
    lang,
    kind: t("mod.gutters.crew.title"),
    dateLine: [job, h.crew.length ? `${t("wo.crew")}: ${h.crew.join(", ")}` : ""].filter(Boolean).join(" · "),
    // the crew calls the office's line, as on the work order (#4295)
    company: h.office ? { ...company, contacts: [], phone: h.office } : company,
    pageLabel: docPageLabel(t),
    family: "work",
    // two pages: the second begins with «Взять с собой», no part is torn in two
    blocks: [`${CSS}<div class="cw"><div class="keep">${top}${sec(t("mod.gutters.crew.changes"), lines(x.changes) + (x.changesAsk ? `<div class="s">${esc(t("mod.gutters.crew.changesAsk"))}</div>` : ""))}${box}${houses}${sec(t("mod.gutters.crew.byEst"), lines(x.byEstimate ?? []))}${sec(t("mod.gutters.crew.also"), lines(x.also))}${notes}</div><div class="keep">${take}</div></div>`],
  });
}

/** the file's name in the paper's language: «Лист для бригады JOB-0001» */
export const crewSheetName = (x: CrewSheet, lang: DocLang) => [tFor(lang)("mod.gutters.crew.title"), x.head.number].filter(Boolean).join(" ");
