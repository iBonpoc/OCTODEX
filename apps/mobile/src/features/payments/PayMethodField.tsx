/**
 * #4858 PR3б-2 (этап 0 — 7890215112 п.3; DS А2 — `SelectField`, a segment is 2–3 places and not a form's value): «Способ ⌄» of a
 * payment — «Принять оплату», the deposit, the visit. The list — `payPicks` (card · cash · check · the company's switched-on ways ·
 * «Другое…»); «Другое…» asks its name right under it (the server takes no «Other» without one).
 * #4573: no way is picked beforehand — the button leads to the field; a card is one's own terminal, the app charges nothing (said
 * under the field).
 */
import { useState } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import type { Company } from "@/data/types";
import { useI18n } from "@/i18n";
import { TextField } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { SelectField } from "@/ui/selectField";
import type { FieldBinding, Problem, RequiredForm } from "@/ui/requiredForm";
import { PAY_LABEL_MAX, payPicks, payWayProblem, PICK_OTHER, pickedMethod, type PayPick, type PickedWay } from "./payWays";

export interface PayWayState {
  /** the way as the store takes it, or what is missing */
  pick: PickedWay;
  /** for `form.submit`: nothing is recorded without a way (and the name of «Другое…») */
  problems: Problem[];
  /** a new payment: nothing picked */
  reset: () => void;
  /** for `<PayMethodField {...way.field} />` */
  field: Pick<PayMethodFieldProps, "picks" | "value" | "onChange" | "otherName" | "onOtherName" | "wayField" | "nameField">;
}

/** «Способ ⌄» of a payment with its rule — the one state of the sheet, the visit and the deposit (#4573) */
export function usePayWay(payment: Company["payment"] | undefined, form: RequiredForm): PayWayState {
  const { t } = useI18n();
  const [value, setValue] = useState("");
  const [otherName, setOtherName] = useState("");
  const picks = payPicks(payment, t);
  const pick = pickedMethod(picks, value, otherName);
  const problem = payWayProblem(pick, t);
  const wayField = form.field("pay-way");
  return {
    pick,
    problems: problem ? [problem] : [],
    reset: () => {
      setValue("");
      setOtherName("");
    },
    field: {
      picks,
      value,
      onChange: (k) => {
        setValue(k);
        wayField.clear();
      },
      otherName,
      onOtherName: setOtherName,
      wayField,
      nameField: form.field("pay-name"),
    },
  };
}

interface PayMethodFieldProps {
  /** where the button leads while no way is picked */
  wayField: FieldBinding;
  /** #5065: `form.field(id)` of the name — where the button leads while «Другое…» has none */
  nameField: FieldBinding;
  picks: PayPick[];
  value: string;
  onChange: (key: string) => void;
  otherName: string;
  onOtherName: (name: string) => void;
  label: string;
  testID: string;
}

export function PayMethodField({ picks, value, onChange, otherName, onOtherName, label, testID, wayField, nameField }: PayMethodFieldProps) {
  const { t } = useI18n();
  return (
    <View style={{ gap: space[3] }}>
      <SelectField<string> testID={testID} label={label} value={picks.some((p) => p.key === value) ? value : null} onChange={onChange} items={picks.map((p) => ({ key: p.key, label: p.name, ...(p.own ? { own: true } : {}) }))} field={wayField} required />
      {value === "card" ? (
        <View testID={`${testID}-card-note`}>
          <T v="caption" tone="mut">
            {t("pay.cardOwnHint")}
          </T>
        </View>
      ) : null}
      {value === PICK_OTHER ? (
        <View testID={`${testID}-other`} style={{ gap: space[1] }}>
          <TextField type="title" label={t("pay.otherName")} placeholder={t("pay.otherName")} value={otherName} onChangeText={(v) => onOtherName(v.slice(0, PAY_LABEL_MAX))} field={nameField} testID={`${testID}-name`} required />
          {/* rule 33 (design review): why nothing is recorded yet — right where it is fixed */}
          {otherName.trim() || nameField.error ? null : <T v="caption" tone="mut">{t("pay.otherNameWhy")}</T>}
        </View>
      ) : null}
    </View>
  );
}
