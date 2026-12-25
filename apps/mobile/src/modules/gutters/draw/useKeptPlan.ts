/** the web: a plan's photo picked before a reload is drawn once its file kept on this device is revived (#1523, as `PhotoStrip` does) */
import { useEffect, useState } from "react";
import { onWebPhotos, webPhotosReady } from "@/data/webPhotos";

export function useKeptPlan(): void {
  const [, revived] = useState(0);
  useEffect(() => {
    const off = onWebPhotos(() => revived((n) => n + 1));
    void webPhotosReady();
    return off;
  }, []);
}
