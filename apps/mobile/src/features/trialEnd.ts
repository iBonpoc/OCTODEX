/**
 * #2166 (founder 13.12: payment is later; «посмотри, как у конкурентов»): the trial of a module is over and there is no payment
 * in the app — the one real step is «Написать нам». Like Jobber / Housecall Pro / Joist the words say first that the data is
 * there, then what is not saved, then the step. The director gets the button (a ready letter to `SUPPORT_EMAIL` with the company,
 * its id, the module and the day the trial ended — support need not ask «who are you?»); the others are told to ask the director.
 * No mail app on the phone → the address is copied with a toast (DS §7.14: a way that always works). No price, no «Купить»
 * (App Store 3.1.1).
 */
import { Linking } from "react-native";
import * as Clipboard from "expo-clipboard";
import { SUPPORT_EMAIL, mailto } from "@/config/support";
import type { DictKey } from "@/i18n";

type T = (k: DictKey, p?: Record<string, string | number>) => string;

export interface TrialEndMail {
  to: string;
  subject: string;
  body: string;
}

/** the letter to support: subject «GoRix — продолжить {module}», the body names the company, its id, the module and the end day */
export function trialEndMail(
  company: { id: string; name: string; dba?: string } | undefined,
  module: { name: string; trialEndsAt?: string },
  t: T,
  day: (iso: string) => string,
): TrialEndMail {
  const lines = [
    t("mod.trialEnd.mailCompany", { name: company ? company.dba || company.name : "—" }),
    t("mod.trialEnd.mailId", { id: company?.id ?? "—" }),
    t("mod.trialEnd.mailModule", { name: module.name }),
    module.trialEndsAt ? t("mod.trialEnd.mailEnded", { date: day(module.trialEndsAt) }) : "",
  ].filter(Boolean);
  return { to: SUPPORT_EMAIL, subject: t("mod.trialEnd.mailSubject", { name: module.name }), body: lines.join("\n") };
}

/** the banner's words and its one action by role: the director writes to us, the others ask the director */
export function trialEndBanner(
  director: boolean,
  t: T,
  write: () => void,
): { title: string; hint: string; action?: { label: string; onPress: () => void } } {
  return {
    title: t("mod.st.expired"),
    hint: t(director ? "mod.lockedHint" : "mod.trialEnd.staffHint"),
    action: director ? { label: t("mod.trialEnd.write"), onPress: write } : undefined,
  };
}

/** open the letter; no mail app (openURL refuses) → copy the address and say so */
export async function openTrialEndMail(m: TrialEndMail, onCopied: (email: string) => void): Promise<void> {
  try {
    await Linking.openURL(mailto(m.to, m.subject, m.body));
  } catch {
    await Clipboard.setStringAsync(m.to).catch(() => false);
    onCopied(m.to);
  }
}

