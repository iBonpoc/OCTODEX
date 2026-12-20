/** unit:docSheet — #4852 PR2 (DS §19.2б): the v7 sheet — links (tel / mailto / maps), the brand colour only in the key block's
 *  tint, the work family black on white, every size from `print.doc`, the QR only of an https link, Inter put in at save time. */
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {}, Image: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { print } from "@octo/design-tokens";
import { brandHex, goLine, mailLink, mapLink, sheetCss, sheetPage, telLink, tintOf, withBold } from "../src/features/docSheet";
import { payQrSvg, QR_QUIET } from "../src/features/docQr";
import { DOC_FONTS_MARK, withDocFonts } from "../src/features/docFonts";
import type { PortalData } from "../src/cloud/portal";

const D = print.doc;
const company = (over: Partial<PortalData["company"]> = {}): PortalData["company"] =>
  ({ name: "Mitchell Home Services", phone: "(626) 555-0187", email: "office@mitchell.test", address: "1180 E Walnut St, Pasadena, CA 91106", licenses: [], contacts: [], ...over }) as PortalData["company"];
const page = (over: Partial<PortalData["company"]> = {}, family?: "client" | "work") =>
  sheetPage({ lang: "en", kind: "Invoice", number: "INV-0214", dateLine: "Issued 11/30/2026", company: company(over), blocks: ["<section class=\"key\"></section>"], pageLabel: ["Page ", " of ", ""], family });

describe("unit:docSheet — links (DS §19.2б п.4)", () => {
  it("телефон — tel: с +1, почта — mailto:, адрес — карты; на бумаге без цвета и подчёркивания", () => {
    expect(telLink("(626) 555-0187")).toBe(`<a href="tel:+16265550187">(626) 555-0187</a>`);
    expect(telLink("+1 626 555 0187")).toBe(`<a href="tel:+16265550187">+1 626 555 0187</a>`);
    expect(telLink("ext. 12")).toBe("ext. 12");
    expect(telLink(undefined)).toBe("");
    expect(mailLink("a@b.test")).toBe(`<a href="mailto:a@b.test">a@<wbr>b.test</a>`);
    expect(mapLink(["1420 Oak Grove Ave", "Pasadena, CA 91103"])).toBe(
      `<a href="https://www.google.com/maps/search/?api=1&amp;query=1420%20Oak%20Grove%20Ave%2C%20Pasadena%2C%20CA%2091103">1420 Oak Grove Ave, Pasadena, CA 91103</a>`,
    );
    expect(mapLink([undefined, " "])).toBe("");
    const h = page();
    expect(h).toContain(`href="tel:+16265550187"`);
    expect(h).toContain(`href="mailto:office@mitchell.test"`);
    expect(h).toContain("google.com/maps/search");
    expect(h).toContain("a { color: inherit; text-decoration: none; }");
  });
  it("действие онлайн — строка текстом, подчёркнута только она; кнопок нет", () => {
    expect(goLine("Pay online", "https://gorix.app/p/7KQ2M")).toBe(`<div class="go">Pay online: <a href="https://gorix.app/p/7KQ2M">gorix.app/p/7KQ2M</a></div>`);
    expect(goLine("Pay online", undefined)).toBe("");
    expect(goLine("Pay online", "javascript:alert(1)")).toBe("");
    expect(page()).toMatch(/\.go a \{[^}]*text-decoration: underline/);
    expect(page()).not.toMatch(/<button/);
  });
  it("экранирование: имя, телефон и значение жирным", () => {
    expect(withBold((d) => `Due by ${d} <now>`, "01/02/2027")).toBe("Due by <b>01/02/2027</b> &lt;now&gt;");
    expect(page({ name: "A & <B>" })).toContain("A &amp; &lt;B&gt;");
  });
});

describe("unit:docSheet — colour (DS §19.2б п.5)", () => {
  it("фирменный цвет — только чистый hex; подложка главного блока — он на tintAlpha по белому", () => {
    expect(brandHex("#1f4e79")).toBe("#1F4E79");
    expect(brandHex("#abc")).toBe("#AABBCC");
    expect(brandHex("red; background: url(x)")).toBeUndefined();
    expect(tintOf("#1F4E79")).toBe("#EDF1F4");
    expect(tintOf("#000000", 0.08)).toBe("#EBEBEB");
    const h = page({ color: "#1F4E79" });
    expect(h).toMatch(/\.key \{[^}]*background: #EDF1F4/);
    // the brand colour itself is nowhere else on the paper
    expect(h).not.toContain("#1F4E79");
  });
  it("без цвета компании — подложка из цвета текста; кривой цвет не попадает в CSS", () => {
    expect(page()).toMatch(new RegExp(`\\.key \\{[^}]*background: ${tintOf(print.ink)}`));
    expect(page({ color: "</style><script>" })).not.toContain("<script>");
  });
  it("рабочая семья — чёрное на белом: ни одного цвета, кроме work.ink / work.tint / бумаги", () => {
    const css = sheetCss({ tint: "#EDF1F4", family: "work", pageLabel: ["", "", ""] });
    const colours = new Set(css.match(/#[0-9A-Fa-f]{3,8}\b|rgba?\([^)]*\)/g));
    for (const c of colours) expect([D.work.ink, D.work.tint, D.work.fill, print.paper]).toContain(c);
    expect(css).not.toContain("#EDF1F4");
  });
});

describe("unit:docSheet — sizes and page (DS §19.2б п.1, п.7)", () => {
  it("поля A4 и шкала — из print.doc", () => {
    const h = page();
    expect(h).toContain(`@page { size: ${print.page.wMm}mm ${print.page.hMm}mm; margin: ${D.page.topMm}mm ${D.page.sideMm}mm ${D.page.bottomMm}mm;`);
    expect(h).toContain(`font-size: ${D.fontPt.body}pt; line-height: ${D.lineHeight};`);
    expect(h).toContain(`.doc h1 { font-size: ${D.fontPt.title}pt;`);
    expect(h).toContain(`.sums { display: grid; grid-template-columns: 1fr ${D.sumsMm}mm;`);
  });
  it("подвал «компания · вид и номер» на каждом листе и «Page N of M» в поле страницы", () => {
    const h = page();
    expect(h).toContain(`<div class="foot">Mitchell Home Services  ·  Invoice INV-0214</div>`);
    expect(h).toContain(`content: "Page " counter(page) " of " counter(pages) "";`);
    expect(h).toContain(`<tfoot><tr><td><div class="room"></div></td></tr></tfoot>`);
    // ревью PR3: in Chromium both halves of the footer are page-margin boxes on one line; the fixed line stays for iOS
    expect(h).toContain(`@bottom-left { content: "Mitchell Home Services  ·  Invoice INV-0214";`);
    expect(h).toContain("@supports (-webkit-app-region: drag) { @media print { .foot { display: none; } .room { height: 0; } } }");
    // a company name never closes the stylesheet from a CSS string
    const evil = page({ name: `A "B" </style><script>x</script>` });
    expect(evil).toContain(`@bottom-left { content: "A \\"B\\" \\3C /style>\\3C script>x\\3C /script>  ·  Invoice INV-0214";`);
    expect(evil.indexOf("</style>")).toBe(evil.lastIndexOf("</style>"));
  });
});

describe("unit:docSheet — QR (DS §19.2б п.3)", () => {
  it("только https-ссылка; чёрное на белом, тихая зона 4 модуля; размер в макете не меньше минимума", () => {
    expect(payQrSvg(undefined)).toBe("");
    expect(payQrSvg("Zelle pay@acme.test")).toBe("");
    expect(payQrSvg("http://gorix.app/p/1")).toBe("");
    const svg = payQrSvg("https://gorix.app/p/7KQ2M");
    const size = Number(/viewBox="0 0 (\d+) \1"/.exec(svg)?.[1]);
    // version 2 at correction M holds this link: 25 modules + the quiet zone on both sides
    expect(size).toBe(25 + QR_QUIET * 2);
    expect(svg).toContain(`fill="${print.paper}"`);
    expect(svg).toContain(`fill="${D.work.ink}"`);
    expect(D.qrMm).toBeGreaterThanOrEqual(D.qrMinMm);
    expect(payQrSvg("https://gorix.app/p/7KQ2M")).toBe(svg);
  });
});

describe("unit:docSheet — Inter is put in when the document is shown or saved (DS §19.2б п.1)", () => {
  it("в документе — метка и Inter первым в списке шрифтов; без метки документ идёт как есть", async () => {
    const h = page();
    expect(h).toContain(DOC_FONTS_MARK);
    expect(h).toContain(`font-family: "Inter", -apple-system`);
    expect(await withDocFonts("<p>old</p>")).toBe("<p>old</p>");
  });
});
