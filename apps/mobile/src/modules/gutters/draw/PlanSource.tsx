/**
 * «⋯ → Чертёж по фото ›» — where the sheet's photo comes from (DS §19а; spec 83 §5.4): a sheet `fit` with an ActionList — «Снять фото»
 * (the phone only), «Выбрать из фото». A pick closes the sheet and opens «Выпрямить лист» with the photo. (A PDF from Files comes with
 * a renderer — a new dependency, rule 17 — and is not here yet.) With one source only (the web has no camera) there is no sheet: the menu item picks the photo at once
 * (DS §19а: a sheet of one row is no sheet — `startPlanPhoto`). On a drawing with no line the picked picture lies on the canvas at once (`place`, #3557).
 */
import { router, type Href } from "expo-router";
import { useI18n } from "@/i18n";
import { ActionList } from "@/ui/actionList";
import { Sheet } from "@/ui/overlays";
import { moduleHref } from "../../registry";
import { hasCameraSource, pickPlanPhoto } from "./planPick";
import { setPlanDraft } from "./planDraft";
import { drawnFor, type FreshDrawing } from "./planBegin";

/** the picture put on the canvas; false — it could not be */
export type PlacePlan = (uri: string) => Promise<boolean>;

/** the photo of the sheet picked and the step «Выпрямить лист» opened with it; null — nothing picked (cancelled) */
export async function startPlanPhoto(measurementId: string, kind: "camera" | "library", fresh?: FreshDrawing, place?: PlacePlan): Promise<boolean> {
  const uri = await pickPlanPhoto(kind);
  if (!uri) return false;
  // nothing is drawn yet: the picture lies on the canvas at once (canvas/planSide.ts); one that does not open — the step says so, with the way out
  if (place && (await place(uri))) return true;
  setPlanDraft({ measurementId, uri, ...(fresh ? { fresh } : {}) });
  const link = fresh ? drawnFor(fresh.m) : "";
  router.push(`${moduleHref("gutters", "plan")}?m=${encodeURIComponent(measurementId)}${link ? `&${link}` : ""}` as Href);
  return true;
}

export function PlanSource({ visible, measurementId, fresh, place, onClose }: { /** straight onto the canvas: a drawing with no line */ place?: PlacePlan; visible: boolean; measurementId: string; /** a drawing with no line yet (planBegin.ts) */ fresh?: FreshDrawing; onClose: () => void }) {
  const { t } = useI18n();
  // the sheet closes first: a sheet left over the full-screen step shows through it (design-review of #4734 №2)
  const go = async (kind: "camera" | "library") => {
    onClose();
    await startPlanPhoto(measurementId, kind, fresh, place);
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
