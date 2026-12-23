/**
 * #4918 (CA B&P §7159: a change order states the change in price and its effect on the payment schedule): «What the job total
 * is made of» around ONE change order — the estimate, the approved change orders before it, this one, the new job total; what
 * is paid and what is left to pay of it; how the difference is paid. One model for the change order's PDF (the client's
 * language) and its card (the app's language): the caller gives its own `t`, the money is the same to the cent (rule 8).
 * The word «договор» is not written (spec 82 §0а). Declined — none. Pure: test/changeOrderJobTotal.test.ts.
 */
import { sumCents } from "@octo/estimating-engine";
import type { ChangeOrder, DB, ID } from "@/data/types";
import type { DictKey } from "@/i18n";
import { contractInvoices, creditWord, jobCreditCents, jobMoney, missingCredit } from "@/features/contractKind";
import { creditLeft } from "@/features/payments/creditNote";
import { changeOrderTotal, type ContractPart } from "./contractParts";
import { approvalNow, changeOrderPayWay, type PayWay } from "./payWay";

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

/** what became of the credit that is no longer owed: money back, on other invoices, both (or not known which) */
export type CreditGone = "refunded" | "applied" | "any";

export type JobTotalView = {
  rows: JobTotalRow[];
  /** waiting / a draft: the new total is not in force yet («…, if approved») */
  pending: boolean;
  /** the payments beside it — only when this total is the job's sum today (nothing approved after it); a waiting one — what they are
   *  once it is approved (#5093). `rows`' total − paid − credit = left (`jobMoney`: the credit < 0 left the job, > 0 came from another).
   *  `creditDueCents` — what THIS change order's credit note still owes the client; `earlierCredit` — the job has credit notes of
   *  earlier change orders too: the words name whose credit it is; `next` — the office chose
   *  «в следующий счёт» for it already; `goneCents` — of the credit issued, what is not owed any more, so the lines add up: gone + this one's + the earlier ones' = issued;
   *  `earlierNext` — for all of the earlier ones; `earlierDueCents` (#5139) — what is left for the client of the earlier change orders' notes */
  pay?: { paidCents: number; creditCents: number; leftCents: number; creditDueCents: number; earlierCredit: boolean; earlierDueCents: number; earlierNext: boolean; next: boolean; goneCents: number; gone: CreditGone };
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
  // an older change order's total is as of its approval: today's payments would not match it
  const pay = tot.latest ? payAround(db, co, tot.total, today) : undefined;
  return { rows, pending, ...(pay ? { pay } : {}), way: changeOrderPayWay(db, co, today) };
}

/** #5093: the payments beside the new total — the job's one rule; waiting — as its approval leaves them (one that cannot be approved, or
 *  whose job is closed, promises nothing) */
function payAround(db: DB, co: ChangeOrder, totalCents: number, today?: string): JobTotalView["pay"] {
  const own = (db.creditNotes ?? []).find((n) => n.changeOrderId === co.id);
  const earlier = jobCreditCents(db, co.jobId) - (own?.amountCents ?? 0);
  const job = { id: co.jobId, amountCents: totalCents };
  const others = (db.creditNotes ?? []).filter((n) => n.jobId === co.jobId && n.changeOrderId !== co.id && creditLeft(n) > 0);
  const othersLeft = sumCents(others.map(creditLeft));
  // as the job's own word (owedByJob): «в следующий счёт» only when it is chosen for all of it, nothing still on its way
  const othersNext = (coming: number) => coming === 0 && others.length > 0 && others.every((n) => n.autoCredit);
  const notes = (db.creditNotes ?? []).filter((n) => n.jobId === co.jobId);
  const refunded = sumCents(notes.map((n) => n.refundedCents));
  const used = sumCents([refunded, ...notes.map((n) => n.appliedCents)]);
  // another job's credit that paid here is netted in `credit`: then neither the sum nor the word would be true — nothing is said
  const here = new Set(contractInvoices(db, co.jobId).map((i) => i.id));
  const foreign = (db.creditApplications ?? []).some((a) => here.has(a.invoiceId) && !notes.some((n) => n.id === a.creditNoteId));
  const goneOf = (credit: number, due: number, earlierDue: number): { goneCents: number; gone: CreditGone } => {
    const goneCents = used > 0 && !foreign ? Math.max(0, sumCents([-credit, -due, -earlierDue])) : 0;
    return { goneCents, gone: goneCents === 0 ? "any" : refunded === 0 ? "applied" : goneCents === refunded ? "refunded" : "any" };
  };
  if (co.status === "approved") {
    const missing = missingCredit(db, job);
    const m = jobMoney(db, job, missing);
    // no note yet: a minus approved offline — its part of what the server will send
    const mine = missing.of[co.id] ?? { noteCents: 0, appliedCents: 0, earlierCents: missing.noteCents };
    // the notes on their way of the other change orders (approved offline) — the same figure after the sync
    const comingLeft = sumCents([missing.noteCents, -missing.appliedCents, ...(own ? [] : [-mine.noteCents, mine.appliedCents])]);
    const due = own ? creditLeft(own) : sumCents([mine.noteCents, -mine.appliedCents]);
    return { paidCents: m.paid, creditCents: m.credit, leftCents: m.remaining, creditDueCents: due, earlierCredit: earlier + mine.earlierCents > 0, earlierDueCents: sumCents([othersLeft, comingLeft]), earlierNext: othersNext(comingLeft), next: !!own?.autoCredit, ...goneOf(m.credit, due, sumCents([othersLeft, comingLeft])) };
  }
  const a = approvalNow(db, co, today);
  if (!a?.r.ok) return undefined;
  const appliedCents = sumCents(a.r.autoApplied.map((x) => x.cents));
  const m = jobMoney(db, job, { noteCents: sumCents([a.before.noteCents, a.r.creditCents]), appliedCents: sumCents([a.before.appliedCents, appliedCents]) });
  const due = sumCents([a.r.creditCents, -appliedCents]);
  return { ...goneOf(m.credit, due, sumCents([othersLeft, a.before.noteCents, -a.before.appliedCents])), paidCents: m.paid, creditCents: m.credit, leftCents: m.remaining, creditDueCents: due, earlierCredit: earlier + a.before.noteCents > 0, earlierDueCents: sumCents([othersLeft, a.before.noteCents, -a.before.appliedCents]), earlierNext: othersNext(sumCents([a.before.noteCents, -a.before.appliedCents])), next: false };
}

/** #5139: something of the earlier notes still waits for the company's choice */
export const earlierWaits = (v: JobTotalView): boolean => !!v.pay && v.pay.earlierDueCents > 0 && !v.pay.earlierNext;
/** what is left of the earlier change orders' notes, in the reader's words */
export const earlierDueKey = (pay: { earlierNext: boolean }, reader: JobTotalReader): DictKey => `c5093.${pay.earlierNext ? "earlierNext" : "earlier"}.${reader}`;

/** the word of what became of the rest of the credit */
export const creditGoneKey = (pay: { gone: CreditGone }): DictKey => `c5093.gone.${pay.gone}`;

/** both what is left to pay and what the client is owed: one line says what becomes of the credit, or the two read as a contradiction */
export const creditThen = (v: JobTotalView): boolean => !!v.pay && v.pay.leftCents > 0 && ((!v.pay.next && v.pay.creditDueCents > 0) || earlierWaits(v));

/**
 * The credit's lines on a change order: what is issued or applied already, and — while it waits — what its approval would add («Переплата,
 * если согласуете»): the client never signs under a sum he has got already. Together they are `pay.creditCents`.
 */
export function creditRows(v: JobTotalView, reader: JobTotalReader): { word: DictKey; cents: number }[] {
  if (!v.pay) return [];
  const asked = v.pending ? v.pay.creditDueCents : 0;
  const now = sumCents([v.pay.creditCents, asked]);
  return [
    ...(now !== 0 ? [{ word: creditWord(now, reader), cents: now }] : []),
    ...(asked > 0 ? [{ word: creditWord(-asked, reader, true), cents: -asked }] : []),
  ];
}

/** the payments are said once something is paid or credited: else «what is left» is the new total twice (design / crm review) */
export const showsPay = (v: JobTotalView): v is JobTotalView & { pay: NonNullable<JobTotalView["pay"]> } => !!v.pay && (v.pay.paidCents > 0 || v.pay.creditCents !== 0);

/** «Причитается …»: with credit notes of earlier change orders in the job — «за эти доп. работы», or the sum reads as all the client is owed */
export function creditDueKey(v: { pending: boolean; pay: { earlierCredit: boolean; next?: boolean } }, reader: JobTotalReader): DictKey {
  if (v.pay.next) return reader === "office" ? "c5093.next" : "cn.doc.next";
  if (v.pay.earlierCredit) return `c5093.due.${reader}${v.pending ? "If" : ""}` as DictKey;
  return `${reader === "office" ? "chg.tot" : "chg.p"}.creditDue${v.pending ? "If" : ""}` as DictKey;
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
