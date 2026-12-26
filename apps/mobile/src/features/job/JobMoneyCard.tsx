import { useState } from "react";
import { View } from "react-native";
import { rhythm, space } from "@octo/design-tokens";
import type { JobProfit } from "@octo/estimating-engine";
import { useI18n } from "@/i18n";
import { FoldFact, FoldRow } from "@/ui/foldRow";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { T } from "@/ui/primitives";
import { StatusNote } from "@/ui/statusNote";
import { costWords, exact, fromWords, missingWords, partWords, profitWords } from "./profitWords";

/**
 * What a job earns (#5475, #5474): the price without tax − the costs = the profit. The costs open in place: each kind and where its sum is
 * from («по смете» / «по чекам»). To the cent: the three add up. Only for who sees the profit and the costs — the screen asks.
 */
export function JobMoneyCard({ p, taxed, onAddExpense }: { p: JobProfit; /** the client pays a tax on top: the price says it is without it */ taxed: boolean; onAddExpense: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const money = exact(i18n.money);
  const [open, setOpen] = useState(false);
  const missing = missingWords(p, t);
  const rows = p.parts.map((x) => ({ key: x.key, ...partWords(x, t, money) }));
  return (
    <View style={{ gap: rhythm.headGap }}>
      <ListGroup testID="job-money-profit" inset={space[4]}>
        <GroupRow testID="job-money-price" title={t(taxed ? "jc5475.priceNoTax" : "jc5475.price")} value={money(p.revenueCents)} />
        {rows.length ? (
          <FoldRow testID="job-expenses-total" title={t("c5105.expTotal")} qtyNote={fromWords(p, t)} figure={costWords(p, t, money)} open={open} onToggle={() => setOpen((v) => !v)}>
            {rows.map((r) => (
              <FoldFact key={r.key} testID={`job-cost-${r.key}`} label={r.label} value={r.value} numeric />
            ))}
            <T v="caption" tone="mut">
              {t(p.planned ? "jc5475.rule" : "job.laborNote")}
            </T>
          </FoldRow>
        ) : (
          <GroupRow testID="job-expenses-total" title={t("c5105.expTotal")} value={costWords(p, t, money)} />
        )}
        <GroupRow testID="job-money-left" title={t("c5105.profit")} value={profitWords(p, t, money)} />
      </ListGroup>
      {missing ? (
        <StatusNote tone="warn" testID="job-cost-missing" action={{ label: t("jc5475.add"), onPress: onAddExpense, testID: "job-cost-missing-add" }}>
          {missing}
        </StatusNote>
      ) : null}
    </View>
  );
}
