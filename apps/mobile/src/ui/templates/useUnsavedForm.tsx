/**
 * #5358: a full-screen form with unsaved input is asked by «Обновить» before the reload, the same question as on leaving it
 * (../unsavedAskSheet). `useLeaveGuard` uses it; a form with no leave guard uses it alone. `release` — the screen leaves by its own
 * save: nothing of it is lost any more.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/i18n";
import { noteQuestionCancelled, registerDirtySheet, SAVE_WAIT_MS } from "../dirtySheets";
import { UnsavedAskSheet } from "../unsavedAskSheet";

export function useUnsavedForm(o: { dirty: boolean; save?: () => void; preview?: boolean }): { release: () => void; sheet: ReactNode } {
  const { t } = useI18n();
  const [discard, setDiscard] = useState<(() => void) | null>(null);
  const off = useRef<(() => void) | null>(null);
  const release = useCallback(() => {
    off.current?.();
    off.current = null;
  }, []);
  const on = o.dirty && !o.preview;
  useEffect(() => {
    if (!on) return;
    off.current = registerDirtySheet({ ask: (d) => setDiscard(() => d), shows: true });
    return () => {
      release();
      setDiscard(null);
    };
  }, [on, release]);
  const save = o.save;
  const sheet = (
    <UnsavedAskSheet
      visible={!!discard}
      text={t("unsaved.screenText")}
      onSave={
        save
          ? () => {
              setDiscard(null);
              save();
              setTimeout(() => off.current && noteQuestionCancelled(), SAVE_WAIT_MS);
            }
          : undefined
      }
      onDiscard={() => {
        setDiscard(null);
        discard?.();
      }}
      onKeep={() => {
        setDiscard(null);
        noteQuestionCancelled();
      }}
    />
  );
  return { release, sheet };
}
