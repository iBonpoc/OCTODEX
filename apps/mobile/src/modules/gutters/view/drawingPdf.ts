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
import type { GutterRulesOverride } from "@octo/estimating-engine";
import type { DictKey } from "@/i18n";
import { docPageLabel, type DocOpts } from "@/features/docPdf";
import { esc, mapLink, sheetPage } from "@/features/docSheet";
import type { PortalData } from "@/cloud/portal";
import { aboutOf } from "../photoParts";
import { ABOUT, fmtLen, type LenFormat } from "../canvas/format";
import type { Drawing } from "../geometry";
import { gutterWord } from "../openText";
import { blueprint } from "./blueprint";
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
  /** the rules `spec` was counted by (the estimate's version): the downspouts' lengths on the sheet */
  rules?: GutterRulesOverride | null;
}

export function drawingPdfHtml(x: DrawingPdfInput): string {
  const { t, spec } = x;
  const crew = x.kind === "crew";
  const fmt = x.fmt ?? "ftin";
  const len = (inches: number) => fmtLen(inches, fmt);
  // the drawing as on paper (#739): the same sheet as «Просмотр замера», in this document's language
  const sheet = x.drawing.runs.length ? blueprint(x.drawing, t, { company: x.company.name, address: x.address ?? x.who, date: x.date, rough: x.rough, fmt, rules: x.rules }) : null;
  const th = (k: DictKey, cls = "") => `<th${cls ? ` class="${cls}"` : ""}>${esc(t(k))}</th>`;
  // «эт N» only when the drawing has more than one storey (#1275, #1766)
  const story = spec.manyStories;
  const gutterOf = (r: MeasureSpec["runs"][number]) => esc(gutterWord(t, r.size, word(t, `mod.gutters.pr.prof.${r.profile}`, r.profile)));
  // #3557: a length read off a photo is never written as exact — «≈» at it, one line under the table in this document's language
  const near = new Set(spec.runs.filter((r) => r.byPhoto).map((r) => r.n));
  const lenOf = (n: number, inches: number) => `${near.has(n) ? ABOUT : ""}${len(inches)}`;
  const runs = spec.runs
    .map(
      (r) =>
        `<tr><td>${r.n}</td>${crew ? `<td class="r">${esc(lenOf(r.n, r.backIn))}</td><td class="r"><b>${esc(lenOf(r.n, r.frontIn))}</b></td>` : `<td class="r">${esc(lenOf(r.n, r.backIn))}</td>`}${story ? `<td>${esc(t("mod.gutters.story", { n: r.story }))}</td>` : ""}<td>${esc(gutterOf(r))}</td><td>${esc(r.color ? word(t, `mod.gutters.attr.c.${r.color}`, r.color) : "")}</td></tr>`,
    )
    .join("");
  const runsTable = `<h2>${esc(t("mod.gutters.view.runs"))}</h2><table><tr>${th("mod.gutters.pdf.n")}${crew ? th("mod.gutters.pdf.wall", "r") + th("mod.gutters.pdf.face", "r") : th("mod.gutters.pdf.len", "r")}${story ? th("mod.gutters.pdf.story") : ""}${th("mod.gutters.pdf.gutter")}${th("mod.gutters.pdf.color")}</tr>${runs}</table>${near.size ? `<p>${esc(t("mod.gutters.pdf.byPhoto"))}</p>` : ""}`;
  const kindWord = (k: string) => t(k === "in" ? "mod.gutters.draw.cornerIn" : k === "out" ? "mod.gutters.draw.cornerOut" : "mod.gutters.draw.cornerBay");
  const corners = crew && spec.corners.length
    ? `<h2>${esc(t("mod.gutters.view.corners"))}</h2>${spec.corners
        .map((c) => `<p><b>${esc(t("mod.gutters.view.cornerTitle", { k: kindWord(c.kind), deg: c.angleDeg }))}</b><br>${c.runs.map((r) => esc(t("mod.gutters.view.cornerRun", { n: r.n, back: lenOf(r.n, r.backIn), front: lenOf(r.n, r.frontIn) }))).join("<br>")}</p>`)
        .join("")}`
    : "";
  const ds = spec.ds.length
    ? crew
      ? `<h2>${esc(t("mod.gutters.view.ds"))}</h2><table>${dsTotals(spec.ds)
          .map((g) => {
            // #1800 (founder 16.11: «водостоки — общее количество»): one row per kind — the supplier's name, which D's and
            // how many, the elbows, offsets and feet summed, the total length
            const v = partView(t, { key: "ds", kind: "material", attrs: { shape: g.shape, size: g.size, ...(g.dsStyle ? { dsStyle: g.dsStyle } : {}), ...(g.material ? { material: g.material } : {}), ...(g.color ? { color: g.color } : {}) } }, fmt);
            const what = [...v.props, `${dsNumbers(t, g.ns)} · ${partQty(t, { qty: String(g.ns.length), unit: "ea" }, fmt)}`].join(" · ");
            const how = [...(g.outlet ? [`${t("mod.gutters.pr.p.outlet")} ${sizeText(g.outlet)}`] : []), dsLine(t, { shape: g.shape, ...(g.bent ? { bent: true } : {}), elbows: g.elbows, offsets: g.offsets }), ...bottomsText((kind) => (PART_WORDS.has(kind) ? t(`mod.gutters.pr.p.${kind}` as DictKey) : word(t, `mod.gutters.attr.b.${kind}`, kind)), g.bottoms, fmt), ...g.typed.map((x) => `${t("mod.gutters.view.houseReal", { len: len(x.lengthIn) })}${x.qty > 1 ? ` × ${x.qty}` : ""}`)].filter(Boolean).join(" · ");
            return `<tr><td><b>${esc(v.title)}</b><br>${esc(what)}</td><td>${esc(how)}</td><td class="r">${esc(len(g.orderIn))}</td></tr>`;
          })
          .join("")}</table>`
      : `<p>${esc(t("mod.gutters.pdf.dsCount", { n: spec.ds.length }))}</p>`
    : "";
  // #4160: an outlet only — its own rows for the crew: «O1 · Outlet 2×3 · Gutter № 1», and in words that there is no pipe to put
  const outlets = crew && spec.outlets.length
    ? `<h2>${esc(t("mod.gutters.outlet.list"))}</h2><table>${spec.outlets
        .map((o) => `<tr><td><b>${esc(t("mod.gutters.outlet.no", { n: o.n }))}</b> · ${esc(t("mod.gutters.outlet.what", { size: sizeText(o.size), run: o.run }))}${o.screen ? ` · ${esc(t("mod.gutters.attr.outletScreen"))}` : ""}${o.splashOn ? ` · <b>${esc(t("mod.gutters.outlet.splashCrew", { n: o.splashOn }))}</b>` : ""}</td><td><b>${esc(t("mod.gutters.outlet.crew"))}</b></td></tr>`)
        .join("")}</table>`
    : "";
  const partsTable = crew && spec.parts.length
    ? `<h2>${esc(t("mod.gutters.view.parts"))}</h2><table>${partGroups(t, spec.parts, fmt, aboutOf(x.drawing.runs))
        .map(
          // three groups (#1766, DS §8.14): the group's common properties once, then a row per part
          (g) =>
            `<tr class="grp"><td colspan="2">${esc([g.title, ...g.common].join(" · "))}</td></tr>${g.rows
              .map((r) => `<tr><td><b>${esc(r.title)}</b>${r.props.length ? `<br>${esc(r.props.join(" · "))}` : ""}</td><td class="r">${esc(r.qty)}</td></tr>`)
              .join("")}`,
        )
        .join("")}</table>`
    : "";
  // #4333 (founder 13.12): the client's document ends with the specification — what goes on the house, no prices (the crew's has
  // its full parts list above)
  const specRows = crew ? [] : pdfSpecRows(t, spec, fmt);
  const specTable = specRows.length
    ? `<h2>${esc(t("mod.gutters.pdf.spec"))}</h2><table>${specRows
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
  const whoWhere = x.who || x.address ? `<section class="block"><h2>${esc(t("doc.job"))}</h2><div>${x.who ? `<b>${esc(x.who)}</b>` : ""}${x.who && x.address ? "<br>" : ""}${x.address ? mapLink([x.address]) : ""}</div></section>` : "";
  // each table its own block of v7 (DS §19.2б п.2): a line and air between them, the heading kept with its table; a long
  // table runs on to the next sheet (`flow`), its head repeated
  const tables = [runsTable + (crew ? "" : ds), corners, crew ? ds : "", chains, outlets, partsTable, specTable]
    .filter(Boolean)
    .map((b) => `<section class="block flow">${b}</section>`)
    .join("");
  return sheetPage({
    lang: x.opts?.lang ?? "en",
    kind: title,
    dateLine: `${t("mod.gutters.pdf.date")}: ${x.date}`,
    company: x.company,
    pageLabel: docPageLabel(t as never),
    family: crew ? "work" : "client",
    blocks: [whoWhere, sheet ? `<div class="attach">${sheetSvg(sheet)}</div>` : "", tables ? `<div class="attach">${tables}</div>` : ""],
  });
}

export const drawingPdfName = (kind: "client" | "crew", t: Tr, who?: string) =>
  [t(kind === "crew" ? "mod.gutters.pdf.titleCrew" : "mod.gutters.pdf.title"), who].filter(Boolean).join(" ").replace(/[\\/:*?"<>|]/g, "").trim();
