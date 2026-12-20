/**
 * #4846: the phone offers the client's link (Send, «Open as client») to sales only on the estimate of their own deal — what the
 * server's send_estimate / estimate_link / publish_estimate_link allow (20261220100000, app.sales_deal_estimate).
 */
import { describe, expect, it } from "vitest";
import { canSeeClientLinkOf } from "../src/features/estimateSign";

const d = { me: "u-me", leads: [{ id: "l1", assigneeId: "u-me" }, { id: "l2", assigneeId: "u-other" }] } as never;

describe("unit:salesOwnDealLink — #4846: the client link of an estimate", () => {
  it("sales: their own estimate, or the one whose lead is theirs — yes; another's — no; a new one — yes", () => {
    expect(canSeeClientLinkOf(d, "sales", { createdBy: "u-me" })).toBe(true);
    expect(canSeeClientLinkOf(d, "sales", { createdBy: "u-other", leadId: "l1" })).toBe(true);
    expect(canSeeClientLinkOf(d, "sales", { createdBy: "u-other", leadId: "l2" })).toBe(false);
    expect(canSeeClientLinkOf(d, "sales", { createdBy: "u-other" })).toBe(false);
    expect(canSeeClientLinkOf(d, "sales", undefined)).toBe(true);
  });
  it("the office and the director — any estimate; a tech — never", () => {
    expect(canSeeClientLinkOf(d, "director", { createdBy: "u-other" })).toBe(true);
    expect(canSeeClientLinkOf(d, "dispatcher", { createdBy: "u-other" })).toBe(true);
    expect(canSeeClientLinkOf(d, "tech", { createdBy: "u-me" })).toBe(false);
  });
});
