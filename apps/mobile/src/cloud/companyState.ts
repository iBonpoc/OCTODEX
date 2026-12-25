/**
 * #5370: the one place that says what the app knows about the signed-in person's companies (rule 6). The demo is for "out" and "none" only:
 * a signed-in person the server has not answered for is "waiting", then "noAnswer" — never the demo, never «create a company».
 * - "company" — one is open: the server's answer, or (not confirmed) one whose copy is on this phone;
 * - "none"    — the server itself said the person has none;
 * - "waiting" — no answer yet and the wait is not over (nav/CompanyGate covers the app);
 * - "noAnswer" — the server failed or was silent too long, and this phone has nothing to open: «Нет связи».
 */
export type CompanyState = "out" | "waiting" | "company" | "none" | "noAnswer";

export function companyState(o: {
  /** who is signed in */
  uid: string | null;
  /** companies open to them now */
  companies: number;
  /** whose companies the server has confirmed */
  confirmedFor: string | null;
  /** the read failed, or was silent for the whole wait */
  waitOver: boolean;
}): CompanyState {
  if (!o.uid) return "out";
  if (o.companies > 0) return "company";
  if (o.confirmedFor === o.uid) return "none";
  return o.waitOver ? "noAnswer" : "waiting";
}
