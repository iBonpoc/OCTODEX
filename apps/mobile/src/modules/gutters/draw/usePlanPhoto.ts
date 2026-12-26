/**
 * The plan's photo as this device can show it (#3557, crm-review): its own copy — at once; one taken on another phone — from the cloud
 * (`usePhotoUrls`, as every photo). `seen` — it is on the screen: till then no line is drawn over it («Фото ещё загружается»).
 * The web: a photo picked before a reload is drawn once its file kept on this device is revived (#1523, as `PhotoStrip` does).
 */
import { useEffect, useState } from "react";
import { usePhotoUrls } from "@/cloud/photoUrl";
import type { FileItem } from "@/data/types";
import { onWebPhotos, webPhotosReady } from "@/data/webPhotos";
import { liveUri } from "@/features/photoUri";

export function usePlanPhoto(file: FileItem | undefined): { uri: string | undefined; seen: boolean; onSeen: (uri: string) => void } {
  const [, revived] = useState(0);
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    const off = onWebPhotos(() => revived((n) => n + 1));
    void webPhotosReady();
    return off;
  }, []);
  const urlOf = usePhotoUrls();
  const own = file && liveUri(file.uri);
  const uri = file && (own ?? urlOf({ ...file, uri: undefined }));
  return { uri, seen: !!uri && (uri === own || shown === uri), onSeen: setShown };
}
