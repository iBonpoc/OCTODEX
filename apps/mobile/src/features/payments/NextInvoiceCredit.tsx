/**
 * #5161 part 4 (spec 82 §15.9а): before an invoice goes out the office sees what comes off it by itself — «Вычтем возврат −$500.00», «К
 * оплате $300.00» — and may say «Вернём деньгами» instead (the notes of THIS job): the same two rows then read «Вернём деньгами $500.00»,
 * «К оплате $800.00», so the switch does not move under the finger. Only who both issues invoices and credits; nothing to take off and
 * nothing to choose — nothing. `inForm` — in a sheet with fields; else its own card.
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
import { SumRow } from "@/ui/sumRow";
import { Card } from "@/ui/surfaces";
import { creditLeft, jobClient, mayCredit, nextCreditLeft, nextInvoiceCredit } from "./creditNote";
import { PayBackToggle } from "./PayBackToggle";

export function NextInvoiceCredit({ jobId, amountCents, inForm, testID = "next-credit" }: { jobId: string; amountCents: number; inForm?: boolean; testID?: string }) {
  const { db, role, mode } = useStore();
  const auth = useAuth();
  const { t, money } = useI18n();
  const customerId = jobClient(db, findJob(db, jobId));
  if (!customerId || !canBill(role) || !mayCredit(auth.company?.role, mode, role)) return null;
  const of = { customerId, jobId };
  const mine = creditsAhead(db).creditNotes.filter((n) => n.jobId === jobId && n.customerId === customerId && n.status === "open");
  // the notes as the server has them (the mark is its own), still open once what waits here has gone
  const own = (db.creditNotes ?? []).filter((n) => n.payBack !== undefined && mine.some((x) => x.id === n.id));
  const credit = amountCents > 0 ? nextInvoiceCredit(db, of, amountCents).cents : 0;
  const asMoney = amountCents > 0 ? sumCents(mine.filter((n) => n.payBack && !n.autoCredit).map(creditLeft)) : 0;
  if (credit <= 0 && asMoney <= 0 && !own.length) return null;
  const later = credit > 0 ? sumCents([nextCreditLeft(db, of), -credit]) : 0;
  // the line «ещё $X» keeps its place while the switch is on: the row under the finger stays where it is
  const keepLine = later > 0 || (asMoney > 0 && sumCents([asMoney, credit]) > amountCents);
  const inside = (
    <View style={{ gap: space[2] }}>
      {credit > 0 || asMoney > 0 ? (
        <View testID={testID} style={{ gap: space[2] }}>
          {credit > 0 ? <SumRow label={t("c5161.next.take")} value={`−${money(credit)}`} /> : null}
          {asMoney > 0 ? <SumRow label={t("c5161.payBack")} value={money(asMoney)} /> : null}
          <SumRow strong label={t("inv.balance")} value={money(sumCents([amountCents, -credit]))} testID={`${testID}-due`} />
          {keepLine ? (
            <T v="caption" tone="mut">
              {later > 0 ? t("c5161.next.more", { amount: money(later) }) : " "}
            </T>
          ) : null}
        </View>
      ) : null}
      <PayBackToggle notes={own} testID={`${testID}-payback`} variant={inForm ? "field" : "row"} />
    </View>
  );
  return inForm ? inside : <Card>{inside}</Card>;
}
