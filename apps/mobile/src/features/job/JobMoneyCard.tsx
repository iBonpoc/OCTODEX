import { useState } from "react";
import { View } from "react-native";
import { rhythm, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { FoldFact, FoldRow } from "@/ui/foldRow";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { T } from "@/ui/primitives";
import { SectionTitle } from "@/ui/surfaces";
import { CostUnknownNote } from "./CostUnknownNote";
import type { JobMoney } from "./jobProfit";
import { costWords, exact, fromWords, partWords, profitTitle, profitWords, ruleWords } from "./profitWords";

/**
 * «Прибыль по работе» (#5475, #5474): the price without tax − the costs = the profit. The costs open in place: each kind and where its sum
 * is from. To the cent: the three add up. Only for who sees the profit and the costs — the screen asks.
 */
export function JobMoneyCard({ p, taxed, done }: { p: JobMoney; /** the client pays a tax on top: the price says it is without it */ taxed: boolean; done: boolean }) {
  const i18n = useI18n();
  const { t } = i18n;
  const money = exact(i18n.money);
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: rhythm.headGap }}>
      <SectionTitle title={t("job.profit")} />
      <ListGroup testID="job-money-profit" inset={space[4]}>
        <GroupRow testID="job-money-price" title={t(taxed ? "jc5475.priceNoTax" : "jc5475.price")} value={money(p.revenueCents)} />
        {p.parts.length ? (
          <FoldRow testID="job-expenses-total" title={t("jc5475.costs")} qtyNote={fromWords(p, t)} figure={costWords(p, t, money)} open={open} onToggle={() => setOpen((v) => !v)}>
            {p.parts.map((x) => {
              const w = partWords(x, p, t, money);
              return <FoldFact key={x.key} testID={`job-cost-${x.key}`} label={w.label} value={w.value} numeric />;
            })}
            <T v="caption" tone="mut">
              {ruleWords(p, t)}
            </T>
          </FoldRow>
        ) : (
          <GroupRow testID="job-expenses-total" title={t("jc5475.costs")} value={costWords(p, t, money)} />
        )}
        <GroupRow wrap testID="job-money-left" title={t(profitTitle(done))} value={profitWords(p, t, money)} />
      </ListGroup>
      <CostUnknownNote p={p} testID="job-cost-missing" />
    </View>
  );
}
