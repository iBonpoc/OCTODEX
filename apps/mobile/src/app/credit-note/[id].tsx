/**
 * «Кредит-нота CN-0001» (spec 82 §15.7, #3867, decision #3855) — the object template (rule 29): the number and its status (icon
 * + word, rule 2: «Ждёт выбора» / «Закрыта»), the sum; the change order it came from, its tax, what was refunded and credited
 * (to which invoices), what is left and for how long; one main step «Вернуть или зачесть» → `CreditNoteSheet` (owner/admin
 * refund, the office credits; online only, rule 6); «⋯» — the client's PDF «Credit memo», SMS, email (in THEIR language, rule 7).
 * The office's screen: a tech never opens it (the server gives the tech no credit notes either).
 */
import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { APP_NAME } from "@/config/product";
import { useStore } from "@/data/store";
import { useAuth } from "@/cloud/auth";
import { companyForPortal } from "@/cloud/portal";
import { creditNoteApply, creditNoteAuto, creditNoteRefund, creditNoteRefundStripe } from "@/cloud/creditNote";
import { docLanguageFor } from "@/data/people";
import { useI18n } from "@/i18n";
import { creditLeft, mayCredit, mayRefundCredit } from "@/features/payments/creditNote";
import { CreditNoteSheet, type CreditAnswer, type CreditChoice } from "@/features/payments/CreditNoteSheet";
import { creditNoteHtml, creditNoteMessage } from "@/features/docPdf";
import { saveEstimatePdf } from "@/features/estimatePdf";
import { openEmail, openSms } from "@/features/sendEstimate";
import { haptics } from "@/ui/haptics";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { useToast } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { Card, Divider, Empty, RowView, Screen, SectionTitle } from "@/ui/surfaces";
import { ObjectScreen } from "@/ui/templates";

const DAY_MS = 86_400_000;

export default function CreditNoteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const { db } = store;
  const auth = useAuth();
  const { t, money, day } = useI18n();
  const toast = useToast();
  const [choosing, setChoosing] = useState(false);
  const back = () => (router.canGoBack() ? router.back() : router.replace("/money"));
  const n = (db.creditNotes ?? []).find((x) => x.id === id);
  const job = n ? db.jobs.find((j) => j.id === n.jobId) : undefined;
  if (!n || store.role === "tech")
    return (
      <Screen title={t("cn.title")} back={back}>
        <Empty icon="receipt" title={t("cn.notFound")} testID="cn-not-found" />
      </Screen>
    );
  const co = (db.changeOrders ?? []).find((c) => c.id === n.changeOrderId);
  const cust = db.customers.find((c) => c.id === n.customerId);
  const left = creditLeft(n);
  const canCredit = mayCredit(auth.company?.role, store.mode, store.role);
  const canRefund = mayRefundCredit(auth.company?.role, store.mode, store.role);
  const online = store.mode === "demo" || store.online;
  const title = `${t("cn.title")} ${n.number}`;
  const age = Math.max(0, Math.floor((Date.now() - Date.parse(n.createdAt)) / DAY_MS));
  const status = n.status === "open" ? { name: "warn" as const, label: t("cn.st.waiting") } : { name: "ok" as const, label: t("cn.st.closed") };
  const apps = (db.creditApplications ?? []).filter((a) => a.creditNoteId === n.id);
  // a live credit only (a voided invoice voids its credits — they are not loaded)
  const invOf = (iid: string) => db.invoices.find((i) => i.id === iid);
  const company = companyForPortal(db, store.companyName ?? APP_NAME);
  const lang = docLanguageFor(db, { customerId: n.customerId });
  const msg = creditNoteMessage(n, company, lang);
  const pdf = () => saveEstimatePdf(creditNoteHtml(db, n, company, { lang }), title).catch(() => toast.show(t("err.pdfSave")));
  const sms = cust?.phone ? () => void openSms(cust.phone, msg.text).catch(() => {}) : undefined;
  const email = cust?.email ? () => void openEmail(cust.email!, msg.subject, msg.text).catch(() => {}) : undefined;
  const items = [
    { key: "pdf", label: t("ue.pdf"), icon: "invoice" as const, testID: "cn-act-pdf" },
    ...(sms ? [{ key: "sms", label: t("ue.sendSms"), icon: "message" as const, testID: "cn-act-sms" }] : []),
    ...(email ? [{ key: "email", label: t("ue.sendEmail"), icon: "send" as const, testID: "cn-act-email" }] : []),
  ];
  const chooses = n.status === "open" && (canCredit || canRefund);

  const send = async (c: CreditChoice): Promise<CreditAnswer> => {
    if (store.mode === "demo") {
      const e = store.creditNoteDemo(n.id, c.kind === "refund" ? { kind: "refund", paymentId: c.paymentId, amountCents: c.amountCents } : c);
      return e ? { ok: false, error: e } : { ok: true };
    }
    if (c.kind === "refund") {
      const a = { creditNoteId: n.id, paymentId: c.paymentId, amountCents: c.amountCents, reason: null, key: c.key, online: store.online };
      if (c.stripe) {
        const r = await creditNoteRefundStripe(a);
        return r.ok ? { ok: true, pending: r.status === "pending" } : r;
      }
      const r = await creditNoteRefund(a);
      return r.ok ? { ok: true } : r;
    }
    const r = c.kind === "apply"
      ? await creditNoteApply({ creditNoteId: n.id, invoiceId: c.invoiceId, amountCents: c.amountCents, online: store.online })
      : await creditNoteAuto({ creditNoteId: n.id, on: true, online: store.online });
    return r.ok ? { ok: true } : r;
  };
  const done = (c: CreditChoice, a: { pending?: boolean }) => {
    setChoosing(false);
    haptics.success();
    if (store.mode === "cloud") void store.refresh();
    const text =
      c.kind === "refund"
        ? t(a.pending ? "cn.done.refundPending" : "cn.done.refund", { amount: money(c.amountCents) })
        : c.kind === "apply"
          ? t("cn.done.apply", { amount: money(c.amountCents) })
          : t("cn.done.next");
    toast.show(store.mode === "demo" ? `${text} · ${t("cn.demo")}` : text);
  };

  const line = (label: string, v: string, testID?: string) => (
    <RowView style={{ justifyContent: "space-between" }}>
      <T v="body" tone="mut">
        {label}
      </T>
      <View testID={testID}>
        <T v="body" tabular>
          {v}
        </T>
      </View>
    </RowView>
  );

  return (
    <ObjectScreen
      testID="cn-screen"
      back={back}
      header={{
        testID: "cn-head",
        title,
        status,
        amount: `−${money(n.amountCents)}`,
        meta: [{ id: "num", label: n.number }],
        ...(job ? { link: { label: job.title, onPress: () => router.push(`/job/${job.id}`) } } : {}),
        labels: { expand: t("ds.proto.expand"), collapse: t("ds.proto.collapse"), more: (k) => t("ds.proto.moreN", { n: k }) },
      }}
      statusLine
      subtitle={[`−${money(n.amountCents)}`, cust?.name, day(n.createdAt)].filter(Boolean).join(" · ")}
      main={chooses ? { label: t("cn.choose"), onPress: () => setChoosing(true), testID: "cn-main" } : undefined}
      sections={[]}
      section=""
      onSection={() => {}}
      sectionsLabel={t("cn.title")}
      more={items}
      onMore={(k) => {
        if (k === "pdf") void pdf();
        else if (k === "sms") sms?.();
        else if (k === "email") email?.();
      }}
    >
      <Card>
        {co ? line(t("cn.fromCo"), [t("chg.row", { n: co.seq ?? 1 }), co.number].filter(Boolean).join(" · "), "cn-co") : null}
        {n.taxCents ? line(t("cn.doc.tax"), money(n.taxCents), "cn-tax") : null}
        {line(t("cn.doc.refunded"), money(n.refundedCents), "cn-refunded")}
        {line(t("cn.st.applied"), money(n.appliedCents), "cn-applied")}
        <Divider />
        <RowView style={{ justifyContent: "space-between" }}>
          <T v="heading">{t("cn.left")}</T>
          <View testID="cn-card-left">
            <T v="title" tabular>
              {money(left)}
            </T>
          </View>
        </RowView>
        {n.status === "open" && (n.autoCredit || age > 0) ? (
          <View testID="cn-age">
            <T v="caption" tone="mut">
              {n.autoCredit ? t("cn.autoOn") : t("cn.age", { n: age })}
            </T>
          </View>
        ) : null}
      </Card>
      {apps.length ? <SectionTitle title={t("cn.moves")} /> : null}
      <ListGroup testID="cn-moves" inset={16}>
        {apps.map((a) => {
          const i = invOf(a.invoiceId);
          return (
            <GroupRow
              key={a.id}
              compact
              lead={{ icon: "invoice" }}
              title={t("cn.doc.applied", { number: i?.number ?? "" })}
              subtitle={day(a.createdAt)}
              value={money(a.amountCents)}
              onPress={i ? () => router.push(`/invoice/${i.id}`) : undefined}
            />
          );
        })}
      </ListGroup>
      {cust ? <SectionTitle title={t("chg.related")} /> : null}
      <ListGroup testID="cn-related" inset={16}>
        {cust ? <GroupRow compact lead={{ icon: "user" }} title={cust.name} subtitle={t("cn.client")} onPress={() => router.push(`/client/${cust.id}`)} /> : null}
        {co ? <GroupRow compact lead={{ icon: "hammer" }} title={[t("chg.row", { n: co.seq ?? 1 }), co.number].filter(Boolean).join(" · ")} onPress={() => router.push(`/change-order/${co.id}`)} /> : null}
      </ListGroup>
      {chooses ? (
        <CreditNoteSheet
          visible={choosing}
          onClose={() => setChoosing(false)}
          note={n}
          db={db}
          online={online}
          canRefund={canRefund}
          canCredit={canCredit}
          send={send}
          onDone={done}
        />
      ) : null}
    </ObjectScreen>
  );
}
