/**
 * #5555: the cut copies of a photo the clients' pages stand on — made by themselves, nobody is asked. The page names its file at once (the module's `estimatePages`); this makes
 * the file: only the part of the photo with the house, at most 1600 px, a new JPEG with nothing of the original's metadata (`cutForPage`). Here, on the phone; to the cloud by
 * the queue, as any photo of the module. A photo that is not here yet waits for the next change of the data; one that would not be cut is not tried again till the next start.
 */
import { useEffect, useRef } from "react";
import { usePhotoUrls } from "@/cloud/photoUrl";
import { cutForPage } from "@/data/photoShrink";
import { useStore } from "@/data/store";
import { missingCopies } from "./estimate/freshPages";
import { liveUri, madeHere } from "./photoUri";
import { useKeptPhotos } from "./usePagePhotos";

export function PageCopies() {
  const store = useStore(), urlOf = usePhotoUrls(), kept = useKeptPhotos();
  const { db, role } = store, latest = useRef(store), tried = useRef(new Set<string>());
  latest.current = store;
  useEffect(() => {
    for (const { copy, keep } of missingCopies(db, role)) {
      if (tried.current.has(copy.file)) continue;
      const f = (db.files ?? []).find((x) => x.id === copy.from), uri = f && urlOf({ id: f.id, uri: liveUri(f.uri), inCloud: f.inCloud });
      if (!uri) continue;
      tried.current.add(copy.file);
      void cutForPage(uri, copy.px, copy.of).then((r) => {
        if (!r.ok) return;
        madeHere(r.uri);
        keep(latest.current, r.uri);
      });
    }
  }, [db, role, urlOf, kept]);
  return null;
}
