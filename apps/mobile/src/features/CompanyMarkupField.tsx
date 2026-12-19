/**
 * #2437 Б: the company's markup on bought materials on screens — the question at the company's creation, the field in
 * Настройки → Документы and the «?» beside them (DS Б7: where I am · what it is for · what to do · where it is set).
 * The founder, 13.12.2026 (#4343): the field starts EMPTY (no ready 15 %), «обычно 15–20 %»; the server's 1500 for a
 * company without its own number is a fallback, never shown as a choice.
 */
import { useEffect, useState } from "react";
import type { Href } from "expo-router";
import { component, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { TextField } from "@/ui/controls";
import { formatBps } from "@/ui/numberInput";
import { readMarkup } from "@/features/companyMarkupText";
export { markupPct } from "@/features/companyMarkupText";
import { HelpButton } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { RowView } from "@/ui/surfaces";

/** the words of a group with «?» right after them (DS Б7; a row of 44, #4138) */
export function MarkupTitle({ title, to, toLabel, testID }: { title: string; to?: Href; toLabel?: string; testID?: string }) {
  const { t } = useI18n();
  return (
    <RowView style={{ gap: space[2], alignItems: "center", minHeight: component.button.hit }}>
      <T v="heading" numberOfLines={1} style={{ flexShrink: 1, minWidth: 0 }}>
        {title}
      </T>
      <HelpButton title={t("cmk.help.title")} text={t("cmk.help.text")} to={to ? { href: to, label: toLabel } : undefined} testID={testID} />
    </RowView>
  );
}

/**
 * The markup field: empty when no number is chosen (null), a percent otherwise. `onChange(null)` — emptied or not a
 * percent yet; `onBad` — the text is not a percent (the caller's «Сохранить» waits).
 */
export function MarkupInput({ bps, onChange, label, testID, onBad, error, invalid, maxBps, emptyWord }: { bps: number | null; onChange: (b: number | null) => void; label: string; testID?: string; onBad?: (bad: boolean) => void; error?: string; /** #4740: the frame red, the words said under the row by the owner (three fields in one row) */ invalid?: boolean; /** #4740: the deposit — up to 100 % (empty = none) */ maxBps?: number; /** #4740 (design review): what an empty field means, in the «%» place («нет» — no deposit) */ emptyWord?: string }) {
  const { t } = useI18n();
  const [text, setText] = useState(bps === null ? "" : formatBps(bps));
  const [bad, setBad] = useState(false);
  // a number set from outside (a sync, «Вернуть») is shown, unless it is what the text already says
  useEffect(() => {
    if (readMarkup(text, maxBps).bps !== bps) setText(bps === null ? "" : formatBps(bps));
    // only when the value from outside changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bps]);
  return (
    <TextField
      type="percent"
      value={text}
      label={label}
      float
      placeholder=""
      suffix={emptyWord && text.trim() === "" ? emptyWord : "%"}
      testID={testID}
      error={bad ? t("num.bad.percent") : error}
      invalid={invalid}
      onChangeText={(v) => {
        setText(v);
        const r = readMarkup(v, maxBps);
        setBad(r.bad);
        onBad?.(r.bad);
        if (!r.bad && !r.unfinished) onChange(r.bps);
      }}
    />
  );
}
