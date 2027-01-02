/** The client signed — the company signs, or changes it, or declines (each with a reason). Moved out of features/EstimateCard.tsx as it was (#5571, spec 93 §3). */
import { APP_NAME } from "@/config/product";
import { useState } from "react";
import { router, usePathname } from "expo-router";
import { haptics } from "@/ui/haptics";
import { useStore } from "@/data/store";
import type { Estimate } from "@/data/types";
import { useI18n } from "@/i18n";
import { SignaturePad, SignaturePreview } from "@/features/SignaturePad";
import { StackBackGestureOff } from "@/nav/StackBackGestureOff";
import { offersEstimateCopy } from "@/features/signedCopyRule";
import { Button, StatusChip } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { useToast } from "@/ui/overlays";
import { Card, RowView, SectionTitle } from "@/ui/surfaces";
import { canCountersign, canManageLinkAs, hisWarning, mySignature } from "@/features/estimateSign";
import { EstimateReasonSheet } from "@/features/EstimateReasonSheet";
import { StatusNote } from "@/ui/statusNote";
import { EstimateCopy } from "@/features/estimate/card/SignedParts";

/**
 * S8b (docs/specs/07 §2.2 А, §7.1): the client signed — an employee signs the contract for the company in their own name.
 * Wave E2a: drawn with a finger; the saved signature, the sheet and «My signature» come in E2b.
 */
/** `onAsk` — the screen holds «Не подписывать — изменить» and «Отказать» (in its «⋯», `ReasonSheets`): the card does not draw them */
export function CountersignCard({ e, onAsk, savedInStep }: { e: Estimate; onAsk?: (k: "reopen" | "decline") => void; /** #4822 п.Б: the screen's step signs with the saved signature — the card does not say it again (rule 34) */ savedInStep?: boolean }) {
  const store = useStore();
  const { t, day, money } = useI18n();
  const toast = useToast();
  const [sheet, setSheet] = useState<"reopen" | "decline" | null>(null);
  const me = store.db.members.find((m) => m.id === store.db.me);
  const a = e.approval;
  const company = store.companyName ?? APP_NAME;
  const option = a && e.doc ? e.doc.options.find((o) => o.id === a.optionId)?.name ?? "" : "";
  const manage = canManageLinkAs(store.db, store.db.me, store.role);
  const mine = mySignature(store.db, store.db.me);
  const pad = canCountersign(store.db, store.db.me);
  // #5372: with the pad on the card the copy stands in ONE row with its «Подписать договор»
  const copyInRow = pad && offersEstimateCopy(store.db, store.role, e);
  return (
    <>
      <SectionTitle title={t("est.countersign.title")} />
      <Card status="warn">
        <StatusChip status="warn" label={t("est.awaitingCountersign")} />
        <T v="body">{a?.at ? t("est.countersign.clientSigned", { name: a.signerName, date: day(a.at) }) : t("est.countersign.clientSignedNoDate")}</T>
        {a ? (
          <T v="caption" tone="mut" tabular>
            {t("est.countersign.summary", { option, total: money(a.totalCents), deposit: money(a.depositCents) })}
          </T>
        ) : null}
        {pad ? (
          <>
            <T v="body" w="semibold">
              {a?.channel === "on_site" ? t("est.countersign.onSite", { company }) : t("est.countersign.asYou", { name: me?.name ?? "", company })}
            </T>
            {hisWarning(store.db, store.db.me) ? (
              <StatusNote tone="warn">{t("est.countersign.hisWarning")}</StatusNote>
            ) : null}
            {mine && !savedInStep ? (
              <>
                <SignaturePreview svg={mine.svg} label={t("est.sig.title")} />
                <Button
                  label={t("est.countersign.useSaved")}
                  icon="check"
                  full
                  onPress={() => {
                    haptics.success();
                    toast.show(store.online ? t("est.countersign.done") : t("offline.queued"), store.countersignEstimate(e.id, { savedId: mine.id }));
                  }}
                />
              </>
            ) : null}
            <T v="caption" tone="mut">
              {mine ? t("est.countersign.orDraw") : t("est.countersign.becomesSaved")}
            </T>
            <StackBackGestureOff />
            <SignaturePad
              label={t("est.countersign.padLabel")}
              needText={t("est.countersign.padNeed")}
              consent={null}
              confirmLabel={t("est.countersign.sign")}
              confirmRow={copyInRow ? (confirm) => <EstimateCopy e={e} main={confirm} /> : undefined}
              onConfirm={(path) => {
                haptics.success();
                const undo = store.countersignEstimate(e.id, path);
                toast.show(store.online ? t("est.countersign.done") : t("offline.queued"), undo);
              }}
            />
          </>
        ) : (
          <T v="body" tone="mut">
            {t("est.countersign.noRight")}
          </T>
        )}
        {/* #5330: a secondary step — never before the company's signature; with the pad it is in the pad's row (#5372) */}
        {copyInRow ? null : <EstimateCopy e={e} />}
        {/* director and office: change it (back to draft) or decline — both with a reason; a tech does not see these */}
        {manage && !onAsk ? (
          <RowView style={{ flexWrap: "wrap" }}>
            <Button label={t("est.reopen.button")} icon="pencil" variant="secondary" size="sm" onPress={() => setSheet("reopen")} />
            <Button label={t("est.decline.button")} icon="close" variant="ghost" size="sm" onPress={() => setSheet("decline")} />
          </RowView>
        ) : null}
      </Card>
      {onAsk ? null : <ReasonSheets e={e} sheet={sheet} onClose={() => setSheet(null)} />}
    </>
  );
}

/** «Не подписывать — изменить» (back to a draft, then the editor) and «Отказать» — both with a reason (the director and the office) */
export function ReasonSheets({ e, sheet, onClose }: { e: Estimate; sheet: "reopen" | "decline" | null; onClose: () => void }) {
  const path = usePathname();
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  return (
    <>
      <EstimateReasonSheet
        visible={sheet === "reopen"}
        onClose={onClose}
        title={t("est.reopen.button")}
        hint={t("est.reopen.hint")}
        confirmLabel={t("est.reopen.button")}
        onConfirm={(reason) => {
          toast.show(t("est.reopen.done"), store.reopenEstimate(e.id, reason));
          // on its own address the card turns into the draft's screen by itself (#5571); beside the list (1280) — it is opened
          if (path !== `/estimate/${e.id}`) router.push(`/estimate/${e.id}`);
        }}
      />
      <EstimateReasonSheet
        visible={sheet === "decline"}
        onClose={onClose}
        title={t("est.decline.button")}
        hint={t("est.decline.hint")}
        confirmLabel={t("est.decline.button")}
        required
        onConfirm={(reason) => toast.show(t("est.decline.done"), store.declineCountersign(e.id, reason))}
      />
    </>
  );
}
