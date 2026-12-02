/**
 * The language of a Gutters document (founder 18.11, #2158: «Рабочий чертёж почему-то на русском… сохранилось всё на
 * русском»; rule 7: the app's language is never the document's):
 * - the client's (the drawing for the client) — the client's language (`clientLangOf`: person → client → lead → company);
 * - the crew's (the cut) — OPENED in the app, the language of the app of the one who opens it (founder 02.12, #3524: «внутри
 *   приложения каждый видит на своём языке интерфейса»; rule 7: the crew member's own language); SENT out (shared to WhatsApp, mail) —
 *   the one who reads it is not known, so the company's document language (rule 7: «получатель не известен — язык документов
 *   компании»; review #3599); no app language given — the company's too (en in the US);
 * - the supplier's (the order) — en: a US supplier.
 */
import type { DB } from "@/data/types";
import type { DocLang } from "@/i18n/translate";
import { clientLangOf } from "./estimateLink";
import type { MeasurementRow } from "./canvas/model";

export type GutterDocFor = "client" | "crew" | "supplier";

export function gutterDocLang(db: DB, m: Pick<MeasurementRow, "leadId" | "propertyId">, forWhom: GutterDocFor, appLang?: DocLang, how: "open" | "send" = "open"): DocLang {
  if (forWhom === "client") return clientLangOf(db, m);
  if (forWhom === "supplier") return "en";
  return (how === "open" ? appLang : undefined) ?? db.company?.docLanguage ?? "en";
}
