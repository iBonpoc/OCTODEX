/**
 * #5161 part 4 (spec 82 §15.9а): before an invoice goes out the office sees what comes off it by itself — «Вычтем возврат $500.00 → к
 * оплате $300.00» — and may say «Вернём деньгами» instead (the notes of THIS job; the line and the sum go at once). Only who both issues
 * invoices and credits; nothing to take off and nothing to choose — nothing. `inForm` — in a sheet with fields; else its own card.
 */
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { sumCents } from "@octo/estimating-engine";
import { useAuth } from "@/cloud/auth";
import { findJob } from "@/data/jobs";
import { useStore } from "@/data/store";
import { canBill } from "@/features/billRights";
import { creditsAhead } from "@/features/contractKind";
import { useI18n } from "@/i18n";
import { T } from "@/ui/primitives";
import { Card } from "@/ui/surfaces";
import { mayCredit, nextInvoiceCredit } from "./creditNote";
import { PayBackToggle } from "./PayBackToggle";

export function NextInvoiceCredit({ jobId, amountCents, inForm, testID = "next-credit" }: { jobId: string; amountCents: number; inForm?: boolean; testID?: string }) {
  const { db, role, mode } = useStore();
  const auth = useAuth();
  const { t, money } = useI18n();
  const job = findJob(db, jobId);
  const customerId = job?.customerId ?? db.properties.find((p) => p.id === job?.propertyId)?.customerId;
  if (!customerId || !canBill(role) || !mayCredit(auth.company?.role, mode, role)) return null;
  const credit = amountCents > 0 ? nextInvoiceCredit(db, { customerId, jobId }, amountCents).cents : 0;
  // the note as the server has it (the mark is its own), still open once what waits here has gone
  const open = new Set(creditsAhead(db).creditNotes.filter((n) => n.jobId === jobId && n.customerId === customerId && n.status === "open").map((n) => n.id));
  const own = (db.creditNotes ?? []).filter((n) => open.has(n.id) && n.payBack !== undefined);
  if (credit <= 0 && !own.length) return null;
  const inside = (
    <View style={{ gap: space[2] }}>
      {credit > 0 ? (
        <View testID={testID}>
          <T v="body" w="semibold">
            {t("c5161.next.line", { credit: money(credit), due: money(sumCents([amountCents, -credit])) })}
          </T>
        </View>
      ) : null}
      <PayBackToggle notes={own} testID={`${testID}-payback`} variant={inForm ? "field" : "row"} />
    </View>
  );
  return inForm ? inside : <Card>{inside}</Card>;
}
