/**
 * #4661 PR-3: the one question about unsaved work (./unsavedAsk.tsx) in a sheet of its own — for a form screen (`useLeaveGuard`)
 * and a tab pressed over a form under the card (`nav/TabBar`). Closing the sheet any way (✕, Esc, the ground, a swipe) is
 * «Продолжить правку» (DS Б1).
 */
import { useI18n } from "@/i18n";
import { Sheet } from "./overlays";
import { UnsavedAsk, type UnsavedAnswers } from "./unsavedAsk";

export function UnsavedAskSheet({ visible, text, onSave, onDiscard, onKeep }: UnsavedAnswers & { visible: boolean; text: string }) {
  const { t } = useI18n();
  return (
    <Sheet visible={visible} onClose={onKeep} title={t("sheet.unsavedTitle")} height="fit">
      <UnsavedAsk title={false} text={text} onSave={onSave} onDiscard={onDiscard} onKeep={onKeep} />
    </Sheet>
  );
}
