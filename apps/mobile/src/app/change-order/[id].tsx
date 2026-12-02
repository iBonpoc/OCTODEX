/**
 * «Доп. работы №N» — the card of one change order (#3131 В3б; spec 82 §7, spec 75 §5), the Object look of the receipt and the
 * invoice (DS §12.13): the sum large with its status (icon + word), how the client agreed, the lines read-only, the totals, the
 * job and the estimate it belongs to. The main step by the status: a draft — «Отправить» (В2 #3730); sent — «Подпись клиента»;
 * approved — the PDF to the client. «⋯»: PDF, «Удалить черновик» (red, asked first). The tech sees no sums (spec 82 §7).
 */
import { APP_NAME } from "@/config/product";
import { useRef, useState, type ComponentRef } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { canSeeJob } from "@/features/access";
import { CHANGE_ORDER_VIEW, sheetShowsMoney } from "@/features/changeOrder/changeOrderSheetRule";
import { MainStep } from "@/ui/mainStep";
import { IconButton, StatusChip } from "@/ui/controls";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { T } from "@/ui/primitives";
import { Menu, useToast } from "@/ui/overlays";
import { Card, Divider, Empty, RowView, Screen, SectionTitle } from "@/ui/surfaces";
import { shownLineQty } from "@/features/jobLines";
import { dec, roundCents } from "@octo/estimating-engine";

export default function ChangeOrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const { db } = store;
  const { t, money, day } = useI18n();
  const toast = useToast();
  const moreRef = useRef<ComponentRef<typeof View>>(null);
  const [moreAt, setMoreAt] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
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
  const n = co.seq ?? 1;
  const title = t("chg.row", { n });
  const est = job.estimateId ? db.estimates.find((e) => e.id === job.estimateId) : undefined;
  const cust = db.customers.find((c) => c.id === job.customerId);
  const signed = (cents: number) => `${cents < 0 ? "−" : "+"}${money(Math.abs(cents))}`;
  const how =
    co.status === "approved"
      ? [co.approvalMethod === "on_site" ? t("chg.how.signed") : co.approvalMethod === "portal" ? t("chg.how.portal") : t("chg.how.verbal", { name: cust?.name ?? "" }), co.approvedAt ? day(co.approvedAt) : null]
          .filter(Boolean)
          .join(" · ")
      : co.status === "sent"
        ? t("chg.how.waiting")
        : co.status === "declined"
          ? t("chg.how.declined")
          : t("chg.how.draft");
  const pdf = () => toast.show(t("chg.pdfSoon"));
  const remove = () => {
    toast.show(t("chg.removed"), store.deleteChangeOrder(co.id));
    back();
  };
  const main =
    co.status === "draft"
      ? { key: "send", label: t("chg.send"), icon: "send" as const }
      : co.status === "sent" && showMoney
        ? { key: "sign", label: t("chg.way.onSite"), icon: "signature" as const }
        : co.status === "approved" && showMoney
          ? { key: "pdf", label: t("chg.pdfToClient"), icon: "invoice" as const }
          : null;
  const onMain = (k: string) => (k === "pdf" ? pdf() : toast.show(t("chg.afterV2")));
  const items = [
    ...(showMoney && main?.key !== "pdf" ? [{ key: "pdf", label: t("ue.pdf"), icon: "invoice" as const, testID: "co-act-pdf" }] : []),
    ...(co.status === "draft" ? [{ key: "delete", label: t("chg.delete"), icon: "trash" as const, destructive: true, testID: "co-act-delete" }] : []),
  ];
  const more = items.length ? (
    <View ref={moreRef} collapsable={false} testID="co-more">
      <IconButton icon="more" label={`${t("lead.more")}: ${title}`} onPress={() => moreRef.current?.measureInWindow((x: number, y: number, w: number, h: number) => setMoreAt({ x, y, w, h }))} />
    </View>
  ) : undefined;
  const sub = co.amountCents - co.taxCents;
  return (
    <Screen title={title} back={back} right={more}>
      <Card status={v.s}>
        <RowView style={{ justifyContent: "space-between", alignItems: "center" }}>
          {showMoney ? (
            <T v="display" tabular>
              {signed(co.amountCents)}
            </T>
          ) : (
            <T v="heading">{co.number ?? title}</T>
          )}
          <StatusChip status={v.s} label={t(v.l)} />
        </RowView>
        <View testID="co-how">
          <T v="body" tone="mut">
            {[showMoney ? co.number : null, how].filter(Boolean).join(" · ")}
          </T>
        </View>
      </Card>
      {/* the one step in the content, under the sum (the job keeps the tab bar: no pinned bar here — screens rule, HD:67) */}
      {main ? <MainStep placement="top" fit main={{ label: main.label, onPress: () => onMain(main.key), testID: "co-main" }} /> : null}
      <SectionTitle title={t("chg.lines")} />
      <ListGroup testID="co-lines" inset={16}>
        {co.lines.map((l) => (
          <GroupRow
            key={l.id}
            compact
            title={l.name}
            subtitle={showMoney ? `${shownLineQty(l.quantity)} × ${money(l.unitPriceCents)}` : shownLineQty(l.quantity)}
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
      <SectionTitle title={t("chg.related")} />
      <ListGroup testID="co-related" inset={16}>
        <GroupRow compact lead={{ icon: "jobs" }} title={job.title} subtitle={t("cc.kind.job")} onPress={() => router.push(`/job/${job.id}`)} />
        {est ? <GroupRow compact lead={{ icon: "invoice" }} title={est.number ?? est.title ?? t("cc.kind.estimate")} subtitle={t("chg.baseEstimate")} onPress={() => router.push(`/estimate/${est.id}`)} /> : null}
      </ListGroup>
      <Menu
        visible={!!moreAt}
        anchor={moreAt}
        title={title}
        items={items}
        onSelect={(k) => {
          setMoreAt(null);
          if (k === "pdf") pdf();
          else if (k === "delete") remove();
        }}
        onClose={() => setMoreAt(null)}
      />
    </Screen>
  );
}
