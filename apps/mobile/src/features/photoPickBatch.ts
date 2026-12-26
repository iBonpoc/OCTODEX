import type { PickedImage, PickedPhoto } from "@/data/photoShrink";

/** #5473: at most this many photos from the gallery at once (each is made smaller on the phone, one after another) */
export const PHOTO_PICK_MAX = 20;

/** how many may be picked: the general limit, or less where the place takes less (a checklist item); never under one */
export const pickLimit = (max?: number) => Math.max(1, Math.min(max ?? PHOTO_PICK_MAX, PHOTO_PICK_MAX));

/**
 * #5473: several picked photos go the one-photo way, in their order, one after another (a phone's memory). One that cannot be
 * read does not stop the rest. Returns how many were not added (also those over `max`: a browser does not keep the limit).
 * `add` answers false when it did not keep the photo.
 */
export async function addPicked(assets: readonly PickedImage[], max: number, prep: (a: PickedImage) => Promise<PickedPhoto | undefined>, add: (got: PickedPhoto) => boolean): Promise<number> {
  let lost = Math.max(0, assets.length - max);
  for (const a of assets.slice(0, max)) {
    try {
      const got = await prep(a);
      if (!got || !add(got)) lost++;
    } catch (e) {
      console.warn("[photoPick]", String((e as Error)?.message ?? e).slice(0, 200));
      lost++;
    }
  }
  return lost;
}
