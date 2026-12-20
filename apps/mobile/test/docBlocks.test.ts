import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { print as P } from "@octo/design-tokens";
import { docCards, docKeep, docNote, docSection, docSigs, docTable, docTotals } from "@/features/docBlocks";
import { docCss, docPage } from "@/features/docPdf";

// #4319: one set of document blocks for every PDF; their look — one stylesheet from the print tokens (DS §19.2)
const company = { name: "Demo Co", address: "1 Main St", phone: "", email: "", website: "", licenses: [], contacts: [] } as never;
const fontSizes = (css: string) => [...css.matchAll(/font-size:\s*([\d.]+)pt/g)].map((m) => Number(m[1]));

describe("docBlocks — the blocks of every document (#4319)", () => {
  it("cards: an empty card is left out, all empty — nothing; text is escaped", () => {
    expect(docCards([{ label: "Client", lines: [undefined, ""] }])).toBe("");
    const h = docCards([
      { label: "Client", lines: ["<b>Kim</b>", undefined] },
      { label: "Address", lines: [] },
    ]);
    expect(h).toContain(`<div class="cards">`);
    expect(h).toContain("&lt;b&gt;Kim&lt;/b&gt;");
    expect(h).not.toContain("Address");
  });
  it("table: the head repeats on every page, the last `right` columns are numbers, a group's heading spans the row", () => {
    const h = docTable({ head: ["Item", "Qty", "Amount"], right: 2, rows: [{ cells: ["Gutter"], kind: "grp" }, { cells: ["5\" K", "40 ft", "$400.00"], kind: "d1" }] });
    expect(h).toContain("<thead>");
    expect(h).toContain(`<th>Item</th><th class="r">Qty</th><th class="r">Amount</th>`);
    expect(h).toContain(`<tr class="grp"><td colspan="3">Gutter</td></tr>`);
    expect(h).toContain(`<tr class="d1"><td>5&quot; K</td><td class="r">40 ft</td><td class="r">$400.00</td></tr>`);
    expect(docTable({ rows: [] })).toBe("");
  });
  it("totals: bold total, grey «paid» line", () => {
    const h = docTotals([{ label: "Subtotal", value: "$1,000.00" }, { label: "Paid", value: "−$100.00", kind: "mut" }, { label: "Balance", value: "$900.00", kind: "tot" }]);
    expect(h).toMatch(/^<table class="sums">/);
    expect(h).toContain(`<tr class="tot"><td>Balance</td>`);
    expect(h).toContain(`<td class="r mut">−$100.00</td>`);
  });
  it("note: empty — nothing; the text keeps its line breaks under its heading", () => {
    expect(docNote("Notes", "  ")).toBe("");
    expect(docNote("Terms", "a\nb")).toBe(`${docSection("Terms")}<p class="note">a\nb</p>`);
  });
  it("#4384 table: a box to tick is drawn (a frame, no glyph), a ticked one has the check mark; the sub-line goes under the first text, not the box; `big` marks the table", () => {
    const h = docTable({ big: true, rows: [{ cells: ["☐", "Install", "40 ft"], sub: "front side" }, { cells: ["☑", "Done"] }] });
    expect(h).toContain(`<table class="big">`);
    expect(h).toContain(`<td class="box"><span class="tick"></span></td><td>Install<br><span class="mut">front side</span></td>`);
    expect(h).toMatch(/<td class="box"><span class="tick"><svg[^>]*><path[^>]*><\/svg><\/span><\/td><td>Done<\/td>/);
    expect(h).not.toMatch(/[☐☑]/);
  });
  it("#4384 signatures: the date has its own line; keep holds blocks on one page", () => {
    expect(docSigs([{ label: "Crew", date: "Date:" }])).toContain(`<div class="mut">Crew</div><div class="dateline"><span class="mut">Date:</span></div></div>`);
    expect(docKeep("<p>a</p>", "<p>b</p>")).toBe(`<div class="keep"><p>a</p>\n<p>b</p></div>`);
  });
  it("signatures: a line with the drawn signature, the label and the lines under it", () => {
    const h = docSigs([{ label: "Customer", svg: "<svg></svg>", under: ["Kim", undefined] }, { label: "Crew" }]);
    expect(h).toContain(`<div class="sig"><div class="line"><svg></svg></div><div class="mut">Customer</div><div class="mut">Kim</div></div>`);
    expect(h).toContain(`<div class="sig"><div class="line"></div><div class="mut">Crew</div></div>`);
  });
});

describe("docCss — one stylesheet, every size from the print tokens (#4319, Н-34)", () => {
  it.each(["classic", "modern", "compact"] as const)("%s: a contract (the estimate) has no text below %s pt", (style) => {
    const html = docPage({ title: "Estimate", meta: [], footer: "", company, body: "", opts: { lang: "en", style }, contract: true });
    const css = html.slice(html.indexOf("<style>"), html.indexOf("</style>"));
    for (const pt of fontSizes(css)) expect(pt).toBeGreaterThanOrEqual(P.contract.minPt);
  });
  it("signatures, totals, cards and a table row never split across pages; the footer has its room", () => {
    const css = docCss(P.styles.classic, P.styles.classic.fontPt);
    for (const sel of [".sigs", ".sums", ".cards", "tr"]) expect(css).toMatch(new RegExp(`\\n${sel.replace(".", "\\.")} \\{[^}]*page-break-inside: avoid`));
    // #4352: the room repeats on EVERY page (the frame table's footer row), not only after the last line
    expect(css).toContain(`.room { height: ${P.block.footReservePt}pt; }`);
    expect(css).toContain(".frame > tfoot { display: table-footer-group; }");
    // the frame's own row may break (every other row may not)
    expect(css).toMatch(/\.frame > tbody > tr, \.frame > tfoot > tr \{ break-inside: auto;/);
    const html = docPage({ title: "Invoice", meta: [], footer: "Invoice · Co", company, body: "<p>x</p>", opts: { lang: "en" } });
    expect(html).toMatch(/<table class="frame"><tfoot><tr><td><div class="room"><\/div><\/td><\/tr><\/tfoot><tbody><tr><td>\n<div class="page">/);
  });
  it("the page number where the print engine knows margin boxes (Chromium); iOS WebKit ignores it — no workaround", () =>
    expect(docCss(P.styles.modern, P.styles.modern.fontPt)).toContain(`@bottom-right { content: counter(page) " / " counter(pages);`));
  it("#4384: nothing printed is smaller than 8 pt (9 in classic and modern); the drawn box, the date line and the keep block are in the sheet", () => {
    for (const k of ["classic", "modern", "compact"] as const) {
      const css = docCss(P.styles[k], P.styles[k].fontPt);
      expect(Math.min(...fontSizes(css))).toBeGreaterThanOrEqual(k === "compact" ? 8 : 9);
      expect(css).toContain(`.tick { display: inline-block; box-sizing: border-box; width: ${P.block.tickPt}pt; height: ${P.block.tickPt}pt;`);
      expect(css).toContain(`.sig .dateline {`);
      expect(css).toMatch(/\.keep \{ break-inside: avoid/);
    }
    expect(P.block.sigLinePt).toBeGreaterThanOrEqual(34); // ≥ 12 mm of room to sign
  });
  it("no size written in place: every pt / px / % in the sheet is a print token's value", () => {
    const allowed = new Set<number>([
      ...Object.values(P.block),
      ...Object.values(P.contract),
      ...(["classic", "modern", "compact"] as const).flatMap((k) => {
        const s = P.styles[k];
        return [...Object.values(s.fontPt), s.rowPadPt, s.headRulePx, s.brandBandPt, s.logoPt, s.sectionGapPt, s.rowPadPt * P.block.groupRows, s.rowPadPt * P.block.indentRows];
      }),
      P.pagePadMm,
      P.page.wMm,
      P.page.hMm,
      100, // a table and the page are the whole width — not a size
    ]);
    for (const k of ["classic", "modern", "compact"] as const) {
      const css = docCss(P.styles[k], P.styles[k].fontPt, true);
      for (const m of css.matchAll(/([\d.]+)(pt|px|mm|%)/g)) expect([k, m[0], allowed.has(Number(m[1]))]).toEqual([k, m[0], true]);
    }
  });
});
