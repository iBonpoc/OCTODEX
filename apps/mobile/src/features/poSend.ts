/**
 * #5411: «Отправить поставщику» — the ways, what the supplier reads (English, rule 7) and the steps of the sheet. The app
 * itself sends nothing: a letter / SMS / PDF is opened on the phone, the person answers «Отправили?», only «Да» marks.
 * Pure (no react-native): test/poSend.test.ts; the sheet — PoSendSheet.tsx.
 */
import { orderCostCents, poTotals, ppmToPctText } from "@octo/estimating-engine";
import type { DB, PurchaseOrder, Supplier } from "@/data/types";
import { tFor } from "@/i18n/translate";
import { cleanEmail, cleanPhone } from "./contactLinks";
import { docMoney } from "./docPdf";
import { dayWithWeekday } from "./poPdf";
import { linesToSend, orderWords } from "./itemName";
import { shownNote } from "./purchaseOrders";
import { poTaxPpm } from "./purchaseOrderRows";

export type PoWay = "email" | "sms" | "pdf" | "phone";

/** the rows of the sheet: a supplier without an email or a phone has no such row */
export const poWays = (sup: Pick<Supplier, "email" | "phone">): PoWay[] => [
  ...(cleanEmail(sup.email) ? ["email" as const] : []),
  ...(cleanPhone(sup.phone) ? ["sms" as const] : []),
  "pdf",
  "phone",
];

/** the order as sendPurchaseOrder will mark it (the next revision, the supplier's snapshot) — for the paper made BEFORE the
 *  marking; nothing is written */
export const poAsSending = (o: PurchaseOrder, sup: Supplier, now: string, catalog: DB["catalog"] = []): PurchaseOrder => ({
  ...o, lines: linesToSend(o, catalog), status: "sent", revision: o.revision + 1, sentAt: now,
  supplierName: sup.name, supplierPhone: sup.phone, supplierEmail: sup.email, supplierAddress: sup.address,
});

/** the letter / SMS; `o` — the order as it goes (poAsSending). The same as the PDF: the job by its number (no client's name,
 *  PRD 11 §15 №3), the prices only for who sees costs */
export function poMessage(db: DB, o: PurchaseOrder, company: string, prices: boolean): { subject: string; body: string } {
  const t = tFor("en");
  const jobNo = o.jobId ? db.jobs.find((j) => j.id === o.jobId)?.number : undefined;
  const title = [t("doc.po.kind"), o.number].filter(Boolean).join(" ");
  const head = [
    [title, o.revision > 1 ? t("po.pdf.rev", { n: o.revision }) : ""].filter(Boolean).join(" · "),
    company,
    jobNo ? `${t("po.pdf.job")}: ${jobNo}` : "",
    o.fulfillment === "pickup" ? t("po.pdf.pickup") : o.deliverTo ? `${t("po.pdf.deliver")}: ${o.deliverTo}` : "",
    o.neededOn ? `${t("po.pdf.needed")}: ${dayWithWeekday(o.neededOn)}` : "",
  ].filter(Boolean);
  const apart = orderWords(o, db.catalog);
  const lines = o.lines.map((l) => {
    const cost = prices && l.costCents !== undefined
      ? `${docMoney(l.costCents)} / ${l.unit} · ${docMoney(orderCostCents([{ qty: l.qty, costCents: l.costCents }]))}`
      : "";
    const first = [`${l.qty} ${l.unit}`, l.name, l.supplierSku ? `${t("po.pdf.sku")} ${l.supplierSku}` : "", cost].filter(Boolean).join(" · ");
    const note = [shownNote(l.note), apart.get(l.id)].filter(Boolean).join(", ");
    return note ? `${first}\n  ${note}` : first;
  });
  const rate = poTaxPpm(o);
  const sums = prices ? poTotals(o.lines, rate) : undefined;
  const totals = sums
    ? [
        `${t("po.tax.subtotal")}: ${docMoney(sums.subtotalCents)}`,
        `${t("po.tax.line", { rate: ppmToPctText(rate) })}: ${docMoney(sums.taxCents)}`,
        `${t("po.tax.total")}: ${docMoney(sums.totalCents)}`,
        sums.unpriced > 0 ? t("po.tax.pdfUnpriced", { n: sums.unpriced }) : "",
      ].filter(Boolean)
    : [];
  const note = o.note?.trim() ? `${t("po.pdf.note")}: ${o.note.trim()}` : "";
  return {
    subject: [title, company].filter(Boolean).join(" · "),
    body: [head.join("\n"), lines.join("\n"), totals.join("\n"), note].filter(Boolean).join("\n\n"),
  };
}

/** what «Да» is asked about: it changed — not the same order. Without the number: the server gives it while the question is open */
export const poMark = (db: DB, o: PurchaseOrder, sup: Supplier, company: string, prices: boolean): string =>
  JSON.stringify([sup.id, o.status, o.revision, poMessage(db, { ...o, number: undefined }, company, prices).body]);

export type PoSendStep =
  | { at: "pick"; note?: "changed" | { failed: Exclude<PoWay, "phone"> } }
  | { at: "ask"; mark: string };

/** the answer to «Отправили?»: «Нет» — the ways again, nothing marked; «Да» — marked, unless the order is not the one that
 *  was opened any more (`now`): said, the way is chosen again */
export function poAnswer(step: PoSendStep, yes: boolean, now: string): { step: PoSendStep | null; mark: boolean } {
  if (step.at !== "ask") return { step, mark: false };
  if (!yes) return { step: { at: "pick" }, mark: false };
  return step.mark === now ? { step: null, mark: true } : { step: { at: "pick", note: "changed" }, mark: false };
}
