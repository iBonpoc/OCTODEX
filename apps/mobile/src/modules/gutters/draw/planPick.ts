/**
 * «Чертёж по фото» → «Снять фото» / «Выбрать из фото» (DS §19а, А12; spec 83 §5.4): the photo of the plan's sheet. The camera where the phone
 * has it and lets it — else the sheet «Нужен доступ к камере» (never the library silently); the web has no «Снять фото». The photo is made
 * anew once here (#642), the original is never sent (#1558). Returns the new file's address, or null (cancelled, could not be read).
 */
import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { prepPicked } from "@/data/photoShrink";
import { askCameraAccess } from "@/features/cameraAccess";
import { photoPickRoute } from "@/features/photoPickRoute";
import { madeHere } from "@/features/photoUri";

export const hasCameraSource = Platform.OS !== "web";

export async function pickPlanPhoto(kind: "camera" | "library"): Promise<string | null> {
  let route: "camera" | "library" = "library";
  if (kind === "camera") {
    const perm = await ImagePicker.requestCameraPermissionsAsync().catch(() => null);
    const r = photoPickRoute(Platform.OS, perm);
    if (r === "ask" && (await askCameraAccess()) !== "library") return null;
    route = r === "camera" ? "camera" : "library";
  }
  const res = route === "camera" ? await ImagePicker.launchCameraAsync({ quality: 1 }).catch(() => null) : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 }).catch(() => null);
  if (!res || res.canceled) return null;
  const got = await prepPicked(res);
  if (!got || !("uri" in got)) return null;
  madeHere(got.uri);
  return got.uri;
}
