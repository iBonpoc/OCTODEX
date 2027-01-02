/** Close a lead: lost (the client decided) or declined (we did), with the reason. Not red — the lead stays and opens again (#5432, founder 25.12.2026). */
import { useState } from "react";
import { useStore } from "@/data/store";
import type { Lead, LostReason } from "@/data/types";
import { reasonsFor } from "@/features/leads";
import { SHEET_REQUIRED } from "@/features/requiredFields";
import { useI18n, type DictKey } from "@/i18n";
import { ChoiceList } from "@/ui/choiceList";
import { Button, Segmented, TextField } from "@/ui/controls";
import { Sheet } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { Anchored, useRequiredForm } from "@/ui/requiredForm";
import { useSaved } from "./LeadParts";
import { SheetFooter } from "@/ui/sheetFooter";

export function CloseSheet({ l, visible, onClose }: { l: Lead; visible: boolean; onClose: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const saved = useSaved();
  const form = useRequiredForm(SHEET_REQUIRED.leadClose);
  const [close, setClose] = useState<"lost" | "declined">("lost");
  // #3603 (DS §9в, А1в; «Одна ДС» №4 02.12): the reason is chosen in a ChoiceList, none chosen at first; the button stays
  // pressable and says what is missing under the group (§11 п.3); «своими словами» stands under the list only for «Другое» (§11 п.19)
  const [reason, setReason] = useState<LostReason | null>(null);
  const [text, setText] = useState("");
  const list = reasonsFor(close);
  const r = reason && list.includes(reason) ? reason : null;
  const missing = [
    ...(r ? [] : [{ id: "closeReason", text: t("form.req.reason") }]),
    ...(r === "other" && text.trim().length <= 2 ? [{ id: "closeReasonText", text: t("form.req.reasonText") }] : []),
  ];
  return (
    <Sheet visible={visible} onClose={() => { setClose("lost"); setReason(null); setText(""); onClose(); }} title={t("lead.closeTitle")} dirty={close !== "lost" || reason !== null || text.trim() !== ""}>
      <Segmented
        full
        value={close}
        onChange={(v) => setClose(v)}
        items={[
          { key: "lost", label: t("lead.st.lost") },
          { key: "declined", label: t("lead.st.declined") },
        ]}
      />
      <T v="caption" tone="mut">{close === "lost" ? t("lead.lostHint") : t("lead.declinedHint")}</T>
      <Anchored field={form.field("closeReason")} label={t("lead.closeReason")}>
        <ChoiceList<LostReason>
          testID="lead-close-reason"
          label={t("lead.closeReason")}
          value={r}
          onChange={(k) => {
            setReason(k);
            form.field("closeReason").clear();
          }}
          items={list.map((x) => ({ key: x, title: t(`lead.reason.${x}` as DictKey) }))}
        />
      </Anchored>
      {r === "other" ? <TextField type="note" value={text} onChangeText={setText} label={t("lead.reasonText")} placeholder={t("lead.reasonText")} field={form.field("closeReasonText")} /> : null}
      <SheetFooter>
        <Button
          label={close === "lost" ? t("lead.markLost") : t("lead.markDeclined")}
          icon="close"
          variant="primary"
          full
          testID="lead-close-confirm"
          onPress={() =>
            form.submit(missing, () => {
              if (!r) return;
              saved(store.closeLead(l.id, close, r, r === "other" ? text.trim() : undefined), t(close === "lost" ? "lead.lostToast" : "lead.declinedToast", { name: l.name }));
              onClose();
            })
          }
        />
      </SheetFooter>
    </Sheet>
  );
}
