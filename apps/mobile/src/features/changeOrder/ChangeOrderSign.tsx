/**
 * The client signs a change order (#5161): the E-SIGN consent, then what the signature means, the field and the button. The same by the
 * link (`/p/`) and on the employee's phone (the card, the new change order); the words are of the I18nOverride around it — the client's
 * language (rule 7). The consent is off each time it is drawn anew: give it a `key` of what the client agrees to.
 */
import { useState } from "react";
import type { ConsentShown } from "@/data/esign";
import { useI18n } from "@/i18n";
import { SignaturePad } from "@/features/SignaturePad";
import { SignConsent, useConsentShown } from "@/features/SignBlock";
import { StackBackGestureOff } from "@/nav/StackBackGestureOff";
import { T } from "@/ui/primitives";

export function ChangeOrderSign({ company, testID, busy, onSign }: { company: string | null | undefined; testID: string; busy?: boolean; onSign: (svg: string, shown: ConsentShown) => void }) {
  const { t } = useI18n();
  const shown = useConsentShown();
  const [consent, setConsent] = useState(false);
  return (
    <SignConsent company={company} testID={testID} value={consent} busy={busy} onChange={setConsent}>
      <T v="caption" tone="mut">
        {t("chg.signConsent")}
      </T>
      {/* #2329: a finger drawing near the left edge must not swipe the page back */}
      <StackBackGestureOff />
      <SignaturePad consent={null} label={t("visit.signHere")} confirmLabel={t("chg.signBtn")} disabled={busy} onConfirm={(svg) => onSign(svg, shown)} />
    </SignConsent>
  );
}
