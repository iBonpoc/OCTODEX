/** unit:estimateForClientOps — #5243: which door each op knocks at; what waits before the link; the cards */
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const from = vi.fn();
vi.mock("../src/cloud/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a), from: (...a: unknown[]) => from(...a) } }));
import { publishEstimateLinkRpc } from "../src/cloud/estimateLink";
import { applyOp, type Op } from "../src/cloud/ops";
import { clientOpsOf, opsAbout, releaseOpsOf } from "../src/data/outboxDeps";
import type { OwnedItem } from "../src/data/outboxOwner";
import { rejectedOf } from "../src/data/outboxRejected";
import type { DB } from "../src/data/types";

const no = (code: string, hint?: string) => ({ data: null, error: { code, hint, message: "x" }, status: 400 });
const ok = { data: { sent: true }, error: null, status: 200 };
let answers: Record<string, unknown> = {};
beforeEach(() => {
  answers = {};
  rpc.mockReset();
  from.mockReset();
  rpc.mockImplementation((fn: string) => {
    const p = Promise.resolve(answers[fn] ?? ok) as Promise<unknown> & { abortSignal?: () => unknown };
    p.abortSignal = () => p;
    return p;
  });
  const chain: Record<string, unknown> = { then: (r: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(r), maybeSingle: () => Promise.resolve({ data: null, error: null }) };
  for (const k of ["select", "eq", "in", "update"]) chain[k] = () => chain;
  from.mockReturnValue(chain);
});
const names = () => rpc.mock.calls.map((c) => c[0] as string);
const seen = { customerId: "a", opId: "o" };
const go = (op: unknown) => applyOp(op as Op, "co", "u");
const sign = { k: "estimate.sign", id: "e", svg: "s", signer: "A", ...seen };
const approve = { k: "estimate.approve", id: "e", token: "t", optionId: "op", addonIds: [], signer: "A", svg: "s", channel: "on_site", jobId: "j", ...seen };
const counter = { k: "estimate.countersign", id: "e", svg: "s", ...seen };
const deposit = { k: "estimate.deposit", id: "e", jobId: "j", invoiceId: "i", paymentId: "p", method: "cash", propertyId: "pr", title: "T", totalCents: 100, depositCents: 50, ...seen };

describe("unit:estimateForClientOps — the doors", () => {
  it("С1, С6: the send — one call with the client and the op's id; the lead is the server's to move", async () => {
    await go({ k: "estimate.send", id: "e", token: "t", ...seen });
    expect(rpc.mock.calls).toEqual([["send_estimate_to", { p_estimate_id: "e", p_customer_id: "a", p_op_id: "o", p_token: "t" }]]);
    expect(from).not.toHaveBeenCalled();
  });
  it("С3: the signatures and the deposit name him too; the same op id on both steps; no total is said as none", async () => {
    await go({ ...sign, totalCents: 100 });
    await go(sign);
    await go(approve);
    await go(counter);
    await go(deposit);
    expect(names()).toEqual(["send_estimate_to", "sign_estimate_on_site_as", "send_estimate_to", "sign_estimate_on_site_as", "send_estimate_to", "accept_on_site_as", "countersign_estimate_as", "record_estimate_deposit_as"]);
    expect(rpc.mock.calls.every((c) => (c[1] as Record<string, unknown>).p_customer_id === "a" && (c[1] as Record<string, unknown>).p_op_id === "o")).toBe(true);
    expect([rpc.mock.calls[1]![1], rpc.mock.calls[3]![1]].map((x) => (x as Record<string, unknown>).p_total_cents)).toEqual([100, null]);
  });
  it("С3: another client at the first step — the signature is not even tried", async () => {
    answers.send_estimate_to = no("22023", "estimate_client_changed");
    await expect(go(sign)).rejects.toMatchObject({ hint: "estimate_client_changed" });
    await expect(go(approve)).rejects.toMatchObject({ hint: "estimate_client_changed" });
    expect(names()).toEqual(["send_estimate_to", "send_estimate_to"]);
  });
  it("С3: a tech may not send (42501) — the client's signature still goes, by the door that compares", async () => {
    answers.send_estimate_to = no("42501");
    await go(approve);
    await go({ ...sign, sent: true });
    expect(names()).toEqual(["send_estimate_to", "accept_on_site_as", "send_estimate_to", "sign_estimate_on_site_as"]);
  });
  it("С4: an op of an older build and a server before the migration — the old doors, all of them", async () => {
    await go({ k: "estimate.send", id: "e", token: "t" });
    await go({ ...counter, customerId: undefined, opId: undefined });
    await go({ ...deposit, opId: undefined });
    expect(names()).toEqual(["send_estimate", "countersign_estimate", "record_estimate_deposit"]);
    rpc.mockClear();
    for (const f of ["send_estimate_to", "sign_estimate_on_site_as", "accept_on_site_as", "countersign_estimate_as", "record_estimate_deposit_as"]) answers[f] = no("PGRST202");
    await go({ ...sign, totalCents: 100 });
    await go(approve);
    await go(counter);
    await go(deposit);
    expect(names().filter((n) => !/_(to|as)$/.test(n))).toEqual(["send_estimate", "sign_estimate_on_site", "send_estimate", "accept_on_site", "countersign_estimate", "record_estimate_deposit"]);
  });
  it("С5: the link — for the client on the sheet; another one — said so; an old server — no link nobody compared", async () => {
    answers.publish_estimate_link_to = { data: "k".repeat(48), error: null };
    expect(await publishEstimateLinkRpc("e", "a")).toEqual({ ok: true, token: "k".repeat(48) });
    expect(rpc.mock.calls[0]).toEqual(["publish_estimate_link_to", { p_estimate_id: "e", p_customer_id: "a" }]);
    answers.publish_estimate_link_to = no("22023", "estimate_client_changed");
    expect(await publishEstimateLinkRpc("e", "a")).toEqual({ ok: false, reason: "client_changed" });
    answers.publish_estimate_link_to = no("PGRST202");
    expect(await publishEstimateLinkRpc("e", "a")).toEqual({ ok: false, reason: "server" });
    expect(names()).not.toContain("publish_estimate_link");
  });
});

describe("unit:estimateForClientOps — before the link, and the cards", () => {
  const [E, L, C, X] = [1, 2, 3, 4].map((n) => `${n}1111111-1111-4111-8111-111111111111`) as [string, string, string, string];
  const OWNER = { userId: "u1", companyId: "c1" };
  const at = "2026-12-24T12:00:00.000Z";
  const item = (id: string, op: unknown) => ({ id, op, at, tries: 0, owner: OWNER }) as unknown as OwnedItem;
  it("the move of its lead and a merge into its client go before the link; another lead's and client's — not", () => {
    const about = clientOpsOf({ estimates: [{ id: E, leadId: L, customerId: C }] } as unknown as DB, E);
    const q = [item("move", { k: "lead.move", leadId: L, moveId: X }), item("merge", { k: "customer.merge", keepId: C, dropId: X }), item("other", { k: "lead.move", leadId: X, moveId: X }), item("other2", { k: "customer.merge", keepId: X, dropId: C })];
    expect(opsAbout(q, OWNER, E, about).map((o) => o.id)).toEqual(["move", "merge"]);
    expect(releaseOpsOf(q, OWNER, E, about).filter((o) => o.at !== at).map((o) => o.id)).toEqual(["move", "merge"]);
    expect(opsAbout(q, OWNER, E)).toEqual([]);
  });
  it("С3: each says what was not done; the deposit — with its sum", () => {
    const card = (op: unknown) => rejectedOf(item("x", op), "x", 0, OWNER, "estimate_client_changed");
    expect(card({ k: "estimate.send", id: E })).toMatchObject({ what: "estimate", labelKey: "est.rej.notSent", reason: "estimate_client_changed" });
    expect(card({ ...sign, id: E })).toMatchObject({ labelKey: "est.rej.signatureLost", reason: "estimate_client_changed" });
    expect(card({ ...approve, id: E })).toMatchObject({ labelKey: "est.rej.signatureLost", reason: "estimate_client_changed" });
    expect(card({ ...counter, id: E })).toMatchObject({ labelKey: "est.rej.countersignLost", reason: "estimate_client_changed" });
    expect(card({ ...deposit, id: E })).toMatchObject({ what: "deposit", amountCents: 50, reason: "estimate_client_changed" });
  });
});
