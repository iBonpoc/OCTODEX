/**
 * #5571 (spec 93 §4.4): «⋯ → Подписать сейчас» of a draft — the client's document and the signature, full screen: the phone is in the client's hands, nothing
 * of ours (the costs, the profit, the editor) is around it. Signed — the document stays, and the words to the master: the phone can be taken back.
 */
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import type { Estimate } from "@/data/types";
import { mainOption } from "@/features/estimateDoc";
import { noPriceIds, openIds } from "@/features/estimate/noPrice";
import { ClientDocSheet } from "@/features/estimate/sign/ClientDocSheet";
import { OnSiteSign } from "@/features/estimate/sign/OnSiteSign";
import { useRecountHold } from "@/features/recountHold";
import { useI18n } from "@/i18n";
import { Button } from "@/ui/controls";
import { Card } from "@/ui/surfaces";
import { StatusNote } from "@/ui/statusNote";
import { T } from "@/ui/primitives";
import { ViewScreen } from "@/ui/templates/ViewScreen";

export function SignNow({ e, visible, onClose }: { e: Estimate; visible: boolean; onClose: () => void }) {
  const { t } = useI18n();
  // #5461: the sum in the client's eyes does not change while he signs
  useRecountHold(visible);
  const signed = !!e.approval;
  const opens = e.doc ? openIds(e.doc) : undefined;
  return (
    <ViewScreen visible={visible} onClose={onClose} title={t("est.signOnSite")} sub={e.number} testID="est-sign-now">
      {!e.doc ? null : signed ? (
        <>
          <Card>
            <View testID="est-sign-done" style={{ gap: space[2] }}>
              <StatusNote tone="ok">{t("as5571.signDone")}</StatusNote>
              <T v="body" tone="mut">{t("as5571.signDoneHint")}</T>
              <Button testID="est-sign-done-ok" label={t("proto.est.done")} full onPress={onClose} />
            </View>
          </Card>
          <ClientDocSheet e={e} optionId={e.approval?.optionId ?? mainOption(e.doc).id} addonIds={e.approval?.addonIds ?? []} />
        </>
      ) : (
        <OnSiteSign e={e} noPriceMarks={noPriceIds(e.doc)} openMarks={opens?.size ? opens : undefined} />
      )}
    </ViewScreen>
  );
}
