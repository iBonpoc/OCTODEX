/** The language of what goes to a client (founder's rule 05.11.2026, docs/specs/07 §2.1): person → client → lead → company → en. */
import { describe, expect, it } from "vitest";
import { docLanguageFor, estimateLanguage, goesAt, invoiceLanguage, invoiceRemindLanguage, peopleByCustomer, withLanguageSource, withRequestLanguage } from "../src/data/people";
import { leadReplyDraft } from "../src/features/leads";
import { tFor, translate } from "../src/i18n/translate";
import { makeSeed } from "../src/data/seed";
import type { DB, Lead, Person } from "../src/data/types";

const db = (): DB => {
  const d = makeSeed();
  d.company = d.company ? { ...d.company, docLanguage: undefined } : d.company;
  return d;
};
const lead = (p: Partial<Lead>): Lead =>
  ({ id: "Lq", name: "Rosa Diaz", phone: "(818) 555-0101", city: "Pasadena", sourceId: "s", receivedAt: "2026-11-05T10:00:00Z", message: "", status: "new", ...p }) as Lead;

describe("docLanguageFor", () => {
  it("nothing known: English (US company default)", () => {
    const d = db();
    d.leads = [lead({})];
    expect(docLanguageFor(d, { leadId: "Lq" })).toBe("en");
  });
  it("the company default applies when the client's own is not known", () => {
    const d = db();
    d.company = { ...d.company!, docLanguage: "es" };
    d.leads = [lead({})];
    expect(docLanguageFor(d, { leadId: "Lq" })).toBe("es");
  });
  it("the lead's language beats the company's; the main person's beats the old lead field", () => {
    const d = db();
    d.company = { ...d.company!, docLanguage: "en" };
    d.leads = [lead({ language: "es" })];
    expect(docLanguageFor(d, { leadId: "Lq" })).toBe("es");
    d.leads = [lead({ language: "es", people: [{ id: "p1", name: "Rosa Diaz", role: "main", phones: [], emails: [], language: "en" }] })];
    expect(docLanguageFor(d, { leadId: "Lq" })).toBe("en");
  });
  it("a client's main person decides for the client; a lead with a client follows the client", () => {
    const d = db();
    const c = d.customers.find((x) => x.id === "c1")!;
    d.customers = d.customers.map((x) => (x.id === c.id ? { ...x, people: [{ id: "m", name: c.name, role: "main", phones: [], emails: [], language: "es" }, { id: "t", name: "Tenant", role: "tenant", phones: [], emails: [], language: "en" }] } : x));
    d.leads = [lead({ customerId: c.id, language: "en" })];
    expect(docLanguageFor(d, { customerId: c.id })).toBe("es");
    expect(docLanguageFor(d, { leadId: "Lq" })).toBe("es");
    expect(docLanguageFor(d, { customerId: c.id, personId: "t" })).toBe("en"); // a message to the tenant
  });
});

describe("#5062: one client — one language (the same cases as the server's T5062)", () => {
  const T = "2026-12-22T12:00:00Z";
  const before = "2026-12-21T12:00:00Z";
  const after = "2026-12-23T12:00:00Z";
  const main = (p: Partial<Person>): Person => ({ id: "m", name: "Rosa", role: "main", phones: [], emails: [], ...p });
  const world = (p: Partial<Person>, l: Partial<Lead> = { language: "es" }): DB => {
    const d = db();
    d.company = { ...d.company!, docLanguage: "en" };
    d.customers = d.customers.map((c) => (c.id === "c1" ? { ...c, people: [main(p)] } : c));
    d.leads = [lead({ customerId: "c1", ...l })];
    return d;
  };
  it("taken from a request: what went before keeps its language — the invoice, the estimate; what goes after has the request's", () => {
    const d = world({ language: "es", languageSource: "request", languageSourceAt: T }, { language: undefined });
    expect([before, T, after, undefined].map((sentAt) => docLanguageFor(d, { customerId: "c1", sentAt }))).toEqual(["en", "es", "es", "es"]);
    expect(estimateLanguage(d, { customerId: "c1", leadId: "Lq", sentAt: before })).toBe("en");
    // …the estimate that went in Spanish from its own lead stays Spanish
    expect(estimateLanguage(world({ language: "es", languageSource: "request", languageSourceAt: T }), { customerId: "c1", leadId: "Lq", sentAt: before })).toBe("es");
  });
  it("an invoice that went before the request's language stays in its own; a reminder of it is a new message — in the client's language of today", () => {
    const d = world({ language: "es", languageSource: "request", languageSourceAt: T });
    const inv = (sentAt?: string) => ({ ...d.invoices[0]!, customerId: "c1", totalCents: 5000, paidCents: 0, dueDate: before, sentAt });
    expect([before, T, after, undefined].map((x) => invoiceLanguage(d, inv(x)))).toEqual(["en", "es", "es", "es"]);
    expect([before, T, after].map((x) => invoiceRemindLanguage(d, inv(x)))).toEqual(["es", "es", "es"]);
  });
  it("a document made on this phone now goes after all the phone knows: never before the server's mark of the language", () => {
    const d = world({ language: "es", languageSource: "request", languageSourceAt: T });
    expect(goesAt(d, "c1", before)).toBe(T);
    expect(goesAt(d, "c1", after)).toBe(after);
    expect(goesAt(world({ language: "es" }), "c1", before)).toBe(before);
    expect(goesAt(d, undefined, before)).toBe(before);
  });
  it("«как у компании» by hand: the lead's language does not come back through its estimate; one sent before stays", () => {
    const d = world({ languageSource: "company", languageSourceAt: T });
    expect([undefined, after, before].map((sentAt) => estimateLanguage(d, { customerId: "c1", leadId: "Lq", sentAt }))).toEqual(["en", "en", "es"]);
  });
  it("chosen by hand: as before, for every document", () => {
    expect(docLanguageFor(world({ language: "ru" }), { customerId: "c1", leadId: "Lq", sentAt: before })).toBe("ru");
  });
  it("the request's language is written only where nothing was chosen", () => {
    const c = (p: Partial<Person>) => withRequestLanguage({ ...db().customers[0]!, people: [main(p)] }, "es", T).people![0];
    expect(c({})).toMatchObject({ language: "es", languageSource: "request", languageSourceAt: T });
    expect(c({ language: "ru" })).toEqual(main({ language: "ru" }));
    expect(c({ languageSource: "company", languageSourceAt: before })).toEqual(main({ languageSource: "company", languageSourceAt: before }));
  });
  it("saving the people: cleared — «company»; picked — no mark; untouched — the mark stays; never touched — none", () => {
    const auto = main({ language: "es", languageSource: "request", languageSourceAt: before });
    const save = (was: Person, language: Person["language"]) => withLanguageSource([was], [{ ...was, language }], T)[0];
    expect(save(auto, undefined)).toMatchObject({ languageSource: "company", languageSourceAt: T });
    expect(save(auto, "ru")).toEqual(main({ language: "ru" }));
    expect(save(auto, "es")).toEqual(auto);
    expect(save(main({}), undefined)).toEqual(main({ language: undefined }));
    expect(withLanguageSource([], [main({})], T)[0]).toEqual(main({}));
  });
  it("read from the server: the mark and its time; an older server has none", () => {
    const row = { id: "m", customer_id: "c1", name: "Rosa", is_primary: true, preferred_language: "es" };
    const read = (x: object) => peopleByCustomer([{ ...row, ...x }], [], []).get("c1")![0]!;
    expect(read({ language_source: "request", language_source_at: T })).toMatchObject({ language: "es", languageSource: "request", languageSourceAt: T });
    expect(read({}).languageSource).toBeUndefined();
  });
});

describe("tFor: a client's language, not the app's", () => {
  it("translates into the asked language with parameters", () => {
    expect(tFor("es")("co.docLanguage")).toBe(translate("es", "co.docLanguage"));
    expect(tFor("en")("co.docLanguage")).toBe("Language of client documents");
    expect(translate("en", "lead.prefers", { way: "SMS" })).toContain("SMS");
  });
});

describe("every app language × every client language (founder's decision В11: en, es, ru)", () => {
  const UI = ["ru", "en", "es"] as const;
  const CLIENT = ["en", "es", "ru"] as const;
  // a text that differs in all three languages
  const KEY = "co.docLanguage" as const;
  for (const ui of UI)
    for (const client of CLIENT)
      it(`app in ${ui}, client reads ${client}: what goes to the client is in ${client}`, () => {
        const d = db();
        d.company = { ...d.company!, docLanguage: "en" };
        d.leads = [lead({ people: [{ id: "p1", name: "Rosa Diaz", role: "main", phones: [], emails: [], language: client }] })];
        const lang = docLanguageFor(d, { leadId: "Lq" });
        expect(lang).toBe(client);
        const out = tFor(lang)(KEY);
        expect(out).toBe(translate(client, KEY));
        if (ui !== client) expect(out).not.toBe(translate(ui, KEY));
      });
  it("the three texts really differ", () => {
    expect(new Set(CLIENT.map((l) => translate(l, KEY))).size).toBe(3);
  });
});

describe("#3211 «Ответить» to a lead is in the client's language, not the app's (rule 7)", () => {
  it("the app in Russian, the lead in English: the draft is English", () => {
    const d = db();
    d.company = { ...d.company!, docLanguage: "ru" };
    d.leads = [lead({ language: "en" })];
    expect(leadReplyDraft(d, "Lq")).toBe(translate("en", "inbox.autoReply"));
    expect(leadReplyDraft(d, "Lq")).not.toBe(translate("ru", "inbox.autoReply"));
  });
  it("a Spanish lead gets Spanish; nothing known — the company's language", () => {
    const d = db();
    d.leads = [lead({ id: "Lq", language: "es" }), lead({ id: "Lz" })];
    expect(leadReplyDraft(d, "Lq")).toBe(translate("es", "inbox.autoReply"));
    expect(leadReplyDraft(d, "Lz")).toBe(translate("en", "inbox.autoReply"));
  });
});
