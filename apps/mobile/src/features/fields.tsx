/** Number inputs on top of TextField: the user types freely, the value is parsed by the engine. */
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Platform, View } from "react-native";
import { space } from "@octo/design-tokens";
import { ppmToPctText } from "@octo/estimating-engine";
import { MAX_BPS, finished, needsResync, parseBps, parseBpsUpTo, parseCents, parseQuantity, parseQuantityAboveZero, parseRate, parseWholeIn, typedEvent, typedValue, valueBefore, type Parsed, type TypedEvent } from "@/ui/numberInput";
import { useI18n } from "@/i18n";
import { labelInside, registerFloatField, TextField } from "@/ui/controls";
import { NumberBar } from "@/ui/numberField";
import { T } from "@/ui/primitives";
import type { FieldBinding } from "@/ui/requiredForm";
import { requiredOf } from "@/ui/requiredLogic";
import { CaptionedCtx } from "@/ui/requiredCtx";
import { RequiredMark } from "@/ui/requiredMark";
import { useFieldColumn } from "@/ui/surfaces";

export function Labeled({ label, children, flex = 1, required }: { label: string; children: ReactNode; flex?: number; /** #5229: for a control that cannot say it itself; a field with `required` / a form binding is seen */ required?: boolean }) {
  // in a column of fields (`FieldGroup`) the field takes its own height; in a row it shares the width (#1411)
  const column = useFieldColumn();
  // #3760 wave 1 (DS §11 п.5): one text field — its label goes inside it and moves up (the floating label); no caption over it
  const inside = labelInside(label, children, required);
  if (inside) return <View style={{ flex: column ? undefined : flex }}>{inside}</View>;
  return (
    <View style={{ flex: column ? undefined : flex, gap: space[1] }}>
      <Captioned label={label} required={required}>
        {children}
      </Captioned>
    </View>
  );
}

/** the caption over a control with the «*» of a required one (DS §11 п.4, #5229) */
function Captioned({ label, children, required }: { label: string; children: ReactNode; required?: boolean }) {
  const star = required || requiredOf(children);
  return (
    <>
      <T v="caption" tone="mut">
        {label}
        <RequiredMark on={star} />
      </T>
      <CaptionedCtx.Provider value={star}>{children}</CaptionedCtx.Provider>
    </>
  );
}

/** a field of a sheet's form: as `Labeled`, but it takes its own height (no sharing of a row's width) */
export function CaptionField({ label, children, required }: { label: string; children: ReactNode; required?: boolean }) {
  const inside = labelInside(label, children, required);
  if (inside) return inside;
  return (
    <View style={{ gap: space[1] }}>
      <Captioned label={label} required={required}>
        {children}
      </Captioned>
    </View>
  );
}

const centsToText = (c: number) => (c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2));
const centsOrBlank = (c: number) => (c === 0 ? "" : centsToText(c));
const bpsToText = (b: number) => String(b / 100);
const bpsOrBlank = (b: number) => (b === 0 ? "" : bpsToText(b));
const rateOrBlank = (p: number) => (p === 0 ? "" : ppmToPctText(p));

/** what a field in a totals row takes (DS §8.7а): the word read by the screen reader (the row's word is not tied to the field), its unit
 *  in the field («$» before, «%» after), the focus asked for when the person picks «%» or «$» (the text is selected — typed over) */
type InRow = {
  a11yLabel?: string;
  unit?: boolean;
  /** the row says «%» or «$» itself (`ModePick`): no sign in the field (#5571) */
  signless?: boolean;
  focusNow?: number;
  /** #2455: the field is typed in / left — the screen keeps the new total in sight while the keyboard hides its bar */
  onTyping?: (on: boolean) => void;
  /** #2455: «Итого $794.49» for the iOS keyboard's own bar (`totalWhileTyping` = "bar"): the word shows above the keys, live */
  barNote?: string;
  /** #5051: what is typed, for the screen's stop of «Отправить» / «Готово» (features/estimate/typedRows) */
  onTyped?: (e: TypedEvent) => void;
  /** #5051: `form.field(id)` — where a stopped press scrolls and puts the cursor */
  place?: FieldBinding;
  /** #5051: the words of a wrong text are said by the screen under the whole row (narrow fields side by side); the frame is red here */
  wordsBelow?: boolean;
};

/** the iOS keyboard's bar with the screen's total in the middle («Готово» on the right); none elsewhere (the screen's own note) */
function useTotalBar(note: string | undefined) {
  const id = `tot-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const on = Platform.OS === "ios" && !!note;
  return { accessoryID: on ? id : undefined, bar: on ? <NumberBar id={id} arrows={false} note={note} /> : null };
}

/** #869: the text is not the value now (it did not move); `over` — it is a number past the ceiling (the words say the ceiling, #5051) */
export type OnBad = (bad: boolean, over: boolean) => void;

/** #5051, #5065: which number fields of a form hold a text that is not the value — its main button leads to them (`form.submit`), nothing
 *  goes on the value that stood before. `on(key)` — the field's `onBad` (stable per key); a field that leaves the screen holds nothing */
export function useWrongNumbers<K extends string>() {
  const [wrong, setWrong] = useState<Partial<Record<K, "bad" | "over">>>({});
  const ons = useRef<Partial<Record<K, OnBad>>>({});
  const on = useCallback((k: K): OnBad => {
    const have = ons.current[k];
    if (have) return have;
    const f: OnBad = (bad, over) =>
      setWrong((x) => {
        const v = bad ? (over ? "over" : "bad") : undefined;
        if (x[k] === v) return x;
        const { [k]: _was, ...rest } = x;
        return (v ? { ...rest, [k]: v } : rest) as Partial<Record<K, "bad" | "over">>;
      });
    ons.current[k] = f;
    return f;
  }, []);
  return { wrong, on, any: Object.keys(wrong).length > 0 };
}

/**
 * #869: a money or percent field reads the text the way NumberField does (DS А6.2, `ui/numberInput.ts`): «12,50» is 12.50 (an
 * iPhone in a region with a decimal comma), «1,250.00» is 1250; «-5», «1e5», «abc» or a percent above the ceiling is not the value:
 * the value from before this typing comes back (`valueBefore`, #3325). An unfinished «12,» is 12. Empty is `emptyValue` (a sum's 0);
 * none — an error (a quantity, #5065). A right text left is shown as it was taken: «1,000» of a percent is «1» (#5065).
 *
 * #5051, the person leaves a wrong text:
 * - a field of a form or a sheet keeps it, with the error under it, as NumberField does: a press on the button takes the focus out
 *   first, and the button acted on the old value in that same press (a 150 % bill was issued);
 * - in a totals row (`row`) the kept value is shown again; the screen is told (`onTyped`) — it says what is kept and stops the send.
 */
export function useParsedNumber<V>({ value, toText, parse, emptyValue, onChange, onClear, onBad, onTyped, row = false }: { /** #5516: the field emptied by hand is «not written», not `emptyValue` */ onClear?: () => void; value: V; toText: (v: V) => string; parse: (s: string) => Parsed<V>; emptyValue: V | undefined; onChange: (v: V) => void; onBad?: OnBad; onTyped?: (e: TypedEvent) => void; row?: boolean }) {
  const [text, setText] = useState(() => toText(value));
  /** left with an unfinished «.»: said as an error only then */
  const [left, setLeft] = useState(false);
  const [from] = useState(() => valueBefore(value));
  const said = finished(text, parse);
  const tell = useRef(onTyped);
  tell.current = onTyped;
  useEffect(() => {
    if (from.returned(value)) return;
    // external change (catalog pick, undo) → show it; keep what the person is typing when it says the same value
    if (needsResync(said, value, emptyValue)) {
      from.setOutside(value);
      setText(toText(value));
      tell.current?.("right");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const tellBad = useRef(onBad);
  tellBad.current = onBad;
  // the field goes (the row is off, «%» → «$», a removed line): its text with it
  useEffect(
    () => () => {
      tell.current?.("right");
      tellBad.current?.(false, false);
    },
    [],
  );
  // the screen must not act on the saved value while the text does not say it (a sheet's button goes off)
  const needed = said.state === "empty" && emptyValue === undefined;
  const off = said.state === "bad" || needed;
  const over = said.state === "bad" && !!said.over;
  useEffect(() => {
    onBad?.(off, over);
  }, [off, over, onBad]);
  return {
    text,
    bad: parse(text).state === "bad" || needed || (left && off),
    over,
    enter: () => {
      from.enter(value);
      tell.current?.("enter");
    },
    leave: () => {
      if (off && !row) return setLeft(true);
      tell.current?.("left");
      if (off) setText(toText(value));
      else if (said.state === "ok") setText(toText(said.value));
    },
    set: (s: string) => {
      from.typing(text, s, value);
      setText(s);
      setLeft(false);
      const now = finished(s, parse);
      if (onClear && now.state === "empty") {
        onClear();
        tell.current?.(typedEvent(s, parse));
        return;
      }
      const v = typedValue(now, emptyValue);
      const to = v !== undefined ? { v } : from.giveBack(value);
      if (to) onChange(to.v);
      tell.current?.(typedEvent(s, parse));
    },
  };
}

/** the field's place in the form of its screen (the scroll and the focus of a stopped press); the words are said below the row */
const placeOf = (f?: FieldBinding): FieldBinding | undefined => f && { ...f, error: undefined };

/** what is wrong with a percent: past the ceiling, or not a percent (how to write it) */
export function usePercentWords() {
  const { t } = useI18n();
  return (over: boolean, maxBps?: number) => (maxBps === undefined ? (over ? t("num.bad.over", { max: MAX_BPS / 100 }) : t("num.bad.percent")) : t(over ? "num.bad.over" : "num.bad.percentMax", { max: maxBps / 100 }));
}

export function MoneyField({ zeroEmpty, cents, onChange, onClear, placeholder, big, label, float, testID, a11yLabel, unit, signless, focusNow, onTyping, barNote, onBad, onTyped, place, wordsBelow, error, required }: { required?: boolean; /** #5516: the field emptied by hand — «not written»; without it an empty field is 0 */ onClear?: () => void; /** a new record: nothing is typed yet — the field is empty, not «0»; a typed zero stays */ zeroEmpty?: boolean; /** #5065: the screen's words for a right sum that does not fit («Не больше $3,000.00») */ error?: string; cents: number; onChange: (c: number) => void; placeholder?: string; /** the one sum of a sheet, large with «$» (#2217) */ big?: boolean; label?: string; /** #3760: `label` inside the field (DS §11 п.5; `Labeled` sets it) */ float?: boolean; testID?: string; /** #869: the text is not a sum now (the value did not move) */ onBad?: OnBad } & InRow) {
  const { t } = useI18n();
  const f = useParsedNumber({ value: cents, toText: zeroEmpty ? centsOrBlank : centsToText, parse: parseCents, emptyValue: 0, onChange, onClear, onBad, onTyped, row: unit });
  const tb = useTotalBar(barNote);
  return (
    <>
      <TextField type="money" value={f.text} onChangeText={f.set} placeholder={placeholder ?? (zeroEmpty || float ? "" : "0")} big={big} prefix={big || (unit && !signless) ? "$" : undefined} label={label} float={float} selectOnFocus={big || unit} testID={testID} a11yLabel={a11yLabel} focusNow={focusNow} invalid={f.bad && wordsBelow} error={f.bad && !unit && !wordsBelow ? t("num.bad.money") : error} onFocus={() => { f.enter(); onTyping?.(true); }} onBlurText={() => { f.leave(); onTyping?.(false); }} accessoryID={tb.accessoryID} field={unit || wordsBelow ? placeOf(place) : place} required={required} />
      {tb.bar}
    </>
  );
}

export function PctField({ zeroEmpty, bps, onChange, placeholder, label, float, a11yLabel, unit, signless, focusNow, onTyping, barNote, maxBps, onBad, onTyped, place, wordsBelow, testID, error, required }: { required?: boolean; /** nothing there is an empty field, not «0», as `MoneyField` */ zeroEmpty?: boolean; /** #5065: the screen's words for a right percent that does not fit, as `MoneyField` */ error?: string; bps: number; onChange: (b: number) => void; placeholder?: string; testID?: string; /** #3760: the label inside the field (DS §11 п.5; `Labeled` sets both) */ label?: string; float?: boolean; /** #869: the ceiling (10000 = 100 %); above it is an error, not a cut */ maxBps?: number; /** #869: the text is not a percent now */ onBad?: OnBad } & InRow) {
  const words = usePercentWords();
  const f = useParsedNumber({ value: bps, toText: zeroEmpty ? bpsOrBlank : bpsToText, parse: (s) => (maxBps === undefined ? parseBps(s) : parseBpsUpTo(s, maxBps)), emptyValue: 0, onChange, onBad, onTyped, row: unit });
  const tb = useTotalBar(barNote);
  return (
    <>
      <TextField type="percent" value={f.text} onChangeText={f.set} placeholder={placeholder ?? (zeroEmpty || float ? "" : "0")} label={label} float={float} suffix={unit && !signless ? "%" : undefined} selectOnFocus={unit} a11yLabel={a11yLabel} focusNow={focusNow} testID={testID} invalid={f.bad && wordsBelow} error={f.bad && !unit && !wordsBelow ? words(f.over, maxBps) : error} onFocus={() => { f.enter(); onTyping?.(true); }} onBlurText={() => { f.leave(); onTyping?.(false); }} accessoryID={tb.accessoryID} field={unit || wordsBelow ? placeOf(place) : place} required={required} />
      {tb.bar}
    </>
  );
}

/** #1219: a tax rate with up to four decimals (8.875 %, 10.2575 %) in ppm. For the estimate editor: the value is
 *  taxRatePpm(s.tax), onChange — setSettings({ tax: taxWithRatePpm(s.tax, p) }) (ratePpm and its basis points together).
 *  A text that is not a rate (letters, above 100 %, more than four decimals) does not change the rate: with `onTyped` the screen says
 *  it under the row, else the field does; on leaving it shows the rate that is saved (never a number that is not). */
export function RatePctField({ ppm, onChange, placeholder, a11yLabel, unit, focusNow, onTyping, barNote, onTyped, place, label, testID, onBad, invalid, required }: { ppm: number; onChange: (p: number) => void; placeholder?: string; /** #5154: a field of a form — the label inside it, no rate stands as an empty field (never «0»), the words of a wrong text are the screen's (`onBad`, `invalid`) */ label?: string; testID?: string; onBad?: OnBad; invalid?: boolean; required?: boolean } & InRow) {
  const { t } = useI18n();
  const form = label !== undefined;
  const f = useParsedNumber({ value: ppm, toText: form ? rateOrBlank : ppmToPctText, parse: parseRate, emptyValue: 0, onChange, onTyped, onBad, row: !form });
  const tb = useTotalBar(barNote);
  return (
    <>
      <TextField type="percent" value={f.text} onChangeText={f.set} placeholder={placeholder ?? (form ? "" : "0")} label={label} float={form} testID={testID} required={required} invalid={form ? f.bad || invalid : undefined} error={f.bad && !onTyped && !form ? (f.over ? t("num.bad.over", { max: 100 }) : t("ue.taxRateHint")) : undefined} onFocus={() => { f.enter(); onTyping?.(true); }} onBlurText={() => { f.leave(); onTyping?.(false); }} suffix={unit ? "%" : undefined} selectOnFocus={unit} a11yLabel={a11yLabel} focusNow={focusNow} accessoryID={tb.accessoryID} field={placeOf(place)} />
      {tb.bar}
    </>
  );
}

/** a text the field itself showed is never an error: an older value past today's ends does not stop the form until it is typed over */
const orStored = <V,>(value: V, toText: (v: V) => string, parse: (s: string) => Parsed<V>) => (s: string): Parsed<V> => (s !== "" && s === toText(value) ? { state: "ok", value } : parse(s));

const sameText = (q: string) => q;
/**
 * #5065: the narrow quantity at the end of a line (an order to a supplier, a part of a kit, what has come). A text that is not a
 * quantity does not change it, and the screen's button leads here (`onBad`, `place`); the frame is red, the words are the screen's, under
 * the whole line (`wordsBelow` of the others). `optional` — it may stand empty («nothing has come»), and zero is an answer.
 */
export function QtyField({ qty, onChange, onBad, place, optional, a11yLabel }: { qty: string; onChange: (q: string) => void; onBad: OnBad; place: FieldBinding; optional?: boolean; a11yLabel: string }) {
  const f = useParsedNumber<string>({ value: qty, toText: sameText, parse: orStored(qty, sameText, optional ? parseQuantity : parseQuantityAboveZero), emptyValue: optional ? "" : undefined, onChange, onBad });
  return <TextField type="number" float={false} value={f.text} onChangeText={f.set} placeholder={optional ? "0" : "1"} a11yLabel={a11yLabel} invalid={f.bad} onFocus={f.enter} onBlurText={f.leave} field={placeOf(place)} />;
}

/** #5065: a whole number of the settings with its ends («Действует, дней»), one of the narrow fields of a row: as `QtyField`, the words
 *  are under the row. It used to take the beginning of any text («45x» — 45) and cut it to the end («200» — 180) without a word */
export function WholeField({ value, min, max, onChange, onBad, place, label, suffix, a11yLabel }: { value: number; min: number; max: number; onChange: (n: number) => void; onBad: OnBad; place: FieldBinding; label: string; suffix?: string; a11yLabel?: string }) {
  const f = useParsedNumber<number>({ value, toText: String, parse: orStored(value, String, (s) => parseWholeIn(s, min, max)), emptyValue: undefined, onChange, onBad });
  return <TextField type="integer" float label={label} suffix={suffix} a11yLabel={a11yLabel} value={f.text} onChangeText={f.set} invalid={f.bad} onFocus={f.enter} onBlurText={f.leave} field={placeOf(place)} />;
}

// #3760: a sum and a percent are one TextField inside — a caption over them goes inside the field (DS §11 п.5)
registerFloatField(MoneyField, PctField);
