import { APP_NAME } from "@/config/product";
import { openThen } from "@/features/sendOrder";
import { useStore } from "@/data/store";
import type { Invoice } from "@/data/types";
import { invoiceRemindLanguage } from "@/data/people";
import { useI18n } from "@/i18n";
import { companyForPortal } from "@/cloud/portal";
import { invoicePageToken } from "@/features/docPdf";
import { reminderMessage } from "@/features/invoiceRemind";
import { dueNotSure } from "@/features/payments/creditNote";
import { clientLink, openEmail, openSms } from "@/features/sendEstimate";
import { useToast } from "@/ui/overlays";

/**
 * S20 reminders of an invoice, shared by the invoice's screen and «Деньги → Счета» (#2350): the text in the CLIENT's language
 * (rule 7), the phone's SMS / mail opened with it, the reminder logged in the client's feed (no «Вернуть»: the message has gone, rule 5, #3880).
 * `all` — «Напомнить всем · N»: each one logged (by SMS where there is a phone, else email) under one «Вернуть»; the phone opens
 * no message for a batch — the server's automatic sending is a later step, the toast says «отмечены».
 */
export function useInvoiceRemind() {
  const store = useStore();
  const { db } = store;
  const { t } = useI18n();
  const toast = useToast();
  const customer = (inv: Pick<Invoice, "customerId">) => db.customers.find((c) => c.id === inv.customerId);
  const reachable = (customerId: string) => {
    const c = db.customers.find((x) => x.id === customerId);
    return !!(c?.phone || c?.email);
  };
  const text = (inv: Invoice) => {
    const company = companyForPortal(db, store.companyName ?? APP_NAME);
    const token = invoicePageToken(db, inv);
    return reminderMessage(db, inv, company.name, invoiceRemindLanguage(db, inv), Date.now(), token ? clientLink(token) : undefined, dueNotSure(db, inv, store.mode));
  };
  const one = (inv: Invoice, channel?: "sms" | "email") => {
    const c = customer(inv);
    const ch = channel ?? (c?.phone ? "sms" : "email");
    if (!c || (ch === "sms" ? !c.phone : !c.email)) return;
    const m = text(inv);
    // #1883 C-18: the reminder goes to the feed only once the SMS / mail window opened; a window that did not open says so
    void openThen(ch === "sms" ? openSms(c.phone, m.text) : openEmail(c.email!, m.subject, m.text),
      () => {
        store.remindInvoice(inv.id, ch);
        // #3880 (rule 5: a sending is not taken back): the message has left by the phone's own SMS / mail — no «Вернуть»; the
        // batch below only marks (nothing sent by the phone) and keeps its «Вернуть»
        toast.show(store.online ? t("mny.remind.done") : t("offline.queued"));
      },
      () => toast.show(t("err.linkSend")),
    );
  };
  const all = (invs: Invoice[]) => {
    const undos = invs.map((i) => store.remindInvoice(i.id, customer(i)?.phone ? "sms" : "email"));
    toast.show(store.online ? t("proto.money.remindAllDone", { n: invs.length }) : t("offline.queued"), store.undoTogether(undos));
  };
  return { one, all, text, reachable };
}
