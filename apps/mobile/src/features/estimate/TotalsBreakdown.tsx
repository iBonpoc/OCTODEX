import { View } from "react-native";
import { docMoney } from "./rowLine";
import { size, space } from "@octo/design-tokens";
import { useI18n, type DictKey } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { Icon, T } from "@/ui/primitives";
import { Divider, RowView } from "@/ui/surfaces";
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
    <View testID="est-tot-own">
      <RowView style={{ gap: space[1] }}>
        <Icon name="eyeOff" s={size.iconSm} color={c.mut} />
        <T v="caption" w="semibold" tone="mut">
          {t("est.tot.own")}
        </T>
      </RowView>
      <Collapsible testID="est-own" title={head.words} tone={head.loss ? "bad" : undefined}>
        <View style={{ gap: space[1] }}>
          {p.known ? (
            <>
              <Line testID="est-tot-cost" label={t("est.tot.cost")} value={docMoney(p.costCents)} />
              <Line testID="est-tot-profit" label={t("est.tot.profit")} value={head.loss ? `${t("est.row.loss")} ${docMoney(-p.profitCents)}` : docMoney(p.profitCents)} />
            </>
          ) : null}
          {all && p.marginPct !== null ? <Line testID="est-tot-margin" label={t("est5146.own.margin")} value={`${pct(p.marginPct)}%`} /> : null}
          {all && p.markupPct !== null ? <Line testID="est-tot-markup" label={t("est5146.own.markup")} value={`${pct(p.markupPct)}%`} /> : null}
          <View testID="est-own-note">
            <T v="caption" tone="mut">
              {all ? t("est5146.own.how") : t("est5146.own.part", { k: p.known, n: p.counted })}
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

/**
 * The rows of «Итого ˅» (DS §8.9). `panel` — above the panel's «Итого» line, read like a receipt from the bottom up: the
 * parts of the total right above it (subtotal, discount, tax), then the deposit and «если клиент включит…», then «Только
 * для вас»; else (the totals card, under its own rows) — the given rows, then «Только для вас».
 */
export function TotalsBreakdown({ client, own, testID, panel }: { client: TotalsRow[]; own: OwnProfit | null; testID?: string; panel?: boolean }) {
  const parts = client.filter((r) => r.key === "subtotal" || r.key === "discount" || r.key === "tax");
  const rest = client.filter((r) => r.key === "deposit" || r.key === "ifAll");
  if (panel)
    return (
      <View testID={testID} style={{ gap: space[1] }}>
        <Own own={own} />
        {own && rest.length ? <Divider /> : null}
        {rest.map((r) => (
          <Row key={r.key} r={r} />
        ))}
        {(own || rest.length) && parts.length ? <Divider /> : null}
        {parts.map((r) => (
          <Row key={r.key} r={r} />
        ))}
      </View>
    );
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
