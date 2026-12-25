/** #5370: what stands on the screen by the state of the person's companies and the page (pure; nav/CompanyGate draws it) */
import type { CompanyState } from "@/cloud/companyState";

/** the client's page, the lead form and the texts: for people who are not signed in here — never covered */
const PUBLIC = /^\/(p|f|legal)(\/|$)/;
/** the way in: it leads the person itself; «Create a company» (/auth/company) is not one — it would say «you have none» */
const WAY_IN = /^\/auth\/(sign-in|callback|terms|invite)(\/|$)/;
/** the return from Google / Apple only waits for the company step: without an answer it would say «Входим…» for ever */
const RETURN = /^\/auth\/callback(\/|$)/;

/** "app" — the pages as they are; "wait" — covered while the server is asked; "noConnection" — «Нет связи» instead of them */
export function gate(state: CompanyState, path: string): "app" | "wait" | "noConnection" {
  if ((state !== "waiting" && state !== "noAnswer") || PUBLIC.test(path)) return "app";
  if (state === "waiting") return WAY_IN.test(path) ? "app" : "wait";
  return WAY_IN.test(path) && !RETURN.test(path) ? "app" : "noConnection";
}
