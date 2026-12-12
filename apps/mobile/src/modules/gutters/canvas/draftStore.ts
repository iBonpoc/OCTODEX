/**
 * The saver of the canvas (what was written, the next save sends the difference) and the key of the M4b draft on the phone —
 * the app no longer writes it (spec 33 П21: the queue does); the key stays for `DEVICE_KEYS` and `forgetOldDraft` (#1050).
 */
import { diffElements, type ElementRow, type MeasurementRow, type MeasurementStore } from "./model";

export const DRAFT_KEY = "octo.mod.gutters.draft.v1";

/**
 * What the canvas has written: the next save sends only the difference. «Saved» moves only after the write
 * succeeded — a failed write leaves its change to be sent again.
 */
/** the measurement's own fields as one key: a change of them alone (the accuracy, a link) is a change to write too */
const ownKey = (m: MeasurementRow) => JSON.stringify([m.label, m.status, m.propertyId, m.leadId, m.accuracy ?? null]);

/** the row without its ordinal (#4230 Б) */
const noSeq = (e: ElementRow): ElementRow => {
  if (!("seq" in e.attrs)) return e;
  const { seq: _s, ...attrs } = e.attrs;
  return { ...e, attrs };
};

export function makeSaver(store: MeasurementStore) {
  let saved: readonly ElementRow[] = [];
  let savedM: string | null = null;
  return {
    seed(rows: readonly ElementRow[], m?: MeasurementRow) {
      saved = rows;
      if (m) savedM = ownKey(m);
    },
    async flush(m: MeasurementRow, rows: readonly ElementRow[]): Promise<"saved" | "nothing" | "failed"> {
      const ch = diffElements(saved, rows);
      const mk = ownKey(m);
      // #4230 Б: an old drawing's parts are numbered when it opens (canvas/seq.ts) — the numbers alone are never a change: they are
      // written with the first real edit, so opening and leaving the canvas (unmount, the app sent away, «Готово») writes nothing
      // and another phone never fixes its own order on a drawing it only looked at
      if (!diffElements(saved.map(noSeq), rows.map(noSeq)).save.length && !ch.remove.length) {
        if (savedM === null || mk === savedM) return "nothing";
        // the measurement's own fields only (the accuracy, a link): not a change of the drawing — no element written with it
        try {
          await store.save(m, { save: [], remove: [] }, rows);
          savedM = mk;
          return "saved";
        } catch {
          return "failed";
        }
      }
      // nothing drawn changed and the measurement's own fields neither (e2e 174: «Рулетка» alone was never written once
      // every stroke was written at once)
      // — and a measurement never written with nothing drawn stays unwritten (opening the canvas makes no empty draft)
      if (!ch.save.length && !ch.remove.length && (savedM === null || mk === savedM)) return "nothing";
      try {
        await store.save(m, ch, rows);
        saved = rows;
        savedM = mk;
        return "saved";
      } catch {
        return "failed";
      }
    },
  };
}
