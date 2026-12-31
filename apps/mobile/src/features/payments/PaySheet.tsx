import { LOOK, RowCard } from "@/ui/formLook";
import { useEffect, useRef, useState } from "react";
import { dueUnknown } from "@/features/invoiceStatus";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { invoiceOwes } from "@octo/estimating-engine";
import { router } from "expo-router";
import { useStore } from "@/data/store";
import type { GuardedUndo } from "@/data/undo";
import { useAuth } from "@/cloud/auth";
import type { Customer, Invoice, Payment, PaymentMethod } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { DOC_LANG_LABEL } from "@/i18n/translate";
import { docLanguageFor } from "@/data/people";
import { receiptMessage } from "@/features/docPdf";
import { openEmail, openSms } from "@/features/sendEstimate";
import { MoneyField } from "@/features/fields";
import type { PortalData } from "@/cloud/portal";
import { bigAmount, quickAmounts, quickChosen, recordedCents, type QuickKey } from "@/features/payments/payAmount";
import { Button, Segmented, TextField } from "@/ui/controls";
import { PayMethodField, usePayWay } from "@/features/payments/PayMethodField";
import { paymentWayName } from "@/features/payments/payWays";
import { mayRefund } from "@/features/payments/refund";
import { paymentRefused } from "@/features/payments/payRefused";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { ButtonPair } from "@/ui/pairs";
import { Icon, T } from "@/ui/primitives";
import { Sheet, useToast } from "@/ui/overlays";
import { Card, RowView } from "@/ui/surfaces";
import { StatusNote } from "@/ui/statusNote";
import { useRequiredForm, type Problem } from "@/ui/requiredForm";
import { useTheme } from "@/theme/ThemeProvider";
import { SHEET_REQUIRED } from "@/features/requiredFields";

/** the ways a transfer or a check has a number of (optional) */
const HAS_REF = new Set<PaymentMethod>(["check", "zelle", "venmo", "cash_app", "paypal", "other"]);
const QUICK_LABEL: Record<QuickKey, DictKey> = { all: "w2m.pay.all", half: "w2m.pay.half", deposit: "w2m.pay.deposit" };

/**
 * «Принять оплату» — the sheet (DS §12.12 «Шторка», BUILD-SPEC §2.10, design/gorix-ds/GORIX-DS.md §12.11 №11; ideas #2217, #2212).
 * Step 1, the sum: the one value large (22/700 tabular, the system number keyboard — no keyboard of our own), under it the quick
 * amounts «Весь остаток · Половина · Задаток» in one row; the way (#4573: none picked beforehand; a card is one's own terminal); the number only for a check or Zelle; ONE
 * button with the sum. Step 2, the receipt — at once, in the same sheet (#2212): «Оплата записана», the sum, the way · number · day,
 * what is left; «Отправить клиенту» (in the CLIENT's language, rule 7) and «Готово» side by side; «Отменить оплату» stays (rule 5); too late — said there, with the way to the refund (#5386).
 * `fixed` — the sum is not typed (sales: only the whole deposit, #868).
 */
export function PaySheet({ inv, visible, onClose, startCents, balanceCents, fixed, depositCents, who, cust, company, payLink }: {
  inv: Invoice;
  visible: boolean;
  onClose: () => void;
  /** the sum the sheet opens with (the balance, or the rest while an ACH is on its way) */
  startCents: number;
  balanceCents: number;
  fixed?: boolean;
  /** the deposit of the job's estimate, unpaid: a quick amount */
  depositCents?: number;
  who: string;
  cust?: Customer;
  company: PortalData["company"];
  /** «Ссылка на оплату по SMS» */
  payLink?: () => void;
}) {
  const store = useStore();
  const { db } = store;
  const { t, money, day } = useI18n();
  const { c } = useTheme();
  const toast = useToast();
  const auth = useAuth();
  const [amount, setAmount] = useState(startCents);
  // #869: the field's text is not a sum — nothing is recorded on the sum that stood before
  const [badAmount, setBadAmount] = useState(false);
  // #5051: the sum put by a press («Депозит», «Весь остаток») — the field starts again with it, also when it held a wrong text of the same sum
  const [filled, setFilled] = useState(0);
  // #5065 (DS §11 п.3): the button is on — with a wrong sum (or «Другое…» without its name) it leads to the field, nothing is recorded
  const form = useRequiredForm(SHEET_REQUIRED.pay);
  // one press — one payment: a second tap before the receipt is drawn finds the press taken
  const taken = useRef(false);
  const way = usePayWay(db.company?.payment, form);
  const [ref, setRef] = useState("");
  /** step 2: the payment just written (its receipt), how to take it back, and `late` — that was refused (#5386) */
  const [done, setDone] = useState<{ before: Set<string>; rejected: Set<string>; undo: GuardedUndo; late?: boolean } | null>(null);
  const mine = useRef<Payment | undefined>(undefined);
  /** #5386: the server refused the payment for good and it left the data — said at the sum */
  const [refused, setRefused] = useState(false);
  const wasOpen = useRef(false);
  useEffect(() => {
    // each opening starts at the sum the screen asks for, on the first step
    if (visible && !wasOpen.current) {
      taken.current = false;
      form.clearAll();
      setAmount(startCents);
      setDone(null);
      setRefused(false);
      way.reset();
      setRef("");
    }
    wasOpen.current = visible;
  }, [visible, startCents]);
  const quick = fixed ? [] : quickAmounts(balanceCents, depositCents);
  const chosen = badAmount ? null : quickChosen(amount, quick);
  const shown = recordedCents(amount, balanceCents);
  const number = inv.number ?? "";
  const { pick } = way;
  const hasRef = pick.ready && HAS_REF.has(pick.method);

  const problems: Problem[] = [
    ...(badAmount || amount <= 0 ? [{ id: "pay-amount", text: t("num.bad.money") }] : []),
    ...way.problems,
  ];
  const record = () => {
    if (taken.current || !pick.ready) return;
    taken.current = true;
    const before = new Set(db.payments.map((p) => p.id));
    const undo = store.recordPayment(inv.id, amount, pick.method, hasRef ? ref : undefined, undefined, pick.methodLabel);
    // online the receipt below says it; offline the toast says it waits for the network (rule 6) — «Отменить» on both
    if (!store.online) toast.show(t("offline.queued"), undo);
    setDone({ before, rejected: new Set(store.rejectedOps.map((x) => x.id)), undo });
    setRefused(false);
    setRef("");
  };
  const fresh = done ? db.payments.filter((p) => p.invoiceId === inv.id && !done.before.has(p.id)).sort((a, b) => b.at.localeCompare(a.at)) : [];
  // #5386: the first one seen is the one recorded here; another person's payment of this invoice that comes later never takes its place (the id is the phone's: the server keeps it)
  const paid: Payment | undefined = mine.current ? fresh.find((p) => p.id === mine.current?.id) : fresh[0];
  useEffect(() => {
    mine.current = done ? (mine.current ?? paid) : undefined;
  }, [done, paid?.id]);
  // «Отменить» from the toast took it back, or the server refused it: the receipt is gone — the sheet is back at the sum
  useEffect(() => {
    if (done && !paid) {
      const was = mine.current;
      const estimateId = db.jobs.find((j) => j.id === inv.jobId)?.estimateId;
      if (was) setRefused(paymentRefused(store.rejectedOps, { before: done.rejected, invoiceId: inv.id, estimateId, amountCents: was.amountCents }));
      taken.current = false;
      setDone(null);
    }
  }, [done, paid]);

  const close = () => {
    setDone(null);
    onClose();
  };
  // #5386: false — too late (on its way to the server, there, or the invoice changed since): the payment stays, so does its receipt —
  // back at the sum it would be recorded twice. true — taken back; undefined — nothing to take back: the sum again
  const takeBack = () => {
    if (!done) return;
    if (done.undo() === false) return setDone({ ...done, late: true });
    taken.current = false;
    setDone(null);
  };

  const canRefund = mayRefund(auth.company?.role, store.mode, store.role);
  // the receipt goes to the client in the client's language (rule 7), not the app's
  const lang = docLanguageFor(db, { customerId: inv.customerId });
  const msg = paid ? receiptMessage(paid, company, lang) : undefined;
  const sendReceipt = msg ? (cust?.phone ? () => void openSms(cust.phone, msg.text).catch(() => {}) : cust?.email ? () => void openEmail(cust.email!, msg.subject, msg.text).catch(() => {}) : undefined) : undefined;
  const left = db.invoices.find((i) => i.id === inv.id);
  const leftCents = left ? invoiceOwes(left) : 0;

  const ofLine = (
    <T v="caption" tone="mut" numberOfLines={1}>
      {t("w2m.pay.of", { amount: money(balanceCents) })}
    </T>
  );

  if (paid)
    return (
      <Sheet
        visible={visible}
        onClose={close}
        title={`${t("rcpt.title")} ${paid.receiptNumber ?? ""}`.trim()}
        footer={
          <View testID="pay-receipt-buttons">
            <ButtonPair
              main={sendReceipt ? { label: t("w2m.rcpt.send"), accessibilityLabel: t("w2m.rcpt.sendA11y"), icon: "send", onPress: () => { sendReceipt(); close(); }, testID: "pay-receipt-send" } : { label: t("w2m.rcpt.ok"), icon: "check", onPress: close, testID: "pay-receipt-done" }}
              second={sendReceipt ? { label: t("w2m.rcpt.ok"), onPress: close, testID: "pay-receipt-done" } : null}
            />
          </View>
        }
      >
        <View testID="pay-receipt" style={{ gap: space[3] }}>
          <Card status="ok">
            <RowView gap={space[2]}>
              <Icon name="check" color={c.status.ok.text} />
              <T v="heading" tone="ok">
                {t("w2m.rcpt.done")}
              </T>
            </RowView>
            <View testID="pay-receipt-amount">
              <T v="display" tabular>
                {money(paid.amountCents)}
              </T>
            </View>
            <T v="caption" tone="mut" numberOfLines={2}>
              {t("w2m.rcpt.line", { way: paymentWayName(paid, t), num: paid.receiptNumber ?? t("rcpt.pendingNumber"), date: day(paid.at) })}
            </T>
            {/* #5146: money of it is on its way and its sums are not here: «оплачен полностью» is not known */}
            {left && dueUnknown(left) ? null : <T v="caption" tone="mut">
              {leftCents > 0 ? t("w2m.rcpt.left", { amount: money(leftCents) }) : t("w2m.rcpt.paidFull")}
            </T>}
          </Card>
          {sendReceipt ? (
            <T v="caption" tone="mut">
              {t("w2m.rcpt.lang", { lang: DOC_LANG_LABEL[lang] })}
            </T>
          ) : null}
          {done?.late ? (
            // the way out next to it (rule 33): the refund is in the receipt; who cannot refund — whom to ask, no button to nowhere
            <View accessibilityLiveRegion="polite">
              <StatusNote
                tone="warn"
                testID="pay-receipt-late"
                action={canRefund ? { label: t("w2m.rcpt.open"), onPress: () => { close(); router.push(`/receipt/${paid.id}`); }, testID: "pay-receipt-open" } : undefined}
              >
                {t(canRefund ? "w2m.rcpt.undoLate" : "w2m.rcpt.undoLateAsk")}
              </StatusNote>
            </View>
          ) : (
            <View testID="pay-receipt-undo" style={{ alignSelf: "flex-start" }}>
              <Button label={t("w2m.rcpt.undo")} icon="undo" variant="ghost" size="sm" onPress={takeBack} />
            </View>
          )}
        </View>
      </Sheet>
    );

  return (
    <Sheet
      visible={visible}
      onClose={close}
      title={t("inv.takePayment")}
      help={{ body: t("c5280.sheet.pay") }}
      footer={
        <View testID="pay-record">
          <Button
            // no sum in the words while the field has none: the one that stood before is not what would be recorded
            label={badAmount || amount <= 0 ? t("inv.takePayment") : t("proto.money.pay.record", { amount: money(shown) })}
            icon="check"
            size="bar"
            full
            // nothing to fix here: no sum of one's own (`fixed`)
            disabled={!!fixed && amount <= 0}
            onPress={() => form.submit(problems, record)}
          />
        </View>
      }
    >
      <View testID="pay-sheet" style={{ gap: space[4] }}>
        <T v="caption" tone="mut" numberOfLines={1}>
          {t("proto.money.pay.of", { num: number, who })}
        </T>
        {fixed ? (
          <View testID="pay-owed">
            <T v="display" tabular>
              {bigAmount(balanceCents)}
            </T>
          </View>
        ) : (
          <View testID="pay-owed" style={{ gap: space[2] }}>
            <MoneyField key={filled} big cents={amount} onChange={setAmount} onBad={setBadAmount} place={form.field("pay-amount")} label={t("proto.money.pay.amount")} testID="pay-amount" />
            {LOOK ? ofLine : null}
            {quick.length > 1 ? (
              // the quick amounts in one row (#2217): a tap puts the sum in the field; the one that matches is shown chosen
              <Segmented<QuickKey | "own">
                full
                equal
                radio
                label={t("w2m.pay.quick")}
                testID="pay-quick"
                value={chosen ?? "own"}
                onChange={(k) => {
                  const q = quick.find((x) => x.key === k);
                  if (!q) return;
                  setAmount(q.cents);
                  setFilled((n) => n + 1);
                  form.clearAll();
                }}
                items={quick.map((q) => ({ key: q.key, label: t(QUICK_LABEL[q.key]) }))}
              />
            ) : null}
            {LOOK ? null : ofLine}
          </View>
        )}
        <RowCard><PayMethodField {...way.field} label={t("rcpt.method")} testID="pay-method" /></RowCard>
        {hasRef && !fixed ? (
          <TextField type="identifier" value={ref} onChangeText={setRef} label={t("inv.reference")} placeholder={t("proto.money.pay.ref")} />
        ) : null}
        {payLink ? (
          <ListGroup inset={space[4]}>
            <GroupRow compact testID="pay-link-sms" title={t("proto.money.pay.link")} chevron onPress={payLink} />
          </ListGroup>
        ) : null}
        {refused ? (
          // the usual reason is another phone's payment: look at the invoice (under this sheet) first, record again only if it is not there
          <View accessibilityLiveRegion="polite">
            <StatusNote tone="warn" testID="pay-refused" action={{ label: t("w2m.pay.refusedCheck"), onPress: close, testID: "pay-refused-check" }}>
              {t("w2m.pay.refused")}
            </StatusNote>
          </View>
        ) : null}
        {amount > balanceCents ? <StatusNote tone="warn">{t("inv.capped", { max: money(balanceCents) })}</StatusNote> : null}
      </View>
    </Sheet>
  );
}
