/** unit:changeOrderPdf — #3131 В3б: the client's copy of «Доп. работы» (spec 82 §7): in the CLIENT's language (rule 7), its lines, the total, how the client agreed. */
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { changeOrderHtml } from "../src/features/docPdf";
import { companyForPortal } from "../src/cloud/portal";
import { docLanguageFor } from "../src/data/people";
import { makeSeed } from "../src/data/seed";
import { translate, type DocLang } from "../src/i18n/translate";
import type { ChangeOrder, DB } from "../src/data/types";

function dbWith(lang: DocLang | undefined): { db: DB; co: ChangeOrder } {
  const db = makeSeed();
  const job = db.jobs.find((j) => j.customerId)!;
  db.customers = db.customers.map((x) =>
    x.id === job.customerId ? { ...x, name: "Rosa Diaz", people: [{ id: "m", name: "Rosa Diaz", role: "main", phones: [], emails: [], language: lang }] } : x,
  );
  db.company = db.company ? { ...db.company, docLanguage: "en" } : db.company;
  const co: ChangeOrder = {
    id: "co1",
    jobId: job.id,
    seq: 2,
    number: "CO-0002",
    lines: [
      { id: "a", name: "Outlet install", quantity: "5", unitPriceCents: 9000, taxable: true },
      { id: "b", name: "Hidden labor", quantity: "1", unitPriceCents: 0, clientVisible: false },
      { id: "c", name: "Dimmer (not chosen)", quantity: "1", unitPriceCents: 4000, isOptional: true, selected: false },
    ],
    amountCents: 47250,
    taxCents: 2250,
    status: "approved",
    approvalMethod: "manual",
    approvedAt: "2026-12-02T20:00:00Z",
  };
  db.changeOrders = [co];
  return { db, co };
}
const html = (lang: DocLang | undefined) => {
  const { db, co } = dbWith(lang);
  const job = db.jobs.find((j) => j.id === co.jobId)!;
  return changeOrderHtml(db, co, companyForPortal(db, "Acme"), { lang: docLanguageFor(db, { customerId: job.customerId }) });
};

describe("unit:changeOrderPdf", () => {
  it("ДАНО клиент говорит по-испански. ТОГДА PDF доп. работ — на испанском, а не на языке приложения (правило 7)", () => {
    const h = html("es");
    expect(h).toContain('lang="es"');
    expect(h).toContain(translate("es", "chg.row", { n: 2 }));
    expect(h).toContain(translate("es", "chg.how.verbal", { name: "Rosa Diaz" }));
    expect(h).not.toContain(translate("ru", "chg.total"));
  });
  it("#3828. ДАНО устное «да», потом подпись клиента (метод остался manual, signed). ТОГДА PDF говорит «подписал» (на месте / по ссылке), а не «устно»", () => {
    const { db, co } = dbWith("en");
    const job = db.jobs.find((j) => j.id === co.jobId)!;
    const pdf = (c: ChangeOrder) => changeOrderHtml(db, c, companyForPortal(db, "Acme"), { lang: docLanguageFor(db, { customerId: job.customerId }) });
    const site = pdf({ ...co, signed: true, signedVia: "on_site" });
    expect(site).toContain(translate("en", "chg.how.signed"));
    expect(site).not.toContain(translate("en", "chg.how.verbal", { name: "Rosa Diaz" }));
    expect(pdf({ ...co, signed: true, signedVia: "portal" })).toContain(translate("en", "chg.how.portal"));
    expect(pdf(co)).toContain(translate("en", "chg.how.verbal", { name: "Rosa Diaz" }));
  });
  it("строки клиента, налог и итог: скрытая строка и невыбранная необязательная в PDF не попадают", () => {
    const h = html("en");
    expect(h).toContain("Outlet install");
    expect(h).not.toContain("Hidden labor");
    expect(h).not.toContain("Dimmer (not chosen)");
    expect(h).toContain("$450.00");
    expect(h).toContain("$22.50");
    expect(h).toContain("$472.50");
    expect(h).toContain("CO-0002");
  });
  it("без налога — без строк «Подытог» и «Налог» (только «Итого»)", () => {
    const { db, co } = dbWith("en");
    const h = changeOrderHtml(db, { ...co, taxCents: 0, amountCents: 45000 }, companyForPortal(db, "Acme"), { lang: "en" });
    expect(h).not.toContain(translate("en", "chg.tax"));
    expect(h).toContain("$450.00");
  });
  it("черновик — без строки согласия (клиент ещё не сказал «да»)", () => {
    const { db, co } = dbWith("en");
    const h = changeOrderHtml(db, { ...co, status: "draft", approvedAt: undefined, approvalMethod: undefined }, companyForPortal(db, "Acme"), { lang: "en" });
    expect(h).not.toContain("✓");
  });
  it("#3820. ДАНО строка с единицей и причина доп. работ (старые данные с U+202E / U+200B, две строки). ТОГДА PDF печатает единицу и причину, как страница /p/, — очищенными, перенос строки — <br>", () => {
    const { db, co } = dbWith("en");
    const bad = { ...co, reason: "Rotten\u202E fascia\nsecond line\u200B", lines: [{ ...co.lines[0]!, unit: "sq ft\u200B" }] };
    const h = changeOrderHtml(db, bad, companyForPortal(db, "Acme"), { lang: "en" });
    expect(h).not.toMatch(/[\u202e\u200b]/);
    expect(h).toContain("<p>Rotten  fascia<br>second line</p>");
    expect(h).toContain(">5 sq ft<");
  });
  it("#3820. без единицы и без причины — как было: только количество, абзаца причины нет", () => {
    const h = html("en");
    expect(h).toContain(">5<");
    expect(h).not.toMatch(/<h2>[^<]*<\/h2>\s*<p>/);
  });
  it("#3811. ДАНО название строки, сохранённое до проверок сервера, с U+202E и U+200B. ТОГДА в PDF — без них (как на /p/, coNameOf)", () => {
    const { db, co } = dbWith("en");
    const bad = { ...co, lines: [{ ...co.lines[0]!, name: "Outlet\u202Eecnalab\u200B install" }] };
    const h = changeOrderHtml(db, bad, companyForPortal(db, "Acme"), { lang: "en" });
    expect(h).not.toMatch(/[\u202e\u200b]/);
    expect(h).toContain("Outlet ecnalab install");
  });
});
