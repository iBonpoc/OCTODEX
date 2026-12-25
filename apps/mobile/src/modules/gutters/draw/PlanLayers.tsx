/**
 * «Слои → Чертёж» — the one place the plan under the drawing is set (DS §19а «Чертёж по фото», rule 34; spec 83 §5.4, #3557 83-1б-2):
 * one `ListGroup` — «Показать план», «Яркость плана» (a stepper, kept in the measurement), then «Убрать план» apart (`bad`, with «Вернуть»).
 * The brightness and the removal go through the module's own op (`setUnderlay`); the photo goes with the plan (§8 №2) in ONE undo.
 */
import { useState } from "react";
import { View } from "react-native";
import { drawing, space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { Stepper } from "@/ui/controls";
import { ActionRow } from "@/ui/multiValueField";
import { ListRow } from "@/ui/surfaces";
import { router, type Href } from "expo-router";
import { moduleHref } from "../../registry";
import { ListGroup } from "@/ui/groupedList";
import { useToast } from "@/ui/overlays";
import { Banner } from "@/ui/banner";
import { T } from "@/ui/primitives";
import { ToggleRow } from "@/ui/toggleRow";
import { underlayOpacityOf } from "../canvas/underlayPlace";
import { planWaits, traced } from "../canvas/planSide";
import { removePlan, setUnderlay, UNDERLAY_TOO_BIG } from "../data";
import type { Underlay } from "../canvas/underlay";

const PCT = (x: number) => Math.round(x * 100);

export function PlanLayers({ measurementId, underlay, dark, show, onShow, readOnly, onRemoved, onEdit, onOther }: { measurementId: string; underlay: Underlay; dark: boolean; show: boolean; onShow: (on: boolean) => void; readOnly?: boolean; onRemoved?: () => void; /** «Другое фото»: the source of the picture again */ onOther?: () => void; /** the sheet closes before the step opens (a sheet left over a full-screen step covers it) */ onEdit?: () => void }) {
  const store = useStore();
  const toast = useToast();
  const { t } = useI18n();
  // the plan carries more than the server keeps (4 KB): the change is not saved — what is wrong and what to do, next to the button that does it (rule 33)
  const [tooBig, setTooBig] = useState(false);
  const pct = PCT(underlayOpacityOf(underlay, dark));
  const lo = PCT(drawing.underlayOpacityMin);
  const hi = PCT(underlay.shot === true ? drawing.underlayShotMax : drawing.underlayOpacityMax);
  const remove = () => {
    const undo = removePlan(store, measurementId);
    onRemoved?.();
    if (undo) toast.show(t("mod.gutters.plan.removed"), undo);
  };
  return (
    <View testID="draw-plan-layers" style={{ gap: space[2] }}>
      {tooBig ? <View testID="draw-plan-toobig"><Banner tone="warn" title={t("mod.gutters.plan.tooBig")} action={readOnly ? undefined : { label: t("mod.gutters.plan.remove"), onPress: remove }} /></View> : null}
      <ListGroup title={t("mod.gutters.plan.title")}>
        {/* (a picture that waits for its ruler is always seen) */}
        {planWaits(underlay) ? null : <View testID="draw-plan-show"><ToggleRow variant="row" label={t("mod.gutters.plan.show")} value={show} onChange={onShow} /></View>}
        <View testID="draw-plan-opacity" style={{ gap: space[1] }}>
          <Stepper label={t("mod.gutters.plan.opacity")} unit="%" value={pct} min={lo} max={hi} step={PCT(drawing.underlayOpacityStep)} onChange={(v) => !readOnly && setTooBig(setUnderlay(store, measurementId, { ...underlay, opacity: v / 100 }) === UNDERLAY_TOO_BIG)} />
          <T v="caption" tone="mut">{t("mod.gutters.plan.opacityHint")}</T>
        </View>
        {/* a picture put with its ruler: another length — a press on the ruler; the two steps are of a plan kept before (#3557) */}
        {readOnly || traced(underlay) ? null : (
          <View testID="draw-plan-edit">
            <ListRow title={t("mod.gutters.plan.edit")} chevron onPress={() => { onEdit?.(); router.push(`${moduleHref("gutters", "plan")}?m=${encodeURIComponent(measurementId)}` as Href); }} />
          </View>
        )}
        {readOnly || !onOther ? null : (
          <View testID="draw-plan-other"><ListRow title={t("mod.gutters.plan.other")} chevron onPress={onOther} /></View>
        )}
        {readOnly || tooBig ? null : <ActionRow inGroup tone="bad" icon="trash" label={t("mod.gutters.plan.remove")} onPress={remove} testID="draw-plan-remove" />}
      </ListGroup>
    </View>
  );
}
