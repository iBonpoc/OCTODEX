import type { PickedImage, PickedPhoto } from "@/data/photoShrink";
import { NO_UNDO, type GuardedUndo } from "@/data/undo";

/** #5473: at most this many photos from the gallery at once (each is made smaller on the phone, one after another) */
export const PHOTO_PICK_MAX = 20;

/** how many may be picked: the general limit, or less where the place takes less (a checklist item); never under one */
export const pickLimit = (max?: number) => Math.max(1, Math.min(max ?? PHOTO_PICK_MAX, PHOTO_PICK_MAX));

export interface Picked {
  added: number;
  /** could not be read, or was not added */
  unread: number;
  /** over the limit (a browser does not keep it) */
  over: number;
  /** «Вернуть» of every photo that gave one */
  undos: GuardedUndo[];
}

/**
 * #5473: several picked photos go the one-photo way, in their order. First all are made anew, one after another (a phone's
 * memory; only their addresses are kept; `step` is told which one), then all are added at once: in the cloud a photo's op
 * leaves `SEND_AFTER_MS` after it was added, and the batch's one «Вернуть» must come while every one still waits. One that
 * cannot be read does not stop the rest. `add` gives that photo's «Вернуть»; false, null or «nothing to take back» (NO_UNDO) —
 * the photo was not added.
 */
export async function addPicked(assets: readonly PickedImage[], max: number, prep: (a: PickedImage) => Promise<PickedPhoto | undefined>, add: (got: PickedPhoto) => GuardedUndo | false | null | void, step?: (i: number, n: number) => void): Promise<Picked> {
  const take = assets.slice(0, max);
  const out: Picked = { added: 0, unread: 0, over: assets.length - take.length, undos: [] };
  const lost = (e: unknown) => {
    console.warn("[photoPick]", String((e as Error)?.message ?? e).slice(0, 200));
    out.unread++;
  };
  const made: PickedPhoto[] = [];
  for (const [i, a] of take.entries()) {
    step?.(i + 1, take.length);
    try {
      const got = await prep(a);
      if (got) made.push(got);
      else out.unread++;
    } catch (e) {
      lost(e);
    }
  }
  for (const got of made) {
    try {
      const kept = add(got);
      if (kept === false || kept === null || kept === NO_UNDO) out.unread++;
      else {
        out.added++;
        if (kept) out.undos.push(kept);
      }
    } catch (e) {
      lost(e);
    }
  }
  return out;
}

type Say = (key: "c5473.added" | "c5473.addedOf" | "c5473.unread" | "c5473.over" | "c5473.notAdded", vars: Record<string, number>) => string;

/** what the one toast of a batch says: how many were added (of how many picked) and what did not come */
export function batchText(t: Say, r: Picked): string {
  const lost = r.unread + r.over;
  if (!r.added) return t("c5473.notAdded", { n: lost });
  if (!lost) return t("c5473.added", { n: r.added });
  return [t("c5473.addedOf", { n: r.added, m: r.added + lost }), r.unread ? t("c5473.unread", { n: r.unread }) : "", r.over ? t("c5473.over", { n: r.over }) : ""].filter(Boolean).join(" · ");
}
