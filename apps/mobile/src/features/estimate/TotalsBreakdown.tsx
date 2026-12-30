import { View } from "react-native";
import { docMoney } from "./rowLine";
import { size, space } from "@octo/design-tokens";
import { useI18n, type DictKey } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { Icon, Press, T } from "@/ui/primitives";
import { GroupRow } from "@/ui/groupedList";
import { SumRow } from "@/ui/sumRow";
import { Divider, RowView } from "@/ui/surfaces";
import { HelpButton } from "@/ui/overlays";
import { StatusNote } from "@/ui/statusNote";
import { Collapsible } from "@/ui/collapsible";
import { FactLine } from "@/ui/factLine";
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

/** a line of the cost: its name and sum; `onPress` — it opens in the list above */
function Cost({ label, cents, onPress, testID }: { label: string; cents: number; onPress?: () => void; testID: string }) {
  const { c } = useTheme();
  const row = (
    <RowView style={{ justifyContent: "space-between", gap: space[2], minHeight: size.hitMin }}>
      <T v="caption" tone="mut" style={{ flex: 1 }}>
        {label}
      </T>
      <T v="caption" tabular>
        {docMoney(cents)}
      </T>
      {onPress ? <Icon name="chevronRight" s={size.iconSm} color={c.mut} /> : null}
    </RowView>
  );
  return onPress ? (
    <Press testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}, ${docMoney(cents)}`}>
      {row}
    </Press>
  ) : (
    <View testID={testID}>{row}</View>
  );
}

/**
 * «Только для вас» (#5146, #5516 — founder 30.12: «выручка минус себестоимость, получается прибыль», DS §8.9): the revenue, the cost
 * (opens: what it is made of, each section), the profit with its share of the revenue. A cost not written — no percent, «Себестоимость не
 * вписана: N ›» leads to it. `onLine` opens a line at its cost; none — a signed estimate, its lines do not open.
 */
function Own({ own, onLine }: { own: OwnProfit | null; onLine?: (lineId: string) => void }) {
  const { t } = useI18n();
  const { c } = useTheme();
  if (!own) return null;
  const { whole: w, result } = own;
  const open = (id: string) => (onLine ? () => onLine(id) : undefined);
  const loss = result === "loss";
  return (
    <View testID="est-tot-own" style={{ paddingTop: space[1], gap: space[1] }}>
      <RowView style={{ gap: space[1] }}>
        <Icon name="eyeOff" s={size.iconSm} color={c.mut} />
        <T v="caption" tone="mut">
          {t("est.tot.own")}
        </T>
        <HelpButton title={t("est.tot.own")} text={t("c5280.ownProfit")} testID="est-own-help" />
      </RowView>
      {result === "spend" ? null : (
        <View>
          <SumRow testID="est-tot-revenue" label={t("est5516.revenue")} value={docMoney(w.revenueCents)} />
          <View testID="est-own-note">
            <T v="caption" tone="mut">
              {t(own.addOns ? "est5146.own.howAddOns" : "est5146.own.how")}
            </T>
          </View>
        </View>
      )}
      {result === "none" ? null : (
        <Collapsible testID="est-own" title={t("est.tot.cost")} value={w.costCents ? `−${docMoney(w.costCents)}` : docMoney(0)}>
          <View style={{ paddingLeft: space[2] }}>
            {own.materialCents ? <Cost testID="est-own-material" label={t("ue.group.material")} cents={own.materialCents} /> : null}
            {own.costs.map((x) => (
              <Cost key={x.id} testID={`est-own-cost-${x.id}`} label={x.name || t("est.row.unnamed")} cents={x.costCents} onPress={open(x.id)} />
            ))}
            {own.sections.length ? (
              <View testID="est-own-sections" style={{ gap: space[2], paddingVertical: space[2] }}>
                <T v="caption" w="semibold" tone="mut">
                  {t("est5146.own.bySection")}
                </T>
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
            ) : null}
          </View>
        </Collapsible>
      )}
      <Divider />
      <SumRow
        strong
        testID="est-tot-profit"
        tone={loss ? "bad" : undefined}
        label={t(loss ? "est5146.own.loss" : result === "spend" ? "est5516.spend" : "est.tot.profit")}
        value={result === "none" ? "—" : result === "spend" ? docMoney(w.costCents) : profitValue({ profit: w.profitCents, pct: w.pct }, docMoney)}
      />
      {w.missing.length ? (
        // the row of the list, edge to edge of the card
        <View style={{ marginHorizontal: -space[4] }}>
          <GroupRow compact wrap testID="est-own-missing" lead={{ icon: "alert", tone: "warn" }} title={t("est5516.noCost", { n: w.missing.length })} chevron={!!onLine} onPress={open(w.missing[0]!)} />
        </View>
      ) : null}
    </View>
  );
}

/** Under the totals card's own rows (DS §8.9): the given rows, then «Только для вас». */
export function TotalsBreakdown({ client, own, onLine, testID }: { client: TotalsRow[]; own: OwnProfit | null; onLine?: (lineId: string) => void; testID?: string }) {
  return (
    <View testID={testID} style={{ gap: space[1] }}>
      {client.map((r) => (
        <Row key={r.key} r={r} />
      ))}
      {own && client.length ? <Divider /> : null}
      <Own own={own} onLine={onLine} />
    </View>
  );
}
