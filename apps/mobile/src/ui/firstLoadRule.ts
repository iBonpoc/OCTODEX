/**
 * #5132: is there nothing to show because the company is not read yet? No React here. The demo and a phone with the company's
 * copy (also offline) — never; a record made before the first read — never (it is on the phone, it is shown); a failed read
 * or no network — never a skeleton that turns forever.
 */
export function firstLoadWaiting(s: { mode: "demo" | "cloud"; online: boolean; failed: boolean; company: boolean; records: number }): boolean {
  return s.mode === "cloud" && s.online && !s.failed && !s.company && s.records === 0;
}
