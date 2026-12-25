/**
 * #5332 (founder 24.12: «если он ее подписал… подписано правильно»): the word comes from the FACT of the client's signature,
 * not from the status alone — an «approved» with no signature keeps «Одобрена»; statuses and the database are not changed.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { estimateStatusView, estimateView, isClientSigned } from "../src/features/estimateStatus";
import { changeOrderView } from "../src/features/changeOrder/changeOrderSheetRule";
import { tFor } from "../src/i18n/translate";
import { makeSeed as seed } from "../src/data/seed";
import { leadTimeline } from "../src/features/leads";
import { clientHistory } from "../src/features/clients";
import { jobHistory } from "../src/features/jobHistory";
import { changeOrderHtml } from "../src/features/docPdf";
import { companyForPortal } from "../src/cloud/portal";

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

describe("#5332 review: the history of an «approved» without a signature does not say «подписана»", () => {
  const base = seed();
  const e5 = base.estimates.find((e) => e.id === "e5")!;
  const job = base.jobs.find((j) => j.estimateId === "e5")!;
  const lead = base.leads[0]!;
  const dbWith = (signed: boolean) => ({
    ...base,
    estimates: base.estimates.map((e) => (e.id === "e5" ? { ...e, leadId: lead.id, ...(signed ? {} : { approval: undefined, signature: undefined }) } : e)),
  });
  const words = (signed: boolean) => {
    const db = dbWith(signed);
    return [
      leadTimeline(db, lead, db.me, "—").find((x) => x.id === "ea-e5")!.key,
      clientHistory(db, e5.customerId, "director").find((x) => x.id === "est-ok-e5")!.title,
      jobHistory(db, job.id, "director").find((x) => x.id === "est-e5")!.title,
    ].map((k) => tFor("ru")(k as Parameters<ReturnType<typeof tFor>>[0], { title: "T" }));
  };
  it("signed — «подписана», without — «одобрена» (the lead's, the client's and the job's history)", () => {
    expect(words(true)).toEqual(["Смета подписана: T", "Смета подписана", "Смета подписана"]);
    expect(words(false)).toEqual(["Смета одобрена: T", "Смета одобрена", "Смета одобрена"]);
  });
  it("«остаток ещё не выставлен» without a signature says «одобрена», not «принята»", () => {
    expect(["ru", "en", "es"].map((l) => tFor(l as "ru")("w2b.client.billWhy"))).toEqual([
      "Смета одобрена, остаток ещё не выставлен",
      "Estimate approved, the balance is not billed yet",
      "Presupuesto aprobado, el saldo aún no está facturado",
    ]);
  });
});

describe("#5332 review: the date in the change order's PDF", () => {
  const db = seed();
  const co = db.changeOrders!.find((c) => c.id === "co-demo-1")!;
  const company = companyForPortal(db, "GoRix");
  const html = (over: Partial<typeof co>) => changeOrderHtml(db, { ...co, approvedAt: "2026-12-10T18:00:00Z", ...over }, company, { lang: "en" });
  it("signed as the way it was approved — «Signed {date}»", () => {
    expect(html({ approvalMethod: "on_site" })).toContain("Signed ");
  });
  it("by word, signed later — the date is the spoken yes's: «Agreed», never «Signed {date}»", () => {
    const later = html({ approvalMethod: "manual", signed: true });
    expect(later).toContain(tFor("en")("doc.co.approvedOn", { date: "" }).trim());
    expect(later).not.toMatch(/Signed (on )?[A-Z0-9]/);
  });
});
