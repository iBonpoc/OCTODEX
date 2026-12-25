/** unit:opsConsentShown — #5330: the consent the client saw goes with the signature by every door; a server that does not know it still takes the signature */
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: { fn: string; args: Record<string, unknown> }[] = [];
/** the doors of a server before the migration: no such function with the two parameters (all — not at all) */
let without: Record<string, "consent" | "all"> = {};
const gone = { data: null, error: { code: "PGRST202", message: "Could not find the function" }, status: 404 };
vi.mock("../src/cloud/client", () => ({
  supabase: {
    rpc: (fn: string, args: Record<string, unknown>) => {
      const bad = without[fn] === "all" || (without[fn] === "consent" && "p_consent_version" in args);
      calls.push({ fn, args });
      const p = Promise.resolve(bad ? gone : { data: { sent: true }, error: null, status: 200 }) as Promise<unknown> & { abortSignal?: () => unknown };
      p.abortSignal = () => p;
      return p;
    },
    from: () => {
      const chain: Record<string, unknown> = { then: (r: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(r) };
      for (const k of ["select", "eq", "in", "update", "maybeSingle"]) chain[k] = () => chain;
      return chain;
    },
  },
}));
import { acceptChangeOrderPortal } from "../src/cloud/changeOrderPortal";
import { applyOp, type Op } from "../src/cloud/ops";
import { acceptPortal } from "../src/cloud/portal";
import { changeOrderApproveOp } from "../src/data/changeOrders";
import type { ChangeOrder } from "../src/data/types";

const shown = { version: "2020-01-01", lang: "es" as const };
const TWO = { p_consent_version: "2020-01-01", p_consent_lang: "es" };
const seen = { customerId: "a", opId: "o" };
const go = (op: unknown) => applyOp(op as Op, "co", "u");
const sign = { k: "estimate.sign", id: "e", svg: "s", signer: "A", totalCents: 100, ...seen };
const approve = { k: "estimate.approve", id: "e", token: "t", optionId: "op", addonIds: [], signer: "A", svg: "s", channel: "on_site", jobId: "j", totalCents: 100, ...seen };
const co = { k: "co.approve", id: "c", jobId: "j", method: "on_site", svg: "s", consent: true, expectedCents: 5 };
/** every way a client's signature reaches the server: what is called, the door */
const WAYS: [string, (s?: typeof shown) => Promise<unknown>, string][] = [
  ["the page of an estimate", (s) => acceptPortal("t", { optionId: "op", addonIds: [], signer: "A", svg: "s", shown: s }), "portal_accept"],
  ["an estimate at the job", (s) => go({ ...approve, ...(s ? { shown: s } : {}) }), "accept_on_site_as"],
  ["an estimate by the token", (s) => go({ ...approve, channel: "portal", ...(s ? { shown: s } : {}) }), "portal_accept"],
  ["an older estimate at the job", (s) => go({ ...sign, ...(s ? { shown: s } : {}) }), "sign_estimate_on_site_as"],
  ["the page of a change order", (s) => acceptChangeOrderPortal("t", "s", 5, s), "portal_accept_change_order"],
  ["a change order at the job", (s) => go({ ...co, ...(s ? { shown: s } : {}) }), "change_order_approve"],
];
const door = (fn: string) => calls.filter((c) => c.fn === fn);
beforeEach(() => {
  calls.length = 0;
  without = {};
});

describe("unit:opsConsentShown", () => {
  it.each(WAYS)("С2 %s: the version and the language that were on the screen, once", async (_n, run, fn) => {
    await run(shown);
    expect(door(fn)).toHaveLength(1);
    expect(door(fn)[0]!.args).toMatchObject(TWO);
  });
  it.each(WAYS)("%s, an op of an older build: neither is said — never today's version in its place", async (_n, run, fn) => {
    await run();
    expect(door(fn)).toHaveLength(1);
    expect(Object.keys(door(fn)[0]!.args).filter((k) => k.startsWith("p_consent_"))).toEqual([]);
  });
  it.each(WAYS)("%s, a server before the migration: the same door without the two, all the rest the same", async (_n, run, fn) => {
    without[fn] = "consent";
    await run(shown);
    expect(door(fn)).toHaveLength(2);
    const { p_consent_version: _v, p_consent_lang: _l, ...rest } = door(fn)[0]!.args;
    expect(door(fn)[1]!.args).toEqual(rest);
  });
  it("a server before the door that compares the client: the old doors still take the signature", async () => {
    without = { accept_on_site_as: "all", sign_estimate_on_site_as: "all" };
    await go({ ...approve, shown });
    await go({ ...sign, shown });
    expect(door("accept_on_site").at(-1)!.args).toMatchObject({ p_estimate_id: "e", p_svg: "s", p_total_cents: 100 });
    expect(door("sign_estimate_on_site").at(-1)!.args).toMatchObject({ p_estimate_id: "e", p_svg: "s", p_total_cents: 100 });
    for (const f of ["accept_on_site", "sign_estimate_on_site"]) expect(door(f)).toHaveLength(1);
  });
  it("a change order's op keeps it with the signature only — the «yes» by word shows no consent", () => {
    const c = { id: "c", jobId: "j", status: "sent", amountCents: 5, taxCents: 0, lines: [] } as unknown as ChangeOrder;
    expect(changeOrderApproveOp(c, "on_site", "s", false, shown)).toMatchObject({ op: { shown } });
    expect(changeOrderApproveOp({ ...c, status: "approved", approvalMethod: "manual" }, "on_site", "s", false, shown)).toMatchObject({ signatureOnly: true, op: { shown } });
    expect(changeOrderApproveOp(c, "manual", undefined, false, shown)).not.toHaveProperty("op.shown");
  });
});
