/**
 * #5632: «Требует действия» and the lead's bottom button give one step about one document. A lead with estimate А (sent, then a
 * draft again, sent 5 days ago) and a new priced estimate Б made after it: the step is «send Б», not «remind about А»;
 * without Б — «remind», and the card names the estimate and why.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/cloud/client", () => ({ supabase: { from: () => ({}), rpc: () => Promise.resolve({ data: null, error: null }) } }));

import { makeSeed } from "../src/data/seed";
import type { DB, Estimate, Lead } from "../src/data/types";
import { buildAttention } from "../src/features/attention";
import { clientMainStep, clientNextStep } from "../src/features/client/nextStep";
import { leadDraftOf, leadTurn } from "../src/features/leads";
import { leadStepOf } from "../src/features/lead/leadRows";

const NOW = Date.parse("2027-01-01T20:00:00Z");
const ago = (d: number) => new Date(NOW - d * 86_400_000).toISOString();
const lead: Lead = { id: "L", name: "Test Lead", phone: "(818) 555-0000", city: "LA", sourceId: "src-thumbtack", receivedAt: ago(9), message: "", status: "estimate_sent" };
const est = (id: string, n: number, x: Partial<Estimate> = {}): Estimate => ({
  id, leadId: "L", customerId: "c1", propertyId: "p1", title: `Estimate ${id}`, number: `EST-${String(n).padStart(4, "0")}`,
  status: "draft", totalCents: 120_000, savedAt: ago(1), ...x,
});
/** sent 5 days ago, edited after it — a draft again, the client still has the sent one */
const A = est("A", 1, { lastSentAt: ago(5), savedAt: ago(5) });
const B = est("B", 2);
const dbWith = (...estimates: Estimate[]): DB => ({ ...makeSeed(), leads: [lead], estimates, tasks: [], visits: [], activities: [] });

const card = (d: DB) => buildAttention(d, "director", NOW).find((x) => x.refId === "L" && x.kind === "leadIdle");
/** the bar of the lead card, as LeadCard computes it */
const bar = (d: DB) => {
  const { draft, other } = leadDraftOf(d, lead);
  return { step: leadStepOf(lead, leadTurn(d, lead, undefined, NOW), { servable: true, tech: false, draft: !!draft, draftEmpty: !!draft && draft.totalCents <= 0, draftOther: other }), draft: draft?.id };
};

describe("#5632 one step for «Требует действия» and the lead's button", () => {
  it("a new estimate after the sent one: both say «send Б»", () => {
    const d = dbWith(A, B);
    expect(bar(d)).toEqual({ step: "send", draft: "B" });
    expect(card(d)).toMatchObject({ label: "c5632.att.sendNew", params: { n: "EST-0002", cents: 120_000 }, chip: "c5632.chip.notSent" });
  });
  it("changed after the send and not sent: «send the changes», never «remind» — the client cannot sign it", () => {
    const d = dbWith(A);
    expect(bar(d)).toEqual({ step: "send", draft: "A" });
    expect(card(d)).toMatchObject({ label: "c5632.att.changed", params: { n: "EST-0001", sentAt: A.lastSentAt }, chip: "c5381.attChip" });
  });
  it("…a day after the edit: the «changed, not sent» card alone; with a newer estimate — «send Б» instead of it", () => {
    const edited = { ...A, savedAt: ago(3) };
    const kinds = (d: DB) => buildAttention(d, "director", NOW).filter((x) => x.refId === "L" || x.refId === "A" || x.refId === "B").map((x) => x.label);
    expect(kinds(dbWith(edited))).toEqual(["c5381.att"]);
    expect(kinds(dbWith(edited, B))).toEqual(["c5632.att.sendNew"]);
  });
  it("sent and waiting: the estimate's card names it with the day it went, the lead says «remind»", () => {
    const d = dbWith(est("A", 1, { status: "sent", sentAt: ago(5) }));
    expect(bar(d).step).toBe("remind");
    const mine = buildAttention(d, "director", NOW).filter((x) => x.refId === "A");
    expect(mine).toMatchObject([{ kind: "estimate", label: "c5632.att.remind", params: { n: "EST-0001", sentAt: ago(5), d: 5 }, chip: "att.noReplyDays" }]);
  });
  it("a forgotten draft made BEFORE the sent one, or an empty new one, hides no reminder", () => {
    const sent = est("S", 3, { status: "sent", sentAt: ago(5) });
    for (const draft of [est("F", 2), est("E", 4, { totalCents: 0 })]) {
      const d = dbWith(sent, draft);
      expect(bar(d).step).toBe("remind");
    }
  });
  it("our own message after the send does not turn the changed one into «what next?»", () => {
    const d = { ...dbWith(A), activities: [{ id: "m", subjectType: "lead" as const, subjectId: "L", kind: "sms" as const, at: ago(4), actorId: "me" }] };
    expect(card(d)).toMatchObject({ label: "c5632.att.changed" });
  });
  it("only our message waits: the card says «what next?», as the lead's button", () => {
    const d: DB = { ...dbWith(), leads: [{ ...lead, status: "replied" }], activities: [{ id: "m", subjectType: "lead", subjectId: "L", kind: "sms", at: ago(5), actorId: "me" }] };
    expect(card(d)).toMatchObject({ label: "c5632.att.next" });
  });
  it("the client card takes the same draft: a new one goes, a forgotten one of the waiting lead does not", () => {
    const sent = est("S", 3, { status: "sent", sentAt: ago(5) });
    const step = (...estimates: Estimate[]) => clientNextStep({ estimates, jobs: [], invoices: [], creditNotes: [], role: "director", newEstimateHref: "/estimate/new" });
    expect(step(sent, est("B", 4, { savedAt: ago(3) }), est("F", 2))).toMatchObject({ kind: "send", estimate: { id: "B" } });
    expect(step(sent, est("F", 2))).toMatchObject({ kind: "estimate" });
    const waiting = clientMainStep({ role: "director", state: "active", step: step(sent, est("F", 2)), now: { kind: "waiting", estimate: sent } });
    expect(waiting).toMatchObject({ kind: "remind", estimate: { id: "S" } });
  });
  it("the old estimate still «sent» and a new one after it: one card — «send Б», not «remind about А»", () => {
    const d = dbWith(est("A", 1, { status: "sent", sentAt: ago(5) }), B);
    const mine = buildAttention(d, "director", NOW).filter((x) => x.refId === "L" || x.refId === "A" || x.refId === "B");
    expect(mine.map((x) => [x.kind, x.label])).toEqual([["leadIdle", "c5632.att.sendNew"]]);
  });
});
