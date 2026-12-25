/**
 * «Кредит-нота CN-0001» (spec 82 §15.7, #3867, decision #3855) — the object template (rule 29): the number and its status (icon
 * + word, rule 2: «Ждёт выбора» / «Вернём деньгами» / «Закрыт»); «Надо вернуть» and its parts (#5161): each refund — handed over or
 * sent to the card / account — and each credit (opens its invoice), «Осталось вернуть»; the office's «Вернём деньгами»; one main step «Вернуть или зачесть» → `CreditNoteSheet` (owner/admin
 * refund, the office credits; online only, rule 6); «⋯» — the client's PDF «Credit memo», SMS, email (in THEIR language, rule 7).
 * The office's screen: a tech never opens it (the server gives the tech no credit notes either).
 */
import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { space } from "@octo/design-tokens";
import { APP_NAME } from "@/config/product";
import { useStore } from "@/data/store";
import { companyForPortal } from "@/cloud/portal";
import { docLanguageFor } from "@/data/people";
import { useI18n, type DictKey } from "@/i18n";
import { creditIdleDays, creditLeft, creditState, noteMoves, refundRowTitle } from "@/features/payments/creditNote";
import { paymentWayName } from "@/features/payments/payWays";
import { creditNotePayBack } from "@/cloud/creditNote";
import { CreditNoteChoice, useCreditChoice } from "@/features/payments/CreditNoteChoice";
import { creditNoteHtml, creditNoteMessage } from "@/features/docPdf";
import { saveEstimatePdf } from "@/features/estimatePdf";
import { openEmail, openSms } from "@/features/sendEstimate";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { useToast } from "@/ui/overlays";
import { ToggleRow } from "@/ui/toggleRow";
import { T } from "@/ui/primitives";
import { Card, Divider, Empty, RowView, Screen, SectionTitle } from "@/ui/surfaces";
import { ObjectScreen } from "@/ui/templates";
import { recordLine } from "@/ui/recordLine";

export default function CreditNoteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const { db } = store;
  const { t, money, day } = useI18n();
  const toast = useToast();
  // the mode outlives the closing: the sheet keeps its title while it goes away
  const [choosing, setChoosing] = useState<{ open: boolean; mode: "main" | "apply" }>({ open: false, mode: "main" });
  const [saving, setSaving] = useState(false);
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
  const age = creditIdleDays(db, n);
  // a refund by it that did not go through (С19.k): its own status, as «Требует внимания» says (crm review п.4)
  const chip = creditState(db, n);
  const status = { name: chip.name, label: t(chip.label) };
  const moves = noteMoves(db, n);
  // rule 6: the mark is the server's — no network, no change
  const online = store.mode === "demo" || store.online;
  const setPayBack = async (on: boolean) => {
    if (store.mode === "demo") {
      const error = store.creditNoteDemo(n.id, { kind: "payBack", on });
      if (error) toast.show(t(`cn.err.${error}` as DictKey));
      return;
    }
    setSaving(true);
    const r = await creditNotePayBack({ creditNoteId: n.id, on, online: store.online });
    if (r.ok) await store.refresh();
    else toast.show(t(`cn.err.${r.error}` as DictKey));
    setSaving(false);
  };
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
    // #5161: «вернём деньгами» — the credit is here, not the main step
    ...(choice.menu ? [{ key: "credit", label: choice.menu === "next" ? t("cn.main.next") : t("cn.main.apply", { number: choice.menu }), icon: "invoice" as const, testID: "cn-act-credit" }] : []),
  ];
  // the main step names what opens first (§15.7): «Зачесть в INV-0042», else «Вернуть $X», else «Зачесть в следующий счёт»
  // #5161: a closed note that only credited was never «to give back»
  const hasMoves = moves.refunds.length > 0 || moves.applied.length > 0;
  const tax = n.taxCents ? (
    <View testID="cn-tax">
      <T v="caption" tone="mut">
        {t("doc.cn.inclTax", { amount: money(n.taxCents) })}
      </T>
    </View>
  ) : null;
  const mainLabel =
    choice.main === "refund" ? t("cn.main.refund", { amount: money(left) }) : choice.main === "next" ? t("cn.main.next") : choice.main ? t("cn.main.apply", { number: choice.main }) : "";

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
      main={choice.main ? { label: mainLabel, onPress: () => setChoosing({ open: true, mode: "main" }), testID: "cn-main" } : undefined}
      sections={[]}
      section=""
      onSection={() => {}}
      sectionsLabel={t("cn.title")}
      more={items}
      onMore={(k) => {
        if (k === "pdf") void pdf();
        else if (k === "sms") sms?.();
        else if (k === "email") email?.();
        else if (k === "credit") setChoosing({ open: true, mode: "apply" });
      }}
    >
      {/* #5161: no button — where it would stand, why */}
      {choice.why ? (
        <View testID="cn-why">
          <T v="caption" tone="mut">
            {t(choice.why)}
          </T>
        </View>
      ) : null}
      <Card>
        {hasMoves ? (
          <RowView style={{ justifyContent: "space-between", gap: space[2] }}>
            <T v="heading" style={{ flex: 1 }}>{t(n.status !== "open" && n.refundedCents === 0 ? "c5161.owed" : "c5161.toGive")}</T>
            <View testID="cn-due">
              <T v="heading" tabular>
                {money(n.amountCents)}
              </T>
            </View>
          </RowView>
        ) : null}
        {hasMoves ? tax : null}
        <ListGroup testID="cn-moves" flush>
          {moves.refunds.map((r) =>
            r.kind === "sum" ? (
              <GroupRow key={r.word} compact whole testID={`cn-sum-${r.word.split(".")[1]}`} title={t(r.word)} value={money(r.amountCents)} />
            ) : (
              <GroupRow
                key={r.id}
                compact
                whole
                testID={`cn-refund-${r.id}`}
                title={refundRowTitle(r, paymentWayName(r, t), t)}
                subtitle={[day(r.at), r.sent ? t("c5161.row.bankDays") : r.createdBy && r.createdBy === db.me ? t("c5161.row.byYou") : ""].filter(Boolean).join(" · ")}
                value={money(r.amountCents)}
              />
            ),
          )}
          {moves.applied.map((a) => {
            const i = a.invoiceId ? invOf(a.invoiceId) : undefined;
            return (
              <GroupRow
                key={a.id ?? "applied"}
                compact
                whole
                testID={`cn-applied-${a.id ?? "sum"}`}
                title={i?.number ? t("c5161.row.appliedTo", { number: i.number }) : t("c5161.row.applied")}
                subtitle={a.createdAt ? day(a.createdAt) : undefined}
                value={money(a.amountCents)}
                chevron={!!i}
                onPress={i ? () => router.push(`/invoice/${i.id}`) : undefined}
              />
            );
          })}
        </ListGroup>
        {left > 0 ? (
          <>
            {hasMoves ? <Divider /> : null}
            <RowView style={{ justifyContent: "space-between", gap: space[2] }}>
              <T v="heading" style={{ flex: 1 }}>{t("cn.owedToClient")}</T>
              <View testID="cn-card-left">
                <T v="title" tabular>
                  {money(left)}
                </T>
              </View>
            </RowView>
            {hasMoves ? null : tax}
          </>
        ) : null}
        {n.status === "open" && (n.autoCredit || age > 0) ? (
          <View testID="cn-age">
            <T v="caption" tone="mut">
              {n.autoCredit ? t("cn.autoOn") : t("cn.age", { n: age })}
            </T>
          </View>
        ) : null}
      </Card>
      {n.status === "open" && choice.canCredit && n.payBack !== undefined ? (
        <Card>
          <ToggleRow
            variant="row"
            testID="cn-payback"
            label={t("c5161.payBack")}
            caption={online ? t("c5161.payBackSub") : t("c5161.payBackOffline")}
            value={n.payBack}
            disabled={!online || saving}
            onChange={(on) => void setPayBack(on)}
          />
        </Card>
      ) : null}
      {cust ? <SectionTitle title={t("chg.related")} /> : null}
      <ListGroup testID="cn-related" inset={16}>
        {cust ? <GroupRow compact chevron lead={{ icon: "user" }} title={cust.name} subtitle={t("cn.client")} onPress={() => router.push(`/client/${cust.id}`)} /> : null}
        {co ? <GroupRow compact chevron lead={{ icon: "hammer" }} title={t("chg.row", { n: co.seq ?? 1 })} subtitle={co.number} onPress={() => router.push(`/change-order/${co.id}`)} /> : null}
      </ListGroup>
      {choice.chooses ? <CreditNoteChoice note={n} visible={choosing.open} only={choosing.mode === "apply" ? "apply" : undefined} onClose={() => setChoosing((c) => ({ ...c, open: false }))} /> : null}
    </ObjectScreen>
  );
}
