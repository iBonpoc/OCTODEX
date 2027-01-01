/**
 * #5571 (spec 93 §4.4): «⋯ → Подписать сейчас» of a draft — the client's document and the signature, full screen: the phone is in the client's hands, nothing
 * of ours (the costs, the profit, the editor) is around it. Signed — the document stays, and the words to the master: the phone can be taken back.
 */
import { useContext, useMemo, useRef } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { Estimate } from "@/data/types";
import { EstimateHere, useEstimateGo, type HereAt } from "@/features/estimate/here";
import { estimateNotes } from "@/modules/registry";
import { Banner } from "@/ui/banner";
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

/** the client's window over the draft's screen: what leads out of it (a line to put right, the choice of the materials) closes it first */
export function SignNow(p: { e: Estimate; visible: boolean; onClose: () => void }) {
  const over = useContext(EstimateHere);
  const close = useRef(p.onClose);
  close.current = p.onClose;
  const here = useMemo(() => over && { id: over.id, leave: () => close.current(), open: (at: HereAt) => { close.current(); over.open(at); } }, [over]);
  return (
    <EstimateHere.Provider value={here}>
      <SignWindow {...p} />
    </EstimateHere.Provider>
  );
}

function SignWindow({ e, visible, onClose }: { e: Estimate; visible: boolean; onClose: () => void }) {
  const { t } = useI18n();
  // #5461: the sum in the client's eyes does not change while he signs
  useRecountHold(visible);
  const { db } = useStore();
  const signed = !!e.approval;
  const go = useEstimateGo();
  const place = db.properties.find((p) => p.id === e.propertyId)?.address;
  const hold = signed ? undefined : estimateNotes(db, e).find((n) => n.hold?.stops)?.hold;
  const opens = e.doc ? openIds(e.doc) : undefined;
  return (
    <ViewScreen visible={visible} onClose={onClose} title={t("est.signOnSite")} sub={[e.number, e.title, place].filter(Boolean).join(" · ")} testID="est-sign-now">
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
        <>
          {/* #5314: the choice first — the words with the way to it, as over the estimate */}
          {hold ? <Banner tone="warn" testID="sign-choose" title={t(hold.titleKey, { what: hold.what(t) })} action={{ label: t("est.open.choose"), onPress: () => go(hold.href) }} /> : null}
          <OnSiteSign e={e} noPriceMarks={noPriceIds(e.doc)} openMarks={opens?.size ? opens : undefined} />
        </>
      )}
    </ViewScreen>
  );
}
