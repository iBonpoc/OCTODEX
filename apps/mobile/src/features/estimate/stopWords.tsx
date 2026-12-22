import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { ppmToPctText } from "@octo/estimating-engine";
import { useI18n, type DictKey } from "@/i18n";
import { FieldError } from "@/ui/requiredForm";
import { wordsOf, type Did, type TypedRow } from "./typedRows";

/** the field a stopped press names */
export type StopField = "discount" | "tax" | "deposit" | "name" | "qty" | "price" | "cost";

type Tr = ReturnType<typeof useI18n>["t"];
/** «Не отправлено — проверьте скидку»: at the field the cursor goes to — not a toast, which would lie over the button for 5 s (#5051) */
export const stopText = (t: Tr, did: Did, field: StopField): string => t(did === "send" ? "num.stop.send" : "num.stop.save", { what: t(`num.stop.${field}` as DictKey) });
/** «Осталось 10 %. Не больше 100 %» — what counts now, then what is wrong with the text */
export const keptPercent = (t: Tr, n: string, over: boolean, rule: string): string => `${t("num.kept.percent", { n })}. ${over ? t("num.bad.over", { max: 100 }) : rule}`;
export const keptRate = (t: Tr, ppm: number, over: boolean): string => keptPercent(t, ppmToPctText(ppm), over, t("num.bad.rate"));

/** the words under the row (`typedRows`): red — or quiet once the person has seen them and gone on. The line of the stopped press then
 *  only keeps its place: the leaving is often the press itself, and nothing may move from under the finger */
export function TypedNote({ row, field, text, testID }: { row: TypedRow | undefined; field: StopField; text: string; testID: string }) {
  const { t } = useI18n();
  const words = wordsOf(row);
  if (!words) return null;
  const quiet = words === "quiet";
  const stop = row?.told ? <FieldError text={stopText(t, row.told, field)} testID={quiet ? undefined : `${testID}-stop`} /> : null;
  return (
    <View style={{ gap: space[1] }}>
      {quiet ? null : stop}
      <FieldError text={text} quiet={quiet} testID={testID} />
      {quiet && stop ? <View style={{ opacity: 0 }} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{stop}</View> : null}
    </View>
  );
}
