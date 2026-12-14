/**
 * The purchase order as a printable page (docs/specs/37 §6) → PDF via saveEstimatePdf. The supplier is in the US: the
 * order is in English (spec 36 №19, PRD 11 §7.5) — this function takes the language, never the app's translator. The
 * client's name is not printed: the job's number and the street are enough (PRD 11 §15 №3). Prices only when the
 * office asked for them (print_prices) and only from who sees costs. Money through the engine (orderCostCents).
 */
import { orderCostCents } from "@octo/estimating-engine";
import type { PortalData } from "@/cloud/portal";
import type { DB, PurchaseOrder } from "@/data/types";
import { tFor, type DocLang } from "@/i18n/translate";
import { docCards, docNote, docTable, docTotals, type DocRow } from "./docBlocks";
import { docDay, docMoney, docPage, type DocOpts } from "./docPdf";

export function poHtml(db: DB, o: PurchaseOrder, company: PortalData["company"], opts: DocOpts & { lang: DocLang }): string {
  const t = tFor(opts.lang);
  const number = o.number ?? "";
  const job = o.jobId ? db.jobs.find((j) => j.id === o.jobId) : undefined;
  const sup = o.supplierId ? (db.suppliers ?? []).find((s) => s.id === o.supplierId) : undefined;
  const prices = o.printPrices && o.lines.every((l) => l.costCents !== undefined);
  const to = [o.supplierName ?? sup?.name, o.supplierAddress ?? sup?.address, o.supplierPhone ?? sup?.phone, o.supplierEmail ?? sup?.email].filter(Boolean) as string[];
  const meta = [
    `${t("po.pdf.date")}: ${docDay(o.sentAt ?? new Date().toISOString())}`,
    ...(o.revision > 1 ? [t("po.pdf.rev", { n: o.revision })] : []),
    ...(job?.number ? [`${t("po.pdf.job")}: ${job.number}`] : []),
    ...(o.neededOn ? [`${t("po.pdf.needed")}: ${docDay(`${o.neededOn}T12:00:00Z`)}`] : []),
  ];
  // #4319 PR-5: the document's blocks (DS §19.2а) — the supplier and where it goes as cards, the lines as a table (quantity with its
  // unit in one column), the total under it, the note; prices only as before (print_prices, every line has its cost)
  const rows: DocRow[] = o.lines.map((l) => ({
    cells: [l.supplierSku ?? "", l.name, [l.qty, l.unit].filter(Boolean).join(" "), ...(prices ? [docMoney(l.costCents!), docMoney(orderCostCents([{ qty: l.qty, costCents: l.costCents! }]))] : [])],
    sub: l.note || undefined,
    subAt: 1,
  }));
  const total = prices ? orderCostCents(o.lines.map((l) => ({ qty: l.qty, costCents: l.costCents! }))) : undefined;
  const body = [
    docCards([
      { label: t("po.pdf.to"), lines: [...to, sup?.accountNumber ? `${t("po.pdf.account")}: ${sup.accountNumber}` : undefined] },
      // never an empty card: the supplier must see whether the order is picked up or delivered
      o.fulfillment === "pickup" ? { label: t("po.pdf.pickup"), lines: [company.name || "—"] } : { label: t("po.pdf.deliver"), lines: [o.deliverTo || "—"] },
    ]),
    docTable({ head: [t("po.pdf.sku"), t("po.pdf.item"), `${t("po.pdf.qty")} / ${t("po.pdf.unit")}`, ...(prices ? [t("po.pdf.price"), t("po.pdf.amount")] : [])], rows, right: prices ? 3 : 1 }),
    total !== undefined ? docTotals([{ label: t("po.pdf.total"), value: docMoney(total), kind: "tot" }]) : "",
    docNote(t("po.pdf.note"), o.note),
  ].join("\n");
  return docPage({
    title: t("po.pdf.title", { number }),
    meta,
    footer: t("po.pdf.footer", { company: company.name, number }),
    company,
    body,
    opts,
  });
}
