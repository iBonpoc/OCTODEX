/** Number inputs on top of TextField: the user types freely, the value is parsed by the engine. */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Platform, View } from "react-native";
import { space } from "@octo/design-tokens";
import { parsePctToPpm, parseQty, ppmToPctText } from "@octo/estimating-engine";
import { needsResync, parseBps, parseBpsUpTo, parseCents, sameTyping, showSavedOnLeave, typedValue, type Parsed } from "@/ui/numberInput";
import { useI18n } from "@/i18n";
import { labelInside, registerFloatField, TextField } from "@/ui/controls";
import { NumberBar } from "@/ui/numberField";
import { withOptional } from "@/ui/floatLabelRule";
import { T } from "@/ui/primitives";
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

/**
 * #3325, the estimate's totals rows and a rate: typed key by key «150» is 1, 15 and then «150» — the right beginnings of a wrong text
 * must not stay as the value (a 10 % discount became 15 %). A wrong text gives back the value from before this typing: the one the
 * field was entered with, set from outside, or complete before other text replaced it («8.875», then «abc» → 8.875). Sheets and
 * forms do not use it: there a wrong text only keeps the last value and turns the button off (`onBad`).
 */
function useValueBefore<T>(value: T, onChange: (v: T) => void) {
  const before = useRef(value);
  /** the value this field gave back itself: its return must not rewrite the text the person is typing */
  const own = useRef<{ v: T } | null>(null);
  return {
    enter: () => {
      before.current = value;
    },
    /** the text goes from `was` to `now`: another text in its place — the value before it is complete */
    typing: (was: string, now: string) => {
      if (!sameTyping(was, now)) before.current = value;
    },
    giveBack: () => {
      if (before.current === value) return;
      own.current = { v: before.current };
      onChange(before.current);
    },
    /** the value moved: true — by `giveBack` */
    returned: (v: T) => {
      const mine = own.current?.v === v;
      own.current = null;
      return mine;
    },
    setOutside: (v: T) => {
      before.current = v;
    },
  };
}

function useSynced<T>(value: T, toText: (v: T) => string, parse: (s: string) => T | null, onChange: (v: T) => void, /** #3325: a wrong text gives the value back (a rate) */ back = false) {
  const [text, setText] = useState(() => toText(value));
  const from = useValueBefore(value, onChange);
  useEffect(() => {
    if (from.returned(value)) return;
    // external change (catalog pick, undo) → show it; keep what the user is typing when it parses to the same value
    if (parse(text) !== value) {
      from.setOutside(value);
      setText(toText(value));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return {
    text,
    enter: from.enter,
    /** show the saved value again (the person leaves a field whose text did not parse) */
    reset: () => setText(toText(value)),
    set: (s: string) => {
      from.typing(text, s);
      setText(s);
      const v = parse(s);
      if (v !== null) onChange(v);
      else if (back) from.giveBack();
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
};

/** the iOS keyboard's bar with the screen's total in the middle («Готово» on the right); none elsewhere (the screen's own note) */
function useTotalBar(note: string | undefined) {
  const id = `tot-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const on = Platform.OS === "ios" && !!note;
  return { accessoryID: on ? id : undefined, bar: on ? <NumberBar id={id} arrows={false} note={note} /> : null };
}

/**
 * #869: a money or percent field reads the text the way NumberField does (DS А6.2, `ui/numberInput.ts`): «12,50» is 12.50 (an
 * iPhone in a region with a decimal comma), «1,250.00» is 1250; «-5», «1e5», «abc» or a percent above the ceiling change
 * nothing — the field says so under itself (in a totals row the field is too narrow: there it only keeps the saved value) and,
 * left, shows the value that is saved again. An unfinished «12,» waits. Empty is 0.
 */
function useParsedNumber(value: number, toText: (v: number) => string, parse: (s: string) => Parsed<number>, onChange: (v: number) => void, onBad?: (bad: boolean) => void, /** a totals row: a wrong text gives the value back at once */ live = false) {
  const [text, setText] = useState(() => toText(value));
  const from = useValueBefore(value, onChange);
  useEffect(() => {
    if (from.returned(value)) return;
    // external change (catalog pick, undo) → show it; keep what the person is typing when it says the same value
    if (needsResync(parse(text), value, 0)) {
      from.setOutside(value);
      setText(toText(value));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const parsed = parse(text);
  const bad = parsed.state === "bad";
  // the screen must not act on the saved value while the field says it is wrong (a sheet's button goes off)
  useEffect(() => {
    onBad?.(bad);
  }, [bad, onBad]);
  return {
    text,
    bad,
    enter: from.enter,
    /** leaving: a text that is not the value (bad, unfinished) shows the saved value again */
    leave: () => {
      if (showSavedOnLeave(parsed)) setText(toText(value));
    },
    set: (s: string) => {
      from.typing(text, s);
      setText(s);
      const p = parse(s);
      const v = typedValue(p);
      if (v !== null) onChange(v);
      else if (live && p.state === "bad") from.giveBack();
    },
  };
}

export function MoneyField({ cents, onChange, placeholder, big, label, float, testID, a11yLabel, unit, focusNow, onTyping, barNote, onBad }: { cents: number; onChange: (c: number) => void; placeholder?: string; /** the one sum of a sheet, large with «$» (#2217) */ big?: boolean; label?: string; /** #3760: `label` inside the field (DS §11 п.5; `Labeled` sets it) */ float?: boolean; testID?: string; /** #869: the text is not a sum now (the value did not move) */ onBad?: (bad: boolean) => void } & InRow) {
  const { t } = useI18n();
  const f = useParsedNumber(cents, centsToText, parseCents, onChange, onBad, unit);
  const tb = useTotalBar(barNote);
  return (
    <>
      <TextField type="money" value={f.text} onChangeText={f.set} placeholder={placeholder ?? "0"} big={big} prefix={big || unit ? "$" : undefined} label={label} float={float} selectOnFocus={big || unit} testID={testID} a11yLabel={a11yLabel} focusNow={focusNow} error={f.bad && !unit ? t("num.bad.money") : undefined} onFocus={() => { f.enter(); onTyping?.(true); }} onBlurText={() => { f.leave(); onTyping?.(false); }} accessoryID={tb.accessoryID} />
      {tb.bar}
    </>
  );
}

export function PctField({ bps, onChange, placeholder, label, float, a11yLabel, unit, focusNow, onTyping, barNote, maxBps, onBad, testID }: { bps: number; onChange: (b: number) => void; placeholder?: string; testID?: string; /** #3760: the label inside the field (DS §11 п.5; `Labeled` sets both) */ label?: string; float?: boolean; /** #869: the ceiling (10000 = 100 %); above it is an error, not a cut */ maxBps?: number; /** #869: the text is not a percent now */ onBad?: (bad: boolean) => void } & InRow) {
  const { t } = useI18n();
  const f = useParsedNumber(bps, bpsToText, (s) => (maxBps === undefined ? parseBps(s) : parseBpsUpTo(s, maxBps)), onChange, onBad, unit);
  const tb = useTotalBar(barNote);
  return (
    <>
      <TextField type="percent" value={f.text} onChangeText={f.set} placeholder={placeholder ?? "0"} label={label} float={float} suffix={unit ? "%" : undefined} selectOnFocus={unit} a11yLabel={a11yLabel} focusNow={focusNow} testID={testID} error={f.bad && !unit ? t("num.bad.percent") : undefined} onFocus={() => { f.enter(); onTyping?.(true); }} onBlurText={() => { f.leave(); onTyping?.(false); }} accessoryID={tb.accessoryID} />
      {tb.bar}
    </>
  );
}

/** #1219: a tax rate with up to four decimals (8.875 %, 10.2575 %) in ppm. For the estimate editor: the value is
 *  taxRatePpm(s.tax), onChange — setSettings({ tax: taxWithRatePpm(s.tax, p) }) (ratePpm and its basis points together).
 *  A text that is not a rate (letters, above 100 %, more than four decimals) does not change the rate: the field says what to
 *  write under itself, and on leaving shows the rate that is saved (never a number that is not). */
export function RatePctField({ ppm, onChange, placeholder, a11yLabel, unit, focusNow, onBad, onTyping, barNote }: { ppm: number; onChange: (p: number) => void; placeholder?: string; /** in a totals row: the hint goes under the row (the field is too narrow for it), not under the field */ onBad?: (bad: boolean) => void } & InRow) {
  const { t } = useI18n();
  const parse = (s: string) => (s.trim() === "" ? 0 : parsePctToPpm(s));
  const f = useSynced(ppm, ppmToPctText, parse, onChange, true);
  const bad = f.text.trim() !== "" && parse(f.text) === null;
  useEffect(() => onBad?.(bad), [bad, onBad]);
  const tb = useTotalBar(barNote);
  return (
    <>
      <TextField type="percent" value={f.text} onChangeText={f.set} placeholder={placeholder ?? "0"} error={bad && !onBad ? t("ue.taxRateHint") : undefined} onFocus={() => { f.enter(); onTyping?.(true); }} onBlurText={() => { f.reset(); onTyping?.(false); }} suffix={unit ? "%" : undefined} selectOnFocus={unit} a11yLabel={a11yLabel} focusNow={focusNow} accessoryID={tb.accessoryID} />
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
