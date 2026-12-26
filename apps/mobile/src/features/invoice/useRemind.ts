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
 * (rule 7), the phone's SMS / mail opened with it (`open`; a window that did not open says so). `one` — the single reminder: logged in
 * the client's feed once the window opened (no «Вернуть»: the message has gone, rule 5, #3880). «Напомнить всем · N» asks
 * «Отправили?» before it logs anything (#5374, RemindQueueSheet).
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
  // #1883 C-18: `done` only once the SMS / mail window opened; a window that did not open says so
  const open = (inv: Invoice, channel: "sms" | "email", done: () => void) => {
    const c = customer(inv);
    if (!c || (channel === "sms" ? !c.phone : !c.email)) return;
    const m = text(inv);
    void openThen(channel === "sms" ? openSms(c.phone, m.text) : openEmail(c.email!, m.subject, m.text), done, () => toast.show(t("err.linkSend"), undefined, { tone: "bad" }));
  };
  const one = (inv: Invoice, channel?: "sms" | "email") => {
    const ch = channel ?? (customer(inv)?.phone ? "sms" : "email");
    open(inv, ch, () => {
      store.remindInvoice(inv.id, ch);
      toast.show(store.online ? t("mny.remind.done") : t("offline.queued"));
    });
  };
  return { one, open, text, reachable };
}
