/**
 * #5555: the photos of a document's pages on an employee's phone — the copy made here, else the cloud's by a signed address (cloud/photoUrl.ts) — as `data:` pictures: the page
 * and its paper take nothing else (features/photoPage.ts). None, whatever the reason, — undefined: the drawing stands on white. The client's page has its own way
 * (cloud/portalPhoto.ts).
 */
import { useEffect, useMemo, useReducer, useRef } from "react";
import { base64 } from "@/cloud/portalPhoto";
import { usePhotoUrls } from "@/cloud/photoUrl";
import { useStore } from "@/data/store";
import type { DB, Estimate, FileItem } from "@/data/types";
import { pagePhotoFits } from "@/modules/registry";
import { onWebPhotos, webPhotosReady } from "@/data/webPhotos";
import { clientPages, type DocAttachPage } from "./docPages";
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

/** the file of a page's photo when it may be shown to the client of this estimate: a cut copy, of his own house (the server asks the same, `portal_photo_open`). Pure */
export const photoFileOf = (db: DB, e: Pick<Estimate, "customerId" | "propertyId"> | undefined, pg: Pick<DocAttachPage, "photo">): FileItem | undefined =>
  e && hasPhoto(pg) ? (db.files ?? []).find((x) => x.id === pg.photo!.file && x.kind === "drawing" && pagePhotoFits(db, e, x)) : undefined;

/** `e` — whose estimate the pages are of; not known — no photo */
export function usePagePhotos(e: Pick<Estimate, "customerId" | "propertyId"> | undefined): PagePhoto {
  const { db } = useStore(), urlOf = usePhotoUrls(), latest = useRef(db), customerId = e?.customerId, propertyId = e?.propertyId;
  latest.current = db;
  const { files, customers, properties, leads, moduleData } = db;
  return useMemo(() => {
    const had = new Map<string, Promise<string | undefined>>();
    return async (pg) => {
      await webPhotosReady();
      const f = photoFileOf(latest.current, customerId !== undefined && propertyId !== undefined ? { customerId, propertyId } : undefined, pg), uri = f && urlOf({ id: f.id, uri: liveUri(f.uri), inCloud: f.inCloud });
      if (!uri) return undefined;
      const was = had.get(uri) ?? readPicture(uri);
      had.set(uri, was);
      return was;
    };
    // (what the answer is made of, not every change of the data: the page asks again each time this is another function)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files, customers, properties, leads, moduleData, customerId, propertyId, urlOf]);
}
