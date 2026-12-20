// Builds the "to be" A4 mockups: client family (estimate, long estimate, invoice in three colours, receipt) and work family (PO).
// node mocks.cjs <outDir>
const fs = require("fs");
const path = require("path");
const { toQR } = require("/home/user/octodex/node_modules/toqr");
const OUT = process.argv[2];

const usd = (c) => {
  const neg = c < 0; c = Math.abs(c);
  const s = (c / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (neg ? "−$" : "$") + s;
};
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
const tel = (p) => `<a href="tel:+1${p.replace(/\D/g, "")}">${esc(p)}</a>`;
const mail = (m) => `<a href="mailto:${m}">${esc(m).replace("@", "@<wbr>")}</a>`;
const map = (lines, sep = "<br>") => `<a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(lines.join(", "))}">${lines.map(esc).join(sep)}</a>`;
const web = (w) => `<a href="https://${w}">${esc(w)}</a>`;

/* contrast of a colour on white paper (WCAG): the document's name takes the brand colour only at ≥ 4.5 : 1 */
const lum = (hex) => {
  const c = hex.replace("#", "").match(/../g).map((x) => parseInt(x, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrastOnWhite = (hex) => 1.05 / (lum(hex) + 0.05);
const INK = "#15161A";
const titleColor = (brand) => (contrastOnWhite(brand) >= 4.5 ? brand : INK);
const markColor = (brand) => (contrastOnWhite(brand) >= 3 ? brand : INK);
const onBrand = (brand) => (contrastOnWhite(brand) >= 4.5 ? "#FFFFFF" : INK);

/* a real QR code (toqr, the encoder already in the repo's node_modules) as SVG */
function qrSvg(text) {
  const m = toQR(text);
  const n = Math.sqrt(m.length);
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y * n + x]) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  return `<svg class="qr" viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges" aria-hidden="true"><rect width="${n + 8}" height="${n + 8}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

const CO = {
  name: "Mitchell Home Services",
  addr: ["1180 E Walnut St", "Pasadena, CA 91106"],
  phone: "(626) 555-0187",
  email: "office@mitchellhomeservices.com",
  web: "mitchellhomeservices.com",
  lic: "CSLB Lic. #1048213 (B, C-43)",
};
const CLIENT = { name: "Daniel Ortega", phone: "(626) 555-0142", email: "d.ortega@example.com", addr: ["1420 Oak Grove Ave", "Pasadena, CA 91103"] };

// a company logo as the company would upload it (a simple mark), coloured by its brand
const logo = (color) =>
  `<svg class="logo" viewBox="0 0 48 48" aria-hidden="true"><rect x="0" y="0" width="48" height="48" rx="6" fill="${color}"/><path d="M10 26 24 14l14 12" fill="none" stroke="#fff" stroke-width="3.2" stroke-linejoin="round"/><path d="M15 24v12h18V24" fill="none" stroke="#fff" stroke-width="3.2"/><path d="M8 38h32" stroke="#fff" stroke-width="2.4"/></svg>`;

const FONT = `"Inter", -apple-system, "SF Pro Text", "Helvetica Neue", Arial, sans-serif`;
/* the document font, embedded (founder 20.12: Inter) — the same on iPhone, Android and every browser */
const FONTFACE = fs.readFileSync(path.join(__dirname, "inter.css"), "utf8");

/* the page frame shared by both families (as docPdf.ts today, #4352): the document sits in a one-cell table whose <tfoot> is an
   empty room repeated on every page; the footer line is position: fixed, so WebKit (iOS expo-print) and Chromium both print it
   on every page inside that room. Only the page number uses @page margin boxes (Chromium: web, Android; iOS prints none). */
const frameCss = (ink, mut, footPt) => `${FONTFACE}
@page { size: A4; margin: 12mm 16mm 10mm;
  @bottom-right { content: counter(page) " / " counter(pages); vertical-align: top; padding-top: 1mm; font: 400 ${footPt}pt/1 ${FONT}; color: ${mut}; } }
.frame { width: 100%; border-collapse: collapse; }
.frame > tbody > tr > td, .frame > tfoot > tr > td { padding: 0; border: 0; }
.frame > tfoot { display: table-footer-group; }
.frame > tbody > tr, .frame > tfoot > tr { break-inside: auto; }
.room { height: 6mm; }
.foot { position: fixed; bottom: 0; left: 0; right: 0; height: 4mm; display: flex; align-items: flex-end; gap: 6mm; font-size: ${footPt}pt; line-height: 1; color: ${mut}; }
@media screen { .foot { position: static; margin-top: 10mm; } .room { display: none; } }
`;
const framed = (foot, body) => `<table class="frame"><tfoot><tr><td><div class="room"></div></td></tr></tfoot><tbody><tr><td>
${body}
</td></tr></tbody></table>
<div class="foot">${foot.map((f) => `<span>${esc(f)}</span>`).join("")}</div>`;

/* ---------- client family ---------- */
const clientCss = (brand, opts = {}) => `${frameCss(INK, "#575C68", 10)}
:root { --bad: #A3221A; --brand: ${brand}; --title: ${titleColor(brand)}; --ink: ${INK}; --mut: #575C68; --rule: rgba(20,22,30,0.14); --ok: #176428; --small: ${opts.small ?? 9}pt; }
* { box-sizing: border-box; }
html { background: #fff; }
body { margin: 0; font-family: ${FONT}; font-size: 10pt; line-height: 1.42; color: var(--ink); background: #fff;
  -webkit-print-color-adjust: exact; print-color-adjust: exact; }
@media screen { body { width: 210mm; min-height: 297mm; padding: 12mm 16mm 10mm; margin: 0 auto; } }
.num-col, .fig, .totals dd { font-variant-numeric: tabular-nums; }
/* links: tappable in the PDF, no underline on paper; a faint underline only on screen */
a { color: inherit; text-decoration: none; }
@media screen { a { text-decoration: underline; text-decoration-color: var(--rule); text-underline-offset: 2pt; } }
p { margin: 0; }
.bar { height: 4pt; background: var(--brand); margin-bottom: 4.5mm; }
.head { display: grid; grid-template-columns: 1fr auto; gap: 8mm; align-items: start; }
.who { display: flex; gap: 4mm; align-items: flex-start; }
.logo { width: 13mm; height: 13mm; flex: none; }
.co { font-size: 14pt; font-weight: 600; letter-spacing: -0.01em; line-height: 1.15; margin-bottom: 1.5mm; }
.who .lines { font-size: var(--small); color: var(--mut); line-height: 1.5; }
.what { text-align: right; }
.kind { font-size: 26pt; font-weight: 300; letter-spacing: -0.02em; line-height: 1; color: var(--title); }
.num { font-size: 11pt; font-weight: 600; margin-top: 2.5mm; }
.grid3 { display: grid; grid-template-columns: repeat(3, 1fr); column-gap: 6mm; }
.key { margin-top: 3.5mm; border-top: 1pt solid var(--ink); border-bottom: 0.75pt solid var(--rule); padding: 2mm 0 2.5mm; align-items: end; }
.key .lbl { font-size: var(--small); color: var(--mut); }
.key .fig { font-size: 26pt; font-weight: 600; letter-spacing: -0.02em; line-height: 1.05; margin-top: 1mm; white-space: nowrap; }
.key .side { grid-column: 2 / 4; display: grid; grid-template-columns: 1fr 1fr; column-gap: 6mm; padding-bottom: 1mm; align-items: end; }
.payqr { display: flex; gap: 3mm; align-items: flex-end; }
.qr { width: 19mm; height: 19mm; flex: none; display: block; }
.parties { margin-top: 3.5mm; grid-template-columns: 1fr 0.85fr 1.25fr; }
.lbl { font-size: var(--small); color: var(--mut); margin-bottom: 1mm; }
.kv { display: grid; grid-template-columns: auto 1fr; column-gap: 3mm; row-gap: 0.6mm; margin: 0; }
.kv dt { color: var(--mut); font-size: var(--small); padding-top: 0.6pt; }
.kv dd { margin: 0; }
/* lines: one table per section; its <thead> is the section's name with the column labels and repeats on every page it runs onto */
.secs { margin-top: 2mm; }
table.lines { width: 100%; border-collapse: collapse; table-layout: fixed; margin-top: 2.5mm; }
.lines col.q { width: 16mm; } .lines col.p { width: 23mm; } .lines col.a { width: 24mm; }
.lines thead { display: table-header-group; }
.lines th { text-align: right; font-size: var(--small); font-weight: 400; color: var(--mut); padding: 2mm 0 1.2mm; border-bottom: 1.25pt solid var(--brand); vertical-align: bottom; white-space: nowrap; }
.lines th.s { text-align: left; font-size: 10.5pt; font-weight: 600; color: var(--ink); white-space: normal; overflow-wrap: anywhere; }
.lines td { padding: 1.1mm 0 1.3mm; border-bottom: 0.75pt solid var(--rule); vertical-align: top; }
.lines td.num-col { text-align: right; white-space: nowrap; }
.lines td.it { overflow-wrap: anywhere; hyphens: manual; padding-right: 3mm; }
.lines .d { color: var(--mut); margin-top: 0.6mm; }
.lines tr { break-inside: avoid; page-break-inside: avoid; }
.lines tbody { break-inside: auto; }
.lines tbody.keep { break-inside: avoid; page-break-inside: avoid; }
.lines .sub td { border-bottom: 0; color: var(--mut); padding-top: 1.6mm; }
.lines .sub td.num-col { color: var(--ink); font-weight: 600; }
.lines .out td { color: var(--mut); }
/* the end of the document — totals, notes, terms, signatures — is one block that never splits */
.end { break-inside: avoid; page-break-inside: avoid; }
.totals { display: grid; grid-template-columns: repeat(3, 1fr); column-gap: 6mm; margin-top: 3mm; }
.totals .aside { grid-column: 1; grid-row: 1; }
.totals .aside .txt { white-space: pre-line; overflow-wrap: anywhere; margin-bottom: 2mm; }
.totals dl { grid-column: 2 / 4; grid-row: 1; align-self: start; margin: 0; display: grid; grid-template-columns: 1fr auto; row-gap: 1mm; }
.totals dd { margin: 0; text-align: right; white-space: nowrap; }
.totals .grand { border-top: 1pt solid var(--ink); padding-top: 2.4mm; margin-top: 1.2mm; font-size: 14pt; font-weight: 600; }
.totals .m { color: var(--mut); }
.sect { display: grid; grid-template-columns: repeat(3, 1fr); column-gap: 6mm; margin-top: 4mm; break-inside: avoid; page-break-inside: avoid; }
.sect > .lbl { font-size: 10pt; color: var(--ink); font-weight: 600; margin: 0; }
.sect > .txt { grid-column: 2 / 4; white-space: pre-line; overflow-wrap: anywhere; }
.sect.rule { border-top: 0.75pt solid var(--rule); padding-top: 3mm; }
.pay { grid-column: 2 / 4; display: grid; grid-template-columns: 1fr 1fr; column-gap: 6mm; row-gap: 3mm; }
.pay .lbl { margin: 0; }
.sigs.wide { grid-column: 1 / 4; }
.sigs { grid-column: 2 / 4; display: grid; grid-template-columns: 1fr 1fr; column-gap: 6mm; }
.sig { display: grid; grid-template-columns: 2fr 1fr; column-gap: 3mm; align-items: end; }
.sig .line { height: 9mm; border-bottom: 0.75pt solid var(--ink); }
.sig .cap { font-size: var(--small); color: var(--mut); margin-top: 1.2mm; }
.sig .date { height: 9mm; border-bottom: 0.75pt solid var(--ink); }
.ok { color: var(--ok); font-weight: 600; }
.ok svg { width: 0.8em; height: 0.8em; margin-right: 1.2mm; vertical-align: -0.05em; }
/* notes and terms: full-width blocks, one under the other */
.note { margin-top: 3mm; border-top: 0.75pt solid var(--rule); padding-top: 2mm; break-inside: avoid; page-break-inside: avoid; display: grid; grid-template-columns: 32mm 1fr; column-gap: 4mm; }
.nh { font-size: 10pt; font-weight: 600; margin: 0; }
.mut { color: var(--mut); }
.keepbox { break-inside: avoid; page-break-inside: avoid; }
.accept { margin-top: 3mm; border-top: 0.75pt solid var(--rule); padding-top: 2mm; break-inside: avoid; page-break-inside: avoid; }
.accept p { margin: 0 0 1mm; }
.note .txt { white-space: pre-line; overflow-wrap: anywhere; max-width: 150mm; }
/* payments: Date, Method, Amount, then the running sums as rows */
.lines col.dt { width: 30mm; }
.lines th.l, .lines td.l { text-align: left; }
.ttl { font-size: 10.5pt; font-weight: 600; margin: 6mm 0 0; break-after: avoid; page-break-after: avoid; }
.lines.pays { margin-top: 0.5mm; }
.lines col.pa { width: 34mm; }
.lines.pays td.num-col.l { text-align: left; }
.lines .me td { font-weight: 600; }
.lines .tag { font-weight: 400; color: var(--mut); margin-left: 3mm; }
.lines .sum td { border-bottom: 0; padding: 1.2mm 0 0.4mm; }
.lines .grand td { border-bottom: 0; border-top: 1pt solid var(--ink); padding-top: 2.4mm; font-size: 14pt; font-weight: 600; }
.lines .grand td:first-child { border-top: 0; }
.lines .tail td { border: 0; padding: 0; }
/* how to pay: the invoice's main block */
.howpay { margin-top: 5mm; border-top: 1.25pt solid var(--brand); padding-top: 3mm; break-inside: avoid; page-break-inside: avoid; }
.howpay .nh { font-size: 12pt; margin-bottom: 2.5mm; }
.howpay .nh { display: block; }
.hp { display: grid; grid-template-columns: repeat(3, 1fr); column-gap: 6mm; }
.hp .online { display: flex; gap: 3mm; align-items: flex-start; }
.hp .qr { width: 24mm; height: 24mm; }
.hp .hint { font-size: var(--small); color: var(--mut); margin-top: 1mm; }
.hp .lbl.gap { margin-top: 3mm; }
/* v5: one grid for every set of ways to pay — online (the only QR) spans two rows on the left */
.hpg { display: grid; grid-template-columns: 50mm 1fr 1fr; column-gap: 6mm; }
.hpg .t { border-top: 0.75pt solid var(--rule); padding: 1.8mm 0 2.2mm; overflow-wrap: break-word; }
.hpg .t:nth-child(2), .hpg .t:nth-child(3) { border-top: 0; padding-top: 0; }
.hpg .online { grid-row: span 2; border-top: 0; padding-top: 0; display: block; }
.hpg .online .qr { width: 24mm; height: 24mm; margin: -1mm 0 1.5mm -1.3mm; }
.hpg .online .v { font-weight: 600; }
.many .hpg { grid-template-columns: 44mm 1fr 1fr 1fr; column-gap: 5mm; }
.many .hpg .t:nth-child(4) { border-top: 0; padding-top: 0; }
/* invoice states: a mark and a word, never a coloured amount */
.state { margin-top: 1.2mm; font-weight: 600; display: flex; align-items: center; gap: 1.4mm; }
.state svg { width: 0.95em; height: 0.95em; flex: none; }
.state.ok { color: var(--ok); }
.state.bad { color: var(--bad); }
.totals dt .d { color: var(--mut); font-size: var(--small); }
/* the section heading over its own «(continued)» header */
.sec { margin-top: 2.5mm; }
.sec .hd { position: relative; z-index: 2; break-after: avoid; page-break-after: avoid; margin: 0; }
.sec .bd { margin-top: -7mm; position: relative; z-index: 1; }
.sec .hd th, .sec .bd thead th { height: 7mm; box-sizing: border-box; padding: 0 0 1.2mm; vertical-align: bottom; border-bottom: 0;
  background: #fff linear-gradient(var(--brand), var(--brand)) left bottom / 100% 1.25pt no-repeat; }

/* many ways to pay: tiles of one height in a grid, online first and larger; only the methods the company turned on */
.hpm { display: grid; grid-template-columns: 44mm 1fr 1fr; column-gap: 6mm; }
.hpm .t { border-top: 0.75pt solid var(--rule); padding: 1.6mm 0 2mm; overflow-wrap: break-word; }
.hpm .online-big { grid-row: span 2; border-top: 0; padding-top: 0; }
.hpm .online-big .qr { width: 26mm; height: 26mm; margin: -1mm 0 1.5mm -1.5mm; }
.hpm .online-big .hint { margin-top: 0.5mm; }
.hpm .online-big .v { font-weight: 600; }
.hpm .venmo { display: flex; justify-content: space-between; gap: 3mm; }
.hpm .qr.sm { width: 14mm; height: 14mm; }
.hpm .other { grid-column: 2 / 4; }
.hpm .t:nth-child(2), .hpm .t:nth-child(3) { border-top: 0; padding-top: 0; }
.howpay .ask { margin: 2mm 0 0; color: var(--mut); }

/* receipt fields: one per row */
.fields { grid-column: 2 / 4; margin: 0; display: grid; grid-template-columns: auto 1fr; column-gap: 0; align-self: end; }
.fields dt { color: var(--mut); font-size: var(--small); padding: 1mm 6mm 1mm 0; border-bottom: 0.75pt solid var(--rule); }
.fields dd { margin: 0; padding: 1mm 0; text-align: right; border-bottom: 0.75pt solid var(--rule); }
.fields dd.nm { font-variant-numeric: tabular-nums; }
/* direction B: the plate */
body.b { --on: ${onBrand(brand)}; --on-mut: ${onBrand(brand) === "#FFFFFF" ? "rgba(255,255,255,0.78)" : "rgba(21,22,26,0.72)"}; --on-rule: ${onBrand(brand) === "#FFFFFF" ? "rgba(255,255,255,0.35)" : "rgba(21,22,26,0.3)"}; }
.b .plate { background: var(--brand); color: var(--on); padding: 6mm 6mm 4.5mm; }
.b .plate .who .lines, .b .plate .lbl { color: var(--on-mut); }
.b .plate .kind { color: var(--on); font-weight: 400; }
.b .plate .tile { background: #fff; padding: 1.2mm; border-radius: 1.5mm; flex: none; }
.b .plate .tile .logo { display: block; width: 12mm; height: 12mm; }
.b .plate .head { align-items: end; }
.b .plate .kindrow { font-size: 12pt; font-weight: 600; margin-bottom: 3mm; }
.b .plate .what .lbl { margin-bottom: 0; }
.b .parties { margin-top: 5mm; }
.b .plate .fig { font-size: 32pt; font-weight: 600; letter-spacing: -0.02em; line-height: 1.05; white-space: nowrap; font-variant-numeric: tabular-nums; }
.b .lines th { border-bottom: 2pt solid var(--brand); }
.b .lines th.s { font-size: 12pt; color: var(--title); }
.b .lines .sub td { color: var(--ink); }
.b .totals .grand { border-top: 2pt solid var(--brand); font-size: 16pt; }
`;

function head(kind, number, brand, withLogo) {
  return `<div class="bar"></div>
<header class="head">
  <div class="who">${withLogo ? logo(markColor(brand)) : ""}<div>
    <div class="co">${esc(CO.name)}</div>
    <div class="lines">${map(CO.addr, ", ")}<br>${tel(CO.phone)} &nbsp; ${mail(CO.email)}<br>${web(CO.web)} &nbsp; ${esc(CO.lic)}</div>
  </div></div>
  <div class="what"><div class="kind">${esc(kind)}</div><div class="num">${esc(number)}</div></div>
</header>`;
}
/* direction B: the company's colour as a solid plate with the header and the key figure on it */
function plate(kind, number, brand, withLogo, totalLabel, total) {
  // one band: the company on the left; the document and its total, large, on the right
  return `<div class="plate">
<header class="head">
  <div class="who">${withLogo ? `<div class="tile">${logo(brand)}</div>` : ""}<div>
    <div class="co">${esc(CO.name)}</div>
    <div class="lines">${map(CO.addr, ", ")}<br>${tel(CO.phone)} &nbsp; ${mail(CO.email)}<br>${web(CO.web)} &nbsp; ${esc(CO.lic)}</div>
  </div></div>
  <div class="what"><div class="kindrow">${esc(kind)} ${esc(number)}</div><div class="lbl">${esc(totalLabel)}</div><div class="fig">${total}</div></div>
</header>
</div>`;
}
const clientBlock = (label) => `<div><div class="lbl">${label}</div><div>${esc(CLIENT.name)}<br>${tel(CLIENT.phone)}<br>${mail(CLIENT.email)}</div></div>`;
const addrBlock = () => `<div><div class="lbl">Service address</div><div>${map(CLIENT.addr)}</div></div>`;
const kv = (pairs) => `<dl class="kv">${pairs.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join("")}</dl>`;
const check = `<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 5.5 4 8 8.5 2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`;
const noteBlock = (title, text) => `<section class="note"><h3 class="nh">${esc(title)}</h3><div class="txt">${esc(text)}</div></section>`;
const addrJob = (job) => `<div><div class="lbl">Service address</div><div>${map(CLIENT.addr)}</div><div class="mut">${esc(job)}</div></div>`;

function page(title, css, body, cls = "") {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>${css}</style></head><body${cls ? ` class="${cls}"` : ""}>
${body}
</body></html>`;
}

/* ---------- estimate ---------- */
const L = (name, qty, unit, price, extra = {}) => ({ name, qty, unit, price, ...extra });
const ft = (n) => `${n}′`;
const SHORT = [
  { title: "Gutters", tax: true, lines: [
    L("K-style gutter 5″, 0.027 aluminum, white", 142, "ft", 1200),
    L("Downspout 2×3, white", 48, "ft", 950),
    L("Hidden hanger, every 24″", 72, "ea", 325),
    L("Elbow A 2×3", 12, "ea", 800),
    L("End caps and outlets", 8, "ea", 650),
    L("Gutter guard, micro-mesh", 142, "ft", 700, { out: true }),
  ] },
  { title: "Labor", lines: [
    L("Remove and haul away old gutters", 142, "ft", 200),
    L("Fascia board repair", 16, "ft", 1400, { d: "Replace the rotted section at the back corner, prime and paint to match." }),
  ] },
];

function sectionTable(s, tail = "") {
  const lines = s.lines;
  const row = (l) => {
    const sum = Math.round(l.qty * l.price);
    const q = l.unit === "ft" ? ft(l.qty) : `${l.qty} ${l.unit}`;
    return `<tr${l.out ? ` class="out"` : ""}><td class="it">${esc(l.name)}${l.out ? " — optional, not included" : ""}${l.d ? `<div class="d">${esc(l.d)}</div>` : ""}</td><td class="num-col">${q}</td><td class="num-col">${l.price ? `${usd(l.price)}/${l.unit}` : ""}</td><td class="num-col">${l.price ? `${l.out ? "+ " : ""}${usd(sum)}` : "Included"}</td></tr>`;
  };
  const subtotal = lines.filter((l) => !l.out).reduce((a, l) => a + Math.round(l.qty * l.price), 0);
  // the totals ride in the last section's last unbreakable group: they never leave its last lines and subtotal
  const subRow = `<tr class="sub"><td colspan="3">${esc(s.title)} subtotal</td><td class="num-col">${usd(subtotal)}</td></tr>${tail ? `<tr class="tail"><td colspan="4">${tail}</td></tr>` : ""}`;
  // a section of up to 4 lines never splits; a longer one keeps at least 2 lines on each side of a page break
  const body = lines.length <= 4
    ? `<tbody class="keep">${lines.map(row).join("")}${subRow}</tbody>`
    : `<tbody class="keep">${lines.slice(0, 2).map(row).join("")}</tbody><tbody>${lines.slice(2, -2).map(row).join("")}</tbody><tbody class="keep">${lines.slice(-2).map(row).join("")}${subRow}</tbody>`;
  const cols = `<colgroup><col><col class="q"><col class="p"><col class="a"></colgroup>`;
  const hrow = (t) => `<tr><th class="s">${esc(t)}</th><th>Qty</th><th>Price</th><th>Amount</th></tr>`;
  // «(continued)»: the table's own header (repeated by the print engine on every page the section runs onto) says «… (continued)»;
  // on the section's first page the plain heading lies exactly over it (same height, white, one layer up)
  return `<div class="sec"><table class="lines hd">${cols}<tbody>${hrow(s.title)}</tbody></table>
<table class="lines bd">${cols}<thead>${hrow(`${s.title} (continued)`)}</thead>${body}</table></div>`;
}
function sums(sections) {
  let sub = 0, taxable = 0;
  for (const s of sections) for (const l of s.lines) if (!l.out) { const v = Math.round(l.qty * l.price); sub += v; if (s.tax) taxable += v; }
  const tax = Math.round(taxable * 0.095);
  const total = sub + tax;
  const deposit = Math.min(Math.round(total * 0.1), 100000);
  return { sub, taxable, tax, total, deposit };
}

function estimate({ sections, number, file, note, dir = "a", brand = "#1F4E79" }) {
  const s = sums(sections);
  const css = clientCss(brand, { small: 10 });
  const key = `<section class="grid3 key">
  <div><div class="lbl">Estimate total</div><div class="fig">${usd(s.total)}</div></div>
  <div class="side">
    <div><div class="lbl">Deposit due on signing</div><div>${usd(s.deposit)}</div></div>
    <div><div class="lbl">Valid until</div><div>01/18/2027</div></div>
  </div>
</section>`;
  const top = dir === "b" ? plate("Estimate", number, brand, true, "Estimate total", usd(s.total)) : `${head("Estimate", number, brand, true)}\n${key}`;
  const details = dir === "b"
    ? [["Issued", "12/19/2026"], ["Valid until", "01/18/2027"], ["Deposit", `${usd(s.deposit)} on signing`]]
    : [["Issued", "12/19/2026"], ["Job", "Seamless gutter replacement<br>JOB-0088"]];
  const totalsHtml = `<div class="totals"><dl>
  <dt>Subtotal</dt><dd>${usd(s.sub)}</dd>
  <dt>Sales tax 9.5% on materials (${usd(s.taxable)})<div class="d">Gutters, downspouts and hardware. Labor is not taxed.</div></dt><dd>${usd(s.tax)}</dd>
  <dt class="grand">Total</dt><dd class="grand">${usd(s.total)}</dd>
</dl></div>`;
  const body = `${top}
<section class="grid3 parties">
  ${clientBlock("Prepared for")}
  ${addrBlock()}
  <div><div class="lbl">Details</div>${kv(details)}</div>
</section>
<div class="secs">${sections.map((x, i) => sectionTable(x, i === sections.length - 1 ? totalsHtml : "")).join("\n")}</div>
<div class="tail">

${noteBlock("Notes", note)}
${noteBlock("Terms", "Balance due on completion. 5-year workmanship warranty on all gutter installations.")}
<section class="accept"><p>By signing below, you accept this estimate for <b>${usd(s.total)}</b>. A deposit of ${usd(s.deposit)} is due on signing.</p><div class="sigs wide">
  <div class="sig"><div class="line"></div><div class="date"></div><div class="cap">Client signature, ${esc(CLIENT.name)}</div><div class="cap">Date</div></div>
  <div class="sig"><div class="line"></div><div class="date"></div><div class="cap">For ${esc(CO.name)}</div><div class="cap">Date</div></div>
</div></section>
</div>`;
  fs.writeFileSync(path.join(OUT, file), page(`Estimate ${number}`, css, framed([`Estimate ${number}`, CO.name], body), dir === "b" ? "b" : ""));
  return s;
}

/* ---------- invoice and receipt share the job's payments ---------- */
const PAY_URL = "gorix.app/p/7KQ2M";
const payLink = `<a href="https://${PAY_URL}">${PAY_URL}</a>`;
const JOB_TOTAL = 347149;
const JOB = ["Seamless gutter replacement", "JOB-0088"];
/* the job — in one place in every document: the «Details» column, one label */
const jobRow = ["Job", `${esc(JOB[0])}<br>${JOB[1]}`];
const P_DEP = { date: "12/01/2026", method: "Zelle", what: "Deposit", amount: 32915, receipt: "RCP-0027" };
const P_CHK = { date: "12/10/2026", method: "Check #4417", what: "Partial payment", amount: 150000, receipt: "RCP-0031" };
const P_VEN = { date: "12/15/2026", method: "Venmo", what: "Partial payment", amount: 50000, receipt: "RCP-0034" };
const P_FIN = { date: "12/18/2026", method: "Card, online", what: "Final payment", amount: JOB_TOTAL - 32915 - 150000, receipt: "RCP-0036" };
const paid = (ps) => ps.reduce((a, p) => a + p.amount, 0);

function paymentsTable(title, payments, mark) {
  const rows = payments.map((p) => {
    const me = p.receipt === mark;
    return `<tr${me ? ` class="me"` : ""}><td class="num-col l">${p.date}</td><td class="it">${esc(p.method)}<span class="mut">, ${esc(p.what.toLowerCase())}</span>${me ? `<span class="tag">This receipt</span>` : ""}</td><td class="num-col">${usd(p.amount)}</td></tr>`;
  }).join("");
  return `<h3 class="ttl">${esc(title)}</h3><table class="lines pays"><colgroup><col class="dt"><col><col class="pa"></colgroup>
<thead><tr><th class="l">Date</th><th class="l">Method</th><th>Amount</th></tr></thead>
<tbody class="keep">${rows}</tbody>`;
}
const okMark = `<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 5.5 4 8 8.5 2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`;
const badMark = `<svg viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="4.3" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M5 2.6v3.1" stroke="currentColor" stroke-width="1.3"/><circle cx="5" cy="7.4" r="0.7" fill="currentColor"/></svg>`;

/* ways to pay: only the ones the company turned on; online first and the only QR on the paper */
function howToPay(many) {
  const online = `<div class="t online"><a href="https://${PAY_URL}">${qrSvg("https://" + PAY_URL)}</a><div><div class="lbl">Online, card or bank</div><span class="v">${payLink}</span><div class="hint">Scan with your phone camera</div></div></div>`;
  const questions = `<div class="t"><div class="lbl">Questions</div>${tel(CO.phone)}<br>${mail(CO.email)}</div>`;
  const check = `<div class="t"><div class="lbl">Check payable to</div>Mitchell Home Services LLC<br>${map(CO.addr)}</div>`;
  const zelle = `<div class="t"><div class="lbl">Zelle</div>${mail("pay@mitchellhomeservices.com")}${many ? `<br>${tel(CO.phone)}` : ""}</div>`;
  const tiles = many
    ? [zelle, `<div class="t"><div class="lbl">Venmo</div><a href="https://venmo.com/u/mitchell-home">@mitchell-home</a></div>`,
       `<div class="t"><div class="lbl">Cash App</div><a href="https://cash.app/$MitchellHome">$MitchellHome</a></div>`, check,
       `<div class="t"><div class="lbl">Other</div>Cash on completion; our technician gives you a receipt.</div>`, questions]
    : [zelle, check, questions];
  return `<section class="howpay${many ? " many" : ""}">
  <h3 class="nh">How to pay</h3>
  <div class="hpg">${online}${tiles.join("")}</div>
</section>`;
}

function invoice({ brand, withLogo, file, many = false, payments = [P_DEP, P_CHK], due = "01/02/2027", state = "open", extra = [] }) {
  const css = clientCss(brand);
  const rows = [
    ["Estimate EST-0118", "Signed 11/28/2026", 329149],
    ["Change order #1, extra downspout at the garage", "Approved 12/08/2026", 18000],
    ...extra,
  ];
  const JOB_TOTAL = rows.reduce((a, r) => a + r[2], 0);
  const PAID = paid(payments);
  const BAL = JOB_TOTAL - PAID;
  const status = state === "paid"
    ? `<div class="state ok">${okMark}Paid in full</div>`
    : state === "overdue" ? `<div class="state bad">${badMark}Overdue since ${due}</div>` : "";
  const body = `${head("Invoice", "INV-0214", brand, withLogo)}
<section class="grid3 key">
  <div><div class="lbl">Balance due</div><div class="fig">${usd(BAL)}</div>${status}</div>
  <div class="side">
    <div><div class="lbl">${state === "paid" ? "Paid on" : "Due date"}</div><div>${state === "paid" ? payments[payments.length - 1].date : due}</div></div>
    ${state === "paid" ? `<div><div class="lbl">Invoice total</div><div>${usd(JOB_TOTAL)}</div></div>` : `<div><div class="lbl">Pay online at</div>${payLink}</div>`}
  </div>
</section>
<section class="grid3 parties">
  ${clientBlock("Bill to")}
  ${addrBlock()}
  <div><div class="lbl">Details</div>${kv([["Issued", "11/30/2026"], jobRow, ["Terms", "Due on completion"]])}</div>
</section>
<div class="secs"><table class="lines"><colgroup><col><col class="a"></colgroup>
<thead><tr><th class="s">Work</th><th>Amount</th></tr></thead>
<tbody class="keep">${rows.map(([a, b, c]) => `<tr><td class="it">${esc(a)}<div class="d">${esc(b)}</div></td><td class="num-col">${usd(c)}</td></tr>`).join("")}
<tr class="sub"><td>Job total</td><td class="num-col">${usd(JOB_TOTAL)}</td></tr></tbody></table>
${paymentsTable("Payments", payments)}
<tbody class="keep">
<tr class="sum"><td></td><td>Paid to date</td><td class="num-col">${usd(PAID)}</td></tr>
<tr class="grand"><td></td><td>Balance due</td><td class="num-col">${usd(BAL)}</td></tr>
</tbody></table></div>
${state === "paid" ? "" : howToPay(many)}
${noteBlock("Thank you", "We appreciate your business. Your 5-year workmanship warranty starts on the day of completion.")}${state === "paid" ? `
<section class="note"><h3 class="nh">Questions</h3><div class="txt">${tel(CO.phone)} &nbsp; ${mail(CO.email)}</div></section>` : ""}`;
  fs.writeFileSync(path.join(OUT, file), page("Invoice INV-0214", css, framed(["Invoice INV-0214", CO.name], body)));
}

/* ---------- receipt: one per payment, with the invoice's payment history ---------- */
function receipt() {
  const css = clientCss("#1F4E79");
  const payments = [P_DEP, P_CHK];
  const p = P_CHK;
  const PAID = paid(payments);
  const body = `${head("Receipt", p.receipt, "#1F4E79", true)}
<section class="grid3 key">
  <div><div class="lbl">Amount paid</div><div class="fig">${usd(p.amount)}</div></div>
  <dl class="fields">
    <dt>Date paid</dt><dd class="nm">${p.date}</dd>
    <dt>Method</dt><dd>${esc(p.method)}</dd>
    <dt>Invoice</dt><dd>INV-0214</dd>
  </dl>
</section>
<section class="grid3 parties">
  ${clientBlock("Received from")}
  ${addrBlock()}
  <div><div class="lbl">Details</div>${kv([jobRow])}</div>
</section>
<div class="secs">${paymentsTable("Payment history, invoice INV-0214", payments, p.receipt)}
<tbody class="keep">
<tr class="sum"><td></td><td>Invoice total</td><td class="num-col">${usd(JOB_TOTAL)}</td></tr>
<tr class="sum"><td></td><td>Paid to date</td><td class="num-col">${usd(PAID)}</td></tr>
<tr class="grand"><td></td><td>Balance remaining</td><td class="num-col">${usd(JOB_TOTAL - PAID)}</td></tr>
</tbody></table></div>
${noteBlock("Thank you", "Thank you for your payment. Keep this receipt for your records.")}
<section class="note"><h3 class="nh">Questions</h3><div class="txt">${tel(CO.phone)} &nbsp; ${mail(CO.email)}</div></section>`;
  fs.writeFileSync(path.join(OUT, "receipt.html"), page(`Receipt ${p.receipt}`, css, framed([`Receipt ${p.receipt}`, CO.name], body)));
}

/* ---------- work family: purchase order ---------- */
const workCss = `${frameCss("#000", "#000", 10)}
* { box-sizing: border-box; }
html { background: #fff; }
body { margin: 0; font-family: ${FONT}; font-size: 10.5pt; line-height: 1.4; color: #000; background: #fff; }
@media screen { body { width: 210mm; min-height: 297mm; padding: 12mm 16mm 10mm; margin: 0 auto; } }
a { color: #000; text-decoration: none; }
.head { display: grid; grid-template-columns: 1fr auto; align-items: end; border-bottom: 2pt solid #000; padding-bottom: 3mm; }
.co { font-size: 11pt; font-weight: 600; display: flex; gap: 3mm; align-items: flex-start; }
.logo.bw { width: 11mm; height: 11mm; flex: none; }
.co .l { font-weight: 400; font-size: 9.5pt; }
.t { text-align: right; }
.t .k { font-size: 18pt; font-weight: 600; line-height: 1; }
.t .n { font-size: 18pt; font-weight: 400; line-height: 1.2; }
.grid3 { display: grid; grid-template-columns: repeat(3, 1fr); column-gap: 6mm; margin-top: 5mm; }
.lbl { font-size: 9pt; font-weight: 600; margin-bottom: 1mm; }
.big { font-size: 12pt; font-weight: 600; }
.lbl.gap { margin-top: 2.5mm; }
dl { margin: 0; display: grid; grid-template-columns: auto 1fr; column-gap: 3mm; }
dt { font-size: 9.5pt; } dd { margin: 0; font-weight: 600; text-align: right; font-variant-numeric: tabular-nums; }
table.po { width: 100%; border-collapse: collapse; margin-top: 7mm; }
.po thead { display: table-header-group; }
.po th { text-align: left; font-size: 9pt; font-weight: 600; padding: 0 0 1.5mm; border-bottom: 1pt solid #000; }
.po td { padding: 2.4mm 0; border-bottom: 0.6pt solid #000; vertical-align: top; }
.po tr { break-inside: avoid; page-break-inside: avoid; }
.po .c { padding-right: 3mm; white-space: nowrap; }
.r { text-align: right; }
.po .q { font-size: 12pt; font-weight: 600; text-align: right; padding-right: 2mm; font-variant-numeric: tabular-nums; }
.po .it { overflow-wrap: anywhere; padding-left: 2mm; }
.it .note { font-size: 9.5pt; font-style: italic; }
.box { width: 9mm; }
.box span { display: inline-block; width: 4mm; height: 4mm; border: 0.75pt solid #000; margin-top: 0.6mm; }
.end { break-inside: avoid; page-break-inside: avoid; }
.sect { display: grid; grid-template-columns: repeat(3, 1fr); column-gap: 6mm; margin-top: 7mm; }
.sect > div + div { grid-column: 2 / 4; }
.sigs { display: grid; grid-template-columns: 2fr 1fr; column-gap: 6mm; margin-top: 14mm; }
.sig { border-top: 0.75pt solid #000; padding-top: 1.2mm; font-size: 9pt; }
`;
function po() {
  const L2 = [
    ["GC5-027-WH", "Gutter coil 5″ K-style, 0.027, white", "1", "roll", ""],
    ["HH5-SC", "Hidden hanger 5″ with screw", "2", "box", "Box of 50"],
    ["DS23-10-WH", "Downspout 2×3, 10 ft, white", "5", "pc", ""],
    ["EA23-WH", "Elbow A 2×3, white", "12", "ea", ""],
    ["EC5-LR", "End cap 5″ K-style, left/right", "4", "pair", ""],
    ["OD23", "Outlet drop 2×3", "4", "ea", ""],
    ["GS-10", "Gutter sealant, 10 oz tube", "6", "ea", ""],
    ["ZS8-WH", "Zip screw #8 × ½″, white", "1", "bag", "Bag of 250"],
  ];
  const body = `<header class="head">
  <div class="co">${logo("#000").replace('class="logo"', 'class="logo bw"')}<div>${esc(CO.name)}<div class="l">${esc(CO.addr.join(", "))}<br>${tel(CO.phone)} &nbsp; ${mail(CO.email)}</div></div></div>
  <div class="t"><div class="k">Purchase order</div><div class="n">PO-0057</div></div>
</header>
<section class="grid3">
  <div><div class="lbl">Vendor</div>ABC Supply Co. #412<br>${map(["2711 E Foothill Blvd", "Pasadena, CA 91107"])}<br>${tel("(626) 555-0120")}<br>Our account: 88-2041</div>
  <div><div class="lbl">Job, deliver to</div><div class="big">${esc(CLIENT.name)}</div><div class="big">${map(CLIENT.addr)}</div>Job no. JOB-0088
    <div class="lbl gap">On-site contact (receives the delivery)</div>Ryan, ${tel(CO.phone)}</div>
  <div><div class="lbl">Order</div><dl><dt>Date</dt><dd>12/19/2026</dd><dt>Needed by</dt><dd>12/22/2026</dd><dt>Revision</dt><dd>1</dd><dt>Lines</dt><dd>8</dd></dl></div>
</section>
<table class="po"><thead><tr><th class="c">#</th><th class="r" style="padding-right:2mm">Qty</th><th>Unit</th><th style="padding-left:2mm">Item</th><th>SKU</th><th class="box">Rcvd</th></tr></thead><tbody>
${L2.map(([sku, name, q, u, note], i) => `<tr><td class="c">${i + 1}</td><td class="q">${q}</td><td class="c">${u}</td><td class="it">${esc(name)}${note ? `<div class="note">${esc(note)}</div>` : ""}</td><td class="c">${sku}</td><td class="box"><span></span></td></tr>`).join("")}
</tbody></table>
<div class="end">
<section class="sect"><div class="lbl">Note</div><div>Deliver before 9 AM. Call Ryan on arrival: ${tel(CO.phone)}.<br>Prices as quoted on account. Do not substitute colors.</div></section>
<div class="sigs"><div class="sig">Received by (print name and sign)</div><div class="sig">Date</div></div>
</div>`;
  fs.writeFileSync(path.join(OUT, "purchase-order.html"), page("Purchase order PO-0057", workCss, framed(["Purchase order PO-0057", CO.name], body)));
}

/* ---------- long estimate: 34 lines, very long names and descriptions, add-ons inside their own sections ---------- */
const LONG = [
  { title: "Front elevation", tax: true, lines: [
    L("K-style gutter 5″, 0.027 aluminum, white", 64, "ft", 1200),
    L("Custom-fabricated 6″ half-round copper gutter with soldered seams, hand-formed end caps and decorative copper brackets on the historic front porch fascia", 38, "ft", 4800, { d: "Copper is 16 oz cold-rolled, left to patina naturally. Brackets every 24″ into rafter tails, pre-drilled to avoid splitting the original 1920s fascia. Seams are lap-soldered on site, not caulked, so they do not open with heat cycles. Includes one mitered outside corner at the porch return and a conductor head at the north end." }),
    L("Hidden hanger, every 24″", 32, "ea", 325),
    L("Downspout 2×3, white", 18, "ft", 950),
    L("Elbow A 2×3", 4, "ea", 800),
    L("Elbow B 2×3", 2, "ea", 800),
    L("End caps and outlets", 4, "ea", 650),
    L("Rain chain, copper cups, at the porch instead of the downspout", 1, "ea", 32000, { out: true }),
  ] },
  { title: "Back and side elevations", tax: true, lines: [
    L("K-style gutter 5″, 0.027 aluminum, white", 96, "ft", 1200),
    L("Hidden hanger, every 24″", 48, "ea", 325),
    L("Downspout 2×3, white", 40, "ft", 950),
    L("Elbow A 2×3", 8, "ea", 800),
    L("Inside miter, factory-cut", 2, "ea", 2400),
    L("Outside miter, factory-cut", 3, "ea", 2400),
    L("End caps and outlets", 6, "ea", 650),
    L("Splash block, concrete", 5, "ea", 1800),
    L("Downspout strap, white", 14, "ea", 175),
    L("Gutter guard, micro-mesh, on all aluminum runs", 204, "ft", 700, { out: true }),
  ] },
  { title: "Detached garage", tax: true, lines: [
    L("K-style gutter 5″, 0.027 aluminum, white", 44, "ft", 1200),
    L("Hidden hanger, every 24″", 22, "ea", 325),
    L("Downspout 2×3, white", 20, "ft", 950),
    L("Elbow A 2×3", 4, "ea", 800),
    L("Underground drain adapter 2×3 to 4″ round, with 20 ft of solid corrugated pipe to the pop-up emitter at the curb", 1, "ea", 38500, { d: "Trench 8″ deep along the driveway edge, hand-dug around the irrigation line. Pop-up emitter set flush with the lawn." }),
  ] },
  { title: "Repairs and preparation", lines: [
    L("Remove and haul away old gutters", 204, "ft", 200),
    L("Fascia board repair", 16, "ft", 1400, { d: "Replace the rotted section at the back corner, prime and paint to match." }),
    L("Rafter-tail reinforcement at front porch", 6, "ea", 4500),
    L("Drip edge, aluminum, white", 60, "ft", 400),
    L("Repaint fascia, front elevation, two coats", 64, "ft", 350),
    L("Seal roof-to-wall flashing at the chimney", 1, "ea", 16500),
    L("HOA submittal package, reference HOA-ARC-2026-11-PASADENA-OAKGROVE-HISTORIC-DISTRICT-REVIEW-0042-REV-B", 1, "ea", 7500, { d: "We prepare drawings, color samples and the copper spec sheet for the architectural review committee." }),
  ] },
  { title: "Cleanup", lines: [
    L("Magnetic sweep of driveway and lawn", 1, "ea", 4500),
    L("Flush and test all downspouts with a garden hose", 11, "ea", 1200),
    L("Before-and-after photos sent by email", 1, "ea", 0),
    L("Annual gutter cleaning plan, two visits a year", 1, "ea", 29000, { out: true }),
  ] },
];
const longNote = `Work takes three days, weather permitting. Copper work on day one, aluminum runs and the garage on day two, drainage and cleanup on day three.
We protect landscaping with drop cloths and plywood under ladders, and leave the site clean at the end of each day.
Your HOA must approve the copper before we order it; the start date is set once approval is received.`;

const SN = "Work takes one day. We protect landscaping and clean up all debris.";
estimate({ sections: SHORT, number: "EST-0118", file: "estimate-a.html", note: SN });
const ls = estimate({ sections: LONG, number: "EST-0124", file: "estimate-long-a.html", note: longNote });
invoice({ brand: "#1F4E79", withLogo: true, file: "invoice.html" });
invoice({ brand: "#1F4E79", withLogo: true, file: "invoice-many-methods.html", many: true });
invoice({ brand: "#1F4E79", withLogo: true, file: "invoice-many-3payments.html", many: true, payments: [P_DEP, P_CHK, P_VEN], extra: [["Change order #2, gutter guard on the back elevation", "Approved 12/14/2026", 71400], ["Change order #3, replace two rotted rafter tails", "Approved 12/16/2026", 27000]] });
invoice({ brand: "#1F4E79", withLogo: true, file: "invoice-paid.html", payments: [P_DEP, P_CHK, P_FIN], state: "paid" });
invoice({ brand: "#1F4E79", withLogo: true, file: "invoice-overdue.html", due: "12/15/2026", state: "overdue" });
invoice({ brand: "#2E5D4B", withLogo: false, file: "invoice-green-nologo.html" });
invoice({ brand: "#E2C15E", withLogo: true, file: "invoice-yellow.html" });
receipt();
po();
console.log("long lines", LONG.reduce((a, s) => a + s.lines.length, 0), "total", usd(ls.total));
for (const c of ["#1F4E79", "#2E5D4B", "#E2C15E"]) console.log(c, contrastOnWhite(c).toFixed(2), "title", titleColor(c));
