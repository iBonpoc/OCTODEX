import { router, useLocalSearchParams } from "expo-router";
import { AGING_BUCKETS, type AgingBucket, type CentsTotal } from "@octo/estimating-engine";
import { useStore } from "@/data/store";
import { useI18n, type DictKey } from "@/i18n";
import { useHelp } from "@/features/help/useHelp";
import { asPaymentPeriod, PAYMENT_PERIODS, type PaymentPeriod } from "@/features/moneyLists";
import { asReport, canExportCsv, canSeeReports, categoryReport, collectedReport, NO_CATEGORY, csvMoney, owedReport, NO_SOURCE, REPEAT, salesReport, sourcesReport, toCsv, UNKNOWN, type ReportId, REPORT_TITLE } from "@/features/reports";
import { shareCsv } from "@/features/csvShare";
import { useDevice } from "@/theme/ThemeProvider";
import { Button } from "@/ui/controls";
import { FilterBar } from "@/ui/filterBar";
import { View } from "react-native";
import { T } from "@/ui/primitives";
import { CardGrid, ListCard } from "@/ui/listCard";
import { Card, CardList, Divider, Empty, ListRow, RowView, Screen, SectionTitle } from "@/ui/surfaces";
import { memberName } from "@/features/team";
import { categoryLabel } from "@/features/serviceCategories";

const TITLE = REPORT_TITLE;
const PERIOD: Record<PaymentPeriod, DictKey> = { today: "mny.p.today", week: "mny.p.week", month: "mny.p.month", all: "mny.p.all" };
const AGE: Record<AgingBucket, DictKey> = { current: "rpt.age.current", d1_30: "rpt.age.d1_30", d31_60: "rpt.age.d31_60", d61_90: "rpt.age.d61_90", d90p: "rpt.age.d90p" };

/** One report of «Отчёты v1» (S14). Every number is the engine's; CSV — the owner only. */
export default function Report() {
  const { id, p: pParam } = useLocalSearchParams<{ id: string; p?: string }>();
  const { db, role } = useStore();
  const { t, tn, money, moneyWhole } = useI18n();
  const { device } = useDevice();
  const help = useHelp("report");
  const back = () => (router.canGoBack() ? router.back() : router.replace("/reports"));
  const r = asReport(id);
  if (!r || !canSeeReports(role))
    return (
      <Screen title={t("rpt.title")} back={back}>
        <Empty icon="chart" title={t(r ? "mny.noAccess" : "rpt.none")} />
      </Screen>
    );
  const p = asPaymentPeriod(pParam);
  const custName = (cid: string) => db.customers.find((c) => c.id === cid)?.name ?? "—";
  const personName = (k: string) => (k === UNKNOWN ? t("rpt.unknownPerson") : (memberName(db, k, t) ?? "—"));
  const sourceName = (k: string) => (k === REPEAT ? t("rpt.repeat") : k === NO_SOURCE ? t("lead4368.noSourceShort") : (db.sources.find((s) => s.id === k)?.name ?? "—"));
  const method = (k: string) => t(`pay.${k}` as DictKey);
  const csvBtn = (rows: (string | number)[][], header: string[]) =>
    canExportCsv(db, role) ? (
      <Button label={t("rpt.csv")} icon="doc" size="sm" variant="secondary" onPress={() => shareCsv(`${r}-${p}.csv`, toCsv(header, rows)).catch(() => {})} />
    ) : undefined;
  // the periods are a lane, as on «Оплаты» (spec 31, one rule — director 07.11); no search: a report is figures, not a list
  const periods = r === "owed" ? null : (
    <View style={{ flex: 1, minWidth: 0 }}>
      <FilterBar<PaymentPeriod> value={p} onChange={(x) => router.setParams({ p: x })} items={PAYMENT_PERIODS.map((k) => ({ key: k, label: t(PERIOD[k]) }))} />
    </View>
  );
  // the periods and «CSV»: one row on a tablet and a desktop; on a phone the lane takes its own row (4 periods would hide behind «CSV»)
  const head = (csv: ReturnType<typeof csvBtn>) =>
    device === "phone" ? (
      <>
        {periods}
        {csv ? <RowView style={{ justifyContent: "flex-end" }}>{csv}</RowView> : null}
      </>
    ) : (
      <RowView style={{ justifyContent: "space-between" }}>{periods}{csv}</RowView>
    );
  const total = (label: string, cents: number, note?: string) => (
    <Card>
      <T v="caption" tone="mut">{label}</T>
      <T v="display" tabular>{money(cents)}</T>
      {note ? <T v="caption" tone="mut">{note}</T> : null}
    </Card>
  );
  /** rows of one breakdown: a detail of the one report (rule 12: lines inside one card) */
  // the count says what is counted: «1 оплата», «2 счёта» (#1427 047/049; not «1 шт»)
  const breakdown = (title: string, rows: CentsTotal<string>[], name: (k: string) => string, whole: number, of: "rpt.share.pay" | "rpt.share.inv") => (
    <Card>
      <SectionTitle title={title} />
      {rows.map((x, n) => (
        <ListRow key={x.key} title={name(x.key)} subtitle={tn(of, x.count, { pct: whole > 0 ? Math.floor((x.cents * 200 + whole) / (2 * whole)) : 0 })} right={<T v="body" tabular>{money(x.cents)}</T>} />
      ))}
    </Card>
  );

  let body;
  if (r === "owed") {
    const o = owedReport(db);
    const rows = o.rows.map((x) => [custName(x.customerId), csvMoney(x.owesCents), csvMoney(x.overdueCents), x.maxDaysOverdue, ...AGING_BUCKETS.map((b) => csvMoney(x.buckets[b]))]);
    const card = (x: (typeof o.rows)[number]) => (
      <ListCard
        key={x.customerId}
        title={custName(x.customerId)}
        lead={{ kind: "icon", icon: "user" }}
        value={moneyWhole(x.owesCents)}
        valueLabel={t("card.val.toPay")}
        signs={x.overdueCents > 0 ? [{ tone: "bad", label: t("card.sign.overdueDays", { d: x.maxDaysOverdue }) }] : undefined}
        // #4591: no coloured edge in a list row — «Просрочен N дн» says it with its icon
        edge={null}
        figures={AGING_BUCKETS.filter((b) => x.buckets[b] > 0).map((b) => ({ label: t(AGE[b]), value: moneyWhole(x.buckets[b]) }))}
        density="rich"
        // the one path to debts: this client's invoices
        onPress={() => router.push(`/invoice?f=owed&customer=${x.customerId}`)}
      />
    );
    body = (
      <>
        <RowView style={{ justifyContent: "flex-end" }}>{csvBtn(rows, [t("card.fact.client"), t("mny.owedTotal"), t("mny.g.overdue"), t("rpt.maxDays"), ...AGING_BUCKETS.map((b) => t(AGE[b]))])}</RowView>
        {total(t("mny.owedTotal"), o.owesCents, t("rpt.owed.note", { n: o.rows.length, overdue: moneyWhole(o.overdueCents) }))}
        {o.rows.length === 0 ? <Empty icon="check" title={t("mny.empty.owed")} /> : device === "tablet" ? <CardGrid>{o.rows.map(card)}</CardGrid> : <CardList>{o.rows.map(card)}</CardList>}
      </>
    );
  } else if (r === "collected") {
    const c = collectedReport(db, p);
    const rows = [...c.byMethod.map((x) => [t("rpt.byMethod"), method(x.key), x.count, csvMoney(x.cents)]), ...c.byPerson.map((x) => [t("rpt.byPerson"), personName(x.key), x.count, csvMoney(x.cents)])];
    body = (
      <>
        {head(csvBtn(rows, [t("rpt.group"), t("rpt.name"), t("rpt.count"), t("rpt.amount")]))}
        {total(t("rpt.collected.title"), c.totalCents, t("rpt.collected.note", { n: c.count }))}
        {c.count === 0 ? <Empty icon="wallet" title={t("mny.payments.empty")} /> : (
          <>
            {breakdown(t("rpt.byMethod"), c.byMethod, method, c.totalCents, "rpt.share.pay")}
            {breakdown(t("rpt.byPerson"), c.byPerson, personName, c.totalCents, "rpt.share.pay")}
          </>
        )}
      </>
    );
  } else if (r === "sales") {
    const s = salesReport(db, p);
    const line = (label: string, v: string) => <ListRow title={label} right={<T v="body" tabular>{v}</T>} />;
    body = (
      <>
        {head(csvBtn([[t("rpt.sales.sent"), s.sent], [t("rpt.sales.signed"), s.signed], [t("rpt.sales.value"), csvMoney(s.signedCents)], [t("rpt.sales.pct"), s.signedPct]], [t("rpt.name"), t("rpt.amount")]))}
        {total(t("rpt.sales.value"), s.signedCents)}
        <Card>
          {line(t("rpt.sales.sent"), String(s.sent))}
          <Divider />
          {line(t("rpt.sales.signed"), String(s.signed))}
          <Divider />
          {line(t("rpt.sales.pct"), `${s.signedPct}%`)}
        </Card>
      </>
    );
  } else if (r === "categories") {
    const c = categoryReport(db, p);
    const cat = (k: string) => db.serviceCategories.find((x) => x.id === k);
    const catName = (k: string) => (k === NO_CATEGORY ? t("dir.none") : categoryLabel(cat(k), t as never));
    const rows = c.rows.map((x) => [catName(x.key), x.leads, x.won, x.wonPct, x.sent, x.signed, csvMoney(x.signedCents), x.jobs, csvMoney(x.revenueCents), csvMoney(x.avgCents)]);
    const header = [t("rpt.cat.dir"), t("rpt.cat.leads"), t("rpt.cat.won"), t("rpt.cat.wonPct"), t("rpt.cat.sent"), t("rpt.cat.signedN"), t("rpt.sales.value"), t("rpt.cat.jobs"), t("rpt.cat.revenue"), t("rpt.cat.avg")];
    // one card per direction: its figures are details of that one direction (rule 12)
    const card = (x: (typeof c.rows)[number]) => (
      <ListCard
        key={x.key}
        testID={`rpt-cat-${x.key}`}
        title={catName(x.key)}
        lead={{ kind: "icon", icon: "toolbox" }}
        value={moneyWhole(x.revenueCents)}
        valueLabel={t("rpt.cat.revenue")}
        tags={cat(x.key)?.archivedAt ? [t("dir.archived")] : undefined}
        figures={[
          { label: t("rpt.cat.leads"), value: String(x.leads) },
          { label: t("rpt.cat.won"), value: t("rpt.cat.wonVal", { won: x.won, pct: x.wonPct }) },
          { label: t("rpt.cat.sent"), value: String(x.sent) },
          { label: t("rpt.cat.signedN"), value: t("rpt.cat.signedVal", { n: x.signed, amount: moneyWhole(x.signedCents) }) },
          { label: t("rpt.cat.jobs"), value: String(x.jobs) },
          { label: t("rpt.cat.avg"), value: money(x.avgCents) },
        ]}
        density="rich"
      />
    );
    body = (
      <>
        {head(csvBtn(rows, header))}
        <View testID="rpt-cat-total">{total(t("rpt.cat.revenue"), c.total.revenueCents, t("rpt.cat.hint"))}</View>
        {c.rows.length === 0 ? <Empty icon="toolbox" title={t("rpt.cat.empty")} /> : device === "tablet" ? <CardGrid>{c.rows.map(card)}</CardGrid> : <CardList>{c.rows.map(card)}</CardList>}
      </>
    );
  } else {
    const s = sourcesReport(db, p);
    const rows = s.rows.map((x) => [sourceName(x.key), x.count, csvMoney(x.cents)]);
    body = (
      <>
        {head(csvBtn(rows, [t("rpt.source"), t("rpt.count"), t("rpt.amount")]))}
        {total(t("rpt.sources.revenue"), s.totalCents, t("rpt.sources.hint"))}
        {s.rows.length === 0 ? <Empty icon="megaphone" title={t("rpt.sources.empty")} /> : breakdown(t("rpt.source"), s.rows, sourceName, s.totalCents, "rpt.share.inv")}
      </>
    );
  }
  return (
    <Screen title={t(TITLE[r])} help={help} back={back}>
      {body}
    </Screen>
  );
}
