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
import { docDay, docMoney, docPageLabel, type DocOpts } from "./docPdf";
import { block, esc, keyBlock, mailLink, mapLink, parties, sheetPage, sheetTable, sumsList, telLink, type SheetRow } from "./docSheet";

/** «Tue, 12/22/2026» — a calendar day with its weekday, for the supplier (en) */
const dayWithWeekday = (ymd: string) => `${new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(new Date(`${ymd}T12:00:00Z`))}, ${docDay(ymd)}`;

/**
 * #4852 PR4 (DS §19.2б): the purchase order, v7 — the work family, black on white, one grid: the key block «Deliver by» /
 * «Pick up by» (or the day it was ordered), «Vendor» and «Job · Deliver to» on the halves the table's columns stand on, the items
 * (Qty «12 ea» · Item · SKU · Pack · Received ☐), prices only as before, the note, and «Received» — lines to fill in by hand.
 * In English for a US supplier; no client's name (PRD 11 §15 №3); money through the engine.
 */
export function poHtml(db: DB, o: PurchaseOrder, company: PortalData["company"], opts: DocOpts & { lang: DocLang }): string {
  const t = tFor(opts.lang);
  const job = o.jobId ? db.jobs.find((j) => j.id === o.jobId) : undefined;
  const sup = o.supplierId ? (db.suppliers ?? []).find((s) => s.id === o.supplierId) : undefined;
  const prices = o.printPrices && o.lines.every((l) => l.costCents !== undefined);
  const pickup = o.fulfillment === "pickup";
  const key = o.neededOn
    ? keyBlock({ label: pickup ? t("doc.po.pickupBy") : t("doc.po.deliverBy"), fig: dayWithWeekday(o.neededOn) })
    : keyBlock({ label: t("doc.po.ordered"), fig: docDay(o.sentAt ?? new Date().toISOString()) });
  const vendor = [
    `${esc(o.supplierName ?? sup?.name ?? "—")}${sup?.accountNumber ? ` <span class="s">${esc(t("po.pdf.account"))} ${esc(sup.accountNumber)}</span>` : ""}`,
    mapLink([o.supplierAddress ?? sup?.address]),
    [telLink(o.supplierPhone ?? sup?.phone), mailLink(o.supplierEmail ?? sup?.email)].filter(Boolean).join(" &nbsp;·&nbsp; "),
  ].filter(Boolean).join("<br>");
  // never an empty column: the supplier must see whether the order is picked up or delivered, and where
  const jobNo = job?.number ? `<span class="s">${esc(job.number)}</span>` : "";
  const where = pickup
    ? [t("po.pdf.pickup"), [esc(company.name || "—"), jobNo].filter(Boolean).join("<br>")]
    : [t("doc.po.jobDeliver"), [jobNo, o.deliverTo ? mapLink([o.deliverTo]) : "—"].filter(Boolean).join("<br>")];
  const head = [t("po.pdf.qty"), t("po.pdf.item"), t("po.pdf.sku"), t("doc.po.pack"), ...(prices ? [t("po.pdf.price"), t("po.pdf.amount")] : []), t("doc.po.received")];
  const cols = ["q", "", "sku", "", ...(prices ? ["p", "a"] : []), "rc"];
  const rows: SheetRow[] = o.lines.map((l) => ({
    cells: [
      `<b>${esc(l.qty)}</b> ${esc(l.unit)}`,
      `${esc(l.name)}${l.note ? `<div class="d">${esc(l.note)}</div>` : ""}`,
      esc(l.supplierSku ?? ""),
      l.checkPack ? `<span class="s">${esc(t("doc.po.checkPack"))}</span>` : "",
      ...(prices ? [docMoney(l.costCents!), docMoney(orderCostCents([{ qty: l.qty, costCents: l.costCents! }]))] : []),
      `<span class="box"></span>`,
    ],
  }));
  const total = prices ? orderCostCents(o.lines.map((l) => ({ qty: l.qty, costCents: l.costCents! }))) : undefined;
  const items = block(
    t("doc.po.items", { n: o.lines.length }),
    sheetTable({ cols, head, rows, num: 0, numCols: prices ? [0, 4, 5] : [0], cls: "po" }) + (total !== undefined ? sumsList([{ label: t("po.pdf.total"), value: docMoney(total), grand: true }]) : ""),
    "flow",
  );
  const note = o.note?.trim() ? block(t("po.pdf.note"), `<div class="txt">${esc(o.note)}</div>`) : "";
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
