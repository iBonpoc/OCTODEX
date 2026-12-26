import { useRef } from "react";
import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { askCameraAccess } from "./cameraAccess";
import { photoPickRoute } from "./photoPickRoute";
import { madeHere } from "./photoUri";
import { prepPicked, type PickedPhoto } from "@/data/photoShrink";
import { useI18n } from "@/i18n";
import { useToast } from "@/ui/overlays";

/**
 * Taking a photo for the app (moved out of PhotoStrip for #3085): the camera when allowed; on the phone without it — the sheet
 * «Нужен доступ к камере» (#4186, DS А12, З26), the library only when chosen there; on the web — as before (`photoPickRoute`); the photo made anew once here (#642), the original never sent
 * (#1558) — `onAdd` gets the new file; one that could not be made anew yet goes to `onAddPreparing`, or (none) a toast says to
 * add it again. A second tap while the photo is being made smaller does nothing (no second picker, no photo twice).
 */
export function usePhotoPick(onAdd?: (uri: string, small?: true) => void, onAddPreparing?: (p: Extract<PickedPhoto, { preparing: unknown }>) => void) {
  const { t } = useI18n();
  const toast = useToast();
  const busy = useRef(false);
  const pickOne = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync().catch(() => null);
    // #4186 (DS А12, З26): no camera on the phone — the sheet «Нужен доступ к камере», never the library silently
    const route = photoPickRoute(Platform.OS, perm);
    if (route === "ask" && (await askCameraAccess()) !== "library") return;
    const res =
      route === "camera"
        ? await ImagePicker.launchCameraAsync({ quality: 1 }).catch(() => null)
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 }).catch(() => null);
    if (!res || res.canceled) return;
    const got = await prepPicked(res);
    if (!got) return;
    if ("uri" in got) {
      madeHere(got.uri);
      onAdd?.(got.uri, got.small);
    } else if (onAddPreparing) {
      madeHere(got.preparing.uri);
      onAddPreparing(got);
    } else toast.show(t("photoUp.prep.notAdded"), undefined, { tone: "bad" });
  };
  return async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      await pickOne();
    } finally {
      busy.current = false;
    }
  };
}
