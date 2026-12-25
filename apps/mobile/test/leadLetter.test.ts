/**
 * unit:leadLetter — #5331: a lead with no phone is reached by a letter — in the list (its icon and the swipe), on the card
 * («Ответить»); the letter's subject is in the client's language (rule 7); no bare «—» where the source is not known.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { DB, Lead } from "../src/data/types";
import { leadContact, leadLetterSubject, leadSourceWord } from "../src/features/leads";

const l = (x: Partial<Lead>) => ({ id: "l1", name: "Ann Reed", phone: "", city: "", sourceId: "", message: "", status: "new", receivedAt: "2026-12-19T12:00:00Z", ...x }) as Lead;
const db = (lead: Lead) => ({ leads: [lead], customers: [], sources: [{ id: "s1", name: "Thumbtack", active: true }], company: {} }) as unknown as DB;

describe("how a lead is reached (#5331)", () => {
  it("the phone when there is one, else the email, else nothing", () => {
    expect([leadContact(l({ phone: "6265550101", email: "a@example.com" })), leadContact(l({ email: "a@example.com" })), leadContact(l({}))]).toEqual(["phone", "mail", null]);
  });
  it("the subject in the client's language", () => {
    expect(leadLetterSubject(db(l({ language: "es" })), "l1")).toBe("Su solicitud");
    expect(leadLetterSubject(db(l({})), "l1")).toBe("Your request");
  });
  it("no source — no word, never «—»", () => {
    expect([leadSourceWord(db(l({})), ""), leadSourceWord(db(l({})), "gone"), leadSourceWord(db(l({})), "s1")]).toEqual([undefined, undefined, "Thumbtack"]);
  });
  it("the list's swipe and icon write the letter", () => {
    const s = readFileSync(join(__dirname, "..", "src", "app", "(tabs)", "leads.tsx"), "utf8");
    expect(s).toMatch(/key: "mail"[^\n]*setReply\(l\.id\)[^\n]*lead-row-mail-swipe-/);
    expect(s).toMatch(/leadContact\(l\)/);
  });
});
