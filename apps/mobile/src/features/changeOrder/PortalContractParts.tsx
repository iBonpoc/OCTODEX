/**
 * #3852 (spec 82 §14.4): the client's page of a signed estimate — what the job's sum is made of: «Смета EST-… $X ·
 * Доп. работы №N +$Y · Смета + доп. работы $Z», in the CLIENT's language (the page's own I18nOverride, rule 7). Only approved
 * change orders (what the client agreed to); the estimate's part is what is left of the job's sum, so the rows add up to it.
 */
import { View } from "react-native";
import { sumCents } from "@octo/estimating-engine";
import { space } from "@octo/design-tokens";
import type { PortalData } from "@/cloud/portal";
import { useI18n } from "@/i18n";
import { T } from "@/ui/primitives";
import { Card, Divider, RowView, SectionTitle } from "@/ui/surfaces";

export function PortalContractParts({ contract, estimateNumber }: { contract: NonNullable<PortalData["contract"]>; estimateNumber?: string }) {
  const { t, money } = useI18n();
  const base = sumCents([contract.totalCents, -sumCents(contract.changeOrders.map((c) => c.cents))]);
  const row = (label: string, value: string, testID: string) => (
    <View testID={testID}>
      <RowView style={{ justifyContent: "space-between", gap: space[2] }}>
        <T v="body" style={{ flex: 1 }}>
          {label}
        </T>
        <T v="body" tabular>
          {value}
        </T>
      </RowView>
    </View>
  );
  return (
    <View style={{ gap: space[2] }} testID="portal-contract-parts">
      <SectionTitle title={t("inv.parts.title")} />
      <Card>
        {row(estimateNumber ? t("inv.parts.estimate", { n: estimateNumber }) : t("inv.parts.estimateNoNumber"), money(base), "portal-part-base")}
        {contract.changeOrders.map((c, i) =>
          row(
            [t("inv.parts.co", { n: c.seq ?? i + 1 }), c.number].filter(Boolean).join(" · "),
            c.cents < 0 ? `−${money(-c.cents)}` : `+${money(c.cents)}`,
            `portal-part-co-${c.seq ?? i + 1}`,
          ),
        )}
        <Divider />
        {/* #3880: the job's sum is the total of the page — set as a total (heading), not a line, so the estimate's big
            «Estimate total» above is not read as the main figure */}
        <View testID="portal-part-total">
          <RowView style={{ justifyContent: "space-between", gap: space[2] }}>
            <T v="heading" style={{ flex: 1 }}>
              {t("inv.parts.total")}
            </T>
            <T v="title" tabular>
              {money(contract.totalCents)}
            </T>
          </RowView>
        </View>
      </Card>
    </View>
  );
}
