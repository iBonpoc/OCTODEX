/**
 * Client-facing estimate body (shared by the client page and on-site signing):
 * option cards (when > 1, with "Recommended"), lines by group, add-on switches, totals with tax line and deposit.
 */
import { View } from "react-native";
import { space, component, size } from "@octo/design-tokens";
import { activeLines, ppmToPctText, taxRatePpm, type CustomOption } from "@octo/estimating-engine";
import type { EstimateDoc } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { isFeetUnit, optionTotals, shownQtyUnit, withAddons } from "./estimateDoc";
import { totalShown } from "./estimate/noPrice";
import { clientRows } from "./clientLayout";
import { DocPagesView } from "./DocPagesView";
import { StatusChip, Toggle } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { Card, Divider, RowView, SectionTitle } from "@/ui/surfaces";

export function EstimateView({
  doc,
  optionId,
  onOption,
  addonIds,
  onAddons,
  readOnly,
  terms,
  totalLabel,
  noPriceMarks,
}: {
  doc: EstimateDoc;
  optionId: string;
  onOption?: (id: string) => void;
  addonIds: string[];
  onAddons?: (ids: string[]) => void;
  readOnly?: boolean;
  /** #1304: the «Terms & conditions» the client reads (termsForClient: the estimate's own, or the company's default for an
   *  older estimate) — shown here, above the signature that follows the view; "" / absent — no block */
  terms?: string;
  /** #3880: the word of the big total — «Estimate total» on the client's page once the job has change orders, so the
   *  estimate's total is not read as the job's (the parts below end with «Estimate + change orders»); default «Total» */
  totalLabel?: string;
  /** #4134: the office's own view of a draft — the ids of the lines without a price (`noPriceIds` of the stored document:
   *  `clientDoc` drops the marks): such a line says «Без цены» (not $0.00, DS §12 #3072) and the total «Без цены» / «без цены: N —
   *  не в сумме» (DS §8). Never on the client's page: such an estimate never reaches the client (П23.9) */
  noPriceMarks?: ReadonlySet<string>;
}) {
  const { t, money } = useI18n();
  const { c } = useTheme();
  const base = doc.options.find((o) => o.id === optionId) ?? doc.options[0]!;
  const option: CustomOption = withAddons(base, addonIds);
  const tot = optionTotals(doc, option);
  const act = activeLines(option.lines);
  const rows = clientRows(option, doc.settings, t, "all");
  const s = doc.settings;
  const many = doc.options.length > 1;
  const counted = act.filter((l) => !l.optional || l.selected);
  const shown = noPriceMarks?.size ? totalShown({ totalCents: tot.total, noPrice: counted.filter((l) => noPriceMarks.has(l.id)).length, lines: counted.length }) : null;
  const noPriceLine = (l: (typeof act)[number]) => !!noPriceMarks?.has(l.id);

  return (
    <View style={{ gap: space[3] }}>
      {many ? (
        <>
          <SectionTitle title={t("portal.choose")} />
          {doc.options.map((o) => {
            const sel = o.id === base.id;
            const ot = optionTotals(doc, withAddons(o, sel ? addonIds : []));
            return (
              <Card
                key={o.id}
                onPress={readOnly || !onOption ? undefined : () => onOption(o.id)}
                accessibilityLabel={o.name}
                style={sel ? { borderColor: c.acc, borderWidth: component.selectedBorder } : undefined}
              >
                <RowView style={{ justifyContent: "space-between" }}>
                  <T v="heading" style={{ flex: 1 }}>
                    {o.name}
                  </T>
                  {o.recommended ? <StatusChip status="ok" label={t("ue.recommended")} /> : null}
                </RowView>
                <T v="title" tabular>
                  {money(ot.total)}
                </T>
                <T v="caption" tone="mut">
                  {activeLines(o.lines)
                    .filter((l) => !l.optional)
                    .map((l) => l.name)
                    .slice(0, 4)
                    .join(" · ")}
                </T>
              </Card>
            );
          })}
        </>
      ) : null}

      <Card>
        {many ? <T v="heading">{option.name}</T> : null}
        {/* the lines by section (own words as written, the dictionary's in the client's language) or by kind; an add-on stands in its own
            place with its switch (no separate block); a section's subtotal counts the chosen add-ons only */}
        {rows.map((r, k) => {
            if (r.type === "group") {
              return (
                <View key={`g${r.group}`} style={{ gap: space[1] }}>
                  {k > 0 ? <Divider /> : null}
                  <T v="caption" tone="mut" w="semibold">
                    {t(`ue.group.${r.group}` as DictKey)}
                  </T>
                </View>
              );
            }
            if (r.type === "section" || r.type === "other") {
              return (
                <View key={r.type === "section" ? `s${r.id}` : "other"} testID={r.type === "section" ? `est-client-section-${r.id}` : "est-client-other"} style={{ paddingLeft: r.type === "section" && r.depth ? space[4] : 0 }}>
                  <T v="caption" tone="mut" w="semibold">
                    {r.title}
                  </T>
                </View>
              );
            }
            if (r.type === "subtotal") {
              return (
                <View key={`t${k}`} testID={`est-client-subtotal-${r.id}`} style={{ gap: space[1] }}>
                  <Line label={t("est.client.subtotal", { title: r.title })} v={money(r.cents)} />
                  <Divider />
                </View>
              );
            }
            const l = act[r.i]!;
            return (
              <View key={l.id} testID={`est-client-line-${l.id}`}>
              <RowView style={{ justifyContent: "space-between", alignItems: "flex-start", minHeight: l.optional && !readOnly && onAddons ? size.hitMin : component.rowCompact, paddingLeft: r.depth ? space[4] : 0 }}>
                <View style={{ flex: 1 }}>
                  <T v="body">{l.name}</T>
                  <T v="caption" tone="mut" tabular>
                    {l.optional ? `${t("portal.addons")} · ` : ""}
                    {/* a length in feet as on the drawing — «40′ 5″ × $12.00/ft» (#1733) */}
                    {noPriceLine(l) ? shownQtyUnit(l.quantity, l.unit) : <>{shownQtyUnit(l.quantity, l.unit)} × {money(l.unitPriceCents)}{isFeetUnit(l.unit) ? `/${l.unit}` : ""}</>}
                  </T>
                </View>
                {noPriceLine(l) ? (
                  <View testID={`est-client-line-${l.id}-noprice`}>
                    <T v="caption" tone="mut">
                      {t("est.np.line")}
                    </T>
                  </View>
                ) : (
                  <T v="body" tabular>
                    {l.optional && !l.selected ? `+ ${money(tot.lineTotals[r.i] ?? 0)}` : money(tot.lineTotals[r.i] ?? 0)}
                  </T>
                )}
                {l.optional ? (
                  readOnly || !onAddons ? (
                    l.selected ? <StatusChip status="ok" label={t("est.chosen")} /> : null
                  ) : (
                    <Toggle label={l.name} on={!!l.selected} onChange={(on) => onAddons(on ? [...addonIds, l.id] : addonIds.filter((x) => x !== l.id))} />
                  )
                ) : null}
              </RowView>
              </View>
            );
        })}
        {/* a kind's group (no sections) ended with a divider; a section ends with its subtotal and its own divider */}
        {rows.at(-1)?.type === "subtotal" || rows.length === 0 ? null : <Divider />}

        {shown?.kind === "noPrice" ? null : <Line label={t("ue.subtotal")} v={money(tot.subtotal)} />}
        {tot.discount ? <Line label={t("ue.discount")} v={`−${money(tot.discount)}`} /> : null}
        {tot.tax ? <Line label={t("ue.taxLine", { rate: ppmToPctText(taxRatePpm(s.tax)) })} v={money(tot.tax)} /> : null}
        <RowView style={{ justifyContent: "space-between" }}>
          <T v="title">{totalLabel ?? t("ue.total")}</T>
          <View testID="est-client-total">
            {shown?.kind === "noPrice" ? (
              <T v="title" tone="mut">
                {t("est.np.total")}
              </T>
            ) : (
              <T v="display" tabular>
                {money(tot.total)}
              </T>
            )}
          </View>
        </RowView>
        {shown?.kind === "sum" && shown.noPrice > 0 ? (
          <View testID="est-client-total-noprice" style={{ alignItems: "flex-end" }}>
            <T v="caption" tone="mut">
              {t("est.np.part", { n: shown.noPrice })}
            </T>
          </View>
        ) : null}
        {tot.deposit ? <Line label={t("portal.depositDue")} v={money(tot.deposit)} /> : null}
      </Card>
      {/* #1304: Notes and Terms under their headings, in the body font — the client reads them before signing */}
      {typeof doc.note === "string" && doc.note.trim() ? (
        <View testID="estimate-notes" style={{ gap: space[2] }}>
          <SectionTitle title={t("est.doc.notes")} />
          <Card>
            <T v="body">{doc.note}</T>
          </Card>
        </View>
      ) : null}
      {terms?.trim() ? (
        <View testID="estimate-terms" style={{ gap: space[2] }}>
          <SectionTitle title={t("est.doc.terms")} />
          <Card>
            <T v="body">{terms}</T>
          </Card>
        </View>
      ) : null}
      <DocPagesView pages={doc.pages} />
    </View>
  );
}

function Line({ label, v }: { label: string; v: string }) {
  return (
    <RowView style={{ justifyContent: "space-between" }}>
      <T v="body" tone="mut">
        {label}
      </T>
      <T v="body" tabular>
        {v}
      </T>
    </RowView>
  );
}
