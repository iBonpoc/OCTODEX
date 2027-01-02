/**
 * DS §12.13 «Шапка» (#2841, founder 26.11: one header on every screen). The header's word rules, pure:
 * - «‹» says the parent's title; one longer than BACK_MAX letters is said by its kind word, never cut with «…»;
 * - a list's big title is its menu word, no number (the number is in the chip «Все N» or the line under the title);
 * - review design/crm: a property — the street, the city a whole line under it; a visit — «Выезд · <day>», the hours, the tech
 *   and the client a whole line under it; «Пригласить» on «Команда» keeps its word; an editor's title is its kind word;
 *   every «＋» says its action to VoiceOver.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BACK_MAX, backLabel, capFirst } from "../src/ui/templates/templateRules";
import { propertyHead } from "../src/features/properties";
import type { Property } from "../src/data/types";
import { ru } from "../src/i18n/ru";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("#2841 the back label", () => {
  it("a short parent title stays as it is", () => {
    expect(backLabel("Sarah Mitchell", "/client/c1")).toEqual({ label: "Sarah Mitchell" });
    expect(backLabel("Клиенты", "/clients")).toEqual({ label: "Клиенты" });
  });
  it("a long one becomes the parent's kind word, by the parent's address", () => {
    const long = "Bathroom remodel: vanity, toilet, tile";
    expect(long.length).toBeGreaterThan(BACK_MAX);
    expect(backLabel(long, "/job/j1")).toEqual({ kind: "job" });
    expect(backLabel(long, "/estimate/e5")).toEqual({ kind: "estimate" });
    expect(backLabel(long, "/invoice/i5")).toEqual({ kind: "invoice" });
    expect(backLabel(long, "/client/c1")).toEqual({ kind: "client" });
  });
  it("an unknown parent keeps its label (no wrong word)", () => {
    expect(backLabel("A very long name of something else", "/company/profile")).toEqual({ label: "A very long name of something else" });
  });
});

describe("#2841 titles", () => {
  it("a list title has no number", () => {
    const s = read("src/ui/templates/ListScreen.tsx");
    // the one exception — DS Б14 «Выбрано: 3»: only while the list picks (`sel` = selection.active), never the number of records
    expect(s).toMatch(/const sel = p\.selection\?\.active \? p\.selection : undefined;/);
    expect(s).toMatch(/const title = sel \? \(sel\.count \? t\("c5432\.sel\.n", \{ n: sel\.count \}\) : sel\.pickTitle\) : p\.title;/);
    // a prop of the list itself; a section's own number (`groups[].count`, the CountPill, #5562) is not the title's
    expect(s).not.toMatch(/^\s{2}count\?: number/m);
  });
  it("вариант B (#3975): the estimate — the work big, «Смета · EST-…» over it; the invoice (#5105, inv1) — the work big, its number over it, the client under it", () => {
    const inv = read("src/features/invoice/InvoiceCard.tsx");
    expect(inv).toMatch(/title: job\?\.title \|\| who \|\| t\("inv\.title"\),/);
    expect(inv).toMatch(/record: number \|\| t\("inv\.title"\),/);
    expect(inv).toMatch(/subtitle=\{job\?\.title \? who : what\}/);
    const est = read("src/features/EstimateCard.tsx");
    // #5105 (est1): the work alone — the address stands under it; the number over it, no kind word
    expect(est).toMatch(/title: e\.title \|\| t\("est\.detail"\),/);
    expect(est).toMatch(/record: e\.number \|\| t\("rec\.kind\.estimate"\),/);
  });
  it("вариант B for every document (#3975): the receipt and the credit note — the client big; the extra work — its reason", () => {
    const r = read("src/app/receipt/[id].tsx");
    expect(r).toMatch(/title: cust\?\.name \|\| t\("rcpt\.title"\),/);
    expect(r).toMatch(/record: cust\?\.name \? recordLine\(t\("rcpt\.title"\), p\.receiptNumber\)/);
    const cn = read("src/app/credit-note/[id].tsx");
    expect(cn).toMatch(/title: cust\?\.name \|\| t\("cn\.title"\),/);
    expect(cn).toMatch(/record: cust\?\.name \? recordLine\(t\("cn\.title"\), n\.number\)/);
    const co = read("src/app/change-order/[id].tsx");
    expect(co).toMatch(/title: co\.reason\?\.trim\(\) \|\| title,/);
    expect(co).toMatch(/record: co\.reason\?\.trim\(\) \? recordLine\(title, co\.number\)/);
  });
  it("no word button in a header: «＋» is a round header icon (`headerIcons`, #4733 Г11)", () => {
    for (const f of ["src/app/catalog/index.tsx", "src/app/purchase-orders/index.tsx", "src/app/money.tsx"]) {
      const s = read(f);
      expect(s, f).toMatch(/headerIcons=\{[^\n]*icon: "plus"/);
      expect(s, f).not.toMatch(/right=\{[^\n]*<Button label=/);
    }
  });
  it("Д-шапка-6 exception: «Пригласить» on «Команда» is the main action, said with its word", () => {
    const s = read("src/app/team.tsx");
    expect(s).toMatch(/right=\{[^\n]*<Button label=\{t\("team\.invite"\)\}/);
    expect(s).not.toMatch(/HeaderButton/);
  });
  it("Д-шапка-4: an editor's title is its kind word, the name is in the field below — never twice", () => {
    expect(read("src/app/catalog/[id].tsx")).toMatch(/title=\{found \? t\("cat\.edit"\) : t\("cat\.new"\)\}/);
    expect(read("src/app/suppliers/[id].tsx")).toMatch(/title=\{found \? t\("sup\.edit"\) : t\("sup\.new"\)\}/);
    expect(read("src/app/catalog/[id].tsx")).not.toMatch(/found\.name \|\|/);
    expect(read("src/app/suppliers/[id].tsx")).not.toMatch(/found\.name \|\|/);
  });
});

describe("#2841 object headers (review design/crm)", () => {
  const prop = (x: Partial<Property>) => ({ id: "p1", customerId: "c1", address: "", city: "", ...x }) as Property;
  it("a property: the street is the title, «City, ST zip» a whole line under it", () => {
    expect(propertyHead(prop({ address: "1420 Oak Grove Ave", city: "Pasadena, CA 91103" }))).toEqual({ title: "1420 Oak Grove Ave", subtitle: "Pasadena, CA 91103" });
    expect(propertyHead(prop({ address: "", city: "Pasadena, CA 91103" }))).toEqual({ title: "Pasadena, CA 91103", subtitle: undefined });
  });
  it("the property screen has no column right of the rule (no head.sub)", () => {
    const s = read("src/app/property/[id].tsx");
    expect(s).toMatch(/subtitle=\{\[propertyHead\(p\)\.subtitle/);
    expect(s).not.toMatch(/head=\{\{ kind: "object", sub:/);
  });
  // #5105 (the approved pictures): the name is what is done there; the day, the hours and the people are two lines under it
  it("a visit (#5105): the job's name big, «Выезд 1 из 2» over it, the day and the people under it", () => {
    const s = read("src/app/visit/[id].tsx");
    expect(capFirst("ср, 9 дек.")).toBe("Ср, 9 дек.");
    expect(capFirst("Wed, Dec 9")).toBe("Wed, Dec 9");
    expect(capFirst("")).toBe("");
    expect(s).toMatch(/title: est\?\.title \|\| job\?\.title \|\| v\.scope\[0\]/);
    expect(s).toMatch(/record: job && nth > 0 \? t\("c5105\.visitOf"/);
    expect(s).toMatch(/subtitle=\{facts\}/);
    expect(s).not.toMatch(/sub=\{headSub\}/);
  });
});

describe("#2841 the number is on every list screen", () => {
  it("Лиды: the first chip is «Все N»", () => {
    expect(read("src/app/(tabs)/leads.tsx")).toMatch(/const n = c === "archive" \? 0 : pass\[c\]\(\)\.length;/);
  });
  it("Задачи (no chips): the count is the line under the title", () => {
    expect(read("src/app/tasks.tsx")).toMatch(/subtitle=\{t\("task\.openN", \{ n: openN \}\)\}/);
    expect(read("src/ui/templates/ListScreen.tsx")).toMatch(/subtitle=\{p\.subtitle\}/);
  });
  it("Заказы поставщикам: the lanes carry their counts", () => {
    expect(read("src/app/purchase-orders/index.tsx")).toMatch(/label: t\("po\.f\.open"\), count:/);
  });
});

describe("#2841 «＋» says its action", () => {
  it("every header «＋» label is an action word, not the object alone", () => {
    const keys = ["fab.a11y.clients", "fab.a11y.tasks", "fab.a11y.plan", "fab.a11y.calls", "fab.a11y.messages", "money.newExpense", "cat.new", "po.new", "sup.new"] as const;
    for (const k of keys) expect(ru[k], k).toMatch(/^(Нов|Добав|Создать)/);
    expect(read("src/nav/Fab.tsx")).toMatch(/fab\.a11y\.\$\{p\.set\}/);
    expect(read("src/app/money.tsx")).toMatch(/a11y: t\("money\.newExpense"\)/);
  });
});
