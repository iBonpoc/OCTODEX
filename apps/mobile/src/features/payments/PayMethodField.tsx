/**
 * #4858 PR3б-2 (этап 0 — 7890215112 п.3; DS А2 — `SelectField`, a segment is 2–3 places and not a form's value): «Способ ⌄» of a
 * payment — «Принять оплату», the deposit, the visit. The list — `payPicks` (card · cash · check · the company's switched-on ways ·
 * «Другое…»); «Другое…» asks its name right under it (the server takes no «Other» without one).
 */
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { TextField } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { SelectField } from "@/ui/selectField";
import type { FieldBinding } from "@/ui/requiredForm";
import { PAY_LABEL_MAX, PICK_OTHER, type PayPick } from "./payWays";

export function PayMethodField({ picks, value, onChange, otherName, onOtherName, label, testID, nameField }: {
  /** #5065: `form.field(id)` of the name — where the sheet's button leads while «Другое…» has none */
  nameField?: FieldBinding;
  picks: PayPick[];
  value: string;
  onChange: (key: string) => void;
  otherName: string;
  onOtherName: (name: string) => void;
  label: string;
  testID: string;
}) {
  const { t } = useI18n();
  return (
    <View style={{ gap: space[3] }}>
      <SelectField<string> testID={testID} label={label} value={picks.some((p) => p.key === value) ? value : null} onChange={onChange} items={picks.map((p) => ({ key: p.key, label: p.name, ...(p.own ? { own: true } : {}) }))} />
      {value === PICK_OTHER ? (
        <View testID={`${testID}-other`} style={{ gap: space[1] }}>
          <TextField type="title" label={t("pay.otherName")} placeholder={t("pay.otherName")} value={otherName} onChangeText={(v) => onOtherName(v.slice(0, PAY_LABEL_MAX))} field={nameField} testID={nameField ? `${testID}-name` : undefined} />
          {/* rule 33 (design review): why «Записать» is off — right where it is fixed */}
          {otherName.trim() || nameField?.error ? null : <T v="caption" tone="mut">{t("pay.otherNameWhy")}</T>}
        </View>
      ) : null}
    </View>
  );
}
