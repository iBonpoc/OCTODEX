/**
 * The top and the bottom of a photo as points, in the phone's app (#5634; the web's way — photoBar.ts). No new native part: the two strips are cut by
 * expo-image-manipulator, saved as PNG (nothing is lost) in the app's own cache, read back (canvas/pngPixels.ts) and the files removed at once — a client's house
 * does not stay behind, also when the reading fails or the photo is no longer wanted (one the phone did not finish writing — the sweep of data/localFiles.ts). Nothing is sent anywhere.
 */
import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { PHOTO_LONG_SIDE } from "@/data/photoShrink";
import { pngPixels } from "../canvas/pngPixels";
import { STRIP_PART, type Strip } from "../canvas/scaleBar";
import { inSlices } from "./inSlices";

/** null — no longer wanted; throws — the picture cannot be read */
export async function phoneStrips(uri: string, on: () => boolean): Promise<{ w: number; h: number; strips: Strip[] } | null> {
  // every picture made here is let go, also when a step fails (a native image otherwise stays in memory)
  const held: { release(): void }[] = [];
  const hold = <T extends { release(): void }>(x: T): T => { held.push(x); return x; };
  const letGo = (from: number) => { for (const x of held.splice(from).reverse()) x.release(); };
  try {
    const whole = await hold(ImageManipulator.manipulate(uri, { maxWidth: PHOTO_LONG_SIDE, maxHeight: PHOTO_LONG_SIDE })).renderAsync().then(hold);
    const { width: w, height: h } = whole, part = Math.floor(h * STRIP_PART);
    if (w < 1 || part < 1) return null;
    const strips: Strip[] = [];
    for (const y0 of [0, h - part]) {
      if (!on()) return null;
      const before = held.length;
      const cut = await hold(ImageManipulator.manipulate(whole).crop({ originX: 0, originY: y0, width: w, height: part })).renderAsync().then(hold);
      const file = new File((await cut.saveAsync({ format: SaveFormat.PNG })).uri);
      let bytes: Uint8Array;
      try { bytes = await file.bytes(); } finally { file.delete(); }
      letGo(before);
      const px = await inSlices(pngPixels(bytes), on);
      if (!px) return null;
      strips.push({ y0, ...px });
    }
    return { w, h, strips };
  } finally {
    letGo(0);
  }
}
