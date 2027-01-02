/**
 * The number beside a map's scale bar (#3557, DS §19а «Шкала карты на снимке») — asked when the program put the ruler's points on the bar. A map says «9 m»
 * or «30 ft»: the unit is the person's to say, none is taken for granted (9 metres entered as 9 feet make a house three times smaller), so «Готово» waits
 * for the unit and the number. What the program read itself stands there already and is said in the same words (#5634, founder 01.01.2027: «оно пишет… и я
 * нажимаю чисто окей. Если не распознало, то поле пустое»): nothing is taken without «Готово». A line drawn by hand has its own window (QuickLength).
 */
import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { Button, Segmented, TextField } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { FieldError } from "@/ui/requiredForm";
import { StatusNote } from "@/ui/statusNote";
import { RowView } from "@/ui/surfaces";
import type { BarRead } from "../canvas/barNumber";
import type { LenUnit } from "../canvas/format";
import { barLength } from "./lenFields";

export type BarUnit = "ft" | "m";
/** the drawing's own unit of each */
const UNIT: Record<BarUnit, LenUnit> = { ft: "ftin", m: "m" };

export function BarNumber({ last, read, first, other, doubt, stop, focusN, onUnit, onLength, onDone, onCancel, onAgain }: { /** numbers stand all along the bar (Apple Maps): the last one is its length */ last: boolean; /** what the program read beside the bar; empty — nothing it is sure of */ read: readonly BarRead[]; /** of two read — this unit's */ first: BarUnit; /** the number may be the other unit's: said once, with that unit to press; the second «Готово» takes it as it is */ other: (n: number, unit: BarUnit) => { text: string; to: BarUnit } | null; /** the length is not believable — what it makes, asked once; the second «Готово» takes it */ doubt: (lengthIn: number, unit: LenUnit) => string | null; /** the points are too near each other: said, «Готово» waits */ stop: { text: string; label: string } | null; /** grows — an end of the line let go: the number again */ focusN: number; /** the unit picked: on a bar of feet and metres the point goes to that one's tick */ onUnit: (unit: BarUnit) => void; onLength: (lengthIn: number, unit: LenUnit) => void; /** the number is taken */ onDone: () => void; /** back to the ends of the bar */ onCancel: () => void; /** both points by hand */ onAgain: () => void }) {
  const { t } = useI18n();
  const [seen] = useState(() => read.find((r) => r.unit === first) ?? read[0]);
  const [unit, setUnit] = useState<BarUnit | null>(seen?.unit ?? null);
  const [text, setText] = useState(seen ? String(seen.n) : "");
  const [focus, setFocus] = useState(0);
  const [asked, setAsked] = useState<readonly string[]>([]); // what was said once: the next «Готово» goes on
  const len = unit && barLength(text, unit);
  const wrong = !!unit && !!text.trim() && len === null;
  const [sure, setSure] = useState(""); // the unit put right by the button of the note: this number is not asked about again
  // both read, and they agree: nothing to ask about the unit
  const stands = read.some((r) => r.unit === unit && text === String(r.n)), asRead = read.length > 1 && stands;
  const swap = unit && len && !asRead && sure !== `${unit} ${text}` ? other(unit === "ft" ? len / 12 : len * 0.0254, unit) : null;
  const doubts = unit && len ? [swap?.text, doubt(len, UNIT[unit])].filter((x) => !!x) as string[] : [];
  const next = doubts.find((x) => !asked.includes(x));
  const odd = doubts.filter((x) => asked.includes(x)).pop();
  const wrongUnit = !stop && odd && odd === swap?.text ? swap.to : null;
  const ready = !!len && !stop;
  const apply = () => {
    if (!ready || !unit) return;
    if (next) return setAsked((x) => [...x, next]);
    onLength(len, UNIT[unit]);
    onDone();
  };
  const pick = (u: BarUnit) => {
    // the number read for the unit before gives place to this one's; one put in by the person stays
    const was = read.find((r) => r.unit === unit), now = read.find((r) => r.unit === u);
    if (was && now && text === String(was.n)) setText(String(now.n));
    setUnit(u);
    setAsked([]);
    onUnit(u);
    if (!now) setFocus((n) => n + 1);
  };
  useEffect(() => { if (seen) onUnit(seen.unit); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once: the point goes to the read unit's tick
  // (before the unit is picked the map is looked at: no keyboard over it)
  useEffect(() => { if (focusN && unit) setFocus((n) => n + 1); }, [focusN]); // eslint-disable-line react-hooks/exhaustive-deps -- an end let go
  return (
    // the body scrolls, the buttons stay under it in view (as QuickLength)
    <View testID="bar-number" style={{ gap: space[3], flexShrink: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }} contentContainerStyle={{ gap: space[3] }} showsVerticalScrollIndicator={false}>
        <T v="heading" w="semibold">{t("mod.gutters.plan.bar.title")}</T>
        {wrongUnit ? null : <View testID="bar-number-how"><T v="body">{t(stands ? "mod.gutters.plan.bar.match" : last ? "mod.gutters.plan.bar.last" : "mod.gutters.plan.bar.how")}</T></View>}
        <Segmented<BarUnit | ""> full equal radio label={t("mod.gutters.plan.bar.unit")} testID="bar-number-unit" value={unit ?? ""} onChange={(u) => { if (u) pick(u); }} items={[{ key: "ft", label: t("mod.gutters.plan.bar.ft") }, { key: "m", label: t("mod.gutters.plan.bar.m") }]} />
        <View testID="bar-number-field">
          <TextField type="number" float value={text} label={t("mod.gutters.plan.bar.number")} placeholder={t("mod.gutters.plan.bar.number")} onChangeText={setText} onSubmit={apply} focusNow={focus} invalid={wrong} selectOnFocus />
        </View>
        {wrong ? <View testID="bar-number-bad"><FieldError text={t("mod.gutters.attr.len.bad.len")} /></View> : null}
        {stop ? <StatusNote testID="bar-number-stop" tone="warn" action={{ label: stop.label, testID: "bar-number-again", onPress: onAgain }}>{stop.text}</StatusNote> : null}
        {!stop && odd ? <StatusNote testID="bar-number-doubt" tone="warn" action={{ label: t(wrongUnit ? `mod.gutters.plan.unit.its.${wrongUnit}` : "mod.gutters.plan.ruler.fix"), testID: "bar-number-fix", onPress: () => (wrongUnit ? (setSure(`${wrongUnit} ${text}`), pick(wrongUnit)) : setFocus((n) => n + 1)) }}>{odd}</StatusNote> : null}
        <T v="caption" tone="mut">{t("mod.gutters.plan.bar.note")}</T>
      </ScrollView>
      <RowView style={{ gap: space[2], justifyContent: "space-between" }}>
        <View testID="bar-number-cancel"><Button label={t("common.cancel")} variant="ghost" onPress={onCancel} /></View>
        <View testID="bar-number-apply"><Button label={t(wrongUnit && unit ? `mod.gutters.plan.unit.keep.${unit}` : "mod.gutters.view.done")} onPress={apply} disabled={!ready} /></View>
      </RowView>
    </View>
  );
}
