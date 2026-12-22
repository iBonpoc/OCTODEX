/** Number inputs on top of TextField: the user types freely, the value is parsed by the engine. */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Platform, View } from "react-native";
import { space } from "@octo/design-tokens";
import { parseQty, ppmToPctText } from "@octo/estimating-engine";
import { MAX_BPS, finished, needsResync, parseBps, parseBpsUpTo, parseCents, parseRate, typedEvent, typedValue, valueBefore, type Parsed, type TypedEvent } from "@/ui/numberInput";
import { useI18n } from "@/i18n";
import { labelInside, registerFloatField, TextField } from "@/ui/controls";
import { NumberBar } from "@/ui/numberField";
import { withOptional } from "@/ui/floatLabelRule";
import { T } from "@/ui/primitives";
import type { FieldBinding } from "@/ui/requiredForm";
import { useFieldColumn } from "@/ui/surfaces";

export function Labeled({ label: word, children, flex = 1, optional }: { label: string; children: ReactNode; flex?: number; /** #3760 (DS §11 п.4): « · необязательно» after the label (`isOptionalField`) */ optional?: boolean }) {
  // in a column of fields (`FieldGroup`) the field takes its own height; in a row it shares the width (#1411)
  const column = useFieldColumn();
  const { t } = useI18n();
  const label = withOptional(word, optional, t("w3760.optional"));
  // #3760 wave 1 (DS §11 п.5): one text field — its label goes inside it and moves up (the floating label); no caption over it
  const inside = labelInside(label, children);
  if (inside) return <View style={{ flex: column ? undefined : flex }}>{inside}</View>;
  return (
    <View style={{ flex: column ? undefined : flex, gap: space[1] }}>
      <T v="caption" tone="mut">
        {label}
      </T>
      {children}
    </View>
  );
}

const centsToText = (c: number) => (c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2));
const bpsToText = (b: number) => String(b / 100);

/** the parts quantity: a text that is not a number keeps the last value */
function useSynced<T>(value: T, toText: (v: T) => string, parse: (s: string) => T | null, onChange: (v: T) => void) {
  const [text, setText] = useState(() => toText(value));
  useEffect(() => {
    // external change (catalog pick, undo) → show it; keep what the user is typing when it parses to the same value
    if (parse(text) !== value) setText(toText(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return {
    text,
    set: (s: string) => {
      setText(s);
      const v = parse(s);
      if (v !== null) onChange(v);
    },
  };
}

/** what a field in a totals row takes (DS §8.7а): the word read by the screen reader (the row's word is not tied to the field), its unit
 *  in the field («$» before, «%» after), the focus asked for when the person picks «%» or «$» (the text is selected — typed over) */
type InRow = {
  a11yLabel?: string;
  unit?: boolean;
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
type OnBad = (bad: boolean, over: boolean) => void;

/**
 * #869: a money or percent field reads the text the way NumberField does (DS А6.2, `ui/numberInput.ts`): «12,50» is 12.50 (an
 * iPhone in a region with a decimal comma), «1,250.00» is 1250; «-5», «1e5», «abc» or a percent above the ceiling is not the value:
 * the value from before this typing comes back (`valueBefore`, #3325). An unfinished «12,» is 12. Empty is 0.
 *
 * #5051, the person leaves a wrong text:
 * - a field of a form or a sheet keeps it, with the error under it, as NumberField does: a press on the button takes the focus out
 *   first, and the button acted on the old value in that same press (a 150 % bill was issued);
 * - in a totals row (`row`) the kept value is shown again; the screen is told (`onTyped`) — it says what is kept and stops the send.
 */
function useParsedNumber({ value, toText, parse, onChange, onBad, onTyped, row = false }: { value: number; toText: (v: number) => string; parse: (s: string) => Parsed<number>; onChange: (v: number) => void; onBad?: OnBad; onTyped?: (e: TypedEvent) => void; row?: boolean }) {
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
    if (needsResync(said, value, 0)) {
      from.setOutside(value);
      setText(toText(value));
      tell.current?.("right");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  // the field goes (the row is off, «%» → «$»): its text with it
  useEffect(() => () => tell.current?.("right"), []);
  // the screen must not act on the saved value while the text does not say it (a sheet's button goes off)
  const off = said.state === "bad";
  const over = said.state === "bad" && !!said.over;
  useEffect(() => {
    onBad?.(off, over);
  }, [off, over, onBad]);
  return {
    text,
    bad: parse(text).state === "bad" || (left && off),
    over,
    enter: () => {
      from.enter(value);
      tell.current?.("enter");
    },
    leave: () => {
      if (off && !row) return setLeft(true);
      tell.current?.("left");
      if (off || parse(text).state === "partial") setText(toText(value));
    },
    set: (s: string) => {
      from.typing(text, s, value);
      setText(s);
      setLeft(false);
      const v = typedValue(finished(s, parse));
      const to = v !== null ? { v } : from.giveBack(value);
      if (to) onChange(to.v);
      tell.current?.(typedEvent(s, parse));
    },
  };
}

/** the field's place in the form of its screen (the scroll and the focus of a stopped press); its words are its own */
const placeOf = (f?: FieldBinding): FieldBinding | undefined => f && { ...f, error: undefined };

export function MoneyField({ cents, onChange, placeholder, big, label, float, testID, a11yLabel, unit, focusNow, onTyping, barNote, onBad, onTyped, place, wordsBelow }: { cents: number; onChange: (c: number) => void; placeholder?: string; /** the one sum of a sheet, large with «$» (#2217) */ big?: boolean; label?: string; /** #3760: `label` inside the field (DS §11 п.5; `Labeled` sets it) */ float?: boolean; testID?: string; /** #869: the text is not a sum now (the value did not move) */ onBad?: OnBad } & InRow) {
  const { t } = useI18n();
  const f = useParsedNumber({ value: cents, toText: centsToText, parse: parseCents, onChange, onBad, onTyped, row: unit });
  const tb = useTotalBar(barNote);
  return (
    <>
      <TextField type="money" value={f.text} onChangeText={f.set} placeholder={placeholder ?? "0"} big={big} prefix={big || unit ? "$" : undefined} label={label} float={float} selectOnFocus={big || unit} testID={testID} a11yLabel={a11yLabel} focusNow={focusNow} invalid={f.bad && wordsBelow} error={f.bad && !unit && !wordsBelow ? t("num.bad.money") : undefined} onFocus={() => { f.enter(); onTyping?.(true); }} onBlurText={() => { f.leave(); onTyping?.(false); }} accessoryID={tb.accessoryID} field={placeOf(place)} />
      {tb.bar}
    </>
  );
}

export function PctField({ bps, onChange, placeholder, label, float, a11yLabel, unit, focusNow, onTyping, barNote, maxBps, onBad, onTyped, place, wordsBelow, testID }: { bps: number; onChange: (b: number) => void; placeholder?: string; testID?: string; /** #3760: the label inside the field (DS §11 п.5; `Labeled` sets both) */ label?: string; float?: boolean; /** #869: the ceiling (10000 = 100 %); above it is an error, not a cut */ maxBps?: number; /** #869: the text is not a percent now */ onBad?: OnBad } & InRow) {
  const { t } = useI18n();
  const f = useParsedNumber({ value: bps, toText: bpsToText, parse: (s) => (maxBps === undefined ? parseBps(s) : parseBpsUpTo(s, maxBps)), onChange, onBad, onTyped, row: unit });
  const tb = useTotalBar(barNote);
  return (
    <>
      <TextField type="percent" value={f.text} onChangeText={f.set} placeholder={placeholder ?? "0"} label={label} float={float} suffix={unit ? "%" : undefined} selectOnFocus={unit} a11yLabel={a11yLabel} focusNow={focusNow} testID={testID} invalid={f.bad && wordsBelow} error={f.bad && !unit && !wordsBelow ? (maxBps === undefined ? (f.over ? t("num.bad.over", { max: MAX_BPS / 100 }) : t("num.bad.percent")) : t(f.over ? "num.bad.over" : "num.bad.percentMax", { max: maxBps / 100 })) : undefined} onFocus={() => { f.enter(); onTyping?.(true); }} onBlurText={() => { f.leave(); onTyping?.(false); }} accessoryID={tb.accessoryID} field={placeOf(place)} />
      {tb.bar}
    </>
  );
}

/** #1219: a tax rate with up to four decimals (8.875 %, 10.2575 %) in ppm. For the estimate editor: the value is
 *  taxRatePpm(s.tax), onChange — setSettings({ tax: taxWithRatePpm(s.tax, p) }) (ratePpm and its basis points together).
 *  A text that is not a rate (letters, above 100 %, more than four decimals) does not change the rate: with `onTyped` the screen says
 *  it under the row, else the field does; on leaving it shows the rate that is saved (never a number that is not). */
export function RatePctField({ ppm, onChange, placeholder, a11yLabel, unit, focusNow, onTyping, barNote, onTyped, place }: { ppm: number; onChange: (p: number) => void; placeholder?: string } & InRow) {
  const { t } = useI18n();
  const f = useParsedNumber({ value: ppm, toText: ppmToPctText, parse: parseRate, onChange, onTyped, row: true });
  const tb = useTotalBar(barNote);
  return (
    <>
      <TextField type="percent" value={f.text} onChangeText={f.set} placeholder={placeholder ?? "0"} error={f.bad && !onTyped ? (f.over ? t("num.bad.over", { max: 100 }) : t("ue.taxRateHint")) : undefined} onFocus={() => { f.enter(); onTyping?.(true); }} onBlurText={() => { f.leave(); onTyping?.(false); }} suffix={unit ? "%" : undefined} selectOnFocus={unit} a11yLabel={a11yLabel} focusNow={focusNow} accessoryID={tb.accessoryID} field={placeOf(place)} />
      {tb.bar}
    </>
  );
}

export function QtyField({ qty, onChange }: { qty: string; onChange: (q: string) => void }) {
  const f = useSynced(qty, (q) => q, (s) => parseQty(s), onChange);
  return <TextField type="number" value={f.text} onChangeText={f.set} placeholder="1" />;
}

// #3760: a sum and a percent are one TextField inside — a caption over them goes inside the field (DS §11 п.5)
registerFloatField(MoneyField, PctField);
