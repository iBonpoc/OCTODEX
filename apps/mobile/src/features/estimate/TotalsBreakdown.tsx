import { View } from "react-native";
import { docMoney } from "./rowLine";
import { size, space } from "@octo/design-tokens";
import { useI18n, type DictKey } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { Icon, T } from "@/ui/primitives";
import { Divider, RowView } from "@/ui/surfaces";
import { HelpButton } from "@/ui/overlays";
import { StatusNote } from "@/ui/statusNote";
import { Collapsible } from "@/ui/collapsible";
import { FactLine } from "@/ui/factLine";
import { pct } from "./lineProfitWords";
import { ownHead, ownPartFacts, type OwnProfit } from "./ownProfit";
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
 * «Только для вас» (#5146, DS §8.9): folded — the profit and the margin in one line; open — the cost, the profit, the margin and the
 * markup of the whole estimate, then each section. Some lines have no price or cost — «по 3 из 6» and no percents.
 */
function Own({ own }: { own: OwnProfit | null }) {
  const { t } = useI18n();
  const { c } = useTheme();
  if (!own) return null;
  const p = own.total;
  const head = ownHead(p, t, docMoney);
  const all = p.known === p.counted;
  return (
    <View testID="est-tot-own" style={{ paddingTop: space[1] }}>
      <RowView style={{ gap: space[1] }}>
        <Icon name="eyeOff" s={size.iconSm} color={c.mut} />
        <T v="caption" tone="mut">
          {t("est.tot.own")}
        </T>
        <HelpButton title={t("est.tot.own")} text={t("c5280.ownProfit")} testID="est-own-help" />
      </RowView>
      <Collapsible testID="est-own" title={head.words} tone={head.loss ? "bad" : undefined}>
        <View style={{ gap: space[1] }}>
          {p.known ? (
            <>
              {p.expenseOnly ? null : <Line testID="est-tot-counted" label={t(all ? "est5146.own.client" : "est5146.own.price")} value={docMoney(p.netCents)} />}
              <Line testID="est-tot-cost" label={t("est.tot.cost")} value={docMoney(p.costCents)} />
              {p.expenseOnly ? null : <Line testID="est-tot-profit" label={t(head.loss ? "est5146.own.loss" : "est.tot.profit")} value={docMoney(Math.abs(p.profitCents))} />}
            </>
          ) : null}
          {all && p.markupPct !== null ? <Line testID="est-tot-markup" label={t("est5146.own.markup")} value={`${pct(p.markupPct)}%`} /> : null}
          {all && p.marginPct !== null ? <Line testID="est-tot-margin" label={t("est5146.own.margin")} value={`${pct(p.marginPct)}%`} /> : null}
          <View testID="est-own-note">
            <T v="caption" tone="mut">
              {[all ? "" : t("est5146.own.part", { k: p.known, n: p.counted }), t(own.addOns ? "est5146.own.howAddOns" : "est5146.own.how")].filter(Boolean).join(" ")}
            </T>
          </View>
          {own.sections.length ? (
            <View testID="est-own-sections" style={{ gap: space[2], paddingTop: space[2] }}>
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
    </View>
  );
}

/** Under the totals card's own rows (DS §8.9): the given rows, then «Только для вас». */
export function TotalsBreakdown({ client, own, testID }: { client: TotalsRow[]; own: OwnProfit | null; testID?: string }) {
  return (
    <View testID={testID} style={{ gap: space[1] }}>
      {client.map((r) => (
        <Row key={r.key} r={r} />
      ))}
      {own && client.length ? <Divider /> : null}
      <Own own={own} />
    </View>
  );
}
