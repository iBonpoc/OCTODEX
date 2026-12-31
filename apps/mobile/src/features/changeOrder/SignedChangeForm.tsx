/**
 * #5522: the ready part of the «Изменение заказа» sheet when a module's drawing of a SIGNED estimate was changed: what comes off (or on) with its sum, and
 * «Оставить за материалы». The lines are read only — they are the signed estimate's own (the founder's answer to question 51: the whole sum, with the
 * discount); what a person decides is the one number. Shared parts only (rule 29). The words — signedChangeWords.ts.
 */
import { router } from "expo-router";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { Banner } from "@/ui/banner";
import { Collapsible } from "@/ui/collapsible";
import { NumberField } from "@/ui/numberField";
import type { FieldBinding } from "@/ui/requiredForm";
import { T } from "@/ui/primitives";
import { StatusNote } from "@/ui/statusNote";
import { SumRow } from "@/ui/sumRow";
import { Card } from "@/ui/surfaces";
import { signedLineCents, type SignedChangeDoc } from "./signedChange";
import { boughtText, byCents, madeLineText, ownDocText, signedNotes, type Bought } from "./signedChangeWords";

export function SignedChangeForm({ title, doc, drifted, bought, keep, onKeep, onPutKeep, onBadKeep, keepField }: {
  /** «Убрать D3» — the module's words */
  title: string;
  doc: SignedChangeDoc;
  drifted: boolean;
  bought: readonly Bought[];
  keep: number;
  onKeep: (cents: number) => void;
  /** the cursor into the field: the warning's one way out (rule 33) */
  onPutKeep: () => void;
  onBadKeep: (on: boolean) => void;
  keepField: FieldBinding;
}) {
  const { t, money } = useI18n();
  const signed = (cents: number) => `${cents < 0 ? "−" : cents > 0 ? "+" : ""}${money(Math.abs(cents))}`;
  const work = doc.lines.filter((l) => l.made?.role !== "keep"), kept = doc.lines.filter((l) => l.made?.role === "keep");
  const { paid, zero } = byCents(work);
  const row = (l: SignedChangeDoc["lines"][number]) => <SumRow key={l.id} testID={`chg-made-${l.id}`} label={madeLineText(t, l, money)} value={signed(signedLineCents(l))} />;
  return (
    <View testID="chg-made" style={{ gap: space[3] }}>
      {bought.length ? <Banner tone="warn" testID="chg-bought" title={t("chg.sig.bought", { list: boughtText(bought) })} hint={t("chg.sig.boughtHint")} action={{ label: t("chg.sig.putKeep"), onPress: onPutKeep }} /> : null}
      {signedNotes(t, doc, drifted).map((n) => (
        <StatusNote key={n.id} testID={`chg-note-${n.id}`} tone={n.tone} action={n.prices ? { label: t("chg.sig.openPrices"), onPress: () => router.push("/catalog"), testID: "chg-open-prices" } : undefined}>
          {n.text}
        </StatusNote>
      ))}
      {/* the heading's row is 44 high by itself: no more room over it */}
      <Card style={{ paddingTop: 0 }}>
        <Collapsible testID="chg-made-lines" title={title} value={signed(work.reduce((a, l) => a + signedLineCents(l), 0))}>
          <View style={{ gap: space[2] }}>
            {paid.map(row)}
            {zero.length ? <Collapsible testID="chg-made-zero" title={t("chg.sig.zero")} count={zero.length}><View style={{ gap: space[2] }}>{zero.map(row)}</View></Collapsible> : null}
          </View>
        </Collapsible>
        {kept.map(row)}
        {doc.taxCents ? <SumRow label={t("chg.tax")} value={signed(doc.taxCents)} testID="chg-made-tax" /> : null}
        <SumRow strong label={t("chg.total")} value={signed(doc.amountCents)} testID="chg-made-total" />
        <View testID="chg-own-doc"><T v="caption" tone="mut">{ownDocText(t, doc.amountCents)}</T></View>
      </Card>
      {doc.keepMaxCents > 0 ? <NumberField kind="money" label={t("chg.sig.keepField")} cents={keep} zeroEmpty onChange={onKeep} onBad={onBadKeep} hint={t("chg.sig.keepHint")} field={keepField} testID="chg-keep" /> : null}
    </View>
  );
}
