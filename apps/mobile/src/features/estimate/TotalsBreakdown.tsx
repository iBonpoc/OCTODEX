import { View } from "react-native";
import { docMoney } from "./rowLine";
import { space } from "@octo/design-tokens";
import { useI18n, type DictKey } from "@/i18n";
import { T } from "@/ui/primitives";
import { GroupRow } from "@/ui/groupedList";
import { SumRow } from "@/ui/sumRow";
import { Divider, RowView } from "@/ui/surfaces";
import { TitledCard, TitledCardRow } from "@/ui/titledCard";
import { HelpButton } from "@/ui/overlays";
import { profitValue } from "./lineProfitWords";
import { type OwnProfit } from "./ownProfit";
import type { TotalsRow } from "./totalsRows";

const LABEL: Record<TotalsRow["key"], DictKey> = {
  subtotal: "ue.subtotal",
  discount: "ue.discount",
  tax: "ue.tax",
  total: "ue.total",
  deposit: "ue.deposit",
  ifAll: "est.tot.ifAll",
};

function Line({ label, value, big, testID }: { label: string; value: string; big?: boolean; testID: string }) {
  return (
    <View testID={testID}>
      <RowView style={{ justifyContent: "space-between", alignItems: "flex-start", gap: space[2] }}>
        <T v={big ? "body" : "caption"} w={big ? "semibold" : undefined} tone={big ? "ink" : "mut"} style={{ flex: 1 }}>
          {label}
        </T>
        <T v={big ? "body" : "caption"} w={big ? "semibold" : undefined} tabular>
          {value}
        </T>
      </RowView>
    </View>
  );
}

function Row({ r }: { r: TotalsRow }) {
  const { t } = useI18n();
  return <Line testID={`est-tot-${r.key}`} label={t(LABEL[r.key])} value={r.key === "discount" ? `−${docMoney(r.cents)}` : docMoney(r.cents)} big={r.key === "total"} />;
}

/**
 * «Только для вас» (#5516, founder 30.12: «выручка минус себестоимость, получается прибыль»; #5571, 01.01: a row
 * for each of his sections, by the name he gave it, $0 too; no unfolding; DS §8.9): the revenue, what goes on each, the profit with its share. A cost not written — the profit is
 * «up to», no percent, and the quiet row leads to the first such line.
 * `onLine` opens a line at its cost; none — a signed estimate, its lines do not open.
 */
export function OwnCard({ own, onLine }: { own: OwnProfit | null; onLine?: (lineId: string) => void }) {
  const { t } = useI18n();
  if (!own) return null;
  const { whole: w, result } = own;
  const loss = result === "loss", short = w.missing.length > 0;
  // («от $500.00»: the word «Убыток» has the minus already)
  const money = profitValue({ profit: loss && short ? -w.profitCents : w.profitCents, pct: w.pct }, docMoney);
  const first = w.missing[0];
  return (
    <TitledCard testID="est-tot-own" title={t("est.tot.own")} icon="eyeOff" help={<HelpButton title={t("est.tot.own")} text={t("lk5571.ownHelp")} testID="est-own-help" />}>
      {result === "spend" ? null : (
        <TitledCardRow>
          <SumRow firm testID="est-tot-revenue" label={t("est5516.revenue")} value={docMoney(w.revenueCents)} />
        </TitledCardRow>
      )}
      {own.sections.map((x) => (
        <TitledCardRow key={x.id || "loose"}>
          <SumRow firm testID={`est-own-sec-${x.id || "loose"}`} label={x.title ?? t("est.tot.cost")} value={`${x.costCents ? "−" : ""}${docMoney(x.costCents)}`} />
        </TitledCardRow>
      ))}
      <TitledCardRow>
        <Divider />
      </TitledCardRow>
      <TitledCardRow>
        <SumRow
          strong
          testID="est-tot-profit"
          tone={loss ? "bad" : undefined}
          label={t(loss ? "est5146.own.loss" : result === "spend" ? "est5516.spend" : "est.tot.profit")}
          value={result === "none" ? "—" : result === "spend" ? docMoney(w.costCents) : short ? t(loss ? "lk5571.lossFrom" : "lk5571.upTo", { v: money }) : money}
        />
      </TitledCardRow>
      {first ? <GroupRow wrap testID="est-own-missing" title={t("lk5571.noCost", { n: w.missing.length })} chevron={!!onLine} onPress={onLine ? () => onLine(first) : undefined} /> : null}
    </TitledCard>
  );
}

/** the rows the totals card adds under its own («Если клиент включит всё…») */
export function TotalsExtra({ client, testID }: { client: TotalsRow[]; testID?: string }) {
  return (
    <View testID={testID} style={{ gap: space[1] }}>
      {client.map((r) => (
        <Row key={r.key} r={r} />
      ))}
    </View>
  );
}
