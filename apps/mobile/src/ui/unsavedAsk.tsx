/**
 * #4661 PR-3 («Дизайн-аудит GoRix» п.7, DS Б1 «Вопрос о несохранённом — одно правило»): the ONE question about unsaved work.
 * Was three ways: the sheet's own «Сохранить изменения?» (its own yellow button), a form screen's «Выйти без сохранения? · Отмена ·
 * Выйти» (`ConfirmSheet`) and a tab over a form under the card («Остаться · Выйти без сохранения»). Now everywhere: the title
 * «Сохранить изменения?», a line of what is unsaved, and three answers in a column, the safe one first and filled:
 *  - «Сохранить» — where the work is saved right here (the sheet, a form screen: its own main step);
 *  - or «Вернуться к форме» — where it is saved only on the form under this card (a tab pressed over it): the way to where it is saved;
 *  - «Не сохранять» (a `secondary` with red words — the work goes, nothing is deleted);
 *  - «Продолжить правку» (`ghost`) — only where the person is on the form itself (not under the tab: «Вернуться к форме» is that way).
 * Every answer is 44 high on every width (`size="bar"`; rule 3 — the main button visible ≥ 44, founder 18.12, #4669).
 * Esc, the system «Назад», the ground and a swipe on the question = «Продолжить правку» / stay. Built from `Button` only (rule 29).
 *
 * `UnsavedAsk` — the answers' column (the sheet draws it in its own body); `UnsavedAskSheet` — the question in a sheet of its own
 * (a form screen, the tab bar). testIDs: `unsaved-save` / `unsaved-to-form`, `unsaved-discard`, `unsaved-keep`.
 */
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { Button } from "./controls";
import { ButtonPair } from "./pairs";
import { T } from "./primitives";

export type UnsavedAnswers = {
  /** «Сохранить»: the work is saved right here */
  onSave?: () => void;
  /** «Вернуться к форме»: the work is saved only on the form under this card — the way there (no «Продолжить правку» then) */
  onToForm?: () => void;
  onDiscard: () => void;
  onKeep: () => void;
};

/** the question's words and answers; `text` — what is unsaved (the sheet: «в этом окне», a screen: «на этом экране») */
export function UnsavedAsk({ text, onSave, onToForm, onDiscard, onKeep, title = true }: UnsavedAnswers & { text?: string; title?: boolean }) {
  const { t } = useI18n();
  return (
    <View style={{ gap: space[3] }} accessibilityLiveRegion="polite" testID="unsaved-ask">
      {title ? <T v="heading">{t("sheet.unsavedTitle")}</T> : null}
      <T v="body" tone="mut">{text ?? t("sheet.unsavedText")}</T>
      {onSave ? (
        // three answers — the one dialog that stands in a column (founder 01.01.2027, #5151)
        <>
          <Button testID="unsaved-save" label={t("ue.save")} variant="primary" size="bar" full onPress={onSave} />
          <Button testID="unsaved-discard" label={t("sheet.discard")} variant="secondary" tone="bad" size="bar" full onPress={onDiscard} />
          <Button testID="unsaved-keep" label={t("sheet.keepEditing")} variant="ghost" size="bar" full onPress={onKeep} />
        </>
      ) : onToForm ? (
        <ButtonPair
          main={{ testID: "unsaved-to-form", label: t("unsaved.toForm"), variant: "primary", onPress: onToForm }}
          second={{ testID: "unsaved-discard", label: t("sheet.discard"), variant: "secondary", tone: "bad", onPress: onDiscard }}
        />
      ) : (
        <ButtonPair
          equal
          main={{ testID: "unsaved-discard", label: t("sheet.discard"), variant: "secondary", tone: "bad", size: "bar", onPress: onDiscard }}
          second={{ testID: "unsaved-keep", label: t("sheet.keepEditing"), variant: "ghost", size: "bar", onPress: onKeep }}
        />
      )}
    </View>
  );
}
