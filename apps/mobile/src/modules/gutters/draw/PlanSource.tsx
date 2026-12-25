/**
 * «⋯ → Обвести по фото» — where the picture comes from (DS §19а; spec 83 §5.4): a sheet `fit` with an ActionList — «Снять фото» (the phone only),
 * «Выбрать из фото». The picture lies on the canvas at once (`place`, #3557); one that does not open — said, the row is pressed again. With one
 * source only (the web has no camera) there is no sheet: the menu item picks the photo at once (DS §19а: a sheet of one row is no sheet —
 * `startPlanPhoto`).
 */
import { useI18n } from "@/i18n";
import { ActionList } from "@/ui/actionList";
import { Sheet } from "@/ui/overlays";
import { hasCameraSource, pickPlanPhoto } from "./planPick";

/** the picture put on the canvas (draw/placeShot.ts) */
export type PlacePlan = (uri: string) => Promise<void>;

export async function startPlanPhoto(kind: "camera" | "library", place: PlacePlan): Promise<void> {
  const uri = await pickPlanPhoto(kind);
  if (uri) await place(uri);
}

export function PlanSource({ visible, place, onClose }: { visible: boolean; place: PlacePlan; onClose: () => void }) {
  const { t } = useI18n();
  // the sheet closes first: a sheet left over the picker shows through it (design-review of #4734 №2)
  const go = async (kind: "camera" | "library") => {
    onClose();
    await startPlanPhoto(kind, place);
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={t("mod.gutters.plan.src.title")}>
      <ActionList
        label={t("mod.gutters.plan.src.title")}
        testID="draw-plan-source"
        items={[
          ...(hasCameraSource ? [{ key: "camera", title: t("mod.gutters.plan.src.camera"), icon: "camera" as const, next: true, screen: true, onPress: () => void go("camera") }] : []),
          { key: "library", title: t("mod.gutters.plan.src.library"), icon: "image" as const, next: true, screen: true, onPress: () => void go("library") },
        ]}
      />
    </Sheet>
  );
}
