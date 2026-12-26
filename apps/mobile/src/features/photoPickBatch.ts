import type { PickedImage, PickedPhoto } from "@/data/photoShrink";
import type { GuardedUndo } from "@/data/undo";

/** #5473: at most this many photos from the gallery at once (each is made smaller on the phone, one after another) */
export const PHOTO_PICK_MAX = 20;

/** how many may be picked: the general limit, or less where the place takes less (a checklist item); never under one */
export const pickLimit = (max?: number) => Math.max(1, Math.min(max ?? PHOTO_PICK_MAX, PHOTO_PICK_MAX));

export interface Picked {
  added: number;
  /** could not be read, or could not be kept */
  unread: number;
  /** over the limit (a browser does not keep it) */
  over: number;
  /** «Вернуть» of every photo that gave one */
  undos: GuardedUndo[];
}

/**
 * #5473: several picked photos go the one-photo way, in their order, one after another (a phone's memory). One that cannot be
 * read does not stop the rest. `add` answers false when it did not keep the photo, or with that photo's «Вернуть»; `step` is
 * told which one is being made.
 */
export async function addPicked(assets: readonly PickedImage[], max: number, prep: (a: PickedImage) => Promise<PickedPhoto | undefined>, add: (got: PickedPhoto) => unknown, step?: (i: number, n: number) => void): Promise<Picked> {
  const take = assets.slice(0, max);
  const out: Picked = { added: 0, unread: 0, over: assets.length - take.length, undos: [] };
  for (const [i, a] of take.entries()) {
    step?.(i + 1, take.length);
    try {
      const got = await prep(a);
      const kept = got ? add(got) : false;
      if (kept === false) out.unread++;
      else {
        out.added++;
        if (typeof kept === "function") out.undos.push(kept as GuardedUndo);
      }
    } catch (e) {
      console.warn("[photoPick]", String((e as Error)?.message ?? e).slice(0, 200));
      out.unread++;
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
