/**
 * #5555 (DS §19.2а): a page of the client's document with a module's drawing over the photo of the house — its data and how every mark looks. The core does not know
 * what is drawn: the module gives lines, marks and words with the NAMES of their colours, and the table in words; what a name looks like is said here once
 * (`drawPhoto`), and both the phone (PhotoPageView.tsx) and the paper (`photoPageHtml`) draw exactly that. Nothing here is a colour, an address or markup from outside.
 * Pure and a leaf: no store, no runtime of the app.
 */
import { font, print as P } from "@octo/design-tokens";

const F = P.photo;

export const PHOTO_INKS = ["story1", "story2", "story3", "story4", "downspout", "corner"] as const;
export type PhotoInk = (typeof PHOTO_INKS)[number];
/** how a line looks besides its colour: a black-and-white print still tells the storeys apart */
export const PHOTO_LOOKS = ["plain", "core", "dots", "dashes"] as const;
export type PhotoLook = (typeof PHOTO_LOOKS)[number];

/** `opt` — what the client may add himself: the same colour, but the mark is hollow */
export type PhotoShape =
  /** `sw` — the whole width, `edge` — its dark outline on each side within it */
  | { t: "line"; x1: number; y1: number; x2: number; y2: number; sw: number; edge: number; ink: PhotoInk; look: PhotoLook; opt?: true }
  /** from a word to what it is about */
  | { t: "lead"; x1: number; y1: number; x2: number; y2: number }
  /** a round mark and a square one: `x`, `y` — the middle, `r` — half of its width */
  | { t: "dot" | "box"; x: number; y: number; r: number; ink: PhotoInk; opt?: true }
  /** a word on its plate; `x`, `y` — the plate's top left. `full` — the plate is of the colour (a number, not a length), else white with an edge of it */
  | { t: "word"; x: number; y: number; w: number; h: number; s: string; fs: number; ink: PhotoInk; full?: true };

/** the sign of a table's row, the same as on the drawing */
export type PhotoSign = { t: "line"; ink: PhotoInk; look: PhotoLook; opt?: true } | { t: "dot" | "box"; ink: PhotoInk; opt?: true };
/** words only: `note` — small, under the title; `more` — under the value; `sub` — a line under them; facts of one line are joined by `FACT_SEP`: a line that is too long is
 *  broken between two of them, and no dot is left at its end; `b` — the row says a total */
export const FACT_SEP = " · ";
export interface PhotoRow { sign?: PhotoSign; title: string; note?: string; value?: string; more?: string; sub?: string; b?: true }
/** a table; on the paper two stand side by side, a `wide` one takes the whole width, its rows go two in a line: the picture gets the room they leave */
export interface PhotoPart { title?: string; rows: PhotoRow[]; wide?: true }
/** one layout of the drawing; `parts` — what had no place on it: another width, other words */
export interface PhotoSheet { w: number; h: number; items: PhotoShape[]; parts?: PhotoPart[] }
export interface PhotoPage {
  title: string;
  /** the option of the estimate the page is of, when they differ (good / better / best): each has its own page */
  option?: { id: string; name: string };
  /** the marks may be not just what the estimate has: for whoever sends it (a warning before that), the page itself only does not say they are */
  unproven?: true;
  /** where the house is */
  where?: string;
  phone: PhotoSheet;
  paper: PhotoSheet;
  parts: PhotoPart[];
  /** the sentences under the tables; the first one is the main */
  /** the sentence of what is included; none — it is not proven, or nothing is */
  only?: string;
  notes: string[];
}

/* ---------------- how it looks ---------------- */

/** what is really drawn: four figures any painter has */
export type Figure =
  | { k: "line"; x1: number; y1: number; x2: number; y2: number; color: string; w: number; /** [on, off] with straight ends; none — round ends */ dash?: readonly [number, number] }
  | { k: "circle"; x: number; y: number; r: number; fill: string; /** none — a plain spot */ edge?: string; w: number }
  | { k: "rect"; x: number; y: number; w: number; h: number; round: number; fill: string; edge?: string; ew: number }
  /** the middle of the word, on its line */
  | { k: "text"; x: number; y: number; s: string; fs: number; color: string };

export const photoColor = (ink: PhotoInk): string => (ink === "downspout" ? F.downspout : ink === "corner" ? F.corner : F.story[Number(ink.slice(5)) - 1]!);
/** from the middle of a line of capitals and digits to the line they stand on, a share of the size (Inter: 0.727 / 2) */
const HALF_CAP = 0.364;

type Line = Extract<PhotoShape, { t: "line" }>;
const lineFigs = (l: Line, color: string, w: number, dash?: readonly [number, number]): Figure => ({ k: "line", x1: l.x1, y1: l.y1, x2: l.x2, y2: l.y2, color, w, ...(dash ? { dash } : {}) });
/** lines of one colour together: the outline of one never cuts the colour of the next at a corner */
function linesOf(ls: readonly Line[]): Figure[] {
  return [
    ...ls.map((l) => lineFigs(l, F.edge, l.sw)),
    ...ls.map((l) => lineFigs(l, photoColor(l.ink), l.sw - 2 * l.edge)),
    ...ls.flatMap((l) => (l.opt ? [lineFigs(l, P.paper, (l.sw - 2 * l.edge) * F.hollow)] : [])),
    ...ls.flatMap((l) => (l.look === "core" ? [lineFigs(l, F.edge, l.sw * F.core)] : l.look === "dots" ? [lineFigs(l, F.edge, l.sw * F.dotW, F.dot)] : l.look === "dashes" ? [lineFigs(l, F.edge, l.sw * F.dotW, F.dash)] : [])),
  ];
}

/** the marks as figures, in the order they lie on each other */
export function drawPhoto(items: readonly PhotoShape[]): Figure[] {
  const out: Figure[] = [];
  for (let i = 0; i < items.length; i++) {
    const p = items[i]!;
    switch (p.t) {
      case "line": {
        const same: Line[] = [p];
        for (let q = items[i + 1]; q?.t === "line" && q.ink === p.ink && q.opt === p.opt; q = items[i + 1]) { same.push(q); i++; }
        out.push(...linesOf(same));
        break;
      }
      case "lead":
        for (const [color, w] of [[F.edge, F.leadW + 2 * F.leadEdge], [P.paper, F.leadW]] as const) out.push({ k: "line", x1: p.x1, y1: p.y1, x2: p.x2, y2: p.y2, color, w });
        break;
      // (the edge is within the mark: it takes no more room than the layout gave it)
      case "dot": {
        out.push({ k: "circle", x: p.x, y: p.y, r: p.r - F.markW / 2, fill: photoColor(p.ink), edge: F.edge, w: F.markW });
        if (p.opt) out.push({ k: "circle", x: p.x, y: p.y, r: (p.r - F.markW) * F.hollow, fill: P.paper, w: 0 });
        break;
      }
      case "box": {
        const half = (p.r - F.markW) * F.hollow;
        out.push({ k: "rect", x: p.x - p.r + F.markW / 2, y: p.y - p.r + F.markW / 2, w: 2 * p.r - F.markW, h: 2 * p.r - F.markW, round: 0, fill: photoColor(p.ink), edge: F.edge, ew: F.markW });
        if (p.opt) out.push({ k: "rect", x: p.x - half, y: p.y - half, w: 2 * half, h: 2 * half, round: 0, fill: P.paper, ew: 0 });
        break;
      }
      case "word":
        out.push(
          { k: "rect", x: p.x, y: p.y, w: p.w, h: p.h, round: F.wordR, fill: p.full ? photoColor(p.ink) : P.paper, edge: p.full ? F.edge : photoColor(p.ink), ew: p.full ? F.wordFullW : F.wordW },
          { k: "text", x: p.x + p.w / 2, y: p.y + p.h / 2 + p.fs * HALF_CAP, s: p.s, fs: p.fs, color: P.ink },
        );
        break;
    }
  }
  return out;
}

/** a row's sign: the drawing's own mark, `swatchW` × `swatchH` */
export function drawSign(s: PhotoSign): Figure[] {
  const y = F.swatchH / 2, r = y;
  if (s.t === "line") { const e = F.swatchLine / 2; return drawPhoto([{ t: "line", x1: e, y1: y, x2: F.swatchW - e, y2: y, sw: F.swatchLine, edge: F.markW, ink: s.ink, look: s.look, ...(s.opt ? { opt: true } : {}) }]); }
  return drawPhoto([{ t: s.t, x: r, y, r, ink: s.ink, ...(s.opt ? { opt: true } : {}) }]);
}

/* ---------------- the paper ---------------- */

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
const n = (x: number) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : 0);
function figSvg(f: Figure): string {
  switch (f.k) {
    case "line": return `<line x1="${n(f.x1)}" y1="${n(f.y1)}" x2="${n(f.x2)}" y2="${n(f.y2)}" stroke="${f.color}" stroke-width="${n(f.w)}"${f.dash ? ` stroke-dasharray="${f.dash.map(n).join(" ")}"` : ` stroke-linecap="round"`}/>`;
    case "circle": return `<circle cx="${n(f.x)}" cy="${n(f.y)}" r="${n(f.r)}" fill="${f.fill}"${f.edge ? ` stroke="${f.edge}" stroke-width="${n(f.w)}"` : ""}/>`;
    case "rect": return `<rect x="${n(f.x)}" y="${n(f.y)}" width="${n(f.w)}" height="${n(f.h)}" rx="${n(f.round)}" fill="${f.fill}"${f.edge ? ` stroke="${f.edge}" stroke-width="${n(f.ew)}"` : ""}/>`;
    case "text": return `<text x="${n(f.x)}" y="${n(f.y)}" font-size="${n(f.fs)}" font-weight="${font.weight.semibold}" text-anchor="middle" fill="${f.color}">${esc(f.s)}</text>`;
  }
}

/** the option's name and the address, when there are */
export const underTitle = (pg: PhotoPage) => [pg.option?.name, pg.where].filter(Boolean).join(FACT_SEP);

/** the layout for a screen of this width: the widest one whose words come out no smaller than a phone's. (The paper of a tall photo is narrower than the phone's: blown up,
 *  its marks would cover the house) */
export const sheetFor = (pg: PhotoPage, w: number): PhotoSheet => (pg.paper.w > pg.phone.w && w * F.paper.fs >= pg.paper.w * F.phone.fs ? pg.paper : pg.phone);

/** the only pictures the page takes: a JPEG / PNG / WebP held in the document, or our own file by https */
export const photoSrc = (src: string | undefined): string | undefined =>
  src && (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(src) || /^https:\/\/[^\s"'<>\\]+$/.test(src)) ? src : undefined;

const signSvg = (s: PhotoSign) => `<svg viewBox="0 0 ${F.swatchW} ${F.swatchH}" aria-hidden="true">${drawSign(s).map(figSvg).join("")}</svg>`;
/** the facts of a line, each whole; the dots stand before them and are cut off at the start of a line (`photoCss`) */
const factsHtml = (s: string, a = "", b = "") => { const f = s.split(FACT_SEP); return `<div class="q fs"><div>${f.map((x, i) => `<span>${i ? "" : a}${esc(x)}${i === f.length - 1 ? b : ""}</span>`).join("")}</div></div>`; };
const rowHtml = (r: PhotoRow) =>
  `<div class="row${r.b ? " b" : ""}">${r.sign ? `<div class="g">${signSvg(r.sign)}</div>` : ""}<div class="w"><div>${esc(r.title)}</div>${r.note ? factsHtml(r.note, "(", ")") : ""}${r.sub ? factsHtml(r.sub) : ""}</div>` +
  (r.value || r.more ? `<div class="v">${r.value ? `<div>${esc(r.value)}</div>` : ""}${r.more ? `<div class="q">${esc(r.more)}</div>` : ""}</div>` : "") + `</div>`;
const partHtml = (p: PhotoPart) => (p.rows.length ? `<div class="p${p.wide ? " wide" : ""}">${p.title ? `<h3>${esc(p.title)}</h3>` : ""}${p.wide && p.rows.length > 1 ? `<div class="two">${p.rows.map(rowHtml).join("")}</div>` : p.rows.map(rowHtml).join("")}</div>` : "");

/**
 * The page on paper, its styles — `photoCss` in the document's stylesheet. `src` — the photo cut to the drawing's frame; none (it has not come, the file is gone) — the same
 * drawing on white paper, never an empty page. `head` — whose document it is and which: known when it is printed, not when the page is made.
 */
export function photoPageHtml(pg: PhotoPage, o: { src?: string; head?: { company: string; doc: string } } = {}): string {
  const { w, h, items, parts = [] } = pg.paper, src = photoSrc(o.src);
  const under = src
    ? `<image href="${esc(src)}" x="0" y="0" width="${n(w)}" height="${n(h)}" preserveAspectRatio="none"/><rect width="${n(w)}" height="${n(h)}" fill="${P.paper}" fill-opacity="${F.veil}"/>`
    : `<rect width="${n(w)}" height="${n(h)}" fill="${P.paper}"/>`;
  return `<div class="attach photo" style="break-before:page"><div class="ph"><div><h2>${esc(pg.title)}</h2>${underTitle(pg) ? factsHtml(underTitle(pg)) : ""}</div>` +
    (o.head ? `<div class="v"><div class="b">${esc(o.head.company)}</div><div class="q">${esc(o.head.doc)}</div></div>` : "") + `</div>` +
    `<svg class="pic${src ? "" : " bare"}" style="width:${n(Math.min(1, w / F.paper.w) * 100)}%" viewBox="0 0 ${n(w)} ${n(h)}" xmlns="http://www.w3.org/2000/svg">${under}${drawPhoto(items).map(figSvg).join("")}</svg>` +
    `<div class="ps">${[...pg.parts, ...parts].map(partHtml).join("")}</div>` +
    (pg.only || pg.notes.length ? `<div class="pn">${pg.only ? `<p class="b">${esc(pg.only)}</p>` : ""}${pg.notes.map((s) => `<p class="q">${esc(s)}</p>`).join("")}</div>` : "") + `</div>`;
}

/** a phone's px on paper */
const PT = 0.75;
/** the room of the dot between two facts, pt */
const DOTW = 8;
const D = P.doc, mm = (x: number) => `${x}mm`;

/* how high the page is without its picture, pt: counted, a phone has no paper to measure on. A little more than it is — the page must not go over to a second sheet */
const PT_MM = 72 / 25.4, SHEET_H = 792; // Letter: it is lower than A4, whoever prints on it gets one sheet too
const CH = 0.56; // a letter's width, a share of the type
const wraps = (s: string, w: number, fs: number) => Math.max(1, Math.ceil((Array.from(s).length * fs * CH) / w));
const rowH = (r: PhotoRow, w: number) => {
  const own = w - (r.sign ? F.swatchW * PT + D.cellPadHMm * PT_MM : 0) - (r.value || r.more ? 48 + D.cellPadHMm * PT_MM : 0), t = D.fontPt.body * D.lineHeight, q = F.paper.fs * D.lineHeight;
  return Math.max(wraps(r.title, own, D.fontPt.body) * t + (r.note ? wraps(r.note, own, F.paper.fs) * q : 0) + (r.sub ? wraps(r.sub, own, F.paper.fs) * q : 0), t + (r.more ? q : 0)) + 2 * D.cellPadHeadMm * PT_MM + 1;
};
/** the room left for the picture on one sheet of paper with these tables and sentences */
export function photoRoom(pg: Pick<PhotoPage, "parts" | "only" | "notes">): number {
  const half = (F.paper.w - D.colGapMm * PT_MM) / 2, q = F.paper.fs * D.lineHeight;
  const inTwo = (p: PhotoPart) => !!p.wide && p.rows.length > 1;
  const rowsH = (p: PhotoPart) => { const hs = p.rows.map((r) => rowH(r, p.wide && !inTwo(p) ? F.paper.w : half)); return hs.reduce((h, x, i) => h + (!inTwo(p) ? x : i % 2 ? 0 : Math.max(x, hs[i + 1] ?? 0)), 0); };
  const of = (p: PhotoPart) => (p.rows.length ? (p.title ? (D.blockPadMm + D.cellPadMm) * PT_MM + q : 0) + rowsH(p) : 0);
  let h = D.fontPt.title * 1.2 + q + 2 * D.headingGapMm * PT_MM + (pg.only || pg.notes.length ? D.blockPadMm * PT_MM : 0), beside = 0;
  for (const s of [pg.only ?? [], pg.notes].flat()) h += wraps(s, F.paper.w, D.fontPt.body) * D.fontPt.body * D.lineHeight;
  for (const p of pg.parts) {
    if (!p.rows.length) continue;
    if (p.wide) { h += beside + of(p); beside = 0; } else if (beside) { h += Math.max(beside, of(p)); beside = 0; } else beside = of(p);
  }
  return SHEET_H - (D.page.topMm + D.page.bottomMm) * PT_MM - P.block.footReservePt - h - beside;
}

/** `small` — the document's least type (an estimate: `contract.minPt`) */
export const photoCss = (small: number): string => `
.photo .ph { display: flex; justify-content: space-between; align-items: flex-end; column-gap: ${mm(D.headGapMm)}; margin-bottom: ${mm(D.headingGapMm)}; }
.photo .ph h2 { font-size: ${D.fontPt.title}pt; line-height: 1.2; margin: 0; }
.photo .fs { overflow: hidden; }
.photo .fs > div { display: flex; flex-wrap: wrap; margin-left: -${DOTW}pt; }
.photo .fs span { position: relative; padding-left: ${DOTW}pt; }
.photo .fs span::before { content: "·"; position: absolute; left: 0; width: ${DOTW}pt; text-align: center; }
.photo .q { font-size: ${small}pt; color: ${D.mut}; font-weight: 400; }
.photo .v { text-align: right; white-space: nowrap; flex: none; font-variant-numeric: tabular-nums; }
.photo .pic { display: block; height: auto; margin: 0 auto; box-sizing: border-box; border-radius: ${mm(D.keyRadiusMm)}; }
.photo .pic.bare { border: ${D.rulePt}pt solid ${D.line}; }
.photo .ps { display: grid; grid-template-columns: 1fr 1fr; column-gap: ${mm(D.colGapMm)}; margin-top: ${mm(D.headingGapMm)}; }
.photo .p { min-width: 0; }
.photo .p.wide { grid-column: 1 / -1; }
.photo .two { display: grid; grid-template-columns: 1fr 1fr; column-gap: ${mm(D.colGapMm)}; }
.photo h3 { margin: ${mm(D.blockPadMm)} 0 0; padding-bottom: ${mm(D.cellPadMm)}; font-size: ${small}pt; font-weight: 400; color: ${D.mut}; border-bottom: ${D.rulePt}pt solid ${D.line}; }
.photo .row { display: flex; column-gap: ${mm(D.cellPadHMm)}; padding: ${mm(D.cellPadHeadMm)} 0; border-bottom: ${D.rulePt}pt solid ${D.line}; break-inside: avoid; page-break-inside: avoid; }
.photo .row .w { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.photo .row .g { flex: none; }
.photo .row .g svg { display: block; width: ${F.swatchW * PT}pt; height: ${F.swatchH * PT}pt; margin-top: ${mm(D.linkOffsetMm)}; }
.photo .b { font-weight: 600; }
.photo .pn { margin-top: ${mm(D.blockPadMm)}; break-inside: avoid; page-break-inside: avoid; }`;
