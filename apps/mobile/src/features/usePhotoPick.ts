import { createElement, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { motion } from "@octo/design-tokens";
import { askCameraAccess } from "./cameraAccess";
import { addPicked, pickLimit } from "./photoPickBatch";
import { photoPickRoute, photoSource } from "./photoPickRoute";
import { PhotoSourceSheet, type PhotoSourceKind } from "./PhotoSourceSheet";
import { madeHere } from "./photoUri";
import { prepPicked, type PickedPhoto } from "@/data/photoShrink";
import { useI18n } from "@/i18n";
import { menuPick } from "@/ui/menuPick";
import { useToast } from "@/ui/overlays";

/**
 * Adding a photo to the app (moved out of PhotoStrip for #3085). #5473: on the phone `pick` opens the sheet «Снять фото» /
 * «Выбрать из галереи»; on the web — the browser's own picker at once (`photoSource`). The camera permission is asked only after
 * «Снять фото»; without it — the sheet «Нужен доступ к камере» (#4186, DS А12, З26), never the library silently. The gallery needs
 * no permission and takes several photos (`max` — a place that takes fewer). Each photo is made anew once here (#642), the
 * original never sent (#1558) — `onAdd` gets the new file; one that could not be made anew yet goes to `onAddPreparing`, or (none)
 * a toast says how many were not added. A second press while photos are being made smaller does nothing.
 * `sheet` must be rendered where `pick` is called from (a sheet over a sheet opens from inside it).
 */
export function usePhotoPick(onAdd?: (uri: string, small?: true) => void, onAddPreparing?: (p: Extract<PickedPhoto, { preparing: unknown }>) => void, max?: number) {
  const { t } = useI18n();
  const toast = useToast();
  const busy = useRef(false);
  const [asking, setAsking] = useState(false);
  const keep = (got: PickedPhoto) => {
    if ("uri" in got) {
      madeHere(got.uri);
      onAdd?.(got.uri, got.small);
    } else if (onAddPreparing) {
      madeHere(got.preparing.uri);
      onAddPreparing(got);
    } else return false;
    return true;
  };
  const sayLost = (n: number) => toast.show(n === 1 ? t("photoUp.prep.notAdded") : t("c5473.notAdded", { n }));
  const pickFrom = async (kind: PhotoSourceKind) => {
    const limit = pickLimit(max);
    let route: PhotoSourceKind = "library";
    if (kind === "camera") {
      const perm = await ImagePicker.requestCameraPermissionsAsync().catch(() => null);
      // #4186 (DS А12, З26): no camera on the phone — the sheet «Нужен доступ к камере», never the library silently
      const r = photoPickRoute(Platform.OS, perm);
      if (r === "ask" && (await askCameraAccess()) !== "library") return;
      // the web has no permission of its own: the camera asked for is the browser's (only the e2e's phone sheet comes here)
      route = r === "camera" ? "camera" : "library";
    }
    const res =
      route === "camera"
        ? await ImagePicker.launchCameraAsync({ quality: 1 }).catch(() => null)
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1, allowsMultipleSelection: limit > 1, selectionLimit: limit }).catch(() => (sayLost(1), null));
    if (!res || res.canceled) return;
    const lost = await addPicked(res.assets, limit, (a) => prepPicked({ canceled: false, assets: [a] }), keep);
    if (lost) sayLost(lost);
  };
  const run = async (kind: PhotoSourceKind) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await pickFrom(kind);
    } finally {
      busy.current = false;
    }
  };
  const latest = useRef(run);
  latest.current = run;
  // iOS: the system's camera or gallery does not open while the sheet is closing — the pick waits for its Modal to be gone
  const picker = useMemo(
    () =>
      menuPick<PhotoSourceKind>({
        close: () => setAsking(false),
        select: (k) => void latest.current(k),
        waitsForDismiss: Platform.OS === "ios",
        nextFrame: (f) => requestAnimationFrame(f),
        later: (f, ms) => {
          const id = setTimeout(f, ms);
          return () => clearTimeout(id);
        },
        waitMs: motion.durSlow + motion.durFast,
      }),
    [],
  );
  return {
    pick: () => {
      if (busy.current) return;
      if (photoSource(Platform.OS) === "sheet") setAsking(true);
      else void run("library");
    },
    sheet: createElement(PhotoSourceSheet, { visible: asking, onClose: () => setAsking(false), onDismiss: picker.dismissed, onPick: picker.pick }),
  };
}
