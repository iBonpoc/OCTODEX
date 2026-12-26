/**
 * Sending an estimate: a link to the client page (/p/<token>) by SMS / email from the phone, copy or share.
 * Automatic sending (Twilio / email service) comes later; the link and the page are the same.
 */
import { Linking, Platform, Share } from "react-native";
import * as Clipboard from "expo-clipboard";
import { WEB_APP_URL } from "@/config/backend";
import { tFor, type DocLang } from "@/i18n/translate";
import { docMoney } from "./docPdf";
import { mailtoHref, smsHref } from "./contactLinks";
import { canServe } from "./clients";
import type { CustomLine } from "@octo/estimating-engine";
import { examplePriceOf } from "@/modules/registry";
import { catalogUnitPrice, exemptDoc, issueCount, mayForce, sendIssues, type SendIssues } from "./estimateDoc";
import { isFirstSend } from "./estimateStatus";
import type { DB, Estimate, EstimateDoc } from "@/data/types";

export function clientLink(token: string): string {
  const origin = Platform.OS === "web" && typeof window !== "undefined" ? window.location.origin : WEB_APP_URL;
  return `${origin}/p/${token}`;
}

/** The number and the address come from outside (web forms, marketplaces): links only through contactLinks (security-check). */
/** #1883: no usable number / address — no window opens, and the caller must not mark anything sent (it throws, never «ok») */
export async function openSms(phone: string, body: string) {
  const href = smsHref(phone, body, Platform.OS);
  if (!href) throw new Error("no phone to text");
  await Linking.openURL(href);
}

export async function openEmail(email: string, subject: string, body: string) {
  const href = mailtoHref(email, { subject, body });
  if (!href) throw new Error("no email address");
  await Linking.openURL(href);
}

export async function copyText(s: string) {
  await Clipboard.setStringAsync(s);
}

export async function shareText(message: string, url: string) {
  if (Platform.OS === "web" && typeof navigator !== "undefined" && "share" in navigator) {
    await (navigator as Navigator).share({ text: message, url }).catch(() => {});
    return;
  }
  await Share.share(Platform.OS === "ios" ? { message, url } : { message });
}

/**
 * The SMS / email text to the client — in the CLIENT's language (rule 7), never the app's.
 * Company and client names go as typed; the amount in $.
 */
export function estimateMessage(lang: DocLang, m: { company: string; name: string; totalCents: number; number?: string; link: string; /** how many variants the client gets: one — nothing to choose (#5146) */ options: number }): { text: string; subject: string } {
  const t = tFor(lang);
  return {
    text: t(m.options > 1 ? "ue.sendText" : "est5146.sendTextOne", { company: m.company, name: m.name, total: docMoney(m.totalCents), link: m.link }),
    subject: t("ue.sendSubject", { number: m.number ?? "", company: m.company }),
  };
}

/**
 * The signed contract to the client's email (founder 05.11: automatically when the client has an email).
 * The one place where sending is wired: step «Почта П1» (Resend, a platform key set once by the operator) replaces the body.
 * Until then it sends nothing anywhere and says so honestly.
 */
export async function sendSignedCopy(_estimateId: string): Promise<{ sent: false; reason: "mail_not_connected" }> {
  return { sent: false, reason: "mail_not_connected" };
}

/**
 * Before «Отправить» (docs/specs/04 §12, 33 П23.9):
 * - a «do not service» client gets nothing new — not even an old draft (the server refuses too, db T44);
 * - lines the client must not get as they are (C5): «нет цены» stops the send until a price is set; a test price or a
 *   line no longer in the measurement — only with `force` (the person pressed «Всё равно отправить»). App-only on
 *   purpose: the flags are the app's own, the server cannot tell a meant $0, and a refused queued send would be lost;
 * - a draft saved WITH tax for a client who became «Без налога» later is saved again without tax first, otherwise the
 *   server refuses to lock the taxed version (22023) and the send is dropped from the queue (wave 4a, exemptDoc).
 * Only a draft is re-saved: a sent version is locked and never changes.
 */
export type BeforeSend =
  | { ok: false; reason: "no_service" }
  | { ok: false; reason: "lines"; issues: SendIssues; canForce: boolean }
  | { ok: true; resave?: EstimateDoc };
/**
 * #5428: a line written on an example price is still on one — unless the company has made that price its own since: its item is
 * no example any more (written, or accepted before — `samplesOk`) and costs what the line says. No price list to look in — it is.
 */
export const exampleLine = (db: Partial<Pick<DB, "catalog" | "company">>) => (l: CustomLine): boolean => {
  const it = db.catalog?.find((c) => c.id === l.catalogItemId);
  return !it || examplePriceOf(db.company, it) || catalogUnitPrice(it) !== l.unitPriceCents;
};

export function beforeSend(db: Pick<DB, "customers"> & Partial<Pick<DB, "catalog" | "company">>, e: Pick<Estimate, "customerId" | "status" | "doc" | "sentAt" | "lastSentAt">, opts: { force?: boolean } = {}): BeforeSend {
  if (!canServe(db, e.customerId)) return { ok: false, reason: "no_service" };
  if (e.doc) {
    const issues = sendIssues(e.doc, { firstSend: isFirstSend(e), example: exampleLine(db) });
    const canForce = mayForce(issues);
    if (!canForce || (!opts.force && issueCount(issues) > 0)) return { ok: false, reason: "lines", issues, canForce };
  }
  if (e.status !== "draft" || !e.doc) return { ok: true };
  const c = db.customers.find((x) => x.id === e.customerId);
  const doc = exemptDoc(e.doc, c?.taxExempt);
  return doc === e.doc ? { ok: true } : { ok: true, resave: doc };
}
