/**
 * «Доп. работы №N» — the card of one change order (#3131 В3б; spec 82 §7, spec 75 §5), on the Object template (rule 29): the header
 * with its status (icon + word), the sum and «Работа ›»; under the name how the client agreed; the lines read-only, the totals,
 * «Связано». The main step by the status: a draft — «Отправить клиенту» (В2 #3730); sent — «Подпись клиента»; approved — «PDF
 * клиенту». «⋯»: PDF, «Удалить черновик» (red; a toast «Вернуть», rule 5). The tech sees no sums (spec 82 §7).
 * «Одна ДС» №4: макет В3б 02.12, поправки 1–3 (4 — #3754).
 */
import { APP_NAME } from "@/config/product";
import { router, useLocalSearchParams } from "expo-router";
import { dec, roundCents } from "@octo/estimating-engine";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { docLanguageFor } from "@/data/people";
import { companyForPortal } from "@/cloud/portal";
import { useI18n } from "@/i18n";
import { canSeeJob } from "@/features/access";
import { CHANGE_ORDER_VIEW, sheetShowsMoney } from "@/features/changeOrder/changeOrderSheetRule";
import { changeOrderHtml } from "@/features/docPdf";
import { saveEstimatePdf } from "@/features/estimatePdf";
import { shownLineQty } from "@/features/jobLines";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { Sheet, useToast } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { Card, Divider, Empty, RowView, Screen, SectionTitle } from "@/ui/surfaces";
import { ObjectScreen } from "@/ui/templates";
import { useState } from "react";
import { View } from "react-native";
import { SignaturePad } from "@/features/SignaturePad";
import { StackBackGestureOff } from "@/nav/StackBackGestureOff";
import { tFor } from "@/i18n/translate";
import { haptics } from "@/ui/haptics";
import { MainStep } from "@/ui/mainStep";
import { TextField } from "@/ui/controls";

export default function ChangeOrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const { db } = store;
  const { t, money, day } = useI18n();
  const toast = useToast();
  const [signing, setSigning] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [why, setWhy] = useState("");
  const back = () => (router.canGoBack() ? router.back() : router.replace("/jobs"));
  const co = (db.changeOrders ?? []).find((c) => c.id === id);
  const job = co ? db.jobs.find((j) => j.id === co.jobId) : undefined;
  if (!co || !job || !canSeeJob(db, { role: store.role, mode: store.mode, me: db.me }, job.id))
    return (
      <Screen title={t("chg.title")} back={back}>
        <Empty icon="hammer" title={t("chg.notFound")} testID="co-not-found" />
      </Screen>
    );
  const showMoney = sheetShowsMoney(store.role);
  const v = CHANGE_ORDER_VIEW[co.status];
  const title = t("chg.row", { n: co.seq ?? 1 });
  const est = job.estimateId ? db.estimates.find((e) => e.id === job.estimateId) : undefined;
  const cust = db.customers.find((c) => c.id === job.customerId);
  const signed = (cents: number) => `${cents < 0 ? "−" : "+"}${money(Math.abs(cents))}`;
  const how =
    co.status === "approved"
      ? [
          co.approvalMethod === "on_site" ? t("chg.how.signed") : co.approvalMethod === "portal" ? t("chg.how.portal") : t("chg.how.verbal", { name: cust?.name ?? "" }),
          co.approvedAt ? day(co.approvedAt) : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : co.status === "sent"
        ? t("chg.how.waiting")
        : co.status === "declined"
          ? t("chg.how.declined")
          : t("chg.how.draft");
  // the client's copy in THEIR language (rule 7)
  const pdf = () =>
    saveEstimatePdf(
      changeOrderHtml(db, co, companyForPortal(db, store.companyName ?? APP_NAME), { lang: docLanguageFor(db, { customerId: job.customerId }) }),
      `${title} ${co.number ?? ""}`.trim(),
    ).catch(() => toast.show(t("err.pdfSave")));
  const remove = () => {
    toast.show(t("chg.removed"), store.deleteChangeOrder(co.id));
    back();
  };
  const main =
    co.status === "draft"
      ? { key: "send", label: t("chg.send") }
      : co.status === "sent"
        ? { key: "sign", label: t("chg.way.onSite") }
        : co.status === "approved" && showMoney
          ? { key: "pdf", label: t("chg.pdfToClient") }
          : null;
  const said = (msg: string, undo: Parameters<typeof toast.show>[1]) => toast.show(store.online ? msg : t("offline.queued"), undo);
  // В2 (#3730): «Отправить клиенту» — the link to /p/ goes to the client; «Отозвать ссылку» (office) — back to a draft
  const send = () => {
    const r = store.sendChangeOrder(co.id);
    if (!r.ok) return toast.show(t(`chg.err.${r.reason}`));
    said(t("chg.sent"), r.undo);
  };
  const revoke = () => {
    const r = store.revokeChangeOrderLink(co.id);
    if (!r.ok) return toast.show(t(`chg.err.${r.reason}`));
    said(t("chg.revoked"), r.undo);
  };
  // spec 82 §4.3: the office writes down the client's «no» said by phone (one line of why); «Вернуть» takes it back (rule 5)
  const decline = () => {
    const r = store.declineChangeOrder(co.id, why.trim().slice(0, 1000) || undefined);
    if (!r.ok) return toast.show(t(`chg.err.${r.reason}`));
    setDeclining(false);
    setWhy("");
    said(t("chg.declined"), r.undo);
  };
  // «Подпись клиента» of a sent one: the client signs on this phone, over «Total +$X» in THEIR language (#3744, rule 7)
  const sign = (svg: string) => {
    const r = store.approveChangeOrder(co.id, "on_site", svg);
    if (!r.ok) return toast.show(t(`chg.err.${r.reason}`));
    haptics.success();
    setSigning(false);
    said(t("chg.signed"), r.undo);
  };
  const onMain = (k: string) => (k === "pdf" ? void pdf() : k === "send" ? send() : setSigning(true));
  const items = [
    ...(showMoney && main?.key !== "pdf" ? [{ key: "pdf", label: t("ue.pdf"), icon: "invoice" as const, testID: "co-act-pdf" }] : []),
    ...(co.status === "sent" && store.role !== "tech" && store.role !== "sales" ? [{ key: "decline", label: t("chg.declineMenu"), icon: "close" as const, testID: "co-act-decline" }] : []),
    ...(co.status === "sent" && store.role !== "tech" && store.role !== "sales" ? [{ key: "revoke", label: t("chg.revoke"), icon: "link" as const, destructive: true, testID: "co-act-revoke" }] : []),
    ...(co.status === "draft" ? [{ key: "delete", label: t("chg.delete"), icon: "trash" as const, destructive: true, testID: "co-act-delete" }] : []),
  ];
  const sub = co.amountCents - co.taxCents;
  return (
    <ObjectScreen
      testID="co-screen"
      back={back}
      header={{
        testID: "co-head",
        title,
        status: { name: v.s, label: t(v.l), draft: v.d },
        amount: showMoney ? signed(co.amountCents) : undefined,
        meta: co.number ? [{ id: "num", label: co.number }] : [],
        link: { label: job.title, onPress: () => router.push(`/job/${job.id}`) },
        labels: { expand: t("ds.proto.expand"), collapse: t("ds.proto.collapse"), more: (n) => t("ds.proto.moreN", { n }) },
      }}
      statusLine
      subtitle={[co.number, how].filter(Boolean).join(" · ")}
      main={main ? { label: main.label, onPress: () => onMain(main.key), testID: "co-main" } : undefined}
      sections={[]}
      section=""
      onSection={() => {}}
      sectionsLabel={t("chg.lines")}
      more={items}
      onMore={(k) => {
        if (k === "pdf") void pdf();
        else if (k === "delete") remove();
        else if (k === "revoke") revoke();
        else if (k === "decline") setDeclining(true);
      }}
    >
      <SectionTitle title={t("chg.lines")} />
      <ListGroup testID="co-lines" inset={16}>
        {co.lines.map((l) => (
          <GroupRow
            key={l.id}
            compact
            title={l.name}
            // the tech: «Кол-во: 1» until the line keeps its unit (#3754 — then «1 ea»); a bare «1» read as a line number
            subtitle={showMoney ? `${shownLineQty(l.quantity)} × ${money(l.unitPriceCents)}` : `${t("ue.qty")}: ${shownLineQty(l.quantity)}`}
            value={showMoney ? money(roundCents(dec(l.quantity).mul(l.unitPriceCents))) : undefined}
          />
        ))}
      </ListGroup>
      {showMoney ? (
        <Card>
          {/* «Подытог» only with a tax: else it is the total twice (Одна ДС №4, as the estimate) */}
          {co.taxCents ? (
            <>
              <RowView style={{ justifyContent: "space-between" }}>
                <T v="body" tone="mut">{t("job5.lines.subtotal")}</T>
                <T v="body" tabular>{money(sub)}</T>
              </RowView>
              <RowView style={{ justifyContent: "space-between" }}>
                <T v="body" tone="mut">{t("chg.tax")}</T>
                <T v="body" tabular>{money(co.taxCents)}</T>
              </RowView>
              <Divider />
            </>
          ) : null}
          <RowView style={{ justifyContent: "space-between" }}>
            <T v="heading">{t("chg.total")}</T>
            <T v="title" tabular>{signed(co.amountCents)}</T>
          </RowView>
        </Card>
      ) : null}
      {/* the job is the header's «Работа ›» link: «Связано» holds what it does not say — the main estimate */}
      {est ? <SectionTitle title={t("chg.related")} /> : null}
      <ListGroup testID="co-related" inset={16}>
        {est ? <GroupRow compact lead={{ icon: "invoice" }} title={est.number ?? est.title ?? t("cc.kind.estimate")} subtitle={t("chg.baseEstimate")} onPress={() => router.push(`/estimate/${est.id}`)} /> : null}
      </ListGroup>
      <Sheet visible={signing} onClose={() => setSigning(false)} title={t("chg.way.onSite")}>
        <View testID="co-sign" style={{ gap: space[3] }}>
          <StackBackGestureOff />
          <RowView style={{ justifyContent: "space-between" }}>
            <T v="heading">{tFor(docLanguageFor(db, { customerId: job.customerId }))("chg.total")}</T>
            <T v="title" tabular>
              {signed(co.amountCents)}
            </T>
          </RowView>
          <T v="caption" tone="mut">
            {tFor(docLanguageFor(db, { customerId: job.customerId }))("chg.signConsent")}
          </T>
          <SignaturePad consent={null} confirmLabel={t("chg.signAdd")} onConfirm={sign} />
        </View>
      </Sheet>
      <Sheet
        visible={declining}
        onClose={() => setDeclining(false)}
        title={t("chg.declineMenu")}
        footer={<MainStep placement="bar" main={{ label: t("chg.declineSave"), onPress: decline, testID: "co-decline-save" }} />}
      >
        <View testID="co-decline" style={{ gap: space[3] }}>
          <TextField type="text" value={why} onChangeText={setWhy} placeholder={t("chg.declineWhy")} label={t("chg.declineWhy")} />
        </View>
      </Sheet>
    </ObjectScreen>
  );
}
