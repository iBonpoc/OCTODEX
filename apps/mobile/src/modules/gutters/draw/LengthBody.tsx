/**
 * The length of a gutter by hand — one body everywhere (#3913): the window right after drawing and of a length label (`QuickLength`,
 * #3319, mock-up v4) and the length in the gutter's window (`ColumnLength`: the sheet on 390, the column on 820/1280). The unit — a menu
 * of five at the title; the fields of the unit picked; the fraction typed by digits; one line under the fields for a wrong input (#3920);
 * the tape, its value red under the centre (rule 2, 5th exception). Kept in inches to 1/16″.
 */
import { useEffect, useRef, useState } from "react";
import { Keyboard, Platform, ScrollView, useWindowDimensions, View } from "react-native";
import { component, font, size as sizes, space } from "@octo/design-tokens";
import type { DictKey } from "@/i18n";
import { useI18n } from "@/i18n";
import { Button, TextField } from "@/ui/controls";
import { FieldError } from "@/ui/requiredForm";
import { NumberBar } from "@/ui/numberField";
import { Icon, Press, T } from "@/ui/primitives";
import { useTheme } from "@/theme/ThemeProvider";
import { Menu } from "@/ui/overlays";
import { Card, Divider, ListRow, RowView } from "@/ui/surfaces";
import { badFields, FIELDS_OF, ftInText, inchesDone, isMetric, lenText, lenVals, marksOf, normFrac, readVals, valsMm, valsOfMarks, type LenField, type LenVals } from "./lenFields";
import { measureAfterKeyboard } from "./afterKeyboard";
import { feetResetsRest } from "./lengthEntry";
import { MM_SCALE, SIXTEENTHS_SCALE, SIXTEENTHS_SCALE_IN, Tape as TapeStrip } from "./Tape";
import { MAX_RUN_IN } from "../canvas/attrs";
import { DENOM, LEN_UNITS, MM_PER_IN, type LenFormat, type LenUnit } from "../canvas/format";
import { drawnLengthIn, type DrawnRun } from "../geometry";

const k = (s: string) => `mod.gutters.attr.${s}` as DictKey;

/** a phone window shorter than this: the strip of the tape is lower (the buttons stay above the number keyboard, #1345) */
const SHORT_WINDOW = 700;

/**
 * The unit at the end of the number (founder 09.11, #675: «нажать на этот дюйм — выпадает окно: метры, сантиметры,
 * миллиметры… не сверху, а в конце числового поля»): the unit's word with a small arrow; a tap opens the units at it.
 */
function UnitPick({ unit, onUnit, testID }: { unit: LenUnit; onUnit: (u: LenUnit) => void; testID: string }) {
  const { t } = useI18n();
  const { c } = useTheme();
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  const waiting = useRef(false);
  const [at, setAt] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  // by the title (#3071) it names the whole unit — «фут + дюйм ⌄» is the unit's choice, never read as the inches' label (#3078, design review №12)
  const word = t(k(`unit.${unit}`)); // «дюймы», as in the menu (design-review #3319 №6)
  return (
    <>
      <View ref={ref} collapsable={false}>
        <Press
          testID={testID}
          onPress={() => {
            // one wait at a time: a second tap while the keyboard is going down adds no second listener
            if (waiting.current) return;
            waiting.current = true;
            measureAfterKeyboard(
              { isVisible: () => Keyboard.isVisible(), dismiss: () => Keyboard.dismiss(), onHidden: (fn) => { const s = Keyboard.addListener("keyboardDidHide", fn); return () => s.remove(); } },
              () => {
                waiting.current = false;
                ref.current?.measureInWindow((x: number, y: number, w: number, h: number) => setAt({ x, y, w, h }));
              },
              (fn, ms) => { const id = setTimeout(fn, ms); return () => clearTimeout(id); },
            );
          }}
          visibleHeight={sizes.hitMin}
          accessibilityRole="button"
          accessibilityLabel={t(k("unitPick"), { u: t(k(`unit.${unit}`)) })}
          accessibilityState={{ expanded: !!at }}
          style={{ minHeight: sizes.hitMin, minWidth: sizes.hitMin, justifyContent: "center", flexDirection: "row", alignItems: "center", gap: space[1] }}
        >
          <T v="body" w="semibold">{word}</T>
          <Icon name="chevronDown" s={sizes.iconSm} color={c.mut} />
        </Press>
      </View>
      <Menu
        visible={!!at}
        anchor={at}
        title={t(k("unitTitle"))}
        items={LEN_UNITS.map((u) => ({ key: u, label: t(k(`unit.${u}`)), selected: u === unit }))}
        onSelect={onUnit}
        onClose={() => setAt(null)}
      />
    </>
  );
}

/**
 * The state of the fields: the unit, what is typed, what it reads as. `start` — the length the fields start from; `firstOpen` — the
 * window right after drawing (new feet wipe the guessed inches, #2434); `onUnit` — the unit picked (#3919: the canvas remembers it).
 */
function useLenEntry({ start, unit0, firstOpen, onUnit }: { start: number; unit0: LenUnit; firstOpen: boolean; onUnit?: (u: LenUnit) => void }) {
  const [unit, setUnit] = useState<LenUnit>(unit0);
  const [vals, setVals] = useState<LenVals>(() => lenVals(start, unit0));
  // the length in hand, exact (#922): what the fields show until one is edited; a unit picked shows THIS length
  const canon = useRef(start);
  const edited = useRef(false);
  // the inches or the fraction set by hand: the feet never wipe them (#2434)
  const restTouched = useRef(false);
  // the fraction's warning waits until the field is left (a half-typed «3/1» is on its way to «3/16»)
  const [fracLeft, setFracLeft] = useState(false);
  const [focusN, setFocusN] = useState<Partial<Record<LenField, number>>>({});
  const [at, setAt] = useState<LenField>(FIELDS_OF[unit0][0]);
  const fields = FIELDS_OF[unit];
  const read = readVals(vals, unit);
  const hint = read.bad && (read.bad !== "frac" || fracLeft) ? read.bad : null;
  /** the good length the fields hold now (null — a wrong one is typed) */
  const good = edited.current ? read.len : canon.current;
  const lastLen = useRef(start);
  if (good !== null) lastLen.current = good;
  const focus = (f: LenField) => setFocusN((n) => ({ ...n, [f]: (n[f] ?? 0) + 1 }));
  const set = (patch: LenVals) => {
    edited.current = true;
    setVals((v) => ({ ...v, ...patch }));
  };
  const pickUnit = (u: LenUnit) => {
    // an edited length is read first; a half-typed or wrong one gives the length in hand back
    const n = (edited.current ? read.len : canon.current) ?? canon.current;
    if (edited.current) restTouched.current = true;
    canon.current = n;
    edited.current = false;
    setFracLeft(false);
    setUnit(u);
    onUnit?.(u);
    setVals(lenVals(n, u));
    setAt(FIELDS_OF[u][0]);
    focus(FIELDS_OF[u][0]);
  };
  /** the length to keep (null — a wrong one: the hint shows, the fraction's at once) */
  const take = (): number | null => {
    if (read.bad && edited.current) {
      setFracLeft(true);
      return null;
    }
    return good;
  };
  const type = (f: LenField, v: string) => {
    if (f === "ft" && feetResetsRest({ firstOpen, restTouched: restTouched.current })) set({ ft: v, in: "0", frac: "" });
    else set({ [f]: v });
    if (f !== "ft") restTouched.current = true;
    if (f === "frac") setFracLeft(false);
    // ft+in: the inches typed to the end — the cursor goes to the fraction by itself (crm-review 09.12)
    if (unit === "ftin" && f === "in" && inchesDone(v)) focus("frac");
  };
  const leaveFrac = () => { setVals((v) => ({ ...v, frac: normFrac(v.frac ?? "") })); setFracLeft(true); };
  const pull = (m: number) => { edited.current = true; restTouched.current = true; setFracLeft(false); setVals(valsOfMarks(m, unit)); };
  const metric = isMetric(unit);
  const marks = metric && edited.current && Number.isFinite(valsMm(vals, unit)) && read.len !== null ? valsMm(vals, unit) : marksOf(lastLen.current, unit);
  return { unit, vals, fields, read, hint, good, lastLen: lastLen.current, edited: edited.current, canon: canon.current, at, setAt, focusN, focus, pickUnit, take, type, leaveFrac, pull, marks, metric };
}
type LenEntry = ReturnType<typeof useLenEntry>;

/**
 * The body: the title with the unit's menu, the fields, the line under them, the tape. `id` — the testIDs' start («quick-length»,
 * «attr-length»); `onLast` — the last field's return key; `autoFocus` — the first field takes the focus (the window, not the column).
 */
function LengthBody({ e, id, title, onLast, autoFocus, barID }: { e: LenEntry; id: string; title: React.ReactNode; onLast: () => void; autoFocus: boolean; barID: string }) {
  const { t } = useI18n();
  const short = useWindowDimensions().height < SHORT_WINDOW;
  const { unit, fields, hint, metric } = e;
  const mw = { m: t(k("unit.m")), cm: t(k("unit.cm")), mm: t(k("unit.mm")) };
  const word = (f: LenField) => t(k(f === "ft" ? "ft" : f === "in" ? "in" : f === "frac" ? "frac" : `unit.${f}`));
  const next = (f: LenField) => {
    const i = fields.indexOf(f);
    if (i < 0 || i === fields.length - 1) return onLast();
    e.focus(fields[i + 1]);
  };
  const field = (f: LenField) => {
    const frac = f === "frac";
    return (
      // the mock-up v3: the label above, the fields share the row equally (one field — the row's width up to two fields')
      <View key={f} style={fields.length === 1 ? { width: component.qtyFieldW * 2, gap: space[1] } : { flex: 1, minWidth: 0, gap: space[1] }} testID={`${id}-${f}`}>
        <T v="caption" tone="mut">{word(f)}</T>
        <TextField
          type={frac ? "fraction" : "integer"}
          value={e.vals[f] ?? ""}
          label={word(f)}
          onChangeText={(v) => e.type(f, v)}
          onFocus={() => e.setAt(f)}
          onBlurText={frac ? e.leaveFrac : undefined}
          onSubmit={() => next(f)}
          focusNow={e.focusN[f]}
          invalid={!!hint && badFields(hint, unit).includes(f)}
          autoFocus={autoFocus && f === fields[0]}
          selectOnFocus
          chain={f !== fields[fields.length - 1]}
          accessoryID={!frac && Platform.OS === "ios" ? barID : undefined}
        />
      </View>
    );
  };
  const text = lenText(e.lastLen, unit, mw);
  return (
    <>
      {/* the unit — a menu of five by the title (#3319 v2: no segment; the fields' row keeps its room) */}
      <RowView style={{ gap: space[2], alignItems: "center", justifyContent: "space-between" }}>
        {title}
        <UnitPick unit={unit} onUnit={e.pickUnit} testID={`${id}-unit`} />
      </RowView>
      <View testID={`${id}-fields`}>
        <RowView style={{ gap: space[1], alignItems: "flex-end", flexWrap: "wrap" }}>{fields.map((f) => field(f))}</RowView>
      </View>
      {/* #3920: one line kept under the fields — the wrong input's words (the field itself framed red) or «= 13′ 3 1/2″»; nothing jumps */}
      <View style={{ minHeight: Math.round(font.size.caption * font.lineHeight.body), justifyContent: "center" }}>
        {hint ? (
          <View testID={`${id}-bad`}><FieldError text={t(k(`len.bad.${hint}`))} /></View>
        ) : unit === "in" && e.read.len !== null ? (
          <View testID={`${id}-in-eq`}><T v="caption" tone="mut">{t(k("len.inEq"), { len: ftInText(e.read.len) })}</T></View>
        ) : null}
      </View>
      <TapeStrip
        marks={e.marks}
        max={metric ? Math.floor(MAX_RUN_IN * MM_PER_IN) : Math.round(MAX_RUN_IN * DENOM)}
        scale={metric ? MM_SCALE : unit === "in" ? SIXTEENTHS_SCALE_IN : SIXTEENTHS_SCALE}
        readout={text}
        onMarks={e.pull}
        pill={false}
        centreText={text}
        centreTextOf={(m) => lenText(metric ? m / MM_PER_IN : m / DENOM, unit, mw)}
        sides={!metric}
        testID={`${id}-tape`}
        short={short}
        label={t(k("pull"))}
        stepLabels={{ less: t(k("pullLess"), { step: metric ? "1 mm" : "1/16″" }), more: t(k("pullMore"), { step: metric ? "1 mm" : "1/16″" }) }}
      />
    </>
  );
}

/** the iPhone number pad has no return key: our bar above it (DS А6.2) — «Далее» to the next field, «Готово» at the last */
function Bar({ e, barID, onLast }: { e: LenEntry; barID: string; onLast: () => void }) {
  const { t } = useI18n();
  if (Platform.OS !== "ios") return null;
  const i = e.fields.indexOf(e.at);
  const last = i === e.fields.length - 1;
  return <NumberBar id={barID} arrows={false} action={last ? undefined : { label: t(k("next")), onPress: () => (i < 0 ? onLast() : e.focus(e.fields[i + 1])) }} />;
}

const barOf = (pre: string, runId: string) => `${pre}-${runId.replace(/[^a-zA-Z0-9]/g, "")}`;

/**
 * Right after a gutter is drawn (founder 08.11, 09.11) and a length label tapped: its length by hand. #3319 (founder 09.12 «да» by the
 * mock-up v3; #3881–#3883; spec 72 §4.3, DS §19а п.6, А6.3): the fields of the unit picked (ft · in · fraction; in · fraction; m · cm · mm;
 * cm · mm; mm), the fraction typed by digits, the focus in the first field with its number selected, «Далее» on our bar above the iPhone
 * number pad, the last field's return key applies. A wrong part is named under the fields and «Применить» waits.
 * «Отменить» (or a tap outside) takes a new gutter away — the screen shows «Gutter удалён · Вернуть» (#3881).
 */
export function QuickLength({ run, onLength, onDone, onCancel, start, fmt = "ftin", onMore, onTyped, onUnit }: { /** #3919: the unit picked in this window — the canvas opens its next length windows in it */ onUnit?: (u: LenUnit) => void; /** crm-review #3319 №1: the good length typed so far (null — none or wrong); a tap outside keeps it for «Вернуть» */ onTyped?: (lengthIn: number | null) => void; /** spec 72 §4 (#3300): «Ещё свойства ›» — the length typed is kept, then the gutter's whole window opens */ onMore?: () => void; run: DrawnRun; /** the company's format of lengths (#1092): the unit typed in starts there */ fmt?: LenFormat; onLength: (lengthIn: number) => void; onDone: () => void; onCancel: () => void; /** the length the fields start from (a label tapped: its length now); none — the drawn one */ start?: number }) {
  const { t } = useI18n();
  const drawn = start ?? drawnLengthIn(run);
  const e = useLenEntry({ start: drawn, unit0: fmt, firstOpen: start === undefined, onUnit });
  // #3929: a unit picked after typing moves the typed length into `canon` — it is still the one typed, not the drawn one
  const typedNow = e.edited ? e.read.len : e.canon !== drawn ? e.canon : null;
  useEffect(() => { onTyped?.(typedNow); }, [typedNow]); // eslint-disable-line react-hooks/exhaustive-deps -- reports the value only
  const keep = () => {
    const n = e.take();
    if (n === null) return false;
    if (n !== drawn) onLength(n);
    return true;
  };
  const apply = () => {
    if (keep()) onDone();
  };
  const barID = barOf("qlen", run.id);
  const mw = { m: t(k("unit.m")), cm: t(k("unit.cm")), mm: t(k("unit.mm")) };
  return (
    // the body scrolls, the buttons stay under it in view (the input window gives it its room — InputWindow `scroll={false}`)
    <View testID="quick-length" style={{ gap: space[3], flexShrink: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }} contentContainerStyle={{ gap: space[3] }} showsVerticalScrollIndicator={false}>
        <LengthBody e={e} id="quick-length" title={<T v="heading" w="semibold" style={{ flexShrink: 1 }}>{t(k("quickTitle"))}</T>} onLast={apply} autoFocus barID={barID} />
        {/* «По рисунку» in the unit picked — metric in m/cm/mm, never feet (#3883); with «Ещё свойства ›» one group of rows (rule 12, design-review №7) */}
        <Card style={{ paddingVertical: 0, gap: 0 }}>
          <View testID="quick-length-drawn"><ListRow title={t(k("drawnLabel"))} right={<T v="body" tabular>{lenText(drawn, e.unit, mw)}</T>} /></View>
          {/* spec 72 §4 (#3300): right after drawing — the length only; the rest of the gutter's window one row away; a wrong entry — the hint shows (crm-review №7) */}
          {onMore ? <><Divider /><View testID="quick-length-more"><ListRow title={t("mod.gutters.win.more")} chevron onPress={() => { if (keep()) onMore(); }} /></View></> : null}
        </Card>
      </ScrollView>
      <RowView style={{ gap: space[2], justifyContent: "space-between" }}>
        <View testID="quick-length-cancel"><Button label={t(k("quickCancel"))} variant="ghost" onPress={onCancel} /></View>
        <View testID="quick-length-apply"><Button label={t(k("apply"))} onPress={apply} disabled={!!e.read.bad && e.edited} /></View>
      </RowView>
      <Bar e={e} barID={barID} onLast={apply} />
    </View>
  );
}

/** the column's fields: written at once — a good length that is not the run's goes in (v43: no «Применить», the window's «Сохранить» keeps it) */
function ColumnFields({ run, cur, unit0, onUnit, onLength, own }: { run: DrawnRun; cur: number; unit0: LenUnit; onUnit?: (u: LenUnit) => void; onLength: (lengthIn: number | null) => void; own: React.MutableRefObject<number | null> }) {
  const { t } = useI18n();
  const e = useLenEntry({ start: cur, unit0, firstOpen: false, onUnit });
  useEffect(() => {
    if (e.good === null || e.good === cur) return;
    own.current = e.good;
    onLength(e.good);
  }, [e.good]); // eslint-disable-line react-hooks/exhaustive-deps -- writes the length typed only
  const barID = barOf("alen", run.id);
  const done = () => Keyboard.dismiss();
  return (
    <>
      <LengthBody e={e} id="attr-length" title={<T v="caption" tone="mut" w="semibold" style={{ flexShrink: 1 }}>{t(k("length"))}</T>} onLast={done} autoFocus={false} barID={barID} />
      <Bar e={e} barID={barID} onLast={done} />
    </>
  );
}

/**
 * The length in the gutter's window (#3913): the same body as the length window — the unit's menu, the fields of the unit, the tape
 * with its value red under the centre; every good change goes in at once; «По рисунку» puts the drawn one back (a length by hand only).
 * The unit is the canvas's (#3919): picked here or in the length window, the other opens in it. Another length from outside («Назад»,
 * a dragged end, «По рисунку») — the fields start again from it.
 */
export function ColumnLength({ run, onLength, fmt = "ftin", unit, onUnit }: { run: DrawnRun; onLength: (lengthIn: number | null) => void; /** the company's format of lengths */ fmt?: LenFormat; /** #3919: the unit picked on this canvas (none — the company's) */ unit?: LenUnit | null; onUnit?: (u: LenUnit) => void }) {
  const { t } = useI18n();
  const cur = run.lengthIn ?? drawnLengthIn(run);
  // the length this column just wrote: the fields already show it (retyping must not start them again)
  const own = useRef<number | null>(null);
  const [gen, setGen] = useState(0);
  const seen = useRef(cur);
  useEffect(() => {
    if (seen.current === cur) return;
    seen.current = cur;
    if (own.current === cur) return;
    own.current = null;
    setGen((g) => g + 1);
  }, [cur]);
  const taped = run.lengthIn !== undefined;
  return (
    <View style={{ gap: space[2] }} testID="attr-length">
      <ColumnFields key={`${run.id}.${gen}`} run={run} cur={cur} unit0={unit ?? fmt} onUnit={onUnit} onLength={onLength} own={own} />
      {taped ? <View testID="attr-length-reset"><Button label={t(k("reset"))} size="sm" variant="ghost" onPress={() => onLength(null)} /></View> : null}
    </View>
  );
}
