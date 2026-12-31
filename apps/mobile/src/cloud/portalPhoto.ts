/**
 * #5555: the photo of the house for a page of the client's document on /p/ — the bytes from the edge function portal-photo (supabase/functions/portal-photo). The page
 * sends its /p/ token and which page of the document it has, never a file's id; the answer names the file, and a photo cut for another drawing (another version was
 * sent meanwhile) is not taken. No photo, whatever the reason, — undefined: the drawing stands on white (PhotoPageView). Kept in the page's memory only.
 */
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/config/backend";
import type { DocAttachPage } from "@/features/docPages";

const WAIT_MS = 20_000;

/** bytes → base64 by parts: a whole photo at once is too many arguments */
export function base64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function fetchPagePhoto(token: string, page: Pick<DocAttachPage, "id" | "photo">): Promise<string | undefined> {
  if (!page.photo) return undefined;
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), WAIT_MS);
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/portal-photo`, {
      method: "POST",
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ token, page: page.id }),
      signal: ctl.signal,
    });
    if (!res.ok || res.headers.get("content-type") !== "image/jpeg" || res.headers.get("x-file") !== page.photo.file) return undefined;
    return `data:image/jpeg;base64,${base64(new Uint8Array(await res.arrayBuffer()))}`;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

/** one page's photos: asked once each when a page is opened; one that did not come is asked again at the next opening */
export function pagePhotos(token: string, get = fetchPagePhoto): (page: DocAttachPage) => Promise<string | undefined> {
  const had = new Map<string, Promise<string | undefined>>();
  return (page) => {
    const key = `${page.id} ${page.photo?.file}`, was = had.get(key);
    if (was) return was;
    const p = get(token, page).then((src) => { if (!src) had.delete(key); return src; });
    had.set(key, p);
    return p;
  };
}
