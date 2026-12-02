/**
 * Support contact — the ONE place for it (7а-1; App Store 1.5, docs/specs/14-app-store.md §1 п.3).
 * The address the founder chose 12.11 (#638, decisions 12.11; #3692): hello@gorix.app. `SUPPORT_PLACEHOLDER` stays as the switch
 * for a future placeholder (false — the support buttons on sign-in show, «Временный адрес» on «Помощь» does not); a `.example`
 * address in the app is red in test/supportAddress.test.ts.
 */
export const SUPPORT_EMAIL = "hello@gorix.app";
export const SUPPORT_PLACEHOLDER = false;

/** mailto: with a subject and a body (encoded); «Сообщить о проблеме» puts the app version and the platform in */
export function mailto(to: string, subject: string, body = ""): string {
  const q = [`subject=${encodeURIComponent(subject)}`, body ? `body=${encodeURIComponent(body)}` : ""].filter(Boolean).join("&");
  return `mailto:${to}?${q}`;
}
