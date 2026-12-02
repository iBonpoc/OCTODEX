/**
 * #2158 (founder 18.11: «Рабочий чертёж почему-то на русском… сохранилось всё на русском»; rule 7): a Gutters document is in
 * its reader's language — the client's: the client's; the crew's: the language of the app of the one who opens it (founder 02.12,
 * #3524: «внутри приложения каждый видит на своём языке интерфейса»), else the company's; the supplier's: en.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { gutterDocLang } from "../src/modules/gutters/docLang";
import type { DB } from "../src/data/types";

/** a measurement for nobody yet */
const NONE = { propertyId: null, leadId: null };
/** a company, a client with one property — enough for the language rule */
const base = (): DB =>
  ({
    company: { id: "co", name: "Co", docLanguage: "en" },
    customers: [{ id: "c1", name: "Ann", people: [] }],
    leads: [],
    properties: [{ id: "p1", customerId: "c1", address: "1 Main" }],
  }) as unknown as DB;

describe("unit:gutterDocLang — the reader's language (rule 7)", () => {
  it("the client's: the client's own language (es), whatever the app's", () => {
    const db = base();
    const c = db.customers[0];
    // the client's main person speaks Spanish (the client's language lives on its people)
    const withEs: DB = { ...db, customers: db.customers.map((x) => (x.id === c.id ? { ...x, people: [{ id: "pp1", name: "Ann", role: "main", phones: [], emails: [], language: "es" }] } : x)) } as DB;
    const prop = withEs.properties.find((p) => p.customerId === c.id)!;
    expect(gutterDocLang(withEs, { propertyId: prop.id, leadId: null }, "client")).toBe("es");
  });
  it("the crew's, opened: the language of the app of the one who opens it (#3524) — ru in a Russian app, es in a Spanish one, en in an English one", () => {
    const db = base();
    expect(gutterDocLang(db, NONE, "crew", "ru")).toBe("ru");
    expect(gutterDocLang(db, NONE, "crew", "es")).toBe("es");
    expect(gutterDocLang({ ...db, company: { ...db.company!, docLanguage: "es" } }, NONE, "crew", "en")).toBe("en");
    // the client's drawing and the supplier's order never follow the app (rule 7)
    expect(gutterDocLang(db, NONE, "client", "ru")).toBe("en");
    expect(gutterDocLang(db, NONE, "supplier", "ru")).toBe("en");
  });
  it("the crew's, SENT (shared out): the company's document language, never the sender's app (rule 7: who reads it is not known; review #3599)", () => {
    const db = base();
    expect(gutterDocLang(db, NONE, "crew", "ru", "send")).toBe("en");
    expect(gutterDocLang({ ...db, company: { ...db.company!, docLanguage: "es" } }, NONE, "crew", "ru", "send")).toBe("es");
    expect(gutterDocLang(db, NONE, "crew", "ru", "open")).toBe("ru");
  });
  it("the crew's, no app language given: the company's document language (en, es…)", () => {
    const db = base();
    expect(gutterDocLang({ ...db, company: { ...db.company!, docLanguage: "es" } }, NONE, "crew")).toBe("es");
    expect(gutterDocLang({ ...db, company: { ...db.company!, docLanguage: undefined } }, NONE, "crew")).toBe("en");
  });
  it("the supplier's: en (a US supplier), whatever the company's", () => {
    const db = base();
    expect(gutterDocLang({ ...db, company: { ...db.company!, docLanguage: "ru" } }, NONE, "supplier")).toBe("en");
  });
});
