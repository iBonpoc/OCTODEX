/**
 * #5555: the photos of a document's pages on an employee's phone — the copy made here, else the cloud's by a signed address (cloud/photoUrl.ts) — as `data:` pictures: the page
 * and its paper take nothing else (features/photoPage.ts). None, whatever the reason, — undefined: the drawing stands on white. The client's page has its own way
 * (cloud/portalPhoto.ts).
 */
import { useEffect, useMemo, useReducer } from "react";
import { base64 } from "@/cloud/portalPhoto";
import { usePhotoUrls } from "@/cloud/photoUrl";
import { useStore } from "@/data/store";
import { onWebPhotos, webPhotosReady } from "@/data/webPhotos";
import { clientPages } from "./docPages";
import { hasPhoto } from "./estimate/drawingPage";
import { liveUri } from "./photoUri";
import type { PagePhoto } from "./DocPagesView";

const WAIT_MS = 15_000;
/** a JPEG by its address → a `data:` picture; anything else, or nothing in time, — undefined */
export async function readPicture(uri: string, get: typeof fetch = fetch): Promise<string | undefined> {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), WAIT_MS);
  try {
    const res = await get(uri, { signal: ctl.signal });
    // (a file of the phone answers with no status of its own)
    if (!res.ok && res.status !== 0) return undefined;
    const b = new Uint8Array(await res.arrayBuffer());
    return b[0] === 0xff && b[1] === 0xd8 ? `data:image/jpeg;base64,${base64(b)}` : undefined;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

/** what the paper prints: the photos of these pages that have come. Asked before the paper is made — one that does not come is not waited for longer than it takes */
export async function photosFor(pages: unknown, photoOf: PagePhoto): Promise<ReadonlyMap<string, string>> {
  const got = await Promise.all(clientPages(pages).filter(hasPhoto).map(async (pg) => [pg.photo!.file, await photoOf(pg).catch(() => undefined)] as const));
  return new Map(got.flatMap(([f, src]) => (src ? [[f, src] as const] : [])));
}

/** the browser gives the photos of its earlier pages new addresses when somebody asks for them (data/webPhotos.ts): asks, and draws again when they are there */
export function useKeptPhotos(): number {
  const [n, again] = useReducer((x: number) => x + 1, 0);
  useEffect(() => { const off = onWebPhotos(again); void webPhotosReady(); return off; }, []);
  return n;
}

export function usePagePhotos(): PagePhoto {
  const { db } = useStore(), urlOf = usePhotoUrls();
  const files = db.files;
  return useMemo(() => {
    const had = new Map<string, Promise<string | undefined>>();
    return async (pg) => {
      await webPhotosReady();
      const f = hasPhoto(pg) ? (files ?? []).find((x) => x.id === pg.photo!.file && x.kind === "drawing") : undefined, uri = f && urlOf({ id: f.id, uri: liveUri(f.uri), inCloud: f.inCloud });
      if (!uri) return undefined;
      const was = had.get(uri) ?? readPicture(uri);
      had.set(uri, was);
      return was;
    };
  }, [files, urlOf]);
}
