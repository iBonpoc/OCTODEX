/**
 * #4661 PR-3 («Дизайн-аудит GoRix» п.7, DS Б1 «Вопрос о несохранённом — одно правило»): the ONE question about unsaved work.
 * Was three ways: the sheet's own «Сохранить изменения?» (its own yellow button), a form screen's «Выйти без сохранения? · Отмена ·
 * Выйти» (`ConfirmSheet`) and a tab over a form under the card («Остаться · Выйти без сохранения»). Now everywhere: the title
 * «Сохранить изменения?», a line of what is unsaved, and up to three answers in a column — «Сохранить» (only where it can be saved
 * here), «Не сохранять», «Продолжить правку». Esc, the system «Назад», the ground and a swipe on the question = «Продолжить правку».
 *
 * `UnsavedAsk` — the answers' column (the sheet draws it in its own body); `UnsavedAskSheet` — the question in a sheet of its own
 * (a form screen, the tab bar). testIDs: `unsaved-save`, `unsaved-discard`, `unsaved-keep`.
 */
import { View } from "react-native";
import { component, radius, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { Button } from "./controls";
import { Press, T } from "./primitives";

export type UnsavedAnswers = {
  /** «Сохранить»: only where the work can be saved right here; may return a Promise (the button shows its loading, DS §7.4) */
  onSave?: () => void | Promise<unknown>;
  onDiscard: () => void;
  onKeep: () => void;
};

/** the question's words and answers; `text` — what is unsaved (the sheet: «в этом окне», a screen: «на этом экране») */
export function UnsavedAsk({ text, onSave, onDiscard, onKeep, title = true }: UnsavedAnswers & { text?: string; title?: boolean }) {
  const { t } = useI18n();
  const { c } = useTheme();
  return (
    <View style={{ gap: space[3] }} accessibilityLiveRegion="polite" testID="unsaved-ask">
      {title ? <T v="heading">{t("sheet.unsavedTitle")}</T> : null}
      <T v="body" tone="mut">{text ?? t("sheet.unsavedText")}</T>
      {onSave ? <Button testID="unsaved-save" label={t("ue.save")} variant="primary" full waits onPress={onSave} /> : null}
      {/* «Не сохранять» — the cell with red words: the work goes, but it is not a delete (no red fill, DS §7.3) */}
      <Press
        testID="unsaved-discard"
        onPress={onDiscard}
        visibleHeight={component.button.phone}
        accessibilityRole="button"
        accessibilityLabel={t("sheet.discard")}
        style={{ height: component.button.phone, borderRadius: radius.pill, backgroundColor: c.surf2, alignItems: "center", justifyContent: "center" }}
      >
        <T v="button" tone="bad">{t("sheet.discard")}</T>
      </Press>
      <Press
        testID="unsaved-keep"
        onPress={onKeep}
        visibleHeight={component.button.phone}
        accessibilityRole="button"
        accessibilityLabel={t("sheet.keepEditing")}
        style={{ height: component.button.phone, alignItems: "center", justifyContent: "center" }}
      >
        <T v="button">{t("sheet.keepEditing")}</T>
      </Press>
    </View>
  );
}
