/**
 * Signing an estimate (docs/specs/07 §2.2 А, §4; story map S8 / S8b; founder 05.11):
 * the client's signature waits for the company's; the deal (lead won, client active, job, deposit) comes only
 * when an employee with the right signs in their own name. Pure functions in src/features/estimateSign.ts.
 */
import { describe, expect, it } from "vitest";
import { makeSeed } from "../src/data/seed";
import type { DB } from "../src/data/types";
import { canCountersign, canEditMember, canGrantSign, canManageLink, clientSigned, companyDeclined, companySigned, hisWarning, linkOpen, mySignature, reopened, savedSignature, validUntilFor } from "../src/features/estimateSign";

const NOW = "2026-11-05T18:00:00.000Z";
const IDS = { jobId: "job-new", invoiceId: "inv-new" };

function withEstimate(): { d: DB; id: string } {
  const d = makeSeed();
  const e = d.estimates.find((x) => x.doc && x.status !== "approved")!;
  d.estimates = d.estimates.map((x) => (x.id === e.id ? { ...x, status: "sent", leadId: d.leads[0]?.id, token: "tok" } : x));
  if (d.leads[0]) d.leads = d.leads.map((l, i) => (i === 0 ? { ...l, status: "estimate_sent" } : l));
  d.customers = d.customers.map((c) => (c.id === e.customerId ? { ...c, status: "prospect" } : c));
  d.jobs = d.jobs.filter((j) => j.estimateId !== e.id);
  return { d, id: e.id };
}
const sign = (d: DB, id: string) => {
  const e = d.estimates.find((x) => x.id === id)!;
  return clientSigned(d, id, { optionId: e.doc!.options[0]!.id, addonIds: [], signerName: "Linda Alvarez", signature: "M0 0 L5 5", channel: "portal" }, IDS, NOW, "tok");
};

describe("S8: the client signs → awaiting the company", () => {
  it("status awaiting_countersign; no job, no invoice; the lead is not won; the client stays a prospect", () => {
    const { d, id } = withEstimate();
    const s = sign(d, id);
    const e = s.estimates.find((x) => x.id === id)!;
    expect(e.status).toBe("awaiting_countersign");
    expect(e.approval?.signerName).toBe("Linda Alvarez");
    expect(e.approval?.jobId).toBe("job-new");
    expect(s.jobs.some((j) => j.estimateId === id)).toBe(false);
    expect(s.invoices.length).toBe(d.invoices.length);
    if (e.leadId) expect(s.leads.find((l) => l.id === e.leadId)!.status).toBe("estimate_sent");
    expect(s.customers.find((c) => c.id === e.customerId)!.status).toBe("prospect");
  });
  it("signing again changes nothing", () => {
    const { d, id } = withEstimate();
    const s = sign(d, id);
    expect(sign(s, id)).toBe(s);
  });
});

describe("S8b: an employee signs for the company → the deal", () => {
  it("approved in the employee's own name; lead won, client active, one job waiting for a date, the deposit invoice", () => {
    const { d, id } = withEstimate();
    const s1 = sign(d, id);
    const s2 = companySigned(s1, id, { userId: s1.me, signature: "M1 1", method: "drawn" }, IDS, NOW, () => "INV-0999");
    const e = s2.estimates.find((x) => x.id === id)!;
    const me = s2.members.find((m) => m.id === s2.me)!;
    expect(e.status).toBe("approved");
    expect(e.countersign).toMatchObject({ userId: me.id, signerName: me.name, method: "drawn", at: NOW });
    expect(e.approvedAt).toBe(NOW);
    const jobs = s2.jobs.filter((j) => j.estimateId === id);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ id: "job-new", status: "unscheduled", amountCents: e.approval!.totalCents });
    if (e.approval!.depositCents > 0) {
      const dep = s2.invoices.find((i) => i.jobId === "job-new" && i.kind === "deposit")!;
      expect(dep).toMatchObject({ id: "inv-new", totalCents: e.approval!.depositCents, number: "INV-0999" });
    }
    if (e.leadId) expect(s2.leads.find((l) => l.id === e.leadId)).toMatchObject({ status: "won", wonVia: "approval" });
    expect(s2.customers.find((c) => c.id === e.customerId)!.status).toBe("active");
    expect(s2.notices.filter((n) => n.estimateId === id && n.kind === "estimate.approved")).toHaveLength(1);
  });
  it("signing again changes nothing (no second job or invoice)", () => {
    const { d, id } = withEstimate();
    const s2 = companySigned(sign(d, id), id, { userId: d.me, signature: "M1 1", method: "drawn" }, IDS, NOW);
    expect(companySigned(s2, id, { userId: d.me, signature: "M1 1", method: "drawn" }, IDS, NOW)).toBe(s2);
  });
  it("not before the client signed", () => {
    const { d, id } = withEstimate();
    expect(companySigned(d, id, { userId: d.me, signature: "M1 1", method: "drawn" }, IDS, NOW)).toBe(d);
  });
  it("not without the right: taken away by the owner, a subcontractor, an invited person who has not joined", () => {
    const { d, id } = withEstimate();
    const s1 = sign(d, id);
    for (const patch of [{ canSignContracts: false }, { kind: "sub" as const }, { pending: true }]) {
      const s = { ...s1, members: s1.members.map((m) => (m.id === s1.me ? { ...m, ...patch } : m)) };
      expect(canCountersign(s, s.me)).toBe(false);
      expect(companySigned(s, id, { userId: s.me, signature: "M1 1", method: "drawn" }, IDS, NOW)).toBe(s);
    }
  });
  it("every employee may sign by default (founder 05.11)", () => {
    const d = makeSeed();
    for (const m of d.members.filter((x) => x.kind === "employee" && !x.pending)) expect(canCountersign(d, m.id)).toBe(true);
  });
});

describe("S8b, audit 05.11: the same as the server", () => {
  it("a quick estimate signed on site (no option chosen) also gets the job and the deposit invoice, with the op's ids", () => {
    const { d, id } = withEstimate();
    const legacy = { ...d, estimates: d.estimates.map((x) => (x.id === id ? { ...x, status: "awaiting_countersign" as const, approval: undefined, depositCents: 5000 } : x)) };
    const s = companySigned(legacy, id, { userId: d.me, signature: "M1 1", method: "drawn" }, IDS, NOW);
    expect(s.jobs.find((j) => j.estimateId === id)?.id).toBe("job-new");
    expect(s.invoices.find((i) => i.jobId === "job-new" && i.kind === "deposit")).toMatchObject({ id: "inv-new", totalCents: 5000 });
  });
  it("a closed lead (lost, declined) is not won by a signature", () => {
    for (const status of ["lost", "declined"] as const) {
      const { d, id } = withEstimate();
      const e = d.estimates.find((x) => x.id === id)!;
      if (!e.leadId) return;
      const s1 = sign({ ...d, leads: d.leads.map((l) => (l.id === e.leadId ? { ...l, status } : l)) }, id);
      const s2 = companySigned(s1, id, { userId: d.me, signature: "M1 1", method: "drawn" }, IDS, NOW);
      expect(s2.leads.find((l) => l.id === e.leadId)!.status).toBe(status);
    }
  });
  it("revoke / reopen: the director and the office (server: owner, admin, office), not a tech", () => {
    const d = makeSeed();
    const dir = d.members.find((m) => m.roles.includes("director"))!;
    const tech = d.members.find((m) => m.roles.length === 1 && m.roles[0] === "tech");
    expect(canManageLink(d, dir.id)).toBe(true);
    if (tech) expect(canManageLink(d, tech.id)).toBe(false);
  });
});

describe("HIS (CA salesperson registration): a warning, never a block", () => {
  const base = () => {
    const d = makeSeed();
    d.company = { ...d.company!, address: { ...d.company!.address, state: "CA" } };
    return d;
  };
  it("a non-owner in California without a number → warning", () => {
    const d = base();
    const tech = d.members.find((m) => m.kind === "employee" && !m.roles.includes("director"))!;
    expect(hisWarning(d, tech.id)).toBe(true);
    expect(canCountersign(d, tech.id)).toBe(true);
  });
  it("no warning: the director, a number given, a company outside California", () => {
    const d = base();
    const dir = d.members.find((m) => m.roles.includes("director"))!;
    const tech = d.members.find((m) => m.kind === "employee" && !m.roles.includes("director"))!;
    expect(hisWarning(d, dir.id)).toBe(false);
    expect(hisWarning({ ...d, members: d.members.map((m) => (m.id === tech.id ? { ...m, hisNumber: "HIS-123" } : m)) }, tech.id)).toBe(false);
    expect(hisWarning({ ...d, company: { ...d.company!, address: { ...d.company!.address, state: "NV" } } }, tech.id)).toBe(false);
  });
});

describe("the client link: valid until, revoked (founder 05.11)", () => {
  it("valid until = today + the company's days; 15 by default (#4989, was 7)", () => {
    const now = new Date("2026-11-05T23:30:00-08:00"); // 11:30 PM in Los Angeles (the demo company)
    expect(validUntilFor(null, now)).toBe("2026-11-20");
    expect(validUntilFor({ estimate: { validDays: 3, depositBps: null } }, now)).toBe("2026-11-08");
  });
  it("«today» is the company's day (П4b): 11:30 PM in LA is already Nov 6 in New York and in UTC", () => {
    const now = new Date("2026-11-06T07:30:00.000Z");
    expect(validUntilFor({ estimate: { validDays: 7, depositBps: null }, timezone: "America/Los_Angeles" }, now)).toBe("2026-11-12");
    expect(validUntilFor({ estimate: { validDays: 7, depositBps: null }, timezone: "America/New_York" }, now)).toBe("2026-11-13");
    // the last valid day is open until the company's midnight
    expect(linkOpen({ status: "sent", validUntil: "2026-11-05", token: "t" }, now, "America/Los_Angeles")).toBe(true);
    expect(linkOpen({ status: "sent", validUntil: "2026-11-05", token: "t" }, now, "America/New_York")).toBe(false);
  });
  it("unsigned: open through the last day, closed the day after; signed (client or both): always; revoked or no token: never", () => {
    const now = new Date("2026-11-12T20:00:00-08:00");
    expect(linkOpen({ status: "sent", validUntil: "2026-11-12", token: "t" }, now)).toBe(true);
    expect(linkOpen({ status: "sent", validUntil: "2026-11-11", token: "t" }, now)).toBe(false);
    expect(linkOpen({ status: "awaiting_countersign", validUntil: "2026-11-11", token: "t" }, now)).toBe(true); // the client signed: keeps the page
    expect(linkOpen({ status: "approved", validUntil: "2026-11-01", token: "t" }, now)).toBe(true);
    expect(linkOpen({ status: "approved", token: "t", linkRevokedAt: "2026-11-02" }, now)).toBe(false);
    expect(linkOpen({ status: "sent" }, now)).toBe(false);
  });
});

describe("E2b: after the client signed, the company declines or changes it", () => {
  it("decline: declined with the reason; the lead does not change (lead 05.11); no job, no invoice", () => {
    const { d, id } = withEstimate();
    const s1 = sign(d, id);
    const e = s1.estimates.find((x) => x.id === id)!;
    const s2 = companyDeclined(s1, id, "  we cannot do it this month ");
    expect(s2.estimates.find((x) => x.id === id)).toMatchObject({ status: "declined", declinedText: "we cannot do it this month" });
    if (e.leadId) expect(s2.leads.find((l) => l.id === e.leadId)!.status).toBe(s1.leads.find((l) => l.id === e.leadId)!.status);
    expect(s2.jobs.some((j) => j.estimateId === id)).toBe(false);
    expect(companySigned(s2, id, { userId: d.me, signature: "M1 1", method: "drawn" }, IDS, NOW)).toBe(s2);
  });
  it("decline needs a reason, and only from awaiting the company", () => {
    const { d, id } = withEstimate();
    expect(companyDeclined(sign(d, id), id, "  ")).toEqual(sign(d, id));
    expect(companyDeclined(d, id, "why")).toBe(d); // still sent
  });
  it("don't sign — change it: back to a draft without the client's signature (it stays on the server)", () => {
    const { d, id } = withEstimate();
    const s2 = reopened(sign(d, id), id);
    expect(s2.estimates.find((x) => x.id === id)).toMatchObject({ status: "draft", approval: undefined, signature: undefined });
    expect(reopened(d, id)).toBe(d);
  });
});

describe("E2b-2: my saved signature, the right to sign", () => {
  it("a new saved signature revokes the previous one; it stays in history; mySignature is the current one", () => {
    const d = makeSeed();
    const s1 = savedSignature(d, { id: "sig1", userId: d.me, svg: "M0 0", name: "Sam Lee" }, "2026-11-01T00:00:00Z");
    const s2 = savedSignature(s1, { id: "sig2", userId: d.me, svg: "M1 1", name: "Sam Lee", title: "PM" }, NOW);
    expect(s2.memberSignatures!.filter((s) => s.userId === d.me)).toHaveLength(2);
    expect(s2.memberSignatures!.find((s) => s.id === "sig1")!.revokedAt).toBe(NOW);
    expect(mySignature(s2, d.me)?.id).toBe("sig2");
    const other = d.members.find((m) => m.id !== d.me)!;
    expect(mySignature(s2, other.id)).toBeUndefined();
  });
  it("signing with the saved signature: method «saved», the saved drawing in the contract", () => {
    const { d, id } = withEstimate();
    const s1 = savedSignature(sign(d, id), { id: "sig1", userId: d.me, svg: "M7 7", name: "Sam" }, NOW);
    const s2 = companySigned(s1, id, { userId: d.me, signature: mySignature(s1, d.me)!.svg, method: "saved" }, IDS, NOW);
    expect(s2.estimates.find((x) => x.id === id)!.countersign).toMatchObject({ method: "saved", signature: "M7 7" });
  });
  it("only the owner gives or takes the right (server: tg_membership_sign_guard); demo data without isOwner: the director", () => {
    const d = makeSeed();
    const dir = d.members.find((m) => m.roles.includes("director"))!;
    const tech = d.members.find((m) => !m.roles.includes("director"))!;
    expect(canGrantSign(d, dir.id)).toBe(true);
    expect(canGrantSign(d, tech.id)).toBe(false);
    const cloud = { ...d, members: d.members.map((m) => ({ ...m, isOwner: m.id === tech.id })) };
    expect(canGrantSign(cloud, dir.id)).toBe(false); // an admin who is not the owner
    expect(canGrantSign(cloud, tech.id)).toBe(true);
  });
});

describe("security-check #98: the title on the contract, who edits an employee", () => {
  it("the profile title wins over the one typed with the saved signature; with none in the profile — no title (#1599)", () => {
    const { d, id } = withEstimate();
    const s1 = sign(d, id);
    const withTitle = { ...s1, members: s1.members.map((m) => (m.id === s1.me ? { ...m, title: "Technician" } : m)) };
    const a = companySigned(withTitle, id, { userId: s1.me, signature: "M1 1", method: "saved", title: "President" }, IDS, NOW);
    expect(a.estimates.find((x) => x.id === id)!.countersign!.signerTitle).toBe("Technician");
    const noTitle = { ...s1, members: s1.members.map((m) => (m.id === s1.me ? { ...m, title: undefined } : m)) };
    const b = companySigned(noTitle, id, { userId: s1.me, signature: "M1 1", method: "saved", title: "President" }, IDS, NOW);
    // #1599: no title in the profile — none, never the one typed with the signature (as the server)
    expect(b.estimates.find((x) => x.id === id)!.countersign!.signerTitle).toBeUndefined();
  });
  it("title and HIS: the director (owner / admin), not a tech or the office (the store checks before applying)", () => {
    const d = makeSeed();
    const dir = d.members.find((m) => m.roles.includes("director"))!;
    expect(canEditMember(d, dir.id)).toBe(true);
    for (const m of d.members.filter((x) => !x.roles.includes("director"))) expect(canEditMember(d, m.id)).toBe(false);
  });
});
