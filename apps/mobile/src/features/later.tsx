/**
 * «Позже» — put a reason of «Требует действия» off until a day, for the whole company (#2097, #2123): the menu of days by the
 * button and «Выбрать дату…». One for «Разбор дел» and the queue's card with a question (#5646).
 */
import { useRef, useState, type ReactNode } from "react";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { Menu, useToast } from "@/ui/overlays";
import { SNOOZE_DAYS, canSnoozeTo, snoozeDay, snoozeUntil } from "@/features/attentionSnooze";
import { PickDaySheet } from "@/features/PickDaySheet";
import type { DayKey } from "@/features/zone";

export type Anchor = { x: number; y: number; w: number; h: number };

export function useLater(): { openLater: (itemId: string, at: Anchor) => void; later: ReactNode } {
  const { snoozeAttention, online, db, closeDocOpen, undoTogether } = useStore();
  const { t, dayOf } = useI18n();
  const toast = useToast();
  const [at, setAt] = useState<Anchor | null>(null);
  // the menu says what was picked after it closed itself: the reason is kept apart from «open»
  const asked = useRef<string | null>(null);
  const [pickFor, setPickFor] = useState<string | null>(null);
  const put = (itemId: string, day: DayKey) => {
    if (!canSnoozeTo(day)) return;
    // #5646: «Позже» on a card with a question — the opening is answered «later»; «Вернуть» brings both back
    const o = (db.docOpens ?? []).find((x) => x.memberId === db.me && !x.outcome && (itemId === `inv-${x.docId}` || itemId === `est-${x.docId}`));
    const snoozed = snoozeAttention(itemId, snoozeUntil(day));
    const undo = o ? undoTogether([snoozed, closeDocOpen(o.id, "later")]) : snoozed;
    toast.show(online ? t("triage.laterSaved", { date: dayOf(day) }) : t("offline.queued"), undo);
  };
  return {
    openLater: (id, anchor) => {
      asked.current = id;
      setAt(anchor);
    },
    later: (
      <>
        <Menu
          visible={!!at}
          anchor={at}
          title={t("triage.laterTitle")}
          items={[
            ...SNOOZE_DAYS.map((x) => ({ key: x.key as string, label: t(`triage.later.${x.key}`, { date: dayOf(snoozeDay(x.days)) }), testID: `triage-later-${x.key}` })),
            { key: "pick", label: t("triage.later.pick"), testID: "triage-later-pick" },
          ]}
          onSelect={(k) => {
            const id = asked.current;
            setAt(null);
            if (!id) return;
            if (k === "pick") return setPickFor(id);
            put(id, snoozeDay(SNOOZE_DAYS.find((x) => x.key === k)!.days));
          }}
          onClose={() => setAt(null)}
        />
        <PickDaySheet
          open={!!pickFor}
          onClose={() => setPickFor(null)}
          onPick={(day) => {
            if (pickFor) put(pickFor, day);
            setPickFor(null);
          }}
        />
      </>
    ),
  };
}
