/**
 * #2853, #2354 (#2010): «Выйти без сохранения?» for a form screen — the header's «‹ назад» and every other «back» (the iOS swipe,
 * the Android system «Назад», the browser's back) ask first while there are unsaved edits (rule 5). EditorScreen uses it; a form
 * that is not an EditorScreen (a `Screen form`, e.g. «Новая работа») uses it the same way. The rules — ./leaveGuard.ts.
 *
 * `back` — for the header; `sheet` — put it next to the Screen; `lift` — call it right before the screen leaves by itself (a save
 * that goes on to the new thing): a save is not a loss.
 */
import { useState, type ReactNode } from "react";
import { useIsFocused, usePreventRemove } from "expo-router";
import { useI18n } from "@/i18n";
import { ConfirmSheet } from "./parts";
import { guardOn, leaveNow } from "./leaveGuard";

export function useLeaveGuard(o: {
  dirty: boolean;
  back: () => void;
  preview?: boolean;
}): { back: () => void; lift: () => void; sheet: ReactNode } {
  const { t } = useI18n();
  const [leave, setLeave] = useState(false);
  // a «back» that is not the header's is held while there are edits — the same question; `held` goes on with it after «Выйти»
  const [held, setHeld] = useState<(() => void) | null>(null);
  const focused = useIsFocused();
  const lift = usePreventRemove(
    guardOn(o.dirty, focused, !!o.preview),
    ({ repeat }) => {
      setHeld(() => repeat);
      setLeave(true);
    },
  );
  const back = () => (o.dirty ? setLeave(true) : o.back());
  const ask = leave
    ? {
        title: t("tpl.leaveTitle"),
        text: t("tpl.leaveText"),
        yes: t("tpl.leave"),
        onYes: () => leaveNow(held, lift, o.back),
      }
    : null;
  const sheet = (
    <ConfirmSheet
      ask={ask}
      onClose={() => {
        setLeave(false);
        setHeld(null);
      }}
    />
  );
  return { back, lift, sheet };
}
