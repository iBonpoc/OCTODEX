/**
 * #1080 (docs/specs/86): a photo another device took is shown from the cloud. The files row of a photo reaches every phone
 * that may see it, but its picture lives in the private bucket «files»: the screen loads it by a signed address, made for
 * the person on this phone (Storage checks files_bucket_read → app.can_read_file_object — a tech gets only his own and his
 * visit's photos). A photo still on this phone is shown from its own copy (features/photoUri.liveUri) — never signed.
 *
 * - The object's name is `${companyId}/${fileId}.jpg` — the name uploadPhoto (cloud/ops.ts) writes; the row's storage_key
 *   is not needed (and is not read: the policy finds the row by the id in the NAME, never by storage_key).
 * - Addresses asked in one tick go in one `createSignedUrls` (a grid of 30 photos — one request, not 30).
 * - An address lives 15 minutes; it is asked anew 2 minutes before its end (the old one keeps showing meanwhile).
 * - No object yet (the other phone has not sent it) or no answer — the picture sign; asked again in 1, 2, 4 … 16 minutes.
 * - Sign-out, another person or another company — the addresses are forgotten (signedPhotos.forgetSignedPhotos).
 * - PR-2: a photo once seen is kept on the phone (cloud/seenPhotos.ts) and shown from that file — no address, no network.
 * Demo (no cloud company) — nothing is asked: the seed's photos are only on this phone.
 */
import { useEffect, useMemo, useReducer } from "react";
import { useAuth } from "./auth";
import { supabase } from "./client";
import { pickUrl, seenPhotosOf } from "./seenPhotos";
import { signedPhotosOf, type ShownPhoto, type SignFn } from "./signedPhotos";

export { photoKey, type ShownPhoto } from "./signedPhotos";

const signWithSupabase: SignFn = async (paths, seconds) => {
  const { data, error } = await supabase.storage.from("files").createSignedUrls(paths, seconds);
  if (error) throw error;
  return (data ?? []).map((d) => ({ path: d.path, signedUrl: d.signedUrl, error: d.error }));
};

/**
 * The address a photo tile loads: `urlOf(p)` — the live copy on this phone, else the copy kept when it was seen (a phone),
 * else the signed address of the cloud's file (undefined until it comes: the picture sign; once it comes the phone keeps
 * the picture). Re-renders when addresses or kept files come.
 */
export function usePhotoUrls(): (p: ShownPhoto) => string | undefined {
  const { company, userId, memberships } = useAuth();
  const cloud = company && userId ? { companyId: company.companyId, photos: signedPhotosOf(userId, company.companyId, signWithSupabase) } : null;
  const [seen, bump] = useReducer((n: number) => n + 1, 0);
  const photos = cloud?.photos;
  const companies = memberships.map((m) => m.companyId).join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- by the list of companies, not the array's identity
  const kept = useMemo(() => (company && userId ? seenPhotosOf(userId, company.companyId, companies.split(",")) : null), [userId, company?.companyId, companies]);
  useEffect(() => {
    if (!photos) return;
    const off = photos.subscribe(bump);
    const off2 = kept?.subscribe(bump);
    bump(); // an answer that came before this subscription (a fast network) is read now, not missed
    return () => {
      off();
      off2?.();
    };
  }, [photos, kept]);
  const companyId = cloud?.companyId;
  return useMemo(
    () => (p: ShownPhoto) => pickUrl(p, { companyId, photos, kept }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `seen`: a new function when addresses came (the screen reads again)
    [photos, kept, companyId, seen],
  );
}
