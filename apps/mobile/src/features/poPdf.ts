/**
 * The purchase order as a printable page (docs/specs/37 §6) → PDF via saveEstimatePdf. The supplier is in the US: the
 * order is in English (spec 36 №19, PRD 11 §7.5) — this function takes the language, never the app's translator. The
 * client's name is not printed: the job's number and the street are enough (PRD 11 §15 №3). #4985 (founder 20.12, #4912): the
 * prices are always printed (no «print prices» switch) — from who sees costs: a pack's price and the line's sum before tax, a line
 * without a price says «—» and «N items not priced» under the sums; Subtotal · Tax at the order's rate · Total — `poTotals` (engine).
 */
import { orderApart } from "./itemName";
import { shownNote } from "./purchaseOrders";
import { orderCostCents, poTotals, ppmToPctText } from "@octo/estimating-engine";
import type { PortalData } from "@/cloud/portal";
import type { DB, PurchaseOrder } from "@/data/types";
import { tFor, type DocLang } from "@/i18n/translate";
import { poTaxPpm } from "./purchaseOrderRows";
import { docDay, docMoney, docPageLabel, type DocOpts } from "./docPdf";
import { block, esc, keyBlock, mailLink, mapLink, parties, sheetPage, sheetTable, sumsList, telLink, type SheetRow } from "./docSheet";

/** «Tue, 12/22/2026» — a calendar day with its weekday, for the supplier (en) */
export const dayWithWeekday = (ymd: string) => `${new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(new Date(`${ymd}T12:00:00Z`))}, ${docDay(ymd)}`;

/**
 * #4852 PR4 (DS §19.2б): the purchase order, v7 — the work family, black on white, one grid: the key block «Deliver by» /
 * «Pick up by» (or the day it was ordered), «Vendor» and «Job · Deliver to» on the halves the table's columns stand on, the items
 * (Qty «12 ea» · Item · SKU · Pack · Received ☐), prices only as before, the note, and «Received» — lines to fill in by hand.
 * In English for a US supplier; no client's name (PRD 11 §15 №3); money through the engine.
 */
export function poHtml(db: DB, o: PurchaseOrder, company: PortalData["company"], opts: DocOpts & { lang: DocLang; /** who sees costs — the prices and sums (#4985) */ prices: boolean }): string {
  const t = tFor(opts.lang);
  const job = o.jobId ? db.jobs.find((j) => j.id === o.jobId) : undefined;
  const sup = o.supplierId ? (db.suppliers ?? []).find((s) => s.id === o.supplierId) : undefined;
  const prices = opts.prices;
  const pickup = o.fulfillment === "pickup";
  const key = o.neededOn
    ? keyBlock({ label: pickup ? t("doc.po.pickupBy") : t("doc.po.deliverBy"), fig: dayWithWeekday(o.neededOn) })
    : keyBlock({ label: t("doc.po.ordered"), fig: docDay(o.sentAt ?? new Date().toISOString()) });
  const vendor = [
    `${esc(o.supplierName || sup?.name || "—")}${sup?.accountNumber ? ` <span class="s">${esc(t("po.pdf.account"))} ${esc(sup.accountNumber)}</span>` : ""}`,
    mapLink([o.supplierAddress || sup?.address]),
    [telLink(o.supplierPhone || sup?.phone), mailLink(o.supplierEmail || sup?.email)].filter(Boolean).join(" &nbsp;·&nbsp; "),
  ].filter(Boolean).join("<br>");
  // never an empty column: the supplier must see whether the order is picked up or delivered, and where
  const jobNo = job?.number ? esc(job.number) : "";
  const where = pickup
    ? [t("po.pdf.pickup"), [esc(company.name || "—"), jobNo].filter(Boolean).join("<br>")]
    : [t("doc.po.jobDeliver"), [jobNo, o.deliverTo ? mapLink([o.deliverTo]) : "—"].filter(Boolean).join("<br>")];
  const head = [t("po.pdf.qty"), t("po.pdf.item"), t("po.pdf.sku"), ...(prices ? [t("po.pdf.price"), t("po.pdf.amount")] : []), t("doc.po.received")];
  const cols = ["q", "it", "sku", ...(prices ? ["p", "a"] : []), "rc"];
  const apart = orderApart(o.lines, db.catalog);
  const noteOf = (l: PurchaseOrder["lines"][number]) => [shownNote(l.note), apart.get(l.id)].filter(Boolean).join(", ");
  const rows: SheetRow[] = o.lines.map((l) => ({
    cells: [
      `<b>${esc(l.qty)}</b> ${esc(l.unit)}`,
      `${esc(l.name)}${noteOf(l) ? `<div class="d">${esc(noteOf(l))}</div>` : ""}`,
      esc(l.supplierSku ?? ""),
      ...(prices ? (l.costCents !== undefined ? [docMoney(l.costCents), docMoney(orderCostCents([{ qty: l.qty, costCents: l.costCents }]))] : ["—", "—"]) : []),
      `<span class="box"></span>`,
    ],
  }));
  const rate = poTaxPpm(o);
  const sums = prices ? poTotals(o.lines, rate) : undefined;
  const unpriced = sums && sums.unpriced > 0 ? `<div class="s">${esc(t("po.tax.pdfUnpriced", { n: sums.unpriced }))}</div>` : "";
  const items = block(
    t("doc.po.items", { n: o.lines.length }),
    sheetTable({ cols, head, rows, num: 0, numCols: prices ? [0, 3, 4] : [0], cls: prices ? "flush po priced" : "flush po" }) + (sums
        ? sumsList(
            [
              { label: t("po.tax.subtotal"), value: docMoney(sums.subtotalCents) },
              { label: t("po.tax.line", { rate: ppmToPctText(rate) }), value: docMoney(sums.taxCents) },
              { label: t("po.tax.total"), value: docMoney(sums.totalCents), grand: true },
            ],
            unpriced,
          )
        : ""),
    "flow",
  );
  const note = o.note?.trim() ? block(t("doc.notes"), `<div class="txt">${esc(o.note)}</div>`) : "";
  const received = block(
    t("doc.po.received"),
    `<div class="recv"><div><div class="ln"></div><div class="s">${esc(t("doc.po.recvBy"))}</div></div><div><div class="ln"></div><div class="s">${esc(t("doc.po.recvWhen"))}</div></div><div class="full"><div class="ln"></div><div class="s">${esc(t("doc.po.short"))}</div></div></div>`,
  );
  const dateLine = [t("doc.po.orderedOn", { date: docDay(o.sentAt ?? new Date().toISOString()) }), o.revision > 1 ? t("po.pdf.rev", { n: o.revision }) : ""].filter(Boolean).join(" · ");
  return sheetPage({
    lang: opts.lang,
    kind: t("doc.po.kind"),
    number: o.number,
    dateLine,
    company,
    pageLabel: docPageLabel(t),
    family: "work",
    blocks: [key, parties([[t("doc.po.vendor"), vendor], [where[0]!, where[1]!]]), items, note, received],
  });
}
