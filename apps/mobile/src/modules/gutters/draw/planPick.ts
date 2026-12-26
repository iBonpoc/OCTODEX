/**
 * «Обвести по фото» → «Снять фото» / «Выбрать из фото» (DS §19а, А12; spec 83 §5.4): the photo to draw over. The camera where the phone
 * has it and lets it — else the sheet «Нужен доступ к камере» (never the library silently); the web has no «Снять фото». After the crop
 * the photo is made anew once (#642), the original is never sent (#1558): `cutPlanPhoto` gives the new file's address, or null (could not be read).
 */
import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { prepPicked } from "@/data/photoShrink";
import { askCameraAccess } from "@/features/cameraAccess";
import { photoPickRoute } from "@/features/photoPickRoute";
import type { CropRect } from "@/ui/cropRule";
import { madeHere } from "@/features/photoUri";

export const hasCameraSource = Platform.OS !== "web";

export async function pickPlanPhoto(kind: "camera" | "library"): Promise<ImagePicker.ImagePickerAsset | null> {
  let route: "camera" | "library" = "library";
  if (kind === "camera") {
    const perm = await ImagePicker.requestCameraPermissionsAsync().catch(() => null);
    const r = photoPickRoute(Platform.OS, perm);
    if (r === "ask" && (await askCameraAccess()) !== "library") return null;
    route = r === "camera" ? "camera" : "library";
  }
  const res = route === "camera" ? await ImagePicker.launchCameraAsync({ quality: 1 }).catch(() => null) : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 }).catch(() => null);
  return (res && !res.canceled && res.assets[0]) || null;
}

/** the part in the frame, made anew from the picked photo */
export async function cutPlanPhoto(picked: ImagePicker.ImagePickerAsset, crop: CropRect): Promise<string | null> {
  const got = await prepPicked({ canceled: false, assets: [{ uri: picked.uri, width: picked.width, height: picked.height, crop }] });
  if (!got || !("uri" in got)) return null;
  madeHere(got.uri);
  return got.uri;
}
