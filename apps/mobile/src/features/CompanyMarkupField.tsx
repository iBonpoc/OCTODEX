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
import { CATALOG_MARKUP_MAX_BPS } from "@octo/estimating-engine";
import { readMarkup } from "@/features/companyMarkupText";
export { markupPct } from "@/features/companyMarkupText";
import { HelpButton } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { RowView } from "@/ui/surfaces";
import type { ScreenHelp } from "@/features/help/helpRegistry";

/** «Это ваш процент…» → «это ваш процент…» after «Наценка — » (design review #4987: each paragraph of the block's «?» starts with its field) */
const lowerFirst = (s: string) => s.charAt(0).toLocaleLowerCase() + s.slice(1);

/** the words of a group with «?» right after them (DS Б7; a row of 44, #4138). #4987: `lead` — the block's own words first (the
 *  estimate's days, the deposit), then the markup's; `helpTitle` — the sheet's title then (the block's, not «Наценка…») */
export function MarkupTitle({ title, to, toLabel, testID, lead, helpTitle }: { title: string; to?: Href; toLabel?: string; testID?: string; lead?: string; helpTitle?: string }) {
  const { t } = useI18n();
  return (
    <RowView style={{ gap: space[2], alignItems: "center", minHeight: component.button.hit }}>
      <T v="heading" numberOfLines={1} style={{ flexShrink: 1, minWidth: 0 }}>
        {title}
      </T>
      <HelpButton title={helpTitle ?? t("cmk.help.title")} text={lead ? `${lead}\n\n${t("co.help.markup")} — ${lowerFirst(t("cmk.help.text"))}` : t("cmk.help.text")} to={to ? { href: to, label: toLabel } : undefined} testID={testID} />
    </RowView>
  );
}

/** #4987 (founder «где знаки вопроса? просил везде», #890): a block's title with its «?» — an entry of the registry (`resolveHelp`, #890) — the same row */
export function HelpTitle({ title, help, testID }: { title: string; help: ScreenHelp; testID?: string }) {
  return (
    <RowView style={{ gap: space[2], alignItems: "center", minHeight: component.button.hit }}>
      <T v="heading" numberOfLines={1} style={{ flexShrink: 1, minWidth: 0 }}>
        {title}
      </T>
      <HelpButton title={title} text={typeof help === "string" ? help : help.body} to={typeof help === "string" ? undefined : help.to} testID={testID} />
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
      error={bad ? (readMarkup(text, maxBps).over ? t("num.bad.over", { max: (maxBps ?? CATALOG_MARKUP_MAX_BPS) / 100 }) : t("num.bad.percent")) : error}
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
