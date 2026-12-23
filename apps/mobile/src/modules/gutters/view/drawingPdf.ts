/**
 * «Чертёж в PDF» (founder 09.11, #509; spec 33 П20.25 п.4): two documents of a measurement from «Просмотр замера».
 * - for the client: the drawing and the gutters with their lengths, storey, profile and colour — no prices, no cut,
 *   in the CLIENT's language (rule 7: tFor(clientLangOf)); at the end the specification (#4333, view/pdfSpec.ts);
 * - for the crew: the drawing, every gutter along the wall and along the face, the corners' cut, the downspouts'
 *   fittings and the parts with their quantities — in the app's language (the company's own people).
 * The drawing is the sheet «как на бумаге» (#739, view/blueprint.ts) — the same one «Просмотр замера» shows — drawn by
 * the core (sheetSvg): the storey is a word («эт 2»), never a colour (rule 2). The page shell is the core's v7 sheet (#4914: `sheetPage`,
 * DS §19.2б — the company's head, the footer on every page; the drawing and the tables as a module's pages `.attach`, as the appendices of an
 * estimate, #4852): the client's family for the client, the work family for the crew.
 */
import type { DictKey } from "@/i18n";
import { docPageLabel, type DocOpts } from "@/features/docPdf";
import { cutSheet as CUT } from "@octo/design-tokens";
import { esc, mapLink, sheetPage } from "@/features/docSheet";
import type { PortalData } from "@/cloud/portal";
import { fmtLen, type LenFormat } from "../canvas/format";
import type { CornerChoice, Drawing } from "../geometry";
import { blueprint } from "./blueprint";
import { cutCards, cutCardsHtml, cutCols, cutCss, keyPlan } from "./cutSheet";
import { sheetSvg } from "@/features/docPages";
import { dsLine, PART_WORDS, partQty, partView, sizeText } from "../prices";
import { bottomsText, dsNumbers, dsTotals, partGroups, type MeasureSpec } from "./spec";
import { pdfSpecRows } from "./pdfSpec";

type Tr = (key: DictKey, params?: Record<string, string | number>) => string;

/** a dictionary word, or the value itself when the company named it its own way (a colour of its own) */
const word = (t: Tr, key: string, raw: string) => {
  const v = t(key as DictKey);
  return v === key ? raw : v;
};

export interface DrawingPdfInput {
  kind: "client" | "crew";
  drawing: Drawing;
  spec: MeasureSpec;
  /** the client's language for «client», the app's for «crew» */
  t: Tr;
  opts: DocOpts;
  company: PortalData["company"];
  /** who and where: the client's or lead's name, the address */
  who?: string;
  address?: string;
  /** measured roughly: «measure again before cutting» */
  rough: boolean;
  /** today, as the document's date (US format) */
  date: string;
  /** the company's format of lengths (#1092): feet-inches when not said */
  fmt?: LenFormat;
  /** how the company makes a corner that says nothing itself (#5173: the crew's cards name it); none — cut on site */
  corner?: CornerChoice["method"];
}

/** the client's list of gutters longer than this stands in two columns (#5173) */
const RUNS_ONE_COLUMN = 12;
/** a page's height for the blocks, and what the client's page has besides the drawing and the rows (head, who and where, headings), points */
const PAGE_PT = 750, CLIENT_REST_PT = 260;

export function drawingPdfHtml(x: DrawingPdfInput): string {
  const { t, spec } = x;
  const crew = x.kind === "crew";
  const fmt = x.fmt ?? "ftin";
  const len = (inches: number) => fmtLen(inches, fmt);
  // the drawing as on paper (#739): the same sheet as «Просмотр замера», in this document's language
  // #5173 (founder 23.12): the crew's — a small plan and cards (view/cutSheet.ts). The client keeps the big sheet while the small plan
  // would not save a page
  const paper = !crew && x.drawing.runs.length ? blueprint(x.drawing, t, { company: x.company.name, address: x.address ?? x.who, date: x.date, rough: x.rough, fmt }) : null;
  const small = x.drawing.runs.length ? keyPlan(x.drawing, t, fmt) : null;
  const specRows = crew ? [] : pdfSpecRows(t, spec, fmt);
  const two = spec.runs.length > RUNS_ONE_COLUMN;
  const half = two ? Math.ceil(spec.runs.length / 2) : spec.runs.length;
  const pages = (h: number) => Math.ceil((h + CLIENT_REST_PT + (half + specRows.length) * CUT.lineH) / PAGE_PT);
  const plan = crew || (paper && small && pages(small.h) < pages((paper.h / paper.w) * CUT.sheetW)) ? small : null;
  const sheet = plan ?? paper;
  const th = (k: DictKey, cls = "") => `<th${cls ? ` class="${cls}"` : ""}>${esc(t(k))}</th>`;
  // «эт N» only when the drawing has more than one storey (#1275, #1766)
  const story = spec.manyStories;
  const gutterOf = (r: MeasureSpec["runs"][number]) => `${esc(sizeText(r.size))} ${word(t, `mod.gutters.pr.prof.${r.profile}`, r.profile)}`;
  const runCells = (r: (typeof spec.runs)[number]) =>
    `<td>${r.n}</td><td class="r">${esc(len(r.backIn))}</td>${story ? `<td>${esc(t("mod.gutters.story", { n: r.story }))}</td>` : ""}<td>${esc(gutterOf(r))}</td><td>${esc(r.color ? word(t, `mod.gutters.attr.c.${r.color}`, r.color) : "")}</td>`;
  const runHead = `${th("mod.gutters.pdf.n")}${th("mod.gutters.pdf.len", "r")}${story ? th("mod.gutters.pdf.story") : ""}${th("mod.gutters.pdf.gutter")}${th("mod.gutters.pdf.color")}`;
  // #5173: a long list stands in two columns — thirty rows one under another took a page
  const runs = spec.runs.slice(0, half).map((r, i) => {
    const r2 = two ? spec.runs[half + i] : undefined;
    return `<tr>${runCells(r)}${r2 ? runCells(r2) : two ? "<td></td>".repeat(story ? 5 : 4) : ""}</tr>`;
  }).join("");
  const runsTable = `<h2>${esc(t("mod.gutters.view.runs"))}</h2><table class="cut-s"><tr>${runHead}${two ? runHead : ""}</tr>${runs}</table>`;
  // the crew: a card a gutter that is cut its own way — both lengths, the ends, the outlets (it was a table and a list of corners)
  const cards = crew ? cutCards(x.drawing, t, x.corner) : [];
  const cut = cards.length ? cutCardsHtml(cards, t, fmt, story) : "";
  const ds = spec.ds.length
    ? crew
      ? `<h2>${esc(t("mod.gutters.view.ds"))}</h2>${cutCols([{ cells: dsTotals(spec.ds)
          .map((g) => {
            // #1800 (founder 16.11: «водостоки — общее количество»): one row per kind — the supplier's name, which D's and
            // how many, the elbows, offsets and feet summed, the total length
            const v = partView(t, { key: "ds", kind: "material", attrs: { shape: g.shape, size: g.size, ...(g.dsStyle ? { dsStyle: g.dsStyle } : {}), ...(g.material ? { material: g.material } : {}), ...(g.color ? { color: g.color } : {}) } }, fmt);
            const what = [...v.props, `${dsNumbers(t, g.ns)} · ${partQty(t, { qty: String(g.ns.length), unit: "ea" }, fmt)}`].join(" · ");
            const how = [...(g.outlet ? [`${t("mod.gutters.pr.p.outlet")} ${sizeText(g.outlet)}`] : []), dsLine(t, { shape: g.shape, ...(g.bent ? { bent: true } : {}), elbows: g.elbows, offsets: g.offsets }), ...bottomsText((kind) => (PART_WORDS.has(kind) ? t(`mod.gutters.pr.p.${kind}` as DictKey) : word(t, `mod.gutters.attr.b.${kind}`, kind)), g.bottoms, fmt)].filter(Boolean).join(" · ");
            return { title: v.title, qty: len(g.lengthIn), lines: [what, how] };
          }) }])}`
      : `<p>${esc(t("mod.gutters.pdf.dsCount", { n: spec.ds.length }))}</p>`
    : "";
  // #4160: an outlet only — its own rows for the crew: «O1 · Outlet 2×3 · Gutter № 1», and in words that there is no pipe to put
  const outlets = crew && spec.outlets.length
    ? `<h2>${esc(t("mod.gutters.outlet.list"))}</h2>${cutCols([{ cells: spec.outlets.map((o) => ({
        title: `${t("mod.gutters.outlet.no", { n: o.n })} · ${t("mod.gutters.outlet.what", { size: sizeText(o.size), run: o.run })}`,
        lines: [o.screen ? t("mod.gutters.attr.outletScreen") : ""],
        strong: [t("mod.gutters.outlet.crew"), ...(o.splashOn ? [t("mod.gutters.outlet.splashCrew", { n: o.splashOn })] : [])],
      })) }])}`
    : "";
  // three groups (#1766, DS §8.14), three parts in a row (#5173: a part a row took two pages)
  const partsTable = crew && spec.parts.length
    ? `<h2>${esc(t("mod.gutters.view.parts"))}</h2>${cutCols(partGroups(t, spec.parts, fmt).map((g) => ({ head: [g.title, ...g.common].join(" · "), cells: g.rows.map((r) => ({ title: r.title, qty: r.qty, lines: [r.props.join(" · ")] })) })))}`
    : "";
  // #4333 (founder 13.12): the client's document ends with the specification — what goes on the house, no prices (the crew's has
  // its full parts list above)
  const specTable = specRows.length
    ? `<h2>${esc(t("mod.gutters.pdf.spec"))}</h2><table class="cut-s cut-t"><colgroup><col><col><col></colgroup>${specRows
        // one line a row, the group named once in its first column (#2416: 15–20 gutters still on 1–2 pages)
        .map((r, i) => `<tr><td>${i === 0 || specRows[i - 1]!.group !== r.group ? `<b>${esc(t(`mod.gutters.pdf.specG.${r.group}` as DictKey))}</b>` : ""}</td><td>${esc([r.title, ...r.props].join(" · "))}</td><td class="r">${esc(r.qty)}</td></tr>`)
        .join("")}</table>`
    : "";
  const title = t(crew ? "mod.gutters.pdf.titleCrew" : "mod.gutters.pdf.title");
  // #495 а PR-2: the rain chains — their own rows (no size, elbows or bottom): «Downspout 1 · Rain Chain» and its length · storey
  const chainWord = t("mod.gutters.attr.kind.chain").replace("\n", " ");
  const chains = spec.chains?.length
    ? `<h2>${esc(chainWord)}</h2><table>${spec.chains
        .map((c) => `<tr><td><b>${esc(t("mod.gutters.view.houseDs", { n: c.n }))}</b> · ${esc(chainWord)}</td><td>${story ? esc(t("mod.gutters.story", { n: c.story })) : ""}</td><td class="r">${esc(len(c.lengthIn))}</td></tr>`)
        .join("")}</table>`
    : "";
  // who and where under the head (the address a map link, DS §19.2б п.2); the drawing, then the tables — a module's pages (`.attach`)
  const whoWhere = x.who || x.address ? `<section class="block">${crew ? "" : `<h2>${esc(t("doc.job"))}</h2>`}<div>${x.who ? `<b>${esc(x.who)}</b>` : ""}${x.who && x.address ? (crew ? " · " : "<br>") : ""}${x.address ? mapLink([x.address]) : ""}</div></section>` : "";
  // each table its own block of v7 (DS §19.2б п.2): a line and air between them, the heading kept with its table; a long
  // table runs on to the next sheet (`flow`), its head repeated
  const tables = [crew ? cut : runsTable + ds, crew ? ds : "", chains, outlets, partsTable, specTable]
    .filter(Boolean)
    .map((b) => `<section class="block flow${crew ? " cut-b" : ""}">${b}</section>`)
    .join("");
  return sheetPage({
    lang: x.opts?.lang ?? "en",
    kind: title,
    dateLine: `${t("mod.gutters.pdf.date")}: ${x.date}`,
    company: x.company,
    pageLabel: docPageLabel(t as never),
    family: crew ? "work" : "client",
    blocks: [whoWhere, cutCss, sheet ? `<div class="attach">${sheetSvg(sheet)}</div>` : "", tables ? `<div class="attach">${tables}</div>` : ""],
  });
}

export const drawingPdfName = (kind: "client" | "crew", t: Tr, who?: string) =>
  [t(kind === "crew" ? "mod.gutters.pdf.titleCrew" : "mod.gutters.pdf.title"), who].filter(Boolean).join(" ").replace(/[\\/:*?"<>|]/g, "").trim();
