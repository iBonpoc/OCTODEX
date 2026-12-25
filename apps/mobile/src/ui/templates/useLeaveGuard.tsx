/**
 * #2853, #2354 (#2010), #4661 PR-3: the one question «Сохранить изменения?» (DS Б1, ../unsavedAsk.tsx) for a form screen — the header's «‹ назад» and every other «back» (the iOS swipe,
 * the Android system «Назад», the browser's back) ask first while there are unsaved edits (rule 5). EditorScreen uses it; a form
 * that is not an EditorScreen (a `Screen form`, e.g. «Новая работа») uses it the same way. The rules — ./leaveGuard.ts.
 *
 * `back` — for the header; `sheet` — put it next to the Screen; `lift` — call it right before the screen leaves by itself (a save
 * that goes on to the new thing): a save is not a loss.
 */
import { useState, type ReactNode } from "react";
import { useUnsavedForm } from "./useUnsavedForm";
import { useIsFocused, usePreventRemove } from "expo-router";
import { useI18n } from "@/i18n";
import { UnsavedAskSheet } from "../unsavedAskSheet";
import { guardOn, leaveNow } from "./leaveGuard";

export function useLeaveGuard(o: {
  dirty: boolean;
  back: () => void;
  preview?: boolean;
  /** #4661 PR-3: «Сохранить» in the question — the screen's own save (its main step). None — the question has no «Сохранить» */
  save?: () => void;
}): { back: () => void; lift: () => void; sheet: ReactNode } {
  const { t } = useI18n();
  const [leave, setLeave] = useState(false);
  // a «back» that is not the header's is held while there are edits — the same question; `held` goes on with it after «Не сохранять»
  const [held, setHeld] = useState<(() => void) | null>(null);
  const focused = useIsFocused();
  // #5358: «Обновить» asks the same question before it reloads — a form under another card too
  const forUpdate = useUnsavedForm({ dirty: o.dirty, save: o.save, preview: o.preview });
  const stepAside = usePreventRemove(
    guardOn(o.dirty, focused, !!o.preview),
    ({ repeat }) => {
      setHeld(() => repeat);
      setLeave(true);
    },
  );
  const lift = () => {
    forUpdate.release();
    stepAside();
  };
  const back = () => (o.dirty ? setLeave(true) : o.back());
  const close = () => {
    setLeave(false);
    setHeld(null);
  };
  // #4661 PR-3 (DS Б1): the one question — «Сохранить изменения?» · «Сохранить» · «Не сохранять» · «Продолжить правку»
  const save = o.save;
  const sheet = (
    <>
    {forUpdate.sheet}
    <UnsavedAskSheet
      visible={leave}
      text={t("unsaved.screenText")}
      onSave={save ? () => { close(); save(); } : undefined}
      onDiscard={() => {
        const h = held;
        close();
        leaveNow(h, lift, o.back);
      }}
      onKeep={close}
    />
    </>
  );
  return { back, lift, sheet };
}
