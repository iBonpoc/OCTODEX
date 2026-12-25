/** unit:signedCopy — #5330: who is offered the client's copy of a signed document, the server's answer, what waits, the words. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("../src/cloud/client", () => ({ supabase: { rpc: (...a: unknown[]) => ({ abortSignal: () => rpc(...a) }) } }));

import { signedCopyLinkRpc } from "../src/cloud/signedCopyLink";
import type { OwnedItem } from "../src/data/outboxOwner";
import { canServe } from "../src/features/clients";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";
import { ru } from "../src/i18n/ru";
import type { ChangeOrder, DB, Estimate, Role } from "../src/data/types";
import { changeOrderOps, docNumberOf, offersChangeOrderCopy, offersEstimateCopy, retryOf, signedCopyMessage } from "../src/features/signedCopyRule";

const est = (over: Partial<Estimate> = {}) => ({ id: "e", customerId: "c", status: "awaiting_countersign", approval: { signerName: "Ann" }, createdBy: "me", ...over }) as unknown as Estimate;
const db = (job: Record<string, unknown> = {}) => ({ me: "me", leads: [], visits: [], estimates: [], jobs: [{ id: "j", customerId: "c", status: "scheduled", ...job }] }) as unknown as DB;
const co = (over: Partial<ChangeOrder> = {}) => ({ id: "co", jobId: "j", status: "approved", approvalMethod: "on_site", ...over }) as unknown as ChangeOrder;

describe("unit:signedCopy — who is offered the copy", () => {
  it("an estimate: signed only; never the technician; a salesman — his own deal", () => {
    for (const role of ["director", "dispatcher"] as Role[]) expect(offersEstimateCopy(db(), role, est())).toBe(true);
    expect(offersEstimateCopy(db(), "director", est({ status: "approved" }))).toBe(true);
    for (const status of ["draft", "sent", "declined"] as const) expect(offersEstimateCopy(db(), "director", est({ status }))).toBe(false);
    expect(offersEstimateCopy(db(), "director", est({ approval: undefined }))).toBe(false);
    expect(offersEstimateCopy(db(), "tech", est())).toBe(false);
    expect(offersEstimateCopy(db(), "sales", est())).toBe(true);
    expect(offersEstimateCopy(db(), "sales", est({ createdBy: "other" }))).toBe(false);
    expect(offersEstimateCopy(db(), "sales", est({ moneyHidden: true } as Partial<Estimate>))).toBe(false);
  });
  it("a change order: approved with the client's signature (on site or by the link), not by word", () => {
    expect(offersChangeOrderCopy(db(), "director", co())).toBe(true);
    expect(offersChangeOrderCopy(db(), "director", co({ approvalMethod: "portal" }))).toBe(true);
    expect(offersChangeOrderCopy(db(), "director", co({ approvalMethod: "manual" }))).toBe(false);
    expect(offersChangeOrderCopy(db(), "director", co({ approvalMethod: "manual", signed: true }))).toBe(true);
    expect(offersChangeOrderCopy(db(), "director", co({ status: "sent" }))).toBe(false);
  });
  it("a change order: never the technician; a cancelled job — none; a closed one — the link stays; another's deal — none", () => {
    expect(offersChangeOrderCopy(db(), "tech", co())).toBe(false);
    expect(offersChangeOrderCopy(db({ cancelledAt: "2026-01-01" }), "director", co())).toBe(false);
    expect(offersChangeOrderCopy(db({ closed: true }), "director", co())).toBe(true);
    expect(offersChangeOrderCopy(db(), "sales", co())).toBe(false);
  });
});

describe("unit:signedCopy — a client «не обслуживать»", () => {
  it("still gets the copy of what they signed (spec 82 §4.3)", () => {
    const dns = (d: DB) => ({ ...d, customers: [{ id: "c", status: "do_not_service" }] }) as unknown as DB;
    expect(canServe(dns(db()), "c")).toBe(false);
    expect(offersEstimateCopy(dns(db()), "director", est())).toBe(true);
    expect(offersChangeOrderCopy(dns(db()), "director", co())).toBe(true);
  });
});

describe("unit:signedCopy — the server's answer", () => {
  beforeEach(() => rpc.mockReset());
  const token = "k".repeat(48);
  it("each document asks its own function, with the client the person sees", async () => {
    rpc.mockResolvedValue({ data: token, error: null });
    expect(await signedCopyLinkRpc({ kind: "estimate", id: "e" }, "c")).toEqual({ ok: true, token });
    expect(rpc).toHaveBeenLastCalledWith("signed_estimate_link", { p_estimate_id: "e", p_customer_id: "c" });
    await signedCopyLinkRpc({ kind: "changeOrder", id: "co" }, "c");
    expect(rpc).toHaveBeenLastCalledWith("signed_change_order_link", { p_id: "co", p_customer_id: "c" });
  });
  it("a database without the function is told apart from a refusal", async () => {
    const ask = () => signedCopyLinkRpc({ kind: "estimate", id: "e" }, "c");
    rpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202", message: "Could not find the function public.signed_estimate_link" } });
    expect(await ask()).toEqual({ ok: false, reason: "server", noFunction: true });
    rpc.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "only the office or the director sends an estimate" } });
    expect(await ask()).toEqual({ ok: false, reason: "server" });
  });
  it("null — no link; another client; junk; no answer", async () => {
    const ask = () => signedCopyLinkRpc({ kind: "changeOrder", id: "co" }, "c");
    rpc.mockResolvedValueOnce({ data: null, error: null });
    expect(await ask()).toEqual({ ok: false, reason: "none" });
    for (const hint of ["estimate_client_changed", "change_order_client_changed"]) {
      rpc.mockResolvedValueOnce({ data: null, error: { message: "x", hint } });
      expect(await ask()).toEqual({ ok: false, reason: "client_changed" });
    }
    rpc.mockResolvedValueOnce({ data: "short", error: null });
    expect(await ask()).toEqual({ ok: false, reason: "server" });
    rpc.mockResolvedValueOnce({ data: null, error: { message: "TypeError: Failed to fetch" } });
    expect(await ask()).toEqual({ ok: false, reason: "offline" });
    rpc.mockRejectedValueOnce(Object.assign(new Error("x"), { name: "TimeoutError" }));
    expect(await ask()).toEqual({ ok: false, reason: "slow" });
  });
});

describe("unit:signedCopy — what must reach the server first", () => {
  const who = { userId: "u1", companyId: "c1" };
  const item = (id: string, op: Record<string, unknown>) => ({ id, op, at: "2030-01-01T00:00:00.000Z", tries: 0, owner: who }) as unknown as OwnedItem;
  const q = [item("a", { k: "co.approve", id: "co" }), item("b", { k: "co.save", id: "other" }), item("m", { k: "customer.merge", keepId: "c" }), item("n", { k: "customer.update", id: "c" })];
  it("this change order's ops and a merge into its client", () => {
    expect(changeOrderOps(q, who, "co", "c").map((o) => o.id)).toEqual(["a", "m"]);
  });
});

describe("unit:signedCopy — the words are the client's", () => {
  const m = { company: "Acme", number: "EST-1", link: "https://x/p/t" };
  it("en / es / ru: the company, what was signed, the number, the link", () => {
    expect(signedCopyMessage("en", { kind: "estimate", ...m })).toEqual({ text: "Acme: your signed estimate EST-1 — https://x/p/t", subject: "Your signed copy — Acme" });
    expect(signedCopyMessage("es", { kind: "changeOrder", ...m }).text).toBe("Acme: su orden de cambio firmada EST-1 — https://x/p/t");
    expect(signedCopyMessage("ru", { kind: "estimate", ...m }).text).toContain("подписанная смета");
    expect(signedCopyMessage("ru", { kind: "changeOrder", ...m }).text).toContain("изменение заказа");
  });
  it("no number — no double space", () => {
    expect(signedCopyMessage("en", { kind: "estimate", company: "Acme", link: "L" }).text).toBe("Acme: your signed estimate — L");
  });
});

describe("unit:signedCopy — no dead end in the sheet (rule 33)", () => {
  it("«Повторить»: no answer, a server error, no network; for an estimate without a link — after reading the server", () => {
    for (const reason of ["slow", "server", "offline"] as const) for (const kind of ["estimate", "changeOrder"] as const) expect(retryOf(kind, reason)).toBe("ask");
    expect(retryOf("estimate", "none")).toBe("refresh");
    expect(retryOf("changeOrder", "none")).toBeUndefined();
    for (const reason of ["stuck", "unsigned", "client_changed"] as const) expect(retryOf("estimate", reason)).toBeUndefined();
  });
  it("the words send nobody to close and open the sheet again", () => {
    for (const dict of [ru, en, es] as Record<string, string>[])
      for (const [k, v] of Object.entries(dict)) if (k.startsWith("copy5330.")) expect(v).not.toMatch(/снова|again|de nuevo/i);
  });
});

describe("unit:signedCopy — a change order not numbered yet", () => {
  const phone = (number?: string, seq?: number) => ({ estimates: [], changeOrders: [{ id: "co", number, seq }] }) as unknown as DB;
  const say = (lang: "en" | "es" | "ru", d: DB) => signedCopyMessage(lang, { kind: "changeOrder", company: "Acme", link: "L", ...docNumberOf(d, { kind: "changeOrder", id: "co" }) }).text;
  it("«№N» by its place in the job, as on the screen", () => {
    expect(say("en", phone(undefined, 2))).toBe("Acme: your signed change order #2 — L");
    expect(say("es", phone("", 2))).toContain("orden de cambio firmada n.º 2 —");
    expect(say("ru", phone())).toContain("изменение заказа №1 —");
  });
  it("the server's number once it is on the phone", () => {
    expect(say("en", phone("CO-0007", 2))).toBe("Acme: your signed change order CO-0007 — L");
  });
});
