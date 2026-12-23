/** unit:leadMatchReason — #4841: the question says first WHY it is asked — by the sign, with the lead's name (founder 23.12). */
import { describe, expect, it } from "vitest";
import type { Customer, Lead } from "../src/data/types";
import { matchReason, matchReasonOf, reasonText } from "../src/features/lead/matchReason";
import type { FoundClient, MatchSign } from "../src/features/leads";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";
import { ru } from "../src/i18n/ru";

const lead = { id: "l1", name: "Mark Rivera", phone: "626-555-0142", email: "mark@example.com" } as Lead;
const found = (id: string, signs: MatchSign[], more: Partial<Customer> = {}): FoundClient => ({ customer: { id, name: `Client ${id}`, phone: "(626) 555-0142", email: "Mark@Example.com", ...more } as Customer, signs });
const say = (dict: Record<string, string>, ...f: FoundClient[]) =>
  reasonText(matchReason(lead, f), lead.name, (k, v) => Object.entries(v ?? {}).reduce((s, [n, x]) => s.replace(`{${n}}`, String(x)), dict[k]));
const phone = "(626)\u00a0555\u20110142";

describe("why the question is asked", () => {
  it("phone: the number, never broken", () => {
    expect(say(ru, found("a", ["phone"]))).toBe(`У лида Mark Rivera тот же телефон, что у клиента ниже: ${phone}. Это один человек?`);
    expect(say(en, found("a", ["phone"]))).toBe(`Lead Mark Rivera has the same phone as the client below: ${phone}. Same person?`);
    expect(say(es, found("a", ["phone"]))).toBe(`El lead Mark Rivera tiene el mismo teléfono que este cliente: ${phone}. ¿Es la misma persona?`);
  });
  it("email: the address of the mail", () => {
    expect(say(ru, found("a", ["email"]))).toBe("У лида Mark Rivera тот же email, что у клиента ниже: mark@example.com. Это один человек?");
  });
  it("name and address; a similar name and address", () => {
    expect(say(ru, found("a", ["address", "name"]))).toBe("У лида Mark Rivera то же имя и тот же адрес, что у клиента ниже. Это один человек?");
    expect(say(ru, found("a", ["address", "nameLike"]))).toBe("У лида Mark Rivera похожее имя и тот же адрес, что у клиента ниже. Это один человек?");
  });
  it("several with one sign; different signs — no number, each row keeps its own", () => {
    expect(say(ru, found("a", ["phone"]), found("b", ["phone"]))).toBe(`У лида Mark Rivera тот же телефон, что у этих клиентов: ${phone}. Это кто-то из них?`);
    expect(say(ru, found("a", ["phone"]), found("b", ["address", "name"]))).toBe("Лид Mark Rivera похож на этих клиентов. Это кто-то из них?");
    expect(matchReason(lead, [found("a", ["phone"]), found("b", ["address", "name"])]).said).toEqual([]);
  });
  it("one client: what the sentence said is not repeated in his row", () => {
    expect(matchReason(lead, [found("a", ["phone"])]).said).toEqual(["phone"]);
    expect(matchReason(lead, [found("a", ["address", "name"])]).said).toEqual(["address", "name"]);
    expect(matchReason(lead, [found("a", ["phone"]), found("b", ["phone"])]).said).toEqual([]);
  });
  it("archived or «do not service»: the same reason", () => {
    expect(say(ru, found("a", ["phone"], { status: "archived" }))).toBe(say(ru, found("a", ["phone"])));
  });
  it("#5119 a client made by hand: the same signs, no word of a lead", () => {
    const by = (dict: Record<string, string>, ...f: FoundClient[]) =>
      reasonText(matchReasonOf({ phones: ["626-555-0142"], emails: ["mark@example.com"] }, f), undefined, (k, v) => Object.entries(v ?? {}).reduce((s, [n, x]) => s.replace(`{${n}}`, String(x)), dict[k]!));
    expect(by(ru, found("a", ["phone"]))).toBe(`Такой телефон уже есть у клиента ниже: ${phone}. Это один человек?`);
    expect(by(ru, found("a", ["phone"]), found("b", ["address", "name"]))).toBe("Есть похожие клиенты. Это кто-то из них?");
    for (const d of [ru, en, es]) for (const s of [["phone"], ["email"], ["address", "name"], ["address", "nameLike"]] as MatchSign[][]) expect(by(d, found("a", s))).not.toMatch(/лид|\blead\b|undefined|\{/i);
  });
});
