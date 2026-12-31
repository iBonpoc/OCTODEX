/**
 * «Вернуть или зачесть» — the office's choice of a credit note (spec 82 §15.7, #3867, decision #3855). One sheet, two steps,
 * built of the shared parts only (rule 29): `ChoiceList` «Что сделать» — Зачесть / Вернуть (a value chosen in a sheet, DS §9в;
 * who may: «Зачесть» — owner/admin/office, «Вернуть» — owner/admin, as every refund: the office is told who may), `ChoiceList` of
 * where it goes (the client's open invoices and «в следующий счёт»;
 * the job's payments — card •••• 4242 · cash · check · Zelle), `MoneyField` (in parts); then the confirmation — money that
 * left or a credit cannot be taken back from the phone (rule 5: a confirmation, no «Вернуть» toast). The main way is «Зачесть»
 * when the client has an open invoice, else «Вернуть»; «вернём деньгами» (#5161) — the refund alone («Вернуть деньги»). Offline — the actions are inactive with words why (rule 6; the doors
 * are the server's only). The server decides; the sheet shows our words for its answer (cn.err.*).
 */
import { paymentWayName } from "@/features/payments/payWays";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import type { CreditNote, DB, ID, PaymentMethod } from "@/data/types";
import type { IconKey } from "@/ui/primitives";
import { useI18n, type DictKey } from "@/i18n";
import { Labeled, MoneyField } from "@/features/fields";
import type { CreditsDb } from "@/features/contractKind";
import { CREDIT_FINAL, creditApplyBlocked, creditApplyTargets, creditLeft, creditRefundBlocked, creditRefundSources, type CreditNoteError } from "./creditNote";
import { newRefundKey, viaStripe } from "./refund";
import { ChoiceList } from "@/ui/choiceList";
import { Button, StatusChip } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { Sheet } from "@/ui/overlays";
import { useRequiredForm } from "@/ui/requiredForm";
import { SHEET_REQUIRED } from "@/features/requiredFields";
import { SheetFooter } from "@/ui/sheetFooter";


export type CreditChoice =
  | { kind: "refund"; paymentId: ID; amountCents: number; key: string; stripe: boolean }
  | { kind: "apply"; invoiceId: ID; amountCents: number }
  | { kind: "auto" };
export type CreditAnswer = { ok: true } | { ok: false; error: CreditNoteError };

const NEXT = "next";
/** each way of paying its own picture in one list (rule 32) */
/** #4858: a way without its own picture yet (Venmo / Cash App / PayPal / Other) — the «dollar» below (PR3 gives them theirs) */
const METHOD_ICON: Partial<Record<PaymentMethod, IconKey>> = { card: "payment", cash: "money", check: "doc", zelle: "send", ach: "sync" };

export function CreditNoteSheet({
  visible,
  onClose,
  note,
  db,
  online,
  canRefund,
  canCredit,
  send,
  onDone,
  only,
}: {
  visible: boolean;
  onClose: () => void;
  note: CreditNote;
  db: Pick<DB, "payments" | "invoices" | "jobs"> & CreditsDb & Pick<Partial<DB>, "pendingPayments" | "cancelledJobs">;
  online: boolean;
  canRefund: boolean;
  canCredit: boolean;
  send: (c: CreditChoice) => Promise<CreditAnswer>;
  onDone: (c: CreditChoice) => void;
  /** #5161: the credit alone («⋯» of a note that is to be refunded) */
  only?: "apply";
}) {
  const { t, money, day } = useI18n();
  const left = creditLeft(note);
  const targets = canCredit ? creditApplyTargets(db, note) : [];
  const sources = canRefund ? creditRefundSources(db, note) : [];
  // #5161: «вернём деньгами» — the refund alone (the credit is then the card's «⋯»)
  const toRefund = !only && !!note.payBack && canRefund && sources.length > 0;
  const ways = [...(canCredit && !toRefund ? (["apply"] as const) : []), ...(canRefund && sources.length && !only ? (["refund"] as const) : [])];
  // the main way: «Зачесть» when the client has an open invoice (or no refund is possible), else «Вернуть» (§15.7)
  const first = (): "apply" | "refund" => (!only && ways.includes("refund") && (toRefund || !targets.length) ? "refund" : "apply");
  const [way, setWay] = useState<"apply" | "refund">(first);
  const [target, setTarget] = useState<string>(targets[0]?.invoice.id ?? NEXT);
  const [source, setSource] = useState<string | undefined>(sources[0]?.payment.id);
  const [amount, setAmount] = useState(0);
  const [badAmount, setBadAmount] = useState(false);
  // #5065 (DS §11 п.3): the button is on — a wrong sum: the press leads to the field
  const form = useRequiredForm(SHEET_REQUIRED.creditNote);
  const [step, setStep] = useState<"form" | "confirm">("form");
  const [key, setKey] = useState(newRefundKey);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [err, setErr] = useState<CreditNoteError | null>(null);

  const maxOf = (w: "apply" | "refund", tg: string, src?: string) =>
    w === "apply" ? (targets.find((x) => x.invoice.id === tg)?.maxCents ?? 0) : (sources.find((x) => x.payment.id === src)?.maxCents ?? 0);
  // only when the sheet OPENS (a refresh while it is open must not reset the choice or the key — as RefundSheet)
  const wasVisible = useRef(false);
  useEffect(() => {
    const opened = visible && !wasVisible.current;
    wasVisible.current = visible;
    if (opened) {
      const w = first();
      const tg = targets[0]?.invoice.id ?? NEXT;
      const src = sources[0]?.payment.id;
      setWay(w);
      setTarget(tg);
      setSource(src);
      setAmount(maxOf(w, tg, src));
      setBadAmount(false);
      setStep("form");
      setKey(newRefundKey());
      setErr(null);
      form.clearAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const next = way === "apply" && target === NEXT;
  const max = next ? left : maxOf(way, target, source);
  // #5406: why it is less than what is left of the note — the job's money (the server refuses more)
  const byJobMoney = !next && !!(way === "apply" ? targets.find((x) => x.invoice.id === target) : sources.find((x) => x.payment.id === source))?.byJobMoney;
  const blocked = way === "apply" && canCredit ? creditApplyBlocked(db, note) : null;
  const freeText = byJobMoney
    ? t("c5406.free", { amount: money(max) })
    : blocked
      ? t(blocked === "onWay" ? "c5406.onWay" : "c5406.none")
      : canRefund && !only && creditRefundBlocked(db, note)
        ? t("c5406.noRefund")
        : null;
  const valid = next ? !note.autoCredit && left > 0 : amount > 0 && amount <= max && !badAmount;
  const payment = sources.find((x) => x.payment.id === source)?.payment;
  const invoice = targets.find((x) => x.invoice.id === target)?.invoice;
  const choice = (): CreditChoice =>
    next
      ? { kind: "auto" }
      : way === "apply"
        ? { kind: "apply", invoiceId: target, amountCents: amount }
        : { kind: "refund", paymentId: source!, amountCents: amount, key, stripe: !!payment && viaStripe(payment) };
  const mainLabel = next
    ? t("cn.do.next")
    : way === "apply"
      ? (valid ? t("cn.do.apply", { amount: money(amount), number: invoice?.number ?? "" }) : t("cn.way.apply"))
      : (valid ? t("cn.do.refund", { amount: money(amount) }) : t("mny.refund.title"));
  const problems = valid ? [] : [{ id: "cn-amount", text: !badAmount && amount > max ? t("cn.above", { max: money(max) }) : t("num.bad.money") }];

  // #5161: a refund that does not go by Stripe moves no money — the office records what it has handed over
  const record = way === "refund" && !!payment && !viaStripe(payment);
  const doLabel = record ? t("c5161.record.do", { amount: money(amount) }) : mainLabel;

  const confirm = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setErr(null);
    const c = choice();
    const r = await send(c);
    sending.current = false;
    setBusy(false);
    if (r.ok) onDone(c);
    else {
      setErr(r.error);
      // a final «no»: nothing kept under this key — the next try is a new refund; anything else resumes the same one
      if (CREDIT_FINAL.includes(r.error)) setKey(newRefundKey());
    }
  };

  const payLabel = (id: string) => {
    const p = sources.find((x) => x.payment.id === id)!.payment;
    return [paymentWayName(p, t), p.reference && p.reference !== "stripe-simulated" ? p.reference : undefined, money(p.amountCents), day(p.at)].filter(Boolean).join(" · ");
  };

  return (
    <Sheet
      visible={visible}
      canClose={!busy}
      onClose={busy ? () => {} : onClose}
      // the sheet is named by its task (HIG); the credit note's number is the screen's
      title={t(toRefund ? "c5161.sheet.refund" : only ? "cn.way.apply" : "cn.choose")}
      help={{ body: t("c5280.sheet.creditNote") }}
      dirty={false}
    >
      {step === "form" ? (
        <View style={{ gap: space[3] }} testID="cn-form">
          {ways.length > 1 ? (
            <ChoiceList
              testID="cn-way"
              label={t("cn.wayLabel")}
              value={way}
              onChange={(w) => {
                setWay(w);
                setAmount(maxOf(w, target, source));
                form.clearAll();
                setErr(null);
              }}
              items={[
                { key: "apply" as const, title: t("cn.way.apply"), subtitle: t("cn.way.applySub"), icon: "invoice" as const },
                { key: "refund" as const, title: t("cn.way.refund"), subtitle: t("cn.way.refundSub", { amount: money(left) }), icon: "undo" as const },
              ]}
            />
          ) : null}
          {/* the office credits but never refunds: it is told who may (crm review п.3; §15.4) */}
          {!canRefund && !only ? (
            <View testID="cn-refund-who">
              <T v="caption" tone="mut">
                {t("cn.refundWho")}
              </T>
            </View>
          ) : null}
          {way === "apply" ? (
            <ChoiceList
              testID="cn-target"
              label={t("cn.targetLabel")}
              value={target}
              onChange={(k) => {
                setTarget(k);
                setAmount(maxOf("apply", k, source));
                form.clearAll();
              }}
              items={[
                ...targets.map((x) => ({
                  key: x.invoice.id,
                  title: [x.invoice.number, x.invoice.title].filter(Boolean).join(" · "),
                  subtitle: t("cn.owes", { amount: money(x.maxCents) }),
                  icon: "invoice" as const,
                })),
                // «Зачесть в следующий счёт»: the client's next sent invoice takes it by itself (credit_note_auto)
                ...(!note.autoCredit ? [{ key: NEXT, title: t("cn.next"), subtitle: t("cn.nextSub"), icon: "repeat" as const }] : []),
              ]}
            />
          ) : (
            <ChoiceList
              testID="cn-source"
              label={t("cn.sourceLabel")}
              value={source}
              onChange={(k) => {
                setSource(k);
                setAmount(maxOf("refund", target, k));
                form.clearAll();
              }}
              items={sources.map((x) => ({
                key: x.payment.id,
                title: payLabel(x.payment.id),
                subtitle: t("cn.upTo", { amount: money(x.maxCents) }),
                icon: METHOD_ICON[x.payment.method] ?? ("dollar" as const),
              }))}
            />
          )}
          {note.autoCredit && way === "apply" ? (
            <View testID="cn-auto-on">
              <T v="caption" tone="mut">
                {t("cn.autoOn")}
              </T>
            </View>
          ) : null}
          {!next ? (
            <Labeled label={t("cn.amount", { max: money(max) })}>
              <MoneyField
                // #5051: another invoice or payment — the field starts again with its sum, also when it held a wrong text
                key={`${way}:${target}:${source ?? ""}`}
                cents={amount}
                onBad={setBadAmount}
                place={form.field("cn-amount")}
                testID="cn-amount"
                onChange={(c) => {
                  setAmount(c);
                  setKey(newRefundKey());
                }}
              />
            </Labeled>
          ) : null}
          {!next && amount > max && !form.errors["cn-amount"] ? (
            <View testID="cn-above" style={{ gap: space[1] }}>
              <StatusChip status="warn" label={t("mny.refund.chip.warn")} />
              <T v="caption">{t("cn.above", { max: money(max) })}</T>
            </View>
          ) : null}
          {freeText ? (
            <View testID="cn-free">
              <T v="caption" tone="mut">
                {freeText}
              </T>
            </View>
          ) : null}
          {way === "refund" && payment && viaStripe(payment) ? (
            <View testID="cn-fee">
              <T v="caption" tone="mut">
                {payment.feeCents ? t("mny.refund.feeStays", { fee: money(payment.feeCents) }) : t("mny.refund.feeStaysAny")}
              </T>
            </View>
          ) : null}
          {!online ? (
            <View testID="cn-offline" style={{ gap: space[1] }}>
              <StatusChip status="warn" label={t("mny.refund.chip.warn")} />
              <T v="caption">{t("cn.err.offline")}</T>
            </View>
          ) : null}
          <SheetFooter>
            <View testID="cn-next">
              <Button label={mainLabel} full disabled={!online || (next && !valid)} onPress={() => form.submit(problems, () => setStep("confirm"))} />
            </View>
          </SheetFooter>
        </View>
      ) : (
        <View style={{ gap: space[3] }} testID="cn-confirm">
          <T v="title">
            {next
              ? t("cn.confirm.next")
              : way === "apply"
                ? t("cn.confirm.apply", { amount: money(amount), number: invoice?.number ?? "" })
                : t(record ? "c5161.record.title" : "cn.confirm.refund", { amount: money(amount) })}
          </T>
          <T v="body" tone="mut">
            {way === "refund" ? t(record ? "c5161.record.body" : "cn.irreversible.refund") : t("cn.irreversible.apply")}
          </T>
          {next && note.payBack ? (
            <View testID="cn-mark-off">
              <T v="body">{t("c5161.markOff")}</T>
            </View>
          ) : null}
          {err ? (
            <View testID="cn-error" style={{ gap: space[1] }}>
              <StatusChip status="bad" label={t("mny.refund.chip.bad")} />
              <T v="body">{t(`cn.err.${err}` as DictKey)}</T>
            </View>
          ) : null}
          <SheetFooter>
            <View testID="cn-do">
              <Button
                label={busy ? t("mny.refund.busy") : doLabel}
                variant={way === "refund" ? "danger" : "primary"}
                full
                disabled={busy || !online}
                onPress={confirm}
              />
            </View>
            {/* under the action: a second tap after «Далее» lands on «Назад», never on the money */}
            <Button label={t("mny.refund.back")} variant="secondary" full disabled={busy} onPress={() => setStep("form")} />
          </SheetFooter>
        </View>
      )}
    </Sheet>
  );
}
