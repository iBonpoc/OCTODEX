/**
 * #4918 (CA B&P §7159: a change order states the change in price and its effect on the payment schedule): «What the job total
 * is made of» around ONE change order — the estimate, the approved change orders before it, this one, the new job total; what
 * is paid and what is left to pay of it; how the difference is paid. One model for the change order's PDF (the client's
 * language) and its card (the app's language): the caller gives its own `t`, the money is the same to the cent (rule 8).
 * The word «договор» is not written (spec 82 §0а). Declined — none. Pure: test/changeOrderJobTotal.test.ts.
 */
import { contractStatement, sumCents } from "@octo/estimating-engine";
import type { ChangeOrder, DB, ID } from "@/data/types";
import type { DictKey } from "@/i18n";
import { contractInvoices } from "@/features/contractKind";
import { changeOrderTotal, type ContractPart } from "./contractParts";
import { changeOrderPayWay, type PayWay } from "./payWay";

type Tr = (k: DictKey, p?: Record<string, string | number>) => string;

export type JobTotalRow = {
  key: string;
  kind: "base" | "co" | "this" | "total";
  label: string;
  cents: number;
  id?: ID;
  /** the card's two lines: the name («Доп. работы №1») and the document's number under it; the PDF writes `label` */
  name: string;
  number?: string;
};

export type JobTotalView = {
  rows: JobTotalRow[];
  /** waiting / a draft: the new total is not in force yet («…, if approved») */
  pending: boolean;
  /** the payments beside it — only when this total is the job's sum today (nothing approved after it) */
  pay?: { paidCents: number; leftCents: number; creditDueCents: number };
  way: PayWay | null;
};

/** who reads it: the client (the PDF, /p/ — «if you approve», «credit to you») or the office (the card — «if they approve», «credit to the client») */
export type JobTotalReader = "client" | "office";

/** `today` — the company's day (YYYY-MM-DD) when the caller knows it better than this device (the client's page: the server's) */
export function changeOrderJobTotal(db: DB, co: ChangeOrder, t: Tr, reader: JobTotalReader = "client", today?: string): JobTotalView | null {
  const tot = changeOrderTotal(db, co);
  if (!tot) return null;
  const partLabel = (p: ContractPart) =>
    p.kind === "base"
      ? p.estimateNumber ? t("inv.parts.estimate", { n: p.estimateNumber }) : t("inv.parts.estimateNoNumber")
      : [p.seq !== undefined ? t("chg.row", { n: p.seq }) : t("doc.co.extraWork"), p.number].filter(Boolean).join(" · ");
  const partName = (p: Extract<ContractPart, { kind: "co" }>) => (p.seq !== undefined ? t("chg.row", { n: p.seq }) : t("doc.co.extraWork"));
  const thisName = co.seq !== undefined ? t("doc.co.thisOne", { n: co.seq }) : t("doc.co.thisOneNoNumber");
  const pending = co.status !== "approved";
  const totalLabel = pending ? t(reader === "office" ? "chg.tot.newTotalIf" : "doc.co.newTotalIf") : t("doc.co.newTotal");
  const rows: JobTotalRow[] = [
    ...tot.before.map((p): JobTotalRow =>
      p.kind === "base"
        ? { key: "base", kind: "base", label: partLabel(p), name: partLabel(p), cents: p.cents }
        : { key: p.id, kind: "co", label: partLabel(p), name: partName(p), ...(p.number ? { number: p.number } : {}), cents: p.cents, id: p.id },
    ),
    // «this one» — no number under it on the card: the header says it (crm review)
    { key: co.id, kind: "this", label: [thisName, co.number].filter(Boolean).join(" · "), name: thisName, cents: tot.cents, id: co.id },
    // waiting: the new total is not in force yet — the line says so itself (crm / design review)
    { key: "total", kind: "total", label: totalLabel, name: totalLabel, cents: tot.total },
  ];
  // an older change order's total is as of its approval: today's payments would not match it. Paid — money only: a credit
  // memo applied to an invoice is not money paid (#3867), and the new total is already lower by it (never take it twice)
  let pay: JobTotalView["pay"];
  if (tot.latest) {
    const moneyInvoices = contractInvoices(db, co.jobId).map((i) => ({ ...i, paidCents: Math.max(0, sumCents([i.paidCents, -(i.creditedCents ?? 0)])) }));
    const st = contractStatement(tot.total, moneyInvoices);
    pay = { paidCents: st.paid, leftCents: st.remaining, creditDueCents: Math.max(0, sumCents([st.paid, -tot.total])) };
  }
  return { rows, pending, ...(pay ? { pay } : {}), way: changeOrderPayWay(db, co, today) };
}

/** «How the difference is paid: …» — the phrase with a mark where the document's number goes (the PDF keeps the number
 *  unbroken, the card writes it as is); a minus taken off the final reads «taken off», never «paid with» */
export function payWayText(way: PayWay, t: Tr, num: string, reader: JobTotalReader = "client"): string {
  const key = way.kind === "final" && way.minus ? "minusFinal" : way.kind;
  // the office's own words only where the client's phrase speaks to «you»
  const pre = reader === "office" && (key === "credit" || key === "finalCredit") ? "chg.tot.how" : "doc.co.how";
  const how = way.number ? t(`${pre}.${key}N` as DictKey, { n: num }) : t(`${pre}.${key}` as DictKey);
  return t(way.pending ? (reader === "office" ? "chg.tot.howIf" : "doc.co.howIf") : "doc.co.how", { how });
}
