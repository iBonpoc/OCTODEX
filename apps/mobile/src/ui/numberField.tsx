import { useEffect, useId, useState } from "react";
import { InputAccessoryView, Keyboard, Platform, View } from "react-native";
import { component, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { TextField } from "./controls";
import { Press, T, Icon } from "./primitives";
import type { FieldBinding } from "./requiredForm";
import { CaptionedCtx } from "./requiredCtx";
import { RequiredMark } from "./requiredMark";
import {
  formatBps,
  formatCents,
  finished,
  formatWhole,
  MAX_BPS,
  needsResync,
  parseBps,
  parseCents,
  parseQuantity,
  parseWhole,
  valueBefore,
  type NumberKind,
  type Parsed,
} from "./numberInput";

/**
 * NumberField (DS А6.2): money · percent · qty · integer. The person types freely; the engine parses (rule 8).
 * «-100», «abc», «1e5», «12,50» — the error under the field, never a quiet zero. On leaving: the US format `1,234.50`.
 * The unit sign sits inside the field ($ before; % / ft / ea after). iOS: the bar «‹ ›  Готово» above the number keyboard;
 * Android: the keyboard's own «done»; web: Enter goes on to the next field (`onNext`).
 */
type Common = {
  label: string;
  /** #5146: the label may wrap (a narrow column) and says its height — a `SelectField labelAbove` beside it takes it as `labelHeight` */
  onLabelHeight?: (h: number) => void;
  /** the sign inside the field: «ft», «ea» for a quantity; money and percent have theirs */
  unit?: string;
  /** read aloud with the label: «Цена, долларов» */
  unitWord?: string;
  placeholder?: string;
  field?: FieldBinding;
  /** #5229: empty is not taken — the red «*» after the label */
  required?: boolean;
  testID?: string;
  /** the bar's «‹» and «›» and Enter on the web: the neighbours in the form; none — the arrow is off */
  onPrev?: () => void;
  onNext?: () => void;
  /** #4590 (DS §8.2а): the word on the iOS bar's right instead of «Готово», doing `onNext` — the estimate line's price only
   *  («Новая строка»: the number pad has no return key); every other field keeps «Готово» */
  nextLabel?: string;
  autoFocus?: boolean;
  selectOnFocus?: boolean;
  /** the text is not a number now (the value is the one from before this typing): a row that holds it must not close over it; `over` —
   *  a percent past the ceiling */
  onBad?: (bad: boolean, over: boolean) => void;
  /** no «$» / «%» inside the field: the unit is shown by the switch beside it (`PctUsdField`, DS §9 А1е — not twice); `unit` stays */
  bare?: boolean;
  /** #5146: the field waits for a number — the warn frame, the triangle; the words — for the screen reader (`TextField attention`, DS §11 п.2а) */
  attention?: string;
};
export type NumberFieldProps = Common &
  (
    | {
        kind: "money";
        /** none (undefined) = unknown, shown empty (a cost the person has not written) */
        cents: number | undefined;
        onChange: (cents: number) => void;
        /** the field may stand empty and then the value is none, not $0 (a cost); without it an empty field is $0 */
        onClear?: () => void;
        /** #5146: here $0 means «none» (a price not set) — the field stands empty, «$», as an unknown cost does; «0» typed goes on blur */
        zeroEmpty?: boolean;
      }
    | { kind: "percent"; bps: number; onChange: (bps: number) => void }
    | { kind: "qty"; qty: string; onChange: (qty: string) => void }
    | { kind: "integer"; value: number; onChange: (n: number) => void }
  );

type Spec = {
  value: number | string;
  parse: (t: string) => Parsed<number | string>;
  toText: (v: number | string) => string;
  empty: number | string | undefined;
  emit: (v: number | string) => void;
};

function specOf(p: NumberFieldProps): Spec {
  switch (p.kind) {
    case "money":
      return { value: p.cents as number, parse: parseCents, toText: (v) => (v === undefined || (p.zeroEmpty && v === 0) ? "" : formatCents(v as number)), empty: p.onClear ? undefined : 0, emit: (v) => p.onChange(v as number) };
    case "percent":
      return { value: p.bps, parse: parseBps, toText: (v) => formatBps(v as number), empty: 0, emit: (v) => p.onChange(v as number) };
    case "qty":
      return { value: p.qty, parse: parseQuantity, toText: (v) => String(v), empty: undefined, emit: (v) => p.onChange(v as string) };
    case "integer":
      return { value: p.value, parse: parseWhole, toText: (v) => formatWhole(v as number), empty: 0, emit: (v) => p.onChange(v as number) };
  }
}

const ERROR_KEY = { money: "num.bad.money", percent: "num.bad.percent", qty: "num.bad.qty", integer: "num.bad.integer" } as const;
const SIGN: Record<NumberKind, { before?: string; after?: string }> = { money: { before: "$" }, percent: { after: "%" }, qty: {}, integer: {} };

export function NumberField(props: NumberFieldProps) {
  const { t } = useI18n();
  const spec = specOf(props);
  // the shown text follows an outer change (a catalog pick, undo), but not what the person is typing (see the effect)
  const [text, setText] = useState(() => spec.toText(spec.value));
  const parsed = spec.parse(text);
  // #5051: left with «.» and no digit: an error (it was wiped to an empty field while the old price stayed in the line)
  const [left, setLeft] = useState(false);
  const said = finished(text, spec.parse);
  const noNumber = said.state === "bad";
  // #5051: the value from before a wrong typing comes back («12.345» over 200 left 12.34 in the draft), as in every other number field
  const [from] = useState(() => valueBefore<number | string | undefined>(spec.value));
  // none — a cost the person has not written
  const put = (v: number | string | undefined) => (v !== undefined ? spec.emit(v) : props.kind === "money" ? props.onClear?.() : undefined);
  useEffect(() => {
    if (from.returned(spec.value)) return;
    if (!needsResync(spec.parse(text), spec.value, spec.empty)) return;
    from.setOutside(spec.value);
    setText(spec.toText(spec.value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spec.value]);
  const accessoryID = `num-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  // an empty quantity is an error too (a line without a quantity is no line): the screen keeps the last right value, so the
  // text must not stand empty while the row thinks it is 2.5 — the row cannot close over it (onBad)
  const needed = props.kind === "qty" && parsed.state === "empty";
  const bad = parsed.state === "bad" || needed || (left && noNumber);
  const off = noNumber || needed;
  const over = said.state === "bad" && !!said.over;
  const onBad = props.onBad;
  useEffect(() => {
    onBad?.(off, over);
    return () => onBad?.(false, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [off, over]);
  const sign: { before?: string; after?: string } = props.bare ? {} : SIGN[props.kind];
  const unit = props.unit ?? sign.after;
  const required = !!(props.required || props.field?.required);
  return (
    <View style={{ gap: space[1] }}>
      {/* one line (#2426): a label in two lines would push its frame below the row's other frames — a long word is cut, the
          screen reader reads the whole label from the field. `onLabelHeight` (#5146): it wraps, and the row gives its height to the
          neighbours' labels, so the frames stay level */}
      <View onLayout={props.onLabelHeight ? (e) => props.onLabelHeight?.(e.nativeEvent.layout.height) : undefined}>
        <T v="caption" tone="mut" numberOfLines={props.onLabelHeight ? undefined : 1}>
          {props.label}
          <RequiredMark on={required} />
        </T>
      </View>
      <CaptionedCtx.Provider value>
      <TextField
        type={props.kind === "money" ? "money" : props.kind === "percent" ? "percent" : props.kind === "integer" ? "integer" : "number"}
        value={text}
        onChangeText={(s) => {
          from.typing(text, s, spec.value);
          setText(s);
          setLeft(false);
          const p = finished(s, spec.parse);
          if (p.state === "ok") return put(p.value);
          if (p.state === "empty") {
            if (props.kind === "money" && props.onClear) return props.onClear();
            if (spec.empty !== undefined) return put(spec.empty);
          }
          // not a number (or a quantity left empty)
          const back = from.giveBack(spec.value);
          if (back) put(back.v);
        }}
        onFocus={() => from.enter(spec.value)}
        placeholder={props.placeholder ?? (props.kind === "money" && props.zeroEmpty ? "" : "0")}
        label={props.label}
        a11yLabel={props.unitWord ? `${props.label}, ${props.unitWord}` : props.label}
        prefix={sign.before}
        suffix={unit}
        error={needed ? t("num.need.qty") : bad ? (over ? t("num.bad.over", { max: MAX_BPS / 100 }) : t(ERROR_KEY[props.kind])) : undefined}
        attention={props.attention}
        field={props.field}
        testID={props.testID}
        autoFocus={props.autoFocus}
        selectOnFocus={props.selectOnFocus}
        accessoryID={Platform.OS === "ios" ? accessoryID : undefined}
        onSubmit={props.onNext ?? (() => Keyboard.dismiss())}
        onBlurText={() => {
          const p = finished(text, spec.parse);
          if (p.state === "bad") setLeft(true);
          if (p.state !== "ok") return;
          setText(spec.toText(p.value));
        }}
        required={required}
      />
      </CaptionedCtx.Provider>
      {Platform.OS === "ios" ? <NumberBar id={accessoryID} onPrev={props.onPrev} onNext={props.nextLabel ? undefined : props.onNext} action={props.nextLabel && props.onNext ? { label: props.nextLabel, onPress: props.onNext } : undefined} /> : null}
    </View>
  );
}

/** the bar above the iOS number keyboard: «‹ ›» on the left, «Готово» on the right (DS А6.2) */
export function NumberBar({ id, onPrev, onNext, note, arrows = true, action }: { id: string; onPrev?: () => void; onNext?: () => void; /** #2455: a word in the middle — «Итого $794.49» of the totals row being typed in; with it `arrows` are off (no neighbour field) */ note?: string; arrows?: boolean; /** #3319: the word on the right instead of «Готово» — «Далее» of a chain of fields (the number pad has no return key) */ action?: { label: string; onPress: () => void } }) {
  const { t } = useI18n();
  const { c } = useTheme();
  const arrow = (name: "chevronLeft" | "chevronRight", on: (() => void) | undefined, label: string) => (
    <Press onPress={on} disabled={!on} accessibilityLabel={label} visibleHeight={component.field.phone}>
      <View style={{ paddingHorizontal: space[3], minHeight: component.field.phone, justifyContent: "center" }}>
        <Icon name={name} color={on ? c.ink : c.mut} />
      </View>
    </Press>
  );
  return (
    <InputAccessoryView nativeID={id}>
      <View
        testID={`${id}-bar`}
        style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: c.bg, paddingHorizontal: space[2], borderTopWidth: component.hairline, borderTopColor: c.bd }}
      >
        {arrows ? (
          <View style={{ flexDirection: "row" }}>
            {arrow("chevronLeft", onPrev, t("num.prev"))}
            {arrow("chevronRight", onNext, t("num.next"))}
          </View>
        ) : null}
        {note ? (
          <View testID={`${id}-note`} style={{ flex: 1, paddingHorizontal: space[3] }}>
            <T w="semibold" tabular numberOfLines={1}>{note}</T>
          </View>
        ) : null}
        <Press testID={action ? `${id}-action` : undefined} onPress={action ? action.onPress : () => Keyboard.dismiss()} accessibilityLabel={action ? action.label : t("num.done")} visibleHeight={component.field.phone}>
          <View style={{ paddingHorizontal: space[3], minHeight: component.field.phone, justifyContent: "center" }}>
            <T w="semibold">{action ? action.label : t("num.done")}</T>
          </View>
        </Press>
      </View>
    </InputAccessoryView>
  );
}
