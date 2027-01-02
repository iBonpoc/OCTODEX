import { seesJobMoney } from "@/features/changeOrder/changeOrderSheetRule";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { contractParts, hasChangeOrderParts } from "@/features/changeOrder/contractParts";
import { router } from "expo-router";
import { motion, space } from "@octo/design-tokens";
import { progressShare, sumCents } from "@octo/estimating-engine";
import { isOverdue, useStore } from "@/data/store";
import { daysOverdue } from "@/data/selectors";
import type { Invoice } from "@/data/types";
import { canBill } from "@/features/billRights";
import { backRows, contractInvoices, creditText, creditWord, moneyBack } from "@/features/contractKind";
import { jobFigures, jobStatement, owedByJob, wholeFigures } from "@/features/client/nextStep";
import { useI18n, type DictKey } from "@/i18n";
import { MoneyField, PctField, usePercentWords } from "./fields";
import { useRequiredForm } from "@/ui/requiredForm";
import { Button, Segmented, TextField } from "@/ui/controls";
import { ButtonPair } from "@/ui/pairs";
import { T } from "@/ui/primitives";
import { Sheet, useToast } from "@/ui/overlays";
import { Card, Divider, ListRow, RowView, SectionTitle } from "@/ui/surfaces";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { SumRow } from "@/ui/sumRow";
import { ActionRow } from "@/ui/multiValueField";
import { VoidInvoiceCards } from "@/features/invoice/VoidInvoice";
import { invoiceState, paidPartWords } from "@/features/invoiceStatus";
import { invoiceTitle } from "@/features/invoiceTitle";
import { NextInvoiceCredit } from "@/features/payments/NextInvoiceCredit";
import { nextCreditOf } from "@/features/payments/creditNote";
import { paymentWayName } from "@/features/payments/payWays";
import { invoiceRow, type RowWords } from "@/features/recordRows";
import { SHEET_REQUIRED } from "@/features/requiredFields";
import { SheetFooter } from "@/ui/sheetFooter";

/**
 * One word of an invoice's status everywhere it is shown — its card, the list, the job's statement, the client's and the
 * property's sections (#1495, #1728): an overdue one says «Просрочен N дн», not a bare «Просрочено». Label: t(chip.l, chip.p).
 */
export function invoiceChip(i: Invoice): { s: "ok" | "info" | "warn" | "bad"; l: DictKey; p?: { d: number } } {
  // the one rule of «paid» (#5146: of an invoice whose sums did not come, the server's word)
  const state = invoiceState(i);
  if (state === "paid") return { s: "ok", l: "money.paid" };
  if (isOverdue(i.dueDate)) return { s: "bad", l: "card.sign.overdueDays", p: { d: daysOverdue(i.dueDate) } };
  if (state === "partial") return { s: "warn", l: "inv.partial" };
  return { s: "info", l: "money.awaiting" };
}

/**
 * Contract statement for a job (docs/13 §5): contract / invoiced / paid / left to bill,
 * the job's invoices, "Bill the balance" and "Progress invoice".
 */
export function ContractStatement({
  jobId,
  hideContract,
  quiet,
  split,
}: {
  jobId: string;
  /** the screen shows the contract sum already (its head, LAYOUT-RULES П7) */
  hideContract?: boolean;
  /** the screen has its own one main button (LAYOUT-RULES П2): «Выставить остаток» here is secondary */
  quiet?: boolean;
  /** #5105, the job card's «Деньги»: the invoices first as the detailed rows of every list, under the screen's own title, their sums
   *  to the cent; «Остаток» is not said a third time (the sum's card over the tabs, the button that bills it) — but where no button
   *  says it to the cent, its row stays */
  split?: boolean;
}) {
  const store = useStore();
  const { db } = store;
  const { t, tn, money, day, time } = useI18n();
  const toast = useToast();
  const [sheet, setSheet] = useState(false);
  const [mode, setMode] = useState<"pct" | "fixed">("pct");
  const [bps, setBps] = useState(5000);
  const [cents, setCents] = useState(0);
  // #869: the amount field says its text is not a sum or a percent — nothing is billed on the value that stood before
  const [badAmount, setBadAmount] = useState(false);
  // #5065 (DS §11 п.3): «Выставить» is on — a wrong amount: the press leads to the field
  const form = useRequiredForm(SHEET_REQUIRED.progress);
  const [badOver, setBadOver] = useState(false);
  const percentWords = usePercentWords();
  const onBadAmount = useRef((bad: boolean, over: boolean) => {
    setBadAmount(bad);
    setBadOver(over);
  }).current;
  // one press — one invoice: the sheet still takes a second tap while it goes out (Android)
  const taken = useRef(false);
  const [title, setTitle] = useState("");
  /** #5671: the sum as the sheet opened — over any other (or a typed name) closing asks first */
  const [opened, setOpened] = useState({ mode: "pct" as "pct" | "fixed", bps: 5000, cents: 0 });
  const [balanceSent, setBalanceSent] = useState(false);
  // #5208: billing the rest takes its row away and the list moves up under the finger — the second tap of a double one is not a press
  const billedAt = useRef(0);
  const job = db.jobs.find((j) => j.id === jobId);
  // the one-press guard of «Выставить остаток» lets go once the job's invoices changed — billed, or taken back by «Вернуть»
  const billed = db.invoices.filter((i) => i.jobId === jobId).length;
  useEffect(() => {
    setBalanceSent(false);
    // #5208: the pause counts from the moment the list has moved, not from the press (a slow phone redraws later)
    if (billedAt.current) billedAt.current = Date.now();
  }, [billed]);
  // #4986 PR-3: another person's deal of a salesman — its contract, invoices and parts are not his (no sums, nothing to bill); #5093: nor the tech's
  if (!job || !seesJobMoney(db, store.role, jobId)) return null;
  const invoices = db.invoices.filter((i) => i.jobId === jobId).sort((a, b) => (a.sentAt ?? a.dueDate).localeCompare(b.sentAt ?? b.dueDate));
  // #2486: the figures by the ONE rule (features/contractKind.ts, #2061) — only the contract's own invoices are «выставлено» /
  // «оплачено» and lower the rest; a standalone or recurring one stays in the list below as extra work. The rest and its
  // kind are the job screen's «Счёт на остаток» (contractToInvoiceCents / restInvoiceKind): one final per job, an older
  // final with no kind counts as one
  const st = jobStatement(job, invoices, db.creditNotes, db);
  const owed = owedByJob(db, job);
  // #5161: what became of the credit — «вернули», «зачли в другой счёт»; not known — the neutral line
  const back = moneyBack(db, job);
  const parts = contractParts(db, jobId);
  const showParts = hasChangeOrderParts(parts);
  const hasFinal = st.restKind === "progress";
  // #5065: a typed sum or share above what is left to bill is an error at the field, not a quiet cut to the rest (it billed what nobody typed)
  const share = progressShare(job.amountCents, st.toInvoice, bps, contractInvoices({ invoices }, jobId).length);
  const aboveRest = !badAmount && (mode === "pct" ? share.above : cents > st.toInvoice);
  const progress = badAmount || aboveRest ? 0 : mode === "pct" ? share.cents : cents;
  const aboveText = t("inv.progressAbove", { max: money(st.toInvoice) });
  const problems = progress > 0 ? [] : [{ id: "progress", text: aboveRest ? aboveText : mode === "pct" ? percentWords(badOver, 10000) : t("num.bad.money") }];
  const q = (msg: string) => (store.online ? msg : t("offline.queued"));
  // #865: an invoice the store refused (above the contract) says so, with no «Отменить»; a second tap on «Выставить
  // остаток» before the screen redraws is not a second invoice and does not replace the first one's «Отменить» (rule 5)
  const issue = (kind: "progress" | "final", amount: number, name: string) => {
    // #5161: a refund comes off it — the toast says what is due, not only that it went
    const credit = nextCreditOf(db, jobId, amount);
    const undo = store.issueInvoice(jobId, kind, amount, name);
    if (undo) toast.show(q(credit > 0 ? t("c5161.next.issued", { due: money(sumCents([amount, -credit])) }) : t("inv.issued")), undo);
    else toast.show(t("inv.overContract.screen"), undefined, { tone: "bad" });
    return !!undo;
  };

  // #5065: the share the sheet opens with no longer fits (less than half is left) — it opens on «Сумма» with the rest to the cent,
  // not with a red error at a number nobody typed
  const openOnRest = () => {
    if (mode !== "pct" || !share.above) return;
    setMode("fixed");
    setCents(st.toInvoice);
  };

  const progressButton = { label: t("inv.progress"), testID: "statement-progress", icon: "plus" as const, variant: "secondary" as const, onPress: () => { taken.current = false; form.clearAll(); openOnRest(); setOpened(mode === "pct" && share.above ? { mode: "fixed", bps, cents: st.toInvoice } : { mode, bps, cents }); setSheet(true); } };

  const row = (label: string, v: number | string, strong?: boolean, testID?: string, signed?: boolean) => (
    <SumRow testID={testID} label={label} strong={strong} value={typeof v === "string" ? v : signed ? (v < 0 ? `−${money(-v)}` : `+${money(v)}`) : money(v)} />
  );

  // the button «Выставить остаток $…» says the rest itself
  const buttonSays = !!split && canBill(store.role) && !hasFinal && st.toInvoice > 0 && st.toInvoice === st.remaining;
  // #5208: the sum's card says what is left in whole dollars — where that is not the exact sum, the row says it to the cent
  const head = jobFigures(job, { ...db, invoices });
  const shown = head ? wholeFigures(head, back) : null;
  const headRest = shown ? (shown.exact || shown.remaining < 100 ? shown.remaining : Math.round(shown.remaining / 100) * 100) : st.remaining;
  // #5208: not while the list is still moving under the finger
  const openInvoice = (id: string) => {
    if (Date.now() - billedAt.current >= motion.toastArmMs) router.push(`/invoice/${id}`);
  };
  const words = { t: t as RowWords["t"], tn: tn as RowWords["tn"], day: (iso: string) => day(iso), time };
  const detailed =
    split && invoices.length ? (
      <ListGroup separate testID="statement-invoices">
        {invoices.map((i) => {
          const chip = invoiceChip(i);
          const what = [invoiceTitle(i, t), ...paidPartWords(i, t as RowWords["t"], money)].join(" · ");
          const sum = money(i.totalCents).replace(/\.00$/, "");
          const row = invoiceRow(i, what, sum, { status: chip.s, label: t(chip.l, chip.p) }, words);
          // #5105: «INV-0105 · $342», and how it was paid beside the date («Оплачен 15 дек. · карта»)
          const way = i.paidCents >= i.totalCents ? db.payments.filter((x) => x.invoiceId === i.id).sort((a, b) => b.at.localeCompare(a.at))[0] : undefined;
          const lines = way ? row.lines?.map((l, n) => (n === 0 ? { ...l, text: `${l.text} · ${way.method === "card" || way.method === "cash" || way.method === "check" ? paymentWayName(way, t).toLocaleLowerCase() : paymentWayName(way, t)}` } : l)) : row.lines;
          return <GroupRow key={i.id} testID={`statement-invoice-${i.id}`} {...row} lines={lines} title={[i.number, sum].filter(Boolean).join(" · ")} value={undefined} onPress={() => openInvoice(i.id)} />;
        })}
      </ListGroup>
    ) : null;

  const billable = st.toInvoice > 0 && canBill(store.role);
  return (
    <View style={{ gap: space[2] }}>
      {split ? (
        // #5105: «Счета» with «＋ Счёт на этап» at the right; the sums, the button that bills the rest, then the invoices
        <SectionTitle title={t("client.invoices")} right={billable ? <Button testID={progressButton.testID} label={progressButton.label} icon="plus" size="sm" variant="ghost" tone="acc" onPress={progressButton.onPress} /> : undefined} />
      ) : (
        <SectionTitle title={t("inv.statement")} />
      )}
      {/* #5105: no contract money at all (a standalone invoice only) — no card of zeros over its row */}
      {split && st.contract === 0 && st.invoiced === 0 && st.credit === 0 && owed.cents === 0 ? null : (
      <Card>
        {/* #3852 (spec 82 §14.4): the job's sum in its parts — the estimate and each approved change order — above the figures */}
        {/* hidden with the sum (the job screen: its head says the sum, its «Сметы» lists the change orders — not twice) */}
        {showParts && !hideContract
          ? parts.map((p) => (
              <View key={p.kind === "base" ? "base" : p.id}>
                {p.kind === "base"
                  ? row(p.estimateNumber ? t("inv.parts.estimate", { n: p.estimateNumber }) : t("inv.parts.estimateNoNumber"), p.cents, false, "statement-part-base")
                  : row(`${t("inv.parts.co", { n: p.seq ?? "" })}${p.number ? ` · ${p.number}` : ""}`, p.cents, false, `statement-part-co-${p.id}`, true)}
              </View>
            ))
          : null}
        {/* #5093: with a credit the rows must add up here, so the sum stands first even where the head says it */}
        {hideContract ? (st.credit !== 0 || (back && backRows(back, "office").length > 0) || owed.cents > 0 ? row(t("inv.contract"), st.contract, false, "statement-sum") : null) : row(showParts ? t("inv.parts.total") : t("inv.contract"), st.contract)}
        {split ? (
          <View testID="statement-paid">{row(t("c5105.invPaid"), `${money(st.invoiced)} · ${money(st.paid)}`, false, "statement-invoiced")}</View>
        ) : (
          <>
            {row(t("inv.invoiced"), st.invoiced, false, "statement-invoiced")}
            {row(t("inv.paid"), st.paid, false, "statement-paid")}
          </>
        )}
        {/* #5093: «Оплачено» is money only; the credit is its own line, so the sum − paid − credit = left */}
        {back ? backRows(back, "office").map((x) => <View key={x.word}>{row(t(x.word), x.cents, false, "statement-credit")}</View>) : st.credit === 0 ? null : row(t(creditWord(st.credit, "office")), creditText(st.credit, money), false, "statement-credit")}
        {split ? (st.toInvoice > 0 ? row(t("c5105.notBilled"), st.toInvoice, false, "statement-to-invoice") : null) : null}
        {split || buttonSays ? null : <Divider />}
        {/* #5105: the job card's sum says what is left in whole dollars — the row stands only for cents it cannot say */}
        {buttonSays || (split && headRest === st.remaining) ? null : row(t("inv.remaining"), st.remaining, true, "statement-remaining")}
        {/* what the client is owed by the credit notes: beside what is left, never out of it */}
        {owed.cents > 0 ? row(t(owed.word), owed.cents, false, "statement-owed") : null}
        {/* #5105: said once — not under the button that says it, nor under «Остаток» of the same sum */}
        {st.toInvoice > 0 && !split ? (
          <T v="caption" tone="mut">
            {t("inv.toInvoice", { amount: money(st.toInvoice) })}
          </T>
        ) : null}
      </Card>
      )}
      {invoices.length && !split ? (
        // #3022: the contract's invoices — each its own frame; #5105 (est2): «Депозит · $342.00 / INV-0105 · срок … / ✓ Оплачено ›»
        <ListGroup separate testID="statement-invoices">
          {invoices.map((i) => {
            const chip = invoiceChip(i);
            const due = t("money.due", { date: day(i.dueDate) });
            return (
              <GroupRow
                key={i.id}
                testID={`statement-invoice-${i.id}`}
                lead={{ icon: "invoice" }}
                title={`${invoiceTitle(i, t)} · ${money(i.totalCents)}`}
                subtitle={[i.number || undefined, i.number ? due.charAt(0).toLocaleLowerCase() + due.slice(1) : due, ...paidPartWords(i, t as RowWords["t"], money)].filter(Boolean).join(" · ")}
                extraStatus={{ status: chip.s, label: t(chip.l, chip.p) }}
                chevron
                // #5208: the second tap of a double «Выставить остаток» lands on the invoice that has just appeared under the finger
                onPress={() => openInvoice(i.id)}
              />
            );
          })}
        </ListGroup>
      ) : null}
      <VoidInvoiceCards list={(db.voidInvoices ?? []).filter((i) => i.jobId === jobId)} testPrefix="statement" />
      {/* #5161: what comes off the rest by itself once it is billed — over the button that bills it */}
      {billable ? <NextInvoiceCredit jobId={jobId} amountCents={st.toInvoice} /> : null}
      {split && billable && !hasFinal ? (
        <ListGroup>
          <ActionRow
            testID="statement-bill-balance"
            label={t("inv.billBalance", { amount: money(st.toInvoice) })}
            icon="invoice"
            tone="acc"
            inGroup
            onPress={() => {
              if (balanceSent) return;
              setBalanceSent(true);
              billedAt.current = Date.now();
              if (!issue("final", st.toInvoice, "Final balance")) setBalanceSent(false);
            }}
          />
        </ListGroup>
      ) : null}
      {split ? detailed : null}
      {!split && st.toInvoice > 0 && canBill(store.role) ? (
        // two buttons in a row when they fit (DS §7.4, #2350): «Промежуточный» on the left, «Выставить остаток» on the right
        <ButtonPair
          main={
            !hasFinal
              ? {
                  label: t("inv.billBalance", { amount: money(st.toInvoice) }),
                  testID: "statement-bill-balance",
                  icon: "invoice",
                  variant: quiet ? "secondary" : undefined,
                  disabled: balanceSent,
                  onPress: () => {
                    if (balanceSent) return;
                    setBalanceSent(true);
                    billedAt.current = Date.now();
                    if (!issue("final", st.toInvoice, "Final balance")) setBalanceSent(false);
                  },
                }
              : progressButton
          }
          second={!hasFinal ? progressButton : null}
        />
      ) : null}
      <Sheet visible={sheet} onClose={() => { setSheet(false); setTitle(""); setMode(opened.mode); setBps(opened.bps); setCents(opened.cents); }} dirty={title.trim() !== "" || mode !== opened.mode || bps !== opened.bps || cents !== opened.cents} title={t("inv.progress")} help={{ body: t("c5280.sheet.progress") }}>
        <View style={{ gap: space[3] }}>
          <Segmented
            full
            value={mode}
            onChange={(m) => {
              setMode(m);
              form.clearAll();
            }}
            testID="statement-progress-mode"
            items={[
              { key: "pct", label: t("ue.depositPct") },
              { key: "fixed", label: t("ue.depositUsd") },
            ]}
          />
          <View testID="statement-progress-amount">{mode === "pct" ? <PctField bps={bps} maxBps={10000} onChange={setBps} onBad={onBadAmount} place={form.field("progress")} error={aboveRest ? aboveText : undefined} label={t("ue.depositPct")} float testID="statement-progress-pct" /> : <MoneyField cents={cents} onChange={setCents} onBad={onBadAmount} place={form.field("progress")} error={aboveRest ? aboveText : undefined} label={t("ue.depositUsd")} float testID="statement-progress-usd" />}</View>
          <TextField type="title" value={title} onChangeText={setTitle} label={t("inv.progressTitle")} placeholder={t("inv.progressTitleEx")} />
          <RowView style={{ justifyContent: "space-between" }}>
            <T v="body" tone="mut">
              {t("inv.amount")}
            </T>
            <View testID="statement-progress-sum">
              <T v="title" tabular>
                {progress > 0 ? money(progress) : "—"}
              </T>
            </View>
          </RowView>
          <NextInvoiceCredit jobId={jobId} amountCents={progress} inForm testID="next-credit-stage" />
          <SheetFooter>
            <Button
              label={t("inv.issue")}
              testID="statement-progress-issue"
             
              full
              onPress={() =>
                form.submit(problems, () => {
                  if (taken.current) return;
                  taken.current = true;
                  issue("progress", progress, title.trim() ? `Progress: ${title.trim()}` : "Progress payment");
                  setSheet(false);
                  setTitle("");
                })
              }
            />
          </SheetFooter>
        </View>
      </Sheet>
    </View>
  );
}
