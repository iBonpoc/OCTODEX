/**
 * «Обвести по фото» — from the press to the picture on the canvas (DS §19а, #3557): where it comes from — «Снять фото» (the phone only), «Выбрать из
 * фото»; with one source (the web has no camera) there is no sheet, the photos open at once —, then the crop (ui/photoCrop.tsx), then `place`.
 * The cut and the smaller copy are made in one go from the picked photo (data/photoShrink.ts); the original is not kept.
 */
import { useState, type ReactNode } from "react";
import type { ImagePickerAsset } from "expo-image-picker";
import { useI18n } from "@/i18n";
import { ActionList } from "@/ui/actionList";
import type { CropRect } from "@/ui/cropRule";
import { Sheet } from "@/ui/overlays";
import { PhotoCrop } from "@/ui/photoCrop";
import { wholeScreen } from "../canvas/planSide";
import { cutPlanPhoto, hasCameraSource, pickPlanPhoto } from "./planPick";

export function usePlanSource(/** the picture put on the canvas (draw/placeShot.ts) */ place: (uri: string, screen?: number) => Promise<void>): { pick: () => void; node: ReactNode } {
  const { t } = useI18n();
  const [ask, setAsk] = useState(false);
  const [shot, setShot] = useState<ImagePickerAsset | null>(null);
  const [busy, setBusy] = useState(false);
  /** the photo did not open, or could not be made ready — said on the crop's own screen, with the way out */
  const [fail, setFail] = useState<null | { crop?: CropRect }>(null);
  // the sheet closes first: a sheet left over the picker shows through it (design-review of #4734 №2)
  const go = async (kind: "camera" | "library") => {
    setAsk(false);
    const got = await pickPlanPhoto(kind);
    if (got) { setFail(null); setShot(got); }
  };
  const done = async (crop: CropRect) => {
    if (!shot || busy) return;
    setBusy(true);
    setFail(null);
    const uri = await cutPlanPhoto(shot, crop).catch(() => null);
    setBusy(false);
    if (!uri) return setFail({ crop });
    setShot(null);
    await place(uri, wholeScreen(shot, crop));
  };
  return {
    pick: () => (hasCameraSource ? setAsk(true) : void go("library")),
    node: (
      <>
        <Sheet visible={ask} onClose={() => setAsk(false)} title={t("mod.gutters.plan.src.title")}>
          <ActionList
            label={t("mod.gutters.plan.src.title")}
            testID="draw-plan-source"
            items={[
              { key: "camera", title: t("mod.gutters.plan.src.camera"), icon: "camera", next: true, screen: true, onPress: () => void go("camera") },
              { key: "library", title: t("mod.gutters.plan.src.library"), icon: "image", next: true, screen: true, onPress: () => void go("library") },
            ]}
          />
        </Sheet>
        <PhotoCrop uri={shot?.uri ?? null} title={t("mod.gutters.plan.crop.title")} hint={t("mod.gutters.plan.crop.hint")} busy={busy} onCancel={() => setShot(null)} onDone={(r) => void done(r)} onBroken={() => setFail({})} fail={fail && (fail.crop ? { text: t("mod.gutters.plan.err.cut"), label: t("photoUp.retry"), onPress: () => void done(fail.crop!) } : { text: t("mod.gutters.plan.err.photo"), label: t("mod.gutters.plan.other"), onPress: () => void go("library") })} />
      </>
    ),
  };
}
