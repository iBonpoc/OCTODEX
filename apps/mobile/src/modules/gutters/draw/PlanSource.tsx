/**
 * «⋯ → Чертёж по фото ›» — where the sheet's photo comes from (DS §19а; spec 83 §5.4): a sheet `fit` with an ActionList — «Снять фото»
 * (the phone only), «Выбрать из фото». A pick closes the sheet and opens «Выпрямить лист» with the photo. (A PDF from Files comes with
 * a renderer — a new dependency, rule 17 — and is not here yet.)
 */
import { router, type Href } from "expo-router";
import { useI18n } from "@/i18n";
import { ActionList } from "@/ui/actionList";
import { Sheet } from "@/ui/overlays";
import { moduleHref } from "../../registry";
import { hasCameraSource, pickPlanPhoto } from "./planPick";
import { setPlanDraft } from "./planDraft";

export function PlanSource({ visible, measurementId, onClose }: { visible: boolean; measurementId: string; onClose: () => void }) {
  const { t } = useI18n();
  const go = async (kind: "camera" | "library") => {
    const uri = await pickPlanPhoto(kind);
    if (!uri) return;
    setPlanDraft({ measurementId, uri });
    router.push(`${moduleHref("gutters", "plan")}?m=${encodeURIComponent(measurementId)}` as Href);
  };
  return (
    <Sheet visible={visible} onClose={onClose}>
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
