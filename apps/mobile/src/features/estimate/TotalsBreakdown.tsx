import { View } from "react-native";
import { docMoney } from "./rowLine";
import { space } from "@octo/design-tokens";
import { useI18n, type DictKey } from "@/i18n";
import { T } from "@/ui/primitives";
import { GroupRow } from "@/ui/groupedList";
import { SumRow } from "@/ui/sumRow";
import { Divider, RowView } from "@/ui/surfaces";
import { StatusNote } from "@/ui/statusNote";
import { Collapsible } from "@/ui/collapsible";
import { FactLine } from "@/ui/factLine";
import { TitledCard, TitledCardRow } from "@/ui/titledCard";
import { HelpButton } from "@/ui/overlays";
import { profitValue } from "./lineProfitWords";
import { ownPartFacts, type OwnProfit } from "./ownProfit";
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

const COST: { group: keyof OwnProfit["groups"]; label: DictKey }[] = [
  { group: "material", label: "lk5571.cost.material" },
  { group: "labor", label: "lk5571.cost.labor" },
  { group: "service", label: "lk5571.cost.service" },
];

/**
 * «Только для вас» (#5516, founder 30.12: «выручка минус себестоимость, получается прибыль»; #5571, 31.12: by the groups, each a minus, no
 * unfolding; DS §8.9): the revenue, what goes on each group (none — no row), the profit with its share. A cost not written — the profit is
 * «up to», no percent, and the quiet row leads to the first such line. An estimate of several sections says each one's own.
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
      {COST.filter((x) => own.groups[x.group]).map((x) => (
        <TitledCardRow key={x.group}>
          <SumRow firm testID={`est-own-${x.group}`} label={t(x.label)} value={`−${docMoney(own.groups[x.group])}`} />
        </TitledCardRow>
      ))}
      {own.sections.length ? (
        <TitledCardRow>
          <Collapsible testID="est-own-sections" title={t("est5146.own.bySection")}>
            <View style={{ gap: space[2], paddingBottom: space[2] }}>
            {own.sections.map((s) => {
              const said = ownPartFacts(s.part, t, docMoney);
              return (
                <View key={s.id || "loose"} testID={`est-own-sec-${s.id || "loose"}`}>
                  <T v="caption" numberOfLines={2}>
                    {s.title}
                  </T>
                  {said.loss ? <StatusNote tone="warn" facts={said.facts} /> : <FactLine facts={said.facts} v="caption" tone="mut" tabular />}
                </View>
              );
            })}
            </View>
          </Collapsible>
        </TitledCardRow>
      ) : null}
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
      {first ? <GroupRow compact wrap testID="est-own-missing" title={t("lk5571.noCost", { n: w.missing.length })} chevron={!!onLine} onPress={onLine ? () => onLine(first) : undefined} /> : null}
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
