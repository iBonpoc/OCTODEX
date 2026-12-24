import { space } from "@octo/design-tokens";
import { useState } from "react";
import { FieldRow } from "@/ui/pairs";
import { View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useI18n } from "@/i18n";
import { Labeled, MoneyField, usePercentWords, useWrongNumbers, WholeField } from "@/features/fields";
import { MarkupInput } from "@/features/CompanyMarkupField";
import { FieldError, FieldHint, useRequiredForm } from "@/ui/requiredForm";
import { RequiredMark } from "@/ui/requiredMark";
import { SelectField } from "@/ui/selectField";
import { Button, TextField } from "@/ui/controls";
import { namedError } from "@/ui/floatLabelRule";
import { formatPhoneUS } from "@/ui/inputFormat";
import { NumberField } from "@/ui/numberField";
import { DateField } from "@/ui/dateField";
import { addDays, todayKey, type DayKey } from "@/features/calendar";
import { formatBps, formatCents } from "@/ui/numberInput";
import { T } from "@/ui/primitives";
import { FieldGroup, FormMain, RowView, SectionTitle } from "@/ui/surfaces";
import { SECTIONS } from "./registry";

/**
 * Input fields: a form's fields straight on the background, no card (DS §11 п.17), the field's helper action an icon inside it
 * (§11 п.18, #1411), and the number field in its four kinds (А6.2), live.
 */
export function FieldsSection() {
  const { t } = useI18n();
  const s = SECTIONS.find((x) => x.id === "fields")!;
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [cents, setCents] = useState(123450);
  const [ask, setAsk] = useState(0);
  const [bps, setBps] = useState(825);
  const [qty, setQty] = useState("2.5");
  const [date, setDate] = useState<DayKey | null>(() => addDays(todayKey(), 1));
  const [due, setDue] = useState<DayKey | null>(null);
  const [ft, setFt] = useState("12");
  const [inch, setInch] = useState("7 1/2");
  const [days, setDays] = useState(12);
  // 150 % of a deposit: the row opens with the wrong number and its words (#5065)
  const [deposit, setDeposit] = useState<number | null>(15000);
  const form = useRequiredForm();
  const nums = useWrongNumbers<"days" | "deposit">();
  const percentWords = usePercentWords();
  const [fName, setFName] = useState("");
  const [fTouched, setFTouched] = useState(false);
  const [fEmail, setFEmail] = useState("");
  const [fPhone, setFPhone] = useState("");
  const [fPrice, setFPrice] = useState("");
  const [fNote, setFNote] = useState("");
  const paste = async () => {
    const v = await Clipboard.getStringAsync().catch(() => "");
    if (v) setPhone(formatPhoneUS(v));
  };
  return (
    <View testID="showcase-fields" style={{ gap: space[3] }}>
      <SectionTitle title={`${t(s.title)} · ${s.ds}`} />
      <FieldGroup title={t("ds.fields.form")} testID="showcase-form">
        <T v="caption" tone="mut">{t("ds.fields.formHint")}</T>
        <Labeled label={t("lead.phone")}>
          <TextField
            type="phone"
            value={phone}
            onChangeText={setPhone}
            placeholder="(555) 555-0100"
            label={t("lead.phone")}
            icon="phone"
            testID="showcase-phone"
            action={{ icon: "copy", label: t("field.pastePhone"), onPress: paste, testID: "showcase-phone-paste" }}
          />
        </Labeled>
        <Labeled label={t("lead.message")}>
          <TextField
            type="note"
            value={note}
            onChangeText={setNote}
            placeholder={t("lead.messagePh")}
            testID="showcase-note"
            action={note ? { icon: "close", label: t("common.clear"), onPress: () => setNote(""), testID: "showcase-note-clear" } : undefined}
          />
        </Labeled>
        <T v="caption" tone="mut">{t("ds.fields.formMain")}</T>
        <FormMain testID="showcase-form-main">
          <Button label={t("ds.fields.formMainBtn")} full onPress={() => {}} />
        </FormMain>
      </FieldGroup>
      {/* #3430 (founder 02.12, #3478): the label inside the field goes up on focus / value — DS §11 п.5 */}
      <FieldGroup title={t("ds.fields.float")} testID="showcase-float">
        <T v="caption" tone="mut">{t("ds.fields.floatHint")}</T>
        <TextField type="name" float value={fName} onChangeText={setFName} label={t("ds.fields.floatName")} placeholder="Linda Alvarez" testID="showcase-float-name" error={fName === "" && fTouched ? t("ds.fields.floatErr") : undefined} onBlurText={() => setFTouched(true)} />
        <TextField type="email" float value={fEmail} onChangeText={setFEmail} label={t("ds.fields.floatEmail")} placeholder="linda@example.com" testID="showcase-float-email" />
        <TextField type="phone" float value={fPhone} onChangeText={setFPhone} label={t("ds.fields.floatPhone")} placeholder="(555) 555-0100" icon="phone" testID="showcase-float-phone" action={fPhone ? { icon: "close", label: t("common.clear"), onPress: () => setFPhone(""), testID: "showcase-float-phone-clear" } : undefined} />
        <TextField type="money" float value={fPrice} onChangeText={setFPrice} label={t("ds.fields.floatPrice")} prefix="$" testID="showcase-float-price" />
        <TextField type="note" float value={fNote} onChangeText={setFNote} label={t("ds.fields.floatNote")} placeholder={t("ds.fields.floatNoteEx")} testID="showcase-float-note" />
      </FieldGroup>
      {/* DS §11 п.4 (#5229): a required field — the red «*»; an optional one — no mark; a «one of» group — words, no «*» */}
      <FieldGroup title={t("ds.fields.required")} testID="showcase-required">
        <T v="caption" tone="mut">
          {t("ds.fields.requiredHint")}
          <RequiredMark on />
        </T>
        <TextField type="name" float required value={fName} onChangeText={setFName} label={t("ds.fields.floatName")} testID="showcase-required-name" />
        <TextField type="name" required value={fName} onChangeText={setFName} placeholder={t("ds.fields.floatName")} testID="showcase-required-bare" />
        <SelectField<"a"> required label={t("ds.select.unit")} value={null} items={[{ key: "a", label: "ft" }]} onChange={() => {}} testID="showcase-required-select" />
        <TextField type="phone" float value={fPhone} onChangeText={setFPhone} label={t("ds.fields.floatPhone")} />
        <FieldHint text={t("form.oneOf.reach")} testID="showcase-required-hint" />
      </FieldGroup>
      {/* DS §11 п.17 (#4728, founder 19.12 #4729): a form block is a group with its title — each field in its own frame, the label inside,
          as on every form (was #4358: rows of one card with no frames) */}
      <FieldGroup block title={`${t("ds.fields.float")} · §11 п.17`} testID="showcase-block">
        <TextField type="name" float value={fName} onChangeText={setFName} label={t("ds.fields.floatName")} placeholder="Linda Alvarez" testID="showcase-block-name" error={fName === "" && fTouched ? t("ds.fields.floatErr") : undefined} onBlurText={() => setFTouched(true)} />
        <TextField type="email" float value={fEmail} onChangeText={setFEmail} label={t("ds.fields.floatEmail")} placeholder="linda@example.com" testID="showcase-block-email" />
        <TextField type="money" float value={fPrice} onChangeText={setFPrice} label={t("ds.fields.floatPrice")} prefix="$" testID="showcase-block-price" />
      </FieldGroup>
      <FieldGroup title={t("ds.fields.title")}>
        <T v="caption" tone="mut">{t("ds.fields.hint")}</T>
        <NumberField kind="money" label={t("ds.fields.money")} unitWord={t("ds.fields.moneyWord")} cents={cents} onChange={setCents} testID="showcase-num-money" />
        <View testID="showcase-num-money-value">
          <T v="caption" tone="mut">{t("ds.fields.value", { v: formatCents(cents) })}</T>
        </View>
        {/* #5146 (DS §11 п.2а): a field that waits for a number — the warn frame and the triangle, gone with the first digit */}
        <T v="caption" tone="mut">{t("ds.fields.attention")}</T>
        <NumberField kind="money" zeroEmpty label={t("est.row.price")} unitWord={t("ds.fields.moneyWord")} cents={ask} onChange={setAsk} attention={ask === 0 ? t("est5146.askPrice") : undefined} testID="showcase-num-attention" />
        <NumberField kind="percent" label={t("ds.fields.percent")} unitWord={t("ds.fields.pctWord")} bps={bps} onChange={setBps} testID="showcase-num-percent" />
        <View testID="showcase-num-percent-value">
          <T v="caption" tone="mut">{t("ds.fields.value", { v: `${formatBps(bps)} %` })}</T>
        </View>
        <NumberField kind="qty" label={t("ds.fields.qty")} unit="ft" unitWord={t("ds.fields.qtyWord")} qty={qty} onChange={setQty} testID="showcase-num-qty" />
        <NumberField kind="integer" label={t("ds.fields.integer")} value={days} onChange={setDays} testID="showcase-num-integer" />
        {/* #2455: a field of a totals row hands its screen's total to the iPhone keyboard's bar */}
        <T v="caption" tone="mut">{t("ds.fields.totalBar")}</T>
        <MoneyField unit a11yLabel={t("ds.fields.money")} cents={cents} onChange={setCents} barNote={`${t("ue.total")} ${formatCents(cents)}`} />
        {/* DS А7: a day in a form — the row, «Сегодня · Завтра» and the calendar open under it; the second one may be empty */}
        <DateField label={t("ds.fields.date")} value={date} onChange={setDate} testID="showcase-date" />
        <DateField label={t("ds.fields.due")} value={due} onChange={setDue} optional testID="showcase-due" />
        {/* two narrow fields in one row (#1990): the unit stays inside its own frame on a phone */}
        <T v="caption" tone="mut">{t("ds.fields.narrow")}</T>
        {/* #5065: the narrow fields of «Новые сметы» — the wrong one in a red frame, the words under the whole row */}
        <RowView style={{ gap: space[2], alignItems: "flex-start" }}>
          <View style={{ flex: 1, minWidth: 0 }} testID="showcase-num-row-days">
            <WholeField label={t("co.validDays")} suffix={t("co.validDaysUnit")} a11yLabel={t("co.validDaysA11y")} value={days} min={1} max={180} onChange={setDays} onBad={nums.on("days")} place={form.field("days")} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <MarkupInput label={t("company.depositPct")} bps={deposit} maxBps={10000} emptyWord={t("ue.none").toLowerCase()} onChange={setDeposit} onBad={nums.on("deposit")} place={form.field("deposit")} wordsBelow testID="showcase-num-row-deposit" />
          </View>
        </RowView>
        {nums.wrong.days ? <FieldError text={namedError(t("co.validDays"), t("num.bad.wholeIn", { min: 1, max: 180 }))} testID="showcase-num-row-days-bad" /> : null}
        {nums.wrong.deposit ? <FieldError text={namedError(t("company.depositPct"), percentWords(nums.wrong.deposit === "over", 10000))} testID="showcase-num-row-deposit-bad" /> : null}
        {/* FieldRow (#2350): a pair in one row while each keeps `component.pair.fieldMin`, a column on a narrower screen */}
        <FieldRow testID="showcase-num-narrow">
          <NumberField kind="qty" label={t("ds.fields.ft")} unit="ft" unitWord={t("ds.fields.qtyWord")} qty={ft} onChange={setFt} testID="showcase-num-ft" />
          <NumberField kind="qty" label={t("ds.fields.in")} unit="in" unitWord={t("ds.fields.inWord")} qty={inch} onChange={setInch} testID="showcase-num-in" />
        </FieldRow>
      </FieldGroup>
    </View>
  );
}
