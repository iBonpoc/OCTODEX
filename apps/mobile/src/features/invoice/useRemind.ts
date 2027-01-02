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
 * (rule 7), the phone's SMS / mail opened with it (`open`; a window that did not open says so). `one` — the single reminder: only the opening
 * is written (#5646), the card asks «Отправили?». «Напомнить всем · N» asks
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
  const open = (inv: Invoice, channel: "sms" | "email", done: () => void, failed?: () => void) => {
    const c = customer(inv);
    if (!c || (channel === "sms" ? !c.phone : !c.email)) return;
    const m = text(inv);
    void openThen(channel === "sms" ? openSms(c.phone, m.text) : openEmail(c.email!, m.subject, m.text), done, () => {
      failed?.();
      toast.show(t("err.linkSend"), undefined, { tone: "bad" });
    });
  };
  const one = (inv: Invoice, channel?: "sms" | "email") => {
    const ch = channel ?? (customer(inv)?.phone ? "sms" : "email");
    // #5646: opening is not sending — only the opening is written, «Отправили?» asks on the card
    const id = store.openDoc("invoice", inv.id, ch);
    open(inv, ch, () => toast.show(store.online ? t("w6.msg.opened") : t("offline.queued")), () => store.dropDocOpen(id));
  };
  return { one, open, text, reachable };
}
