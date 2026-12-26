/**
 * unit:clientWhileEditing — #5381: what the client's page says while a sent estimate is being changed, and what the contractor is reminded of.
 * С1 ДАНО смету изменили после отправки. КОГДА клиент открывает ссылку. ТОГДА «обновляется», ничего о смете — и от прежнего сервера тоже.
 * С2 ДАНО её отправили снова. ТОГДА «Обновлена <дата>» — только если прежняя версия уходила.
 * С3 ДАНО у клиента открыта прежняя версия. КОГДА сервер не принял подпись. ТОГДА страница читает смету снова; нет связи — не меняется.
 * С4 ДАНО правки не отправлены сутки. ТОГДА строка в «Требует внимания» у офиса и продаж.
 * С5 ДАНО подпись на телефоне сотрудника. ТОГДА с ней уходит версия, которую видел клиент; сервер без этого поля подпись принимает.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const answers: Record<string, { data?: unknown; error?: { message: string; code?: string; hint?: string } | null }> = {};
const rpc = vi.fn((fn: string, args: Record<string, unknown>) => {
  const a = answers[fn] ?? { data: null, error: null };
  const gone = answers[`${fn}:old`] && "p_version_id" in args;
  return Promise.resolve(gone ? { data: null, error: { code: "PGRST202", message: "no such function" } } : { data: a.data ?? null, error: a.error ?? null, status: 200 });
});
vi.mock("../src/cloud/client", () => ({ supabase: { rpc: (f: string, a: Record<string, unknown>) => rpc(f, a) } }));

import { applyOp, type Op } from "../src/cloud/ops";
import { afterRefusal, fromRaw, localPortal } from "../src/cloud/portal";
import { rejectedOf } from "../src/data/outboxRejected";
import { makeSeed } from "../src/data/seed";
import type { DB, Estimate } from "../src/data/types";
import { attentionHref, attentionTier, buildAttention } from "../src/features/attention";
import { clientWaitsForChange } from "../src/features/estimateStatus";

const DOC = { options: [{ id: "o1", name: "Secret option", lines: [{ id: "l", name: "Secret line", group: "labor", quantity: "1", unit: "ea", unitPriceCents: 77700 }] }], settings: { discount: null, tax: { enabled: false, rateBps: 0, groups: {} }, deposit: { kind: "none" } } };
const raw = (x: object) => fromRaw({ number: "EST-9", title: "Secret title", company: { name: "Acme", phone: "(323) 555-0100" }, customer: { name: "Ann", phone: "(323) 555-0101" }, property: { address: "9 Secret St" }, doc: DOC, doc_language: "es", ...x } as never);
const SECRET = /Secret|77700|555-0101/;

beforeEach(() => {
  rpc.mockClear();
  for (const k of Object.keys(answers)) delete answers[k];
});

describe("unit:clientWhileEditing — the page (С1, С2)", () => {
  it("a draft that went out: the number and the day it went, nothing else — from a server of before too", () => {
    const p = raw({ status: "draft", sent_at: "2026-12-20T20:00:00Z", approval: { option_id: "o1", signer_name: "Ann", signed_at: "2026-12-21T20:00:00Z", selection: { total: 77700 } }, contract_total: 77700, change_orders: [{ cents: 5 }], invoices: [{ id: "i", kind: "final", total: 77700, paid: 0 }] });
    expect(JSON.stringify(p)).not.toMatch(SECRET);
    expect(p).toMatchObject({ status: "draft", number: "EST-9", sentAt: "2026-12-20T20:00:00Z", doc: null, approval: null, invoices: [], lang: "es", customer: { name: "Ann" }, company: { phone: "(323) 555-0100" } });
    expect(p.contract).toBeUndefined();
  });
  it("a draft that never went out: only the company", () => {
    const p = raw({ status: "draft", sent_at: null });
    expect(JSON.stringify(p)).not.toMatch(/Secret|77700|EST-9|Ann/);
    expect(p.sentAt).toBeUndefined();
  });
  it("«updated» is the server's word, for a sent estimate", () => {
    expect(raw({ status: "viewed", sent_at: "2026-12-22T20:00:00Z", updated_at: "2026-12-22T20:00:00Z" }).updatedAt).toBe("2026-12-22T20:00:00Z");
    expect(raw({ status: "viewed", sent_at: "2026-12-22T20:00:00Z" }).updatedAt).toBeUndefined();
  });
  const db = (x: Partial<Estimate>): DB => {
    const d = makeSeed();
    d.estimates = d.estimates.map((e) => (e.id === "e6" ? { ...e, token: "tok_5381_0123456789", linkRevokedAt: undefined, approval: undefined, ...x } : e));
    return d;
  };
  const page = (x: Partial<Estimate>) => localPortal(db(x), "tok_5381_0123456789", "Acme", true)!;
  it("the demo's page — the same rule: being changed (past «valid until» too), sent again, sent once", () => {
    const e6 = makeSeed().estimates.find((e) => e.id === "e6")!;
    const draft = page({ status: "draft", title: "Secret title", sentAt: undefined, lastSentAt: "2026-12-20T20:00:00Z", validUntil: "2020-01-01" });
    expect(draft).toMatchObject({ status: "draft", number: e6.number, sentAt: "2026-12-20T20:00:00Z", doc: null, title: "" });
    expect(page({ status: "sent", validUntil: undefined, sentAt: "2026-12-22T20:00:00Z", lastSentAt: "2026-12-20T20:00:00Z" }).updatedAt).toBe("2026-12-22T20:00:00Z");
    expect(page({ status: "sent", validUntil: undefined, sentAt: "2026-12-22T20:00:00Z", lastSentAt: undefined }).updatedAt).toBeUndefined();
  });
  it("the demo's page — what went out by a link that ended (revoked, another client) is not this link's, as on the server", () => {
    const ended = { linkEndedAt: "2026-12-21T20:00:00Z", lastSentAt: "2026-12-20T20:00:00Z", validUntil: undefined };
    expect(page({ ...ended, status: "sent", sentAt: "2026-12-22T20:00:00Z" }).updatedAt).toBeUndefined();
    expect(page({ ...ended, status: "sent", sentAt: "2026-12-23T20:00:00Z", lastSentAt: "2026-12-22T20:00:00Z" }).updatedAt).toBe("2026-12-23T20:00:00Z");
    const draft = page({ ...ended, status: "draft", sentAt: undefined });
    expect([draft.sentAt, draft.number, draft.customer.name]).toEqual([undefined, undefined, ""]);
  });
  it("the card: the client waits — not while the change itself waits for the network (the edit, «Не подписывать — изменить»)", () => {
    const e = { status: "draft" as const, lastSentAt: "2026-12-20T20:00:00Z", token: "t" };
    expect(clientWaitsForChange(e, [])).toBe(true);
    expect(clientWaitsForChange(e, [{ label: "estimate.save" }])).toBe(false);
    expect(clientWaitsForChange(e, [{ label: "estimate.reopen" }])).toBe(false);
  });
});

describe("unit:clientWhileEditing — the signature of an older version (С3, С5)", () => {
  const now = (x: object) => (answers.portal_estimate = { data: { status: "viewed", company: { name: "Acme" }, doc: DOC, ...x } });
  it("another version is there, or it is being changed: the page of now, and that the signature was not kept", async () => {
    now({ doc: { ...DOC, options: [{ ...DOC.options[0], id: "o2" }] } });
    expect(await afterRefusal("t", "o1", new Error("option does not belong to the sent version"))).toMatchObject({ changed: true, data: { status: "viewed" } });
    now({ status: "draft" });
    expect(await afterRefusal("t", "o1", new Error("estimate is not open for approval"))).toMatchObject({ changed: true, data: { status: "draft" } });
  });
  it("signed or expired meanwhile: the page of now, without «changed»; a link that opens nothing — null", async () => {
    now({ status: "awaiting_countersign" });
    expect(await afterRefusal("t", "o1", new Error("x"))).toMatchObject({ changed: false, data: { status: "awaiting_countersign" } });
    answers.portal_estimate = { data: null };
    expect(await afterRefusal("t", "o1", new Error("x"))).toEqual({ changed: false, data: null });
  });
  it("the same version, or no answer: nothing to say but the error itself; no connection — not even asked", async () => {
    now({});
    expect(await afterRefusal("t", "o1", new Error("signature is too large"))).toBeUndefined();
    answers.portal_estimate = { error: { message: "boom" } };
    expect(await afterRefusal("t", "o1", new Error("x"))).toBeUndefined();
    rpc.mockClear();
    expect(await afterRefusal("t", "o1", new TypeError("Failed to fetch"))).toBeUndefined();
    expect(rpc).not.toHaveBeenCalled();
  });
  const sign = { k: "estimate.sign", id: "e", svg: "s", signer: "A", totalCents: 100, customerId: "a", opId: "o", versionId: "v1", sent: true, shown: { version: "2026-12-25", lang: "es" } };
  const signed = () => rpc.mock.calls.filter(([f]) => f === "sign_estimate_on_site_as").map(([, a]) => a);
  it("a quick estimate at the job: the version on the phone goes with it", async () => {
    await applyOp(sign as unknown as Op, "co", "u");
    expect(signed()).toEqual([expect.objectContaining({ p_version_id: "v1", p_total_cents: 100, p_consent_lang: "es" })]);
  });
  it("a server before it takes the signature as before, the consent too", async () => {
    answers["sign_estimate_on_site_as:old"] = {};
    await applyOp(sign as unknown as Op, "co", "u");
    expect(signed().at(-1)).toMatchObject({ p_total_cents: 100, p_consent_lang: "es" });
    expect("p_version_id" in signed().at(-1)!).toBe(false);
  });
  it("refused: the card says the signature was not kept, and why", () => {
    const item = { id: "x", op: sign, at: "2026-12-26T12:00:00Z", tries: 0 };
    expect(rejectedOf(item as never, "x", 0, null, "estimate_version_changed")).toMatchObject({ what: "estimate", href: "/estimate/e", labelKey: "est.rej.signatureLost", reason: "estimate_version_changed" });
  });
});

describe("unit:clientWhileEditing — «Требует внимания» (С4)", () => {
  const NOON = Date.parse("2026-12-26T20:00:00Z");
  const ago = (hours: number) => new Date(NOON - hours * 3600e3).toISOString();
  const of = (x: Partial<Estimate>, role: Parameters<typeof buildAttention>[1] = "director", patch: (d: DB) => void = () => {}) => {
    const d = makeSeed();
    const base = d.estimates.find((e) => e.id === "e6")!;
    const saved = x.savedAt;
    d.estimates = [{ ...base, status: "draft", sentAt: undefined, lastSentAt: ago(72), depositCents: undefined, ...x, doc: { ...base.doc!, savedAt: saved } } as Estimate];
    patch(d);
    return buildAttention(d, role, NOON).filter((i) => i.refId === "e6");
  };
  it("a day after the edit: one line of the estimates' tier, it opens the estimate; an hour less — nothing", () => {
    const its = of({ savedAt: ago(24) });
    expect(its.map((i) => i.kind)).toEqual(["estimateUnsent"]);
    expect(its[0]).toMatchObject({ status: "warn", label: "c5381.att", chip: "c5381.attChip" });
    expect(attentionHref(its[0]!)).toBe("/estimate/e6");
    expect(attentionTier(its[0]!)).toBe(4);
    expect(of({ savedAt: ago(23) })).toEqual([]);
  });
  it("the office and sales; never a tech, nor another's deal", () => {
    expect(of({ savedAt: ago(30) }, "dispatcher")).toHaveLength(1);
    expect(of({ savedAt: ago(30) }, "sales")).toHaveLength(1);
    expect(of({ savedAt: ago(30) }, "tech")).toEqual([]);
    expect(of({ savedAt: ago(30), moneyHidden: true })).toEqual([]);
  });
  it("never sent, sent again — nothing; reopened without an edit — nothing until the edit, its day counts from the edit", () => {
    expect(of({ savedAt: ago(30), lastSentAt: undefined })).toEqual([]);
    expect(of({ savedAt: ago(30), status: "sent", sentAt: ago(1) })).toEqual([]);
    expect(of({ savedAt: ago(80) })).toEqual([]);
    expect(of({ savedAt: ago(80), sentAt: ago(72), lastSentAt: undefined })).toEqual([]);
    expect(of({ savedAt: ago(2), sentAt: ago(72), lastSentAt: undefined })).toEqual([]);
    expect(of({ savedAt: ago(25), sentAt: ago(72), lastSentAt: undefined })).toHaveLength(1);
  });
  it("the lead is closed — nobody waits for it", () => {
    const closed = (status: DB["leads"][number]["status"]) => (d: DB) => {
      const e = d.estimates[0]!;
      e.leadId = d.leads[0]!.id;
      d.leads[0] = { ...d.leads[0]!, status };
    };
    for (const status of ["lost", "declined", "won"] as const) expect(of({ savedAt: ago(30) }, "director", closed(status)), status).toEqual([]);
    expect(of({ savedAt: ago(30) }, "director", closed("estimate_sent"))).toHaveLength(1);
  });
});
