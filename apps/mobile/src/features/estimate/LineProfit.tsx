import { View } from "react-native";
import { space } from "@octo/design-tokens";
import type { CustomLine } from "@octo/estimating-engine";
import { isHidden, rowFigures } from "@/features/estimateRows";
import { useI18n } from "@/i18n";
import { FactLine } from "@/ui/factLine";
import { T } from "@/ui/primitives";
import { StatusNote } from "@/ui/statusNote";
import { lineProblems } from "./lineProblems";
import { profitFacts } from "./lineProfitWords";
import { docMoney } from "./rowLine";

/**
 * The bottom of an estimate line, folded and open (#5146, founder 23.12: «внизу каждой позиции хочу видеть, какая маржинальность,
 * наценка»): «Прибыль $30.00 · наценка 30% · маржа 23.1%»; below the cost — «Убыток …», `warn` (rule 2). Nothing to count — what is
 * missing instead: a folded line names it (`warn`), an open one has it at the field itself, so here only what the figures wait for.
 * The figures only for who sees costs and never on «Экран для клиента»; a hidden line says its «расход» (LineRow), not a loss.
 */
export function LineProfit({ line, costsVisible, clientScreen, open }: { line: CustomLine; costsVisible: boolean; clientScreen?: boolean; open: boolean }) {
  const { t } = useI18n();
  const own = costsVisible && !clientScreen;
  const probs = lineProblems(line, { costsVisible, clientScreen });
  const words = own && !isHidden(line) ? profitFacts(rowFigures(line, true), t, docMoney) : null;
  const body = words ? (
    <View testID={`est-profit-${line.id}`}>{words.loss ? <StatusNote tone="warn" facts={words.facts} /> : <FactLine facts={words.facts} v="caption" tone="mut" tabular />}</View>
  ) : !probs.length ? null : !open ? (
    <View testID={`est-missing-${line.id}`}>
      <StatusNote tone="warn" facts={probs.map((k) => t(k === "noPrice" ? "est2.row.noPrice" : "est.prob.chipNoCost"))} ids={probs.map((k) => `est-${k === "noPrice" ? "noprice" : "nocost"}-${line.id}`)} />
    </View>
  ) : own && !isHidden(line) ? (
    <View testID={`est-profit-wait-${line.id}`}>
      <T v="caption" tone="mut">
        {t(probs.length > 1 ? "est5146.pf.waitBoth" : probs[0] === "noPrice" ? "est5146.pf.waitPrice" : "est5146.pf.waitCost")}
      </T>
    </View>
  ) : null;
  // a folded line: the whole width of the card, its own padding — the row's face stands over it without a gap
  return !body || open ? body : <View style={{ paddingHorizontal: space[4], paddingBottom: space[2] }}>{body}</View>;
}
