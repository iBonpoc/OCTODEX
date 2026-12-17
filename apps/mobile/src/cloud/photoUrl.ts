/**
 * #1080 (docs/specs/86): a photo another device took is shown from the cloud. The files row of a photo reaches every phone
 * that may see it, but its picture lives in the private bucket «files»: the screen loads it by a signed address, made for
 * the person on this phone (Storage checks files_bucket_read → app.can_read_file_object — a tech gets only his own and his
 * visit's photos). A photo still on this phone is shown from its own copy (features/photoUri.liveUri) — never signed.
 *
 * - The object's name is `${companyId}/${fileId}.jpg` — the name uploadPhoto (cloud/ops.ts) writes; the row's storage_key
 *   is not needed (and is not read: the policy finds the row by the id in the NAME, never by storage_key).
 * - Addresses asked in one tick go in one `createSignedUrls` (a grid of 30 photos — one request, not 30).
 * - An address lives an hour; it is asked anew 5 minutes before its end (the old one keeps showing meanwhile).
 * - No object yet (the other phone has not sent it) or no answer — the picture sign; asked again in a minute.
 * Demo (no cloud company) — nothing is asked: the seed's photos are only on this phone.
 */
import { useEffect, useMemo, useReducer } from "react";
import { useAuth } from "./auth";
import { supabase } from "./client";
import { needsCloud, photoKey, SignedPhotos, type ShownPhoto, type SignFn } from "./signedPhotos";

export { photoKey, type ShownPhoto } from "./signedPhotos";

const signWithSupabase: SignFn = async (paths, seconds) => {
  const { data, error } = await supabase.storage.from("files").createSignedUrls(paths, seconds);
  if (error) throw error;
  return (data ?? []).map((d) => ({ path: d.path, signedUrl: d.signedUrl, error: d.error }));
};

let shared: { userId: string; photos: SignedPhotos } | null = null;
function photosOf(userId: string): SignedPhotos {
  if (shared?.userId !== userId) {
    shared?.photos.clear();
    shared = { userId, photos: new SignedPhotos(signWithSupabase) };
  }
  return shared.photos;
}

/**
 * The address a photo tile loads: `urlOf(p)` — the live copy on this phone, else the signed address of the cloud's file
 * (undefined until it comes: the picture sign). Re-renders when addresses come.
 */
export function usePhotoUrls(): (p: ShownPhoto) => string | undefined {
  const { company, userId } = useAuth();
  const cloud = company && userId ? { companyId: company.companyId, photos: photosOf(userId) } : null;
  const [seen, bump] = useReducer((n: number) => n + 1, 0);
  const photos = cloud?.photos;
  useEffect(() => photos?.subscribe(bump), [photos]);
  const companyId = cloud?.companyId;
  return useMemo(
    () => (p: ShownPhoto) => (p.uri ? p.uri : photos && companyId && needsCloud(p) ? photos.url(photoKey(companyId, p.id)) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `seen`: a new function when addresses came (the screen reads again)
    [photos, companyId, seen],
  );
}
