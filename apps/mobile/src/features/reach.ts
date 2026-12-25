/**
 * #5331 (founder 24.12: «что если я не знаю адреса и телефона, если мне email только прислали»): a new lead or client takes a name and ONE
 * way to reach — a phone OR an email. What is typed must still be right: an incomplete phone and a wrong email are errors. Pure —
 * test/reachRule.test.ts.
 */
import { emailBad } from "@/features/suppliers";

/** ten digits (the US number; «+1» before them is fine) */
export const phoneFull = (v: string): boolean => v.replace(/\D/g, "").length >= 10;

export function reachState(phones: readonly string[], emails: readonly string[]): { none: boolean; phoneBad: boolean; emailBad: boolean } {
  const p = phones.map((x) => x.trim()).filter(Boolean);
  const e = emails.map((x) => x.trim()).filter(Boolean);
  return { none: !p.length && !e.length, phoneBad: p.some((x) => !phoneFull(x)), emailBad: e.some((x) => emailBad(x)) };
}
