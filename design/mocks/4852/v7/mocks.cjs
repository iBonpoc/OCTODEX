// v7 (#4852): as v6 — every document is a stack of clear, titled blocks read top to bottom —
// 1 header · 2 ONE key block · 3 who and where · 4 work · 5 totals · 6 how to pay / terms · 7 footer.
// v7: no buttons anywhere. The PDF is one file for the screen and for paper, so the online action is a plain text line
// with a link ("Pay online: gorix.app/p/7KQ2M") — clickable in the PDF, just text on paper. The purchase order is
// re-laid on one grid (see po()).
// Type scale: two heading sizes (22pt, 12pt) and two text sizes (10.5pt, 9pt). Client family uses the company colour
// only in the logo and the key block's tint; the work family (PO) is black and white.
// node mocks.cjs <outDir>      (needs the `toqr` package resolvable, e.g. NODE_PATH=<dir>/node_modules)
const fs = require("fs");
const path = require("path");
const { toQR } = require("toqr");
const OUT = process.argv[2] || __dirname;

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

/* contrast on white paper (WCAG): brand colour for text only at ≥ 4.5 : 1, for the logo mark at ≥ 3 : 1 */
const lum = (hex) => {
  const c = hex.replace("#", "").match(/../g).map((x) => parseInt(x, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrastOnWhite = (hex) => 1.05 / (lum(hex) + 0.05);
const INK = "#15161A";
const markColor = (brand) => (contrastOnWhite(brand) >= 3 ? brand : INK);
/* the key block's tint: the brand colour at 8 % on white */
const tint = (hex, a = 0.08) => "#" + hex.replace("#", "").match(/../g).map((x) => Math.round(255 - (255 - parseInt(x, 16)) * a).toString(16).padStart(2, "0")).join("");

function qrSvg(text) {
  const m = toQR(text);
  const n = Math.sqrt(m.length);
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y * n + x]) d += `M${x + 2} ${y + 2}h1v1h-1z`;
  return `<svg class="qr" viewBox="0 0 ${n + 4} ${n + 4}" shape-rendering="crispEdges" aria-hidden="true"><rect width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

const CO = {
  name: "Mitchell Home Services",
  addr: ["1180 E Walnut St", "Pasadena, CA 91106"],
  phone: "(626) 555-0187",
  email: "office@mitchellhomeservices.com",
  web: "mitchellhomeservices.com",
  lic: "CSLB Lic. #1048213",
};
const CLIENT = { name: "Daniel Ortega", phone: "(626) 555-0142", email: "d.ortega@example.com", addr: ["1420 Oak Grove Ave", "Pasadena, CA 91103"] };
const JOB = { name: "Seamless gutter replacement", no: "JOB-0088" };

const logo = (color, cls = "logo") =>
  `<svg class="${cls}" viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="6" fill="${color}"/><path d="M10 26 24 14l14 12" fill="none" stroke="#fff" stroke-width="3.2" stroke-linejoin="round"/><path d="M15 24v12h18V24" fill="none" stroke="#fff" stroke-width="3.2"/><path d="M8 38h32" stroke="#fff" stroke-width="2.4"/></svg>`;
const okMark = `<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 5.5 4 8 8.5 2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`;
const badMark = `<svg viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="4.3" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M5 2.6v3.1" stroke="currentColor" stroke-width="1.3"/><circle cx="5" cy="7.4" r="0.7" fill="currentColor"/></svg>`;

/* Inter: in the app it is embedded from @expo-google-fonts/inter; here the installed font is used */
const FONT = `"Inter", -apple-system, "Helvetica Neue", Arial, sans-serif`;

/* ---------- one stylesheet for both families; the work family switches colour off ---------- */
const css = ({ brand = INK, work = false, small = 9 } = {}) => `
@page { size: A4; margin: 14mm 16mm 10mm;
  @bottom-right { content: "Page " counter(page) " of " counter(pages); vertical-align: top; padding-top: 2mm; font: 400 9pt/1 ${FONT}; color: ${work ? "#000" : "#4B505B"}; }
  @bottom-left { vertical-align: top; padding-top: 2mm; font: 400 9pt/1 ${FONT}; color: ${work ? "#000" : "#4B505B"}; } }
:root {
  --ink: ${work ? "#000" : INK}; --mut: ${work ? "#000" : "#4B505B"};
  --line: ${work ? "#000" : "rgba(20,22,30,0.16)"}; --fill: ${work ? "#FFFFFF" : "#F2F3F5"};
  --tint: ${work ? "#F2F2F2" : tint(brand)};
  --ok: ${work ? "#000" : "#176428"}; --bad: ${work ? "#000" : "#A3221A"};
  --h1: 22pt; --h2: 12pt; --t: 10.5pt; --s: ${small}pt;
}
* { box-sizing: border-box; }
html { background: #fff; }
body { margin: 0; font-family: ${FONT}; font-size: var(--t); line-height: 1.4; color: var(--ink); background: #fff;
  -webkit-print-color-adjust: exact; print-color-adjust: exact; }
@media screen { body { width: 210mm; min-height: 297mm; padding: 14mm 16mm 10mm; margin: 0 auto; } }
a { color: inherit; text-decoration: none; }
p { margin: 0; }
h1, h2 { margin: 0; font-weight: 600; }
.n, td.n, th.n { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.s { font-size: var(--s); color: var(--mut); }
.b { font-weight: 600; }

/* page frame: the footer line repeats on every page (as docPdf.ts today) */
.frame { width: 100%; border-collapse: collapse; }
.frame > tbody > tr > td, .frame > tfoot > tr > td { padding: 0; }
.frame > tfoot { display: table-footer-group; }
/* mock: the footer line is a page-margin box next to the page number (Chromium). On iOS (expo-print) margin boxes do not print —
   the code keeps docPdf.ts's fixed footer there. */
.room { display: none; }
.foot { font-size: var(--s); color: var(--mut); margin-top: 10mm; }
@media print { .foot { display: none; } }

/* 1 · header: logo and company on the left, the document's name, number and date on the right */
.top { display: grid; grid-template-columns: 1fr auto; column-gap: 8mm; align-items: start; padding-bottom: 3.5mm; border-bottom: ${work ? "1.5pt solid #000" : "0.75pt solid var(--line)"}; }
.who { display: flex; gap: 3.5mm; align-items: flex-start; }
.logo { width: 12mm; height: 12mm; flex: none; }
.co { font-size: var(--h2); line-height: 1.25; margin-bottom: 1mm; }
.doc { text-align: right; }
.doc h1 { font-size: var(--h1); line-height: 1.05; letter-spacing: -0.015em; }
.doc .no { font-weight: 600; margin-top: 1.5mm; }

/* blocks: a short title, air above, a thin line between */
.block { margin-top: 4mm; padding-top: 3mm; border-top: 0.75pt solid var(--line); break-inside: avoid; page-break-inside: avoid; }
.block.flow { break-inside: auto; page-break-inside: auto; }
.block h2 { font-size: var(--h2); line-height: 1.3; margin-bottom: 2mm; break-after: avoid; page-break-after: avoid; }
.top + .block, .key + .block { border-top: 0; padding-top: 0; }

/* 2 · the key block: the one thing the document is for */
.key { margin-top: 4mm; padding: 4mm 5mm; background: var(--tint); border-radius: 2mm; display: grid; grid-template-columns: 1fr auto; column-gap: 8mm; align-items: center; break-inside: avoid; page-break-inside: avoid; }
.key .fig { font-size: var(--h1); font-weight: 600; letter-spacing: -0.015em; line-height: 1.1; margin: 0.5mm 0 1mm; white-space: nowrap; font-variant-numeric: tabular-nums; }
.key .facts { display: grid; grid-auto-flow: column; column-gap: 8mm; justify-content: start; margin-top: 1.5mm; }
.key .act { text-align: center; }
.key .act .s { margin-top: 1.5mm; }
/* the online action is a text line, not a button: the same PDF is read on screen and printed */
.go { margin-top: 2mm; }
.go a { font-weight: 600; text-decoration: underline; text-decoration-thickness: 0.6pt; text-underline-offset: 0.6mm; }
.state { font-weight: 600; display: flex; align-items: center; gap: 1.5mm; margin-top: 1mm; }
.state svg { width: 1em; height: 1em; flex: none; }
.state.ok { color: var(--ok); } .state.bad { color: var(--bad); }

/* 3 · who and where: two titled columns */
.two { display: grid; grid-template-columns: 1fr 1fr; column-gap: 10mm; }

/* 4 · work: a real table — a filled header row, lines between rows, numbers on the right */
table.t { width: 100%; border-collapse: collapse; table-layout: fixed; }
.t col.q { width: 18mm; } .t col.p { width: 26mm; } .t col.a { width: 27mm; } .t col.dt { width: 30mm; } .t col.c { width: 10mm; } .t col.u { width: 14mm; } .t col.sku { width: 31mm; } .t col.rc { width: 13mm; }
.t thead { display: table-header-group; }
.t th { background: var(--fill); font-size: var(--s); font-weight: 600; text-align: left; padding: 1.5mm 2.5mm; color: var(--ink); ${work ? "border-top: 1pt solid #000; border-bottom: 1pt solid #000;" : ""} }
.t th.n { text-align: right; } /* v7: number headers sit over their numbers (v6 left them left-aligned) */
.t td { padding: 1.15mm 2.5mm; border-bottom: 0.75pt solid var(--line); vertical-align: top; }
.t td.it { overflow-wrap: anywhere; }
.t td.nw { white-space: nowrap; }
.t tbody:last-child tr:last-child td { border-bottom: 0; }
.t .d { font-size: var(--s); color: var(--mut); margin-top: 0.6mm; }
.t tr { break-inside: avoid; page-break-inside: avoid; }
.t tbody.keep { break-inside: avoid; page-break-inside: avoid; }
.t .grp td { font-weight: 600; padding-top: 2.6mm; border-bottom: 1pt solid var(--ink); }
.t .sub td { font-weight: 600; border-bottom: 0; padding-bottom: 1mm; }
.t .out td { color: var(--mut); }
.t .me td { font-weight: 600; background: var(--tint); }
.t .tag { font-size: var(--s); font-weight: 600; margin-left: 2mm; }

/* 5 · totals: label left, figure right, in the right half; the grand line bigger */
.sums { display: grid; grid-template-columns: 1fr 88mm; column-gap: 10mm; align-items: start; }
.sums dl { margin: 0; display: grid; grid-template-columns: 1fr auto; }
.sums dt, .sums dd { padding: 1.2mm 0; border-bottom: 0.75pt solid var(--line); margin: 0; }
.sums dd { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.sums .g { font-size: var(--h2); font-weight: 600; border-bottom: 0; border-top: 1pt solid var(--ink); padding-top: 2mm; }
.sums .note { max-width: 70mm; }

/* 6 · how to pay: the one QR on the left, every other way as a row on the right */
.pay { display: grid; grid-template-columns: 50mm 1fr; column-gap: 10mm; }
.qrbox .qr { width: 25mm; height: 25mm; display: block; margin-bottom: 2mm; }
.ways { margin: 0; display: grid; grid-template-columns: 26mm 1fr; align-content: start; }
.ways dt, .ways dd { margin: 0; padding: 1.3mm 0; border-bottom: 0.75pt solid var(--line); }
.ways dt { font-weight: 600; }
.ways dt:first-of-type, .ways dt:first-of-type + dd { padding-top: 0; }
.ways dt:last-of-type, .ways dd:last-of-type { border-bottom: 0; }
.txt { white-space: pre-line; overflow-wrap: anywhere; }
.sigs { display: grid; grid-template-columns: 1fr 1fr; column-gap: 10mm; margin-top: 2mm; }
.sig { display: grid; grid-template-columns: 1fr 26mm; column-gap: 3mm; }
.sig .ln { height: 8mm; border-bottom: 0.75pt solid var(--ink); }
.sig .s { margin-top: 1mm; }
/* the end of an estimate — notes, terms and the signature — stays together */
.end { break-inside: avoid; page-break-inside: avoid; }
.box { display: inline-block; width: 4mm; height: 4mm; border: 0.75pt solid #000; vertical-align: -0.6mm; }
`;

const framed = (foot, body) => `<table class="frame"><tfoot><tr><td><div class="room"></div></td></tr></tfoot><tbody><tr><td>
${body}
</td></tr></tbody></table>
<div class="foot">${foot.map(esc).join(" &nbsp;·&nbsp; ")}</div>
<style>@page { @bottom-left { content: "${foot.join("  ·  ")}"; } }</style>`;
const page = (title, style, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>${style}</style></head><body>
${body}
</body></html>`;

/* 1 · header */
function header(kind, number, dateLine, brand, withLogo = true, work = false) {
  return `<header class="top">
  <div class="who">${withLogo ? logo(work ? "#000" : markColor(brand)) : ""}<div>
    <div class="co b">${esc(CO.name)}</div>
    <div class="s">${map(CO.addr, ", ")} &nbsp;·&nbsp; ${tel(CO.phone)}<br>${mail(CO.email)} &nbsp;·&nbsp; ${esc(CO.lic)}</div>
  </div></div>
  <div class="doc"><h1>${esc(kind)}</h1><div class="no">${esc(number)}</div><div class="s">${dateLine}</div></div>
</header>`;
}
/* 2 · key block */
const go = (label, url, after = "") => `<div class="go">${esc(label)}: <a href="https://${url}">${esc(url)}</a>${after}</div>`;
const key = ({ label, fig, lines = "", act = "" }) => `<section class="key"><div><div class="s">${esc(label)}</div><div class="fig">${fig}</div>${lines}</div>${act ? `<div class="act">${act}</div>` : ""}</section>`;
const facts = (pairs) => `<div class="facts">${pairs.map(([k, v]) => `<div><div class="s">${esc(k)}</div><div class="b">${v}</div></div>`).join("")}</div>`;
/* 3 · who and where */
const parties = (clientTitle) => `<section class="block two">
  <div class="col"><h2>${esc(clientTitle)}</h2>${esc(CLIENT.name)}<br>${tel(CLIENT.phone)} &nbsp;·&nbsp; ${mail(CLIENT.email)}</div>
  <div class="col"><h2>Job</h2>${esc(JOB.name)} <span class="s">${JOB.no}</span><br>${map(CLIENT.addr, ", ")}</div>
</section>`;
const textBlock = (title, html) => `<section class="block"><h2>${esc(title)}</h2><div class="txt">${html}</div></section>`;

/* ---------- estimate ---------- */
const L = (name, qty, unit, price, extra = {}) => ({ name, qty, unit, price, ...extra });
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
function sums(sections) {
  let sub = 0, taxable = 0;
  for (const s of sections) for (const l of s.lines) if (!l.out) { const v = Math.round(l.qty * l.price); sub += v; if (s.tax) taxable += v; }
  const tax = Math.round(taxable * 0.095);
  const total = sub + tax;
  return { sub, taxable, tax, total, deposit: Math.min(Math.round(total * 0.1), 100000) };
}
function workTable(sections) {
  const row = (l) => {
    const sum = Math.round(l.qty * l.price);
    const q = l.unit === "ft" ? `${l.qty} ft` : `${l.qty} ${l.unit}`;
    return `<tr${l.out ? ` class="out"` : ""}><td class="it">${esc(l.name)}${l.out ? ` <span class="s">· optional, not in the total</span>` : ""}${l.d ? `<div class="d">${esc(l.d)}</div>` : ""}</td><td class="n">${q}</td><td class="n">${l.price ? usd(l.price) : ""}</td><td class="n">${l.price ? `${l.out ? "+ " : ""}${usd(sum)}` : "Included"}</td></tr>`;
  };
  // a section's name never stays alone at the bottom of a page: it rides with the first two lines; ≤ 4 lines never split
  const body = sections.map((s) => {
    const sub = s.lines.filter((l) => !l.out).reduce((a, l) => a + Math.round(l.qty * l.price), 0);
    const grp = `<tr class="grp"><td colspan="4">${esc(s.title)}</td></tr>`;
    const subRow = `<tr class="sub"><td colspan="3" class="n">${esc(s.title)} subtotal</td><td class="n">${usd(sub)}</td></tr>`;
    const ls = s.lines;
    return ls.length <= 4
      ? `<tbody class="keep">${grp}${ls.map(row).join("")}${subRow}</tbody>`
      : `<tbody class="keep">${grp}${ls.slice(0, 2).map(row).join("")}</tbody><tbody>${ls.slice(2, -2).map(row).join("")}</tbody><tbody class="keep">${ls.slice(-2).map(row).join("")}${subRow}</tbody>`;
  }).join("");
  return `<table class="t"><colgroup><col><col class="q"><col class="p"><col class="a"></colgroup>
<thead><tr><th>Item</th><th class="n">Qty</th><th class="n">Unit price</th><th class="n">Amount</th></tr></thead>${body}</table>`;
}

function estimate({ sections, number, file, note, brand = "#1F4E79" }) {
  const s = sums(sections);
  const body = `${header("Estimate", number, "Issued 12/19/2026", brand)}
${key({ label: "Estimate total", fig: usd(s.total), lines: `<div>Valid until <b>01/18/2027</b> &nbsp;·&nbsp; Deposit on signing <b>${usd(s.deposit)}</b></div>${go("Review and sign online", "gorix.app/p/E8R1Q", " &nbsp;·&nbsp; or sign on the last page")}` })}
${parties("Prepared for")}
<section class="block flow"><h2>Work</h2>${workTable(sections)}</section>
<section class="block sums"><div><h2>Totals</h2><p class="s note">Sales tax 9.5% applies to materials only (gutters, downspouts and hardware). Labor is not taxed.</p></div>
<dl><dt>Subtotal</dt><dd>${usd(s.sub)}</dd><dt>Sales tax on ${usd(s.taxable)}</dt><dd>${usd(s.tax)}</dd><dt class="g">Total</dt><dd class="g">${usd(s.total)}</dd></dl></section>
<div class="end">
${textBlock("Notes", esc(note))}
${textBlock("Terms", "Deposit due on signing, balance due on completion. 5-year workmanship warranty on all gutter installations.")}
<section class="block"><h2>Approval</h2><p>By signing below, you accept this estimate for <b>${usd(s.total)}</b>.</p>
<div class="sigs">
  <div class="sig"><div class="ln"></div><div class="ln"></div><div class="s">Client: ${esc(CLIENT.name)}</div><div class="s">Date</div></div>
  <div class="sig"><div class="ln"></div><div class="ln"></div><div class="s">For ${esc(CO.name)}</div><div class="s">Date</div></div>
</div></section>
</div>`;
  fs.writeFileSync(path.join(OUT, file), page(`Estimate ${number}`, css({ brand, small: 10 }), framed([CO.name, `Estimate ${number}`], body)));
  return s;
}

/* ---------- invoice and receipt ---------- */
const PAY_URL = "gorix.app/p/7KQ2M";
const P_DEP = { date: "12/01/2026", method: "Zelle", what: "Deposit", amount: 32915, receipt: "RCP-0027" };
const P_CHK = { date: "12/10/2026", method: "Check #4417", what: "Partial payment", amount: 150000, receipt: "RCP-0031" };
const P_VEN = { date: "12/15/2026", method: "Venmo", what: "Partial payment", amount: 50000, receipt: "RCP-0034" };
const P_FIN = { date: "12/18/2026", method: "Card, online", what: "Final payment", amount: 347149 - 32915 - 150000, receipt: "RCP-0036" };
const paid = (ps) => ps.reduce((a, p) => a + p.amount, 0);

function paymentsTable(payments, mark) {
  return `<table class="t"><colgroup><col class="dt"><col><col class="a"></colgroup>
<thead><tr><th>Date</th><th>Method</th><th class="n">Amount</th></tr></thead><tbody class="keep">
${payments.map((p) => `<tr${p.receipt === mark ? ` class="me"` : ""}><td>${p.date}</td><td>${esc(p.method)} · ${esc(p.what.toLowerCase())}${p.receipt === mark ? `<span class="tag">This receipt</span>` : ""}</td><td class="n">${usd(p.amount)}</td></tr>`).join("")}
</tbody></table>`;
}
const sumsDl = (rows) => `<dl>${rows.map(([k, v, g]) => `<dt${g ? ` class="g"` : ""}>${k}</dt><dd${g ? ` class="g"` : ""}>${v}</dd>`).join("")}</dl>`;

function howToPay(many) {
  const ways = [
    ["Zelle", `${mail("pay@mitchellhomeservices.com")}`],
    ...(many ? [["Venmo", `<a href="https://venmo.com/u/mitchell-home">@mitchell-home</a>`], ["Cash App", `<a href="https://cash.app/$MitchellHome">$MitchellHome</a>`]] : []),
    ["Check", `Payable to Mitchell Home Services LLC<br>Mail to ${map(CO.addr, ", ")}`],
    ...(many ? [["Cash", "On completion; our technician gives you a receipt."]] : []),
  ];
  return `<section class="block"><h2>How to pay</h2><div class="pay">
  <div class="qrbox"><a href="https://${PAY_URL}">${qrSvg("https://" + PAY_URL)}</a><div class="b">Pay online, card or bank</div><a href="https://${PAY_URL}">${PAY_URL}</a><div class="s">Scan with your phone camera</div></div>
  <dl class="ways">${ways.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>
</div></section>`;
}

function invoice({ brand, withLogo = true, file, many = false, payments = [P_DEP, P_CHK], due = "01/02/2027", state = "open", extra = [] }) {
  const rows = [
    ["Estimate EST-0118", "Signed 11/28/2026", 329149],
    ["Change order #1, extra downspout at the garage", "Approved 12/08/2026", 18000],
    ...extra,
  ];
  const TOTAL = rows.reduce((a, r) => a + r[2], 0);
  const PAID = paid(payments);
  const BAL = TOTAL - PAID;
  const last = payments[payments.length - 1];
  const k = state === "paid"
    ? key({ label: "Amount paid", fig: usd(PAID), lines: `<div class="state ok">${okMark}Paid in full on ${last.date}</div>${facts([["Balance due", usd(0)]])}` })
    : key({ label: "Amount due", fig: usd(BAL),
        lines: (state === "overdue" ? `<div class="state bad">${badMark}Overdue since ${due}</div>` : `<div>Due by <b>${due}</b></div>`) + go("Pay online", PAY_URL) });
  const body = `${header("Invoice", "INV-0214", "Issued 11/30/2026", brand, withLogo)}
${k}
${parties("Bill to")}
<section class="block"><h2>Work</h2><table class="t"><colgroup><col><col class="a"></colgroup>
<thead><tr><th>Item</th><th class="n">Amount</th></tr></thead><tbody class="keep">
${rows.map(([a, b, c]) => `<tr><td class="it">${esc(a)} <span class="s">· ${esc(b)}</span></td><td class="n">${usd(c)}</td></tr>`).join("")}
<tr class="sub"><td class="n">Invoice total</td><td class="n">${usd(TOTAL)}</td></tr></tbody></table></section>
<section class="block"><h2>Payments</h2>${paymentsTable(payments)}
<div class="sums" style="margin-top:3mm"><div></div>${sumsDl([["Paid to date", usd(PAID)], ["Balance due", usd(BAL), true]])}</div></section>
${state === "paid" ? "" : howToPay(many)}
${textBlock("Notes", "Thank you for your business. Your 5-year workmanship warranty starts on the day of completion." + (state === "paid" ? `\nQuestions: ${tel(CO.phone)} · ${mail(CO.email)}` : ""))}`;
  fs.writeFileSync(path.join(OUT, file), page("Invoice INV-0214", css({ brand }), framed([CO.name, "Invoice INV-0214"], body)));
}

function receipt() {
  const brand = "#1F4E79";
  const payments = [P_DEP, P_CHK];
  const p = P_CHK;
  const TOTAL = 347149;
  const PAID = paid(payments);
  const body = `${header("Receipt", p.receipt, `Paid ${p.date}`, brand)}
${key({ label: "Payment received", fig: usd(p.amount), lines: `<div class="state ok">${okMark}Paid ${p.date} by ${esc(p.method)}</div>`,
    act: `<div class="s">Balance remaining</div><div class="fig" style="font-size:var(--h2)">${usd(TOTAL - PAID)}</div><div class="s">on invoice INV-0214</div>` })}
${parties("Received from")}
<section class="block"><h2>Payment history, invoice INV-0214</h2>${paymentsTable(payments, p.receipt)}
<div class="sums" style="margin-top:3mm"><div></div>${sumsDl([["Invoice total", usd(TOTAL)], ["Paid to date", usd(PAID)], ["Balance remaining", usd(TOTAL - PAID), true]])}</div></section>
${textBlock("Notes", `Thank you for your payment. Keep this receipt for your records.\nQuestions: ${tel(CO.phone)} · ${mail(CO.email)}`)}`;
  fs.writeFileSync(path.join(OUT, "receipt.html"), page(`Receipt ${p.receipt}`, css({ brand }), framed([CO.name, `Receipt ${p.receipt}`], body)));
}

/* ---------- work family: purchase order, black and white ----------
   v7: one grid for the whole page. Content width 178 mm splits in two halves at 94 mm (84 + 10 gap + 84), as .two does.
   Table columns sit on those lines: Qty 0–24 · Item 24–94 · SKU 94–128 · Pack 128–158 · Rcvd 158–178, with no left
   padding in cells, so the text of Vendor / Item and of Deliver to / SKU / On-site contact / Date starts on the same line.
   Qty is one column, "12 ea", right-aligned; no "#" column. The key block is the same light-grey panel as in the client
   documents (no heavy black frame). Received: the two lines are equally long (each a half), with room to write. */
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
  const poCss = `
.key.po { grid-template-columns: 79mm 1fr; column-gap: 10mm; align-items: start; padding: 4mm 5mm; }
.key.po .act { text-align: left; }
.key.po .act .s { margin-top: 0; }
.key.po .act .b { font-size: var(--h2); margin-top: 0.5mm; }
table.po col.q { width: 24mm; } table.po col.sku { width: 34mm; } table.po col.pk { width: 30mm; } table.po col.rc { width: 20mm; }
table.po th, table.po td { padding-left: 0; padding-right: 4mm; }
table.po th:last-child, table.po td:last-child { padding-right: 0; }
table.po td { padding-top: 1.6mm; padding-bottom: 1.6mm; vertical-align: middle; }
table.po .q b { font-weight: 600; }
.lines { display: grid; grid-template-columns: 1fr 1fr; column-gap: 10mm; row-gap: 5mm; margin-top: 1mm; }
.lines .ln { height: 11mm; border-bottom: 0.75pt solid #000; }
.lines .full { grid-column: 1 / -1; }
.lines .s { margin-top: 1mm; }`;
  const body = `${header("Purchase order", "PO-0057", "Ordered 12/19/2026 · Revision 1", "#000", true, true)}
<section class="key po"><div><div class="s">Deliver by</div><div class="fig">Tue, 12/22/2026</div><div class="b">before 9 AM</div></div>
<div class="act"><div class="s">On-site contact, receives the delivery</div><div class="b">Ryan</div><div>${tel(CO.phone)}</div></div></section>
<section class="block two">
  <div class="col"><h2>Vendor</h2>ABC Supply Co. #412 <span class="s">Account 88-2041</span><br>${map(["2711 E Foothill Blvd", "Pasadena, CA 91107"])}<br>${tel("(626) 555-0120")}</div>
  <div class="col"><h2>Job · Deliver to</h2>${esc(CLIENT.name)} <span class="s">${JOB.no}</span><br>${map(CLIENT.addr)}</div>
</section>
<section class="block flow"><h2>Items (${L2.length})</h2><table class="t po"><colgroup><col class="q"><col><col class="sku"><col class="pk"><col class="rc"></colgroup>
<thead><tr><th class="n">Qty</th><th>Item</th><th>SKU</th><th>Pack</th><th>Received</th></tr></thead><tbody>
${L2.map(([sku, name, q, u, note]) => `<tr><td class="n q"><b>${q}</b> ${u}</td><td class="it">${esc(name)}</td><td class="nw">${sku}</td><td class="s">${esc(note)}</td><td><span class="box"></span></td></tr>`).join("")}
</tbody></table></section>
${textBlock("Notes", `Call Ryan on arrival: ${tel(CO.phone)}.\nPrices as quoted on account. Do not substitute colors.`)}
<section class="block"><h2>Received</h2><div class="lines">
  <div><div class="ln"></div><div class="s">Received by, print name and sign</div></div>
  <div><div class="ln"></div><div class="s">Date and time</div></div>
  <div class="full"><div class="ln"></div><div class="s">Short, damaged or wrong items</div></div>
</div></section>`;
  fs.writeFileSync(path.join(OUT, "purchase-order.html"), page("Purchase order PO-0057", css({ work: true }) + poCss, framed([CO.name, "Purchase order PO-0057"], body)));
}

/* ---------- long estimate: 34 lines, very long names and descriptions ---------- */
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

estimate({ sections: SHORT, number: "EST-0118", file: "estimate-a.html", note: "Work takes one day. We protect landscaping and clean up all debris." });
estimate({ sections: LONG, number: "EST-0124", file: "estimate-long-a.html", note: longNote });
invoice({ brand: "#1F4E79", file: "invoice.html" });
invoice({ brand: "#1F4E79", file: "invoice-many-methods.html", many: true });
invoice({ brand: "#1F4E79", file: "invoice-many-3payments.html", many: true, payments: [P_DEP, P_CHK, P_VEN], extra: [["Change order #2, gutter guard on the back elevation", "Approved 12/14/2026", 71400], ["Change order #3, replace two rotted rafter tails", "Approved 12/16/2026", 27000]] });
invoice({ brand: "#1F4E79", file: "invoice-paid.html", payments: [P_DEP, P_CHK, P_FIN], state: "paid" });
invoice({ brand: "#1F4E79", file: "invoice-overdue.html", due: "12/15/2026", state: "overdue" });
invoice({ brand: "#2E5D4B", withLogo: false, file: "invoice-green-nologo.html" });
invoice({ brand: "#E2C15E", file: "invoice-yellow.html" });
receipt();
po();
console.log("written to", OUT);
