import { View } from "react-native";
import { size, space } from "@octo/design-tokens";
import type { CustomLine } from "@octo/estimating-engine";
import type { CatalogItem } from "@/data/types";
import { hiddenAtZero } from "@/features/estimateRows";
import { useI18n } from "@/i18n";
import { FactLine } from "@/ui/factLine";
import { Icon, T } from "@/ui/primitives";
import { RowView } from "@/ui/surfaces";
import { useTheme } from "@/theme/ThemeProvider";
import { StatusNote } from "@/ui/statusNote";
import { bottomFacts } from "./lineProfitWords";

/**
 * The bottom of an estimate line, folded and open (#5146, founder 23.12: «внизу каждой позиции хочу видеть, какая маржинальность,
 * наценка»): «Прибыль $30.00 (23%)» — the percent of the price (#5516, founder 30.12); below the cost — «Убыток −$30.00 (−19%)», `warn` (rule 2). Nothing to count — what is
 * missing instead: a folded line names it (`warn`), an open one has it at the field itself, so here only what the figures wait for.
 * The figures only for who sees costs and never on «Экран для клиента»; a hidden line says its «расход» (LineRow), not a loss.
 */
/** `spent`: the cost of this line with no price is already taken from the estimate's profit (`spendCounted`) — a catalog item has no estimate */
export function LineProfit({ line, costsVisible, clientScreen, catalog, open, spent, mine }: { line: CustomLine; costsVisible: boolean; clientScreen?: boolean; catalog?: readonly CatalogItem[]; open: boolean; spent?: boolean; /** the crossed eye before the profit: a line of the estimate — the client does not see it (#5571, the prototype) */ mine?: boolean }) {
  const { t } = useI18n();
  const { c } = useTheme();
  const own = costsVisible && !clientScreen;
  const wait = (k: "est5146.pf.spent" | "est5146.pf.waitPrice" | "est5146.pf.waitCost" | "est5146.pf.waitBoth") => (
    <View testID={`est-profit-wait-${line.id}`}>
      <T v="caption" tone="mut">
        {t(k)}
      </T>
    </View>
  );
  const said = bottomFacts(line, { costsVisible, clientScreen, catalog }, t);
  // #5571: an expense the client sees asks for no price — open, it says what became of its cost
  if (!said) return open && own && spent && !hiddenAtZero(line) ? wait("est5146.pf.spent") : null;
  const { probs, facts } = said;
  const body = !probs.length ? (
    <View testID={`est-profit-${line.id}`}>{said.loss ? <StatusNote tone="warn" facts={facts} /> : <RowView gap={space[1]}>{mine ? <Icon name="eyeOff" s={size.iconXs} color={c.mut} /> : null}<FactLine facts={facts} v="caption" tone="mut" tabular /></RowView>}</View>
  ) : !open ? (
    <View testID={`est-missing-${line.id}`}>
      <StatusNote tone="warn" facts={facts} ids={probs.map((k) => `est-${k === "noPrice" ? "noprice" : "nocost"}-${line.id}`)} />
    </View>
  ) : own && !hiddenAtZero(line) ? (
    wait(probs.length > 1 || (probs[0] === "noCost" && line.unitPriceCents === 0) ? "est5146.pf.waitBoth" : probs[0] === "noPrice" ? (spent ? "est5146.pf.spent" : "est5146.pf.waitPrice") : "est5146.pf.waitCost")
  ) : null;
  return body;
}
