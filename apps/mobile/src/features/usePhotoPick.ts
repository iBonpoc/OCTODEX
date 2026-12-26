import { createElement, Fragment, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { motion } from "@octo/design-tokens";
import { askCameraAccess } from "./cameraAccess";
import { PHOTOS_PER_ITEM_MAX } from "./checklist";
import { addPicked, batchText, pickLimit } from "./photoPickBatch";
import { photoPickRoute, photoSource } from "./photoPickRoute";
import { PhotoFailedSheet, PhotoSourceSheet, type PhotoSourceKind } from "./PhotoSourceSheet";
import { madeHere } from "./photoUri";
import { prepPicked, type PickedPhoto } from "@/data/photoShrink";
import { useStore } from "@/data/store";
import type { GuardedUndo } from "@/data/undo";
import { useI18n } from "@/i18n";
import { menuPick } from "@/ui/menuPick";
import { useToast } from "@/ui/overlays";

/**
 * Adding a photo to the app (moved out of PhotoStrip for #3085). #5473: on the phone `pick` opens the sheet «Снять фото» /
 * «Выбрать из галереи»; on the web — the browser's own picker at once (`photoSource`). The camera permission is asked only after
 * «Снять фото»; without it — the sheet «Нужен доступ к камере» (#4186, DS А12, З26), never the library silently. The gallery needs
 * no permission and takes several photos (`max` — a place that takes fewer; 0 — it is full, said at once). Each photo is made anew
 * once here (#642), the original never sent (#1558) — `onAdd` gets the new file; one that could not be made anew yet goes to
 * `onAddPreparing`, or (none) a toast says it was not added. A second press while photos are being made smaller does nothing.
 * One photo — the owner says it and gives its «Вернуть», as before. A batch — the owner says nothing (`batch`) and returns the
 * «Вернуть»: one toast says «Добавляем 2 из 5», then how many were added, and takes the whole batch back. A gallery that gives
 * nothing back for one bad photo (the system's picker fails as a whole) — a sheet that says so and offers one by one.
 * `sheet` must be rendered where `pick` is called from (a sheet over a sheet opens from inside it).
 */
/** the photo's «Вернуть»; null — not added */
export type AddPhoto = (uri: string, small?: true, batch?: boolean) => GuardedUndo | null | void;
export type AddPreparingPhoto = (p: Extract<PickedPhoto, { preparing: unknown }>, batch?: boolean) => GuardedUndo | null | void;

export function usePhotoPick(onAdd?: AddPhoto, onAddPreparing?: AddPreparingPhoto, max?: number) {
  const { t } = useI18n();
  const toast = useToast();
  const { undoTogether } = useStore();
  const busy = useRef(false);
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  const keep = (got: PickedPhoto, batch: boolean) => {
    if ("uri" in got) {
      madeHere(got.uri);
      return onAdd?.(got.uri, got.small, batch);
    }
    if (!onAddPreparing) return false;
    madeHere(got.preparing.uri);
    return onAddPreparing(got, batch);
  };
  const notAdded = () => void toast.show(t("photoUp.prep.notAdded"), undefined, { tone: "bad" });
  const pickFrom = async (kind: PhotoSourceKind | "one") => {
    const limit = kind === "one" ? 1 : pickLimit(max);
    let route: PhotoSourceKind = "library";
    if (kind === "camera") {
      const perm = await ImagePicker.requestCameraPermissionsAsync().catch(() => null);
      // #4186 (DS А12, З26): no camera on the phone — the sheet «Нужен доступ к камере», never the library silently
      const r = photoPickRoute(Platform.OS, perm);
      if (r === "ask" && (await askCameraAccess()) !== "library") return;
      route = r === "camera" ? "camera" : "library";
    }
    const res =
      route === "camera"
        ? await ImagePicker.launchCameraAsync({ quality: 1 }).catch(() => null)
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1, allowsMultipleSelection: limit > 1, selectionLimit: limit }).catch(() => {
            if (limit > 1) setFailed(true);
            else notAdded();
            return null;
          });
    if (!res || res.canceled) return;
    const batch = res.assets.length > 1;
    /** the batch's one toast: the same one grows from «Добавляем» to what came of it */
    let said: number | undefined;
    const got = await addPicked(
      res.assets,
      limit,
      (a) => prepPicked({ canceled: false, assets: [a] }),
      (p) => keep(p, batch),
      (i, n) => {
        if (n > 1) said = toast.show(t("c5473.adding", { i, n }), undefined, { grow: said });
      },
    );
    if (!batch) {
      if (got.unread) notAdded();
      return;
    }
    const undo = got.undos.length > 1 ? undoTogether(got.undos) : got.undos[0];
    toast.show(batchText(t, got), undo, { grow: said });
  };
  const run = async (kind: PhotoSourceKind | "one") => {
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
      menuPick<PhotoSourceKind | "one">({
        close: () => (setAsking(false), setFailed(false)),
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
      if (max !== undefined && max <= 0) return void toast.show(t("c5473.full", { n: PHOTOS_PER_ITEM_MAX }), undefined, { tone: "bad" });
      if (photoSource(Platform.OS) === "sheet") setAsking(true);
      else void run("library");
    },
    sheet: createElement(
      Fragment,
      null,
      createElement(PhotoSourceSheet, { visible: asking, onClose: () => setAsking(false), onDismiss: picker.dismissed, onPick: picker.pick }),
      createElement(PhotoFailedSheet, { visible: failed, onClose: () => setFailed(false), onDismiss: picker.dismissed, onOne: () => picker.pick("one") }),
    ),
  };
}
