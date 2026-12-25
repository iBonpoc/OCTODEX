/**
 * #5332 (founder 24.12: «если он ее подписал… подписано правильно»): the word comes from the FACT of the client's signature,
 * not from the status alone — an «approved» with no signature keeps «Одобрена»; statuses and the database are not changed.
 */
import { describe, expect, it } from "vitest";
import { estimateStatusView, estimateView, isClientSigned } from "../src/features/estimateStatus";
import { changeOrderView } from "../src/features/changeOrder/changeOrderSheetRule";
import { tFor } from "../src/i18n/translate";

const approval = { signerName: "Sarah", signature: "M0 0 L1 1", at: "2026-12-01T10:00:00Z" };

describe("#5332 estimate: «Подписана» by the signature", () => {
  it("approved with the client's signature — «Подписана» (EN Signed, ES Firmado)", () => {
    const v = estimateView({ status: "approved", approval });
    expect(v).toEqual({ s: "ok", l: "c5332.signed" });
    expect([tFor("ru")(v.l), tFor("en")(v.l), tFor("es")(v.l)]).toEqual(["Подписана", "Signed", "Firmado"]);
    expect(estimateStatusView("approved", true).l).toBe("c5332.signed");
  });
  it("approved without a signature stays «Одобрена»", () => {
    expect(estimateView({ status: "approved" }).l).toBe("st.approved");
    expect(estimateStatusView("approved").l).toBe("st.approved");
  });
  it("the fact: the signature row (its picture is cut for another's deal) or an old estimate's own signature", () => {
    expect(isClientSigned({ approval: { ...approval, signature: "" } })).toBe(true);
    expect(isClientSigned({ signature: "M0 0" })).toBe(true);
    expect(isClientSigned({})).toBe(false);
  });
  it("signed by the client, waiting for the company — «Ждёт вашей подписи», as it was", () => {
    expect(estimateView({ status: "awaiting_countersign", approval }).l).toBe("est.awaitingCountersign");
  });
  it("a signature never renames another status", () => {
    expect(estimateView({ status: "declined", approval }).l).toBe("st.declined");
  });
});

describe("#5332 change order: «Подписано» / «Согласовано устно»", () => {
  const word = (co: Parameters<typeof changeOrderView>[0]) => tFor("ru")(changeOrderView(co).l);
  it("with a signature — «Подписано», also the one added after a spoken yes", () => {
    expect(word({ status: "approved", approvalMethod: "on_site" })).toBe("Подписано");
    expect(word({ status: "approved", approvalMethod: "portal" })).toBe("Подписано");
    expect(word({ status: "approved", approvalMethod: "manual", signed: true })).toBe("Подписано");
  });
  it("by the client's word — «Согласовано устно»", () => {
    expect(word({ status: "approved", approvalMethod: "manual" })).toBe("Согласовано устно");
  });
  it("how it was approved is not known — «Одобрено»; other statuses as they were", () => {
    expect(word({ status: "approved" })).toBe("Одобрено");
    expect(word({ status: "sent", approvalMethod: "manual" })).toBe("Отправлено");
  });
});
