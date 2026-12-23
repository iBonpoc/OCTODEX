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
import { companyForPortal } from "@/cloud/portal";
import { docLanguageFor } from "@/data/people";
import { useI18n } from "@/i18n";
import { creditLeft, refundLines } from "@/features/payments/creditNote";
import { CreditNoteChoice, useCreditChoice } from "@/features/payments/CreditNoteChoice";
import { creditNoteHtml, creditNoteMessage } from "@/features/docPdf";
import { saveEstimatePdf } from "@/features/estimatePdf";
import { openEmail, openSms } from "@/features/sendEstimate";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { useToast } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { Card, Divider, Empty, RowView, Screen, SectionTitle } from "@/ui/surfaces";
import { ObjectScreen } from "@/ui/templates";
import { recordLine } from "@/ui/recordLine";

const DAY_MS = 86_400_000;

export default function CreditNoteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const { db } = store;
  const { t, money, day } = useI18n();
  const toast = useToast();
  const [choosing, setChoosing] = useState(false);
  const back = () => (router.canGoBack() ? router.back() : router.replace("/money"));
  const n = (db.creditNotes ?? []).find((x) => x.id === id);
  const job = n ? db.jobs.find((j) => j.id === n.jobId) : undefined;
  const choice = useCreditChoice(n);
  if (!n || store.role === "tech")
    return (
      <Screen title={t("cn.title")} back={back}>
        <Empty icon="receipt" title={t("cn.notFound")} testID="cn-not-found" />
      </Screen>
    );
  const co = (db.changeOrders ?? []).find((c) => c.id === n.changeOrderId);
  const cust = db.customers.find((c) => c.id === n.customerId);
  const left = creditLeft(n);
  const title = `${t("cn.title")} ${n.number}`;
  const age = Math.max(0, Math.floor((Date.now() - Date.parse(n.createdAt)) / DAY_MS));
  // a refund by it that did not go through (С19.k): its own status, as «Требует внимания» says (crm review п.4)
  const failed = n.status === "open" && (db.notices ?? []).some((x) => x.kind === "credit_note.refund_failed" && x.creditNoteId === n.id);
  const status =
    n.status !== "open" ? { name: "ok" as const, label: t("cn.st.closed") } : failed ? { name: "bad" as const, label: t("cn.st.failedHead") } : { name: "warn" as const, label: t("cn.st.waiting") };
  const apps = (db.creditApplications ?? []).filter((a) => a.creditNoteId === n.id);
  // a live credit only (a voided invoice voids its credits — they are not loaded)
  const invOf = (iid: string) => db.invoices.find((i) => i.id === iid);
  const company = companyForPortal(db, store.companyName ?? APP_NAME);
  const lang = docLanguageFor(db, { customerId: n.customerId, sentAt: n.createdAt });
  const msg = creditNoteMessage(n, company, lang);
  const pdf = () => saveEstimatePdf(creditNoteHtml(db, n, company, { lang }), title).catch(() => toast.show(t("err.pdfSave")));
  const sms = cust?.phone ? () => void openSms(cust.phone, msg.text).catch(() => {}) : undefined;
  const email = cust?.email ? () => void openEmail(cust.email!, msg.subject, msg.text).catch(() => {}) : undefined;
  const items = [
    { key: "pdf", label: t("ue.pdf"), icon: "invoice" as const, testID: "cn-act-pdf" },
    ...(sms ? [{ key: "sms", label: t("ue.sendSms"), icon: "message" as const, testID: "cn-act-sms" }] : []),
    ...(email ? [{ key: "email", label: t("ue.sendEmail"), icon: "send" as const, testID: "cn-act-email" }] : []),
  ];
  // the main step names what opens first (§15.7): «Зачесть в INV-0042», else «Вернуть $X», else «Зачесть в следующий счёт»
  const mainLabel =
    choice.main === "refund" ? t("cn.main.refund", { amount: money(left) }) : choice.main === "next" ? t("cn.main.next") : choice.main ? t("cn.main.apply", { number: choice.main }) : "";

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
        // DS §12.13 Д-шапка-8, вариант B (#3892, #3975): big — who it is for (the client), «Кредит-нота · CN-0001» over it
        title: cust?.name || t("cn.title"),
        record: cust?.name ? recordLine(t("cn.title"), n.number) : n.number || undefined,
        status,
        amount: money(n.amountCents),
        ...(job ? { link: { label: job.title, onPress: () => router.push(`/job/${job.id}`) } } : {}),
        labels: { expand: t("ds.proto.expand"), collapse: t("ds.proto.collapse"), more: (k) => t("ds.proto.moreN", { n: k }) },
      }}
      statusLine
      // the sum once, with its direction — to the client (design review п.6: never «−» beside «вернуть»)
      subtitle={[t("cn.toClient", { amount: money(n.amountCents) }), day(n.createdAt)].filter(Boolean).join(" · ")}
      main={choice.chooses ? { label: mainLabel, onPress: () => setChoosing(true), testID: "cn-main" } : undefined}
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
        {n.taxCents ? line(t("cn.doc.tax"), money(n.taxCents), "cn-tax") : null}
        {n.refundedCents > 0 ? refundLines(n).map((x) => <View key={x.word}>{line(t(x.word), money(x.cents), x.word === "mny.refund.inTransit" ? "cn-on-way" : "cn-refunded")}</View>) : line(t("cn.doc.refunded"), money(0), "cn-refunded")}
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
              chevron
              onPress={i ? () => router.push(`/invoice/${i.id}`) : undefined}
            />
          );
        })}
      </ListGroup>
      {cust ? <SectionTitle title={t("chg.related")} /> : null}
      <ListGroup testID="cn-related" inset={16}>
        {cust ? <GroupRow compact chevron lead={{ icon: "user" }} title={cust.name} subtitle={t("cn.client")} onPress={() => router.push(`/client/${cust.id}`)} /> : null}
        {co ? <GroupRow compact chevron lead={{ icon: "hammer" }} title={[t("chg.row", { n: co.seq ?? 1 }), co.number].filter(Boolean).join(" · ")} subtitle={t("cn.fromCo")} onPress={() => router.push(`/change-order/${co.id}`)} /> : null}
      </ListGroup>
      {choice.chooses ? <CreditNoteChoice note={n} visible={choosing} onClose={() => setChoosing(false)} /> : null}
    </ObjectScreen>
  );
}
