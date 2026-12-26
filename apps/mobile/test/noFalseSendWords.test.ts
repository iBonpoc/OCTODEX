/**
 * unit:noFalseSendWords — the app promises nothing it does not do (#5374's rule): letters and SMS are not sent by the server
 * (an email only lands in email_outbox), a person sends from the phone. So no string says that a document or an invoice
 * «уйдёт / придёт клиенту» (en, es alike). A promise that is true goes into ALLOWED with its reason.
 */
import { describe, expect, it } from "vitest";
import { ru } from "../src/i18n/ru";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";

const GOES = "(уйд[её]т|уйдут|прид[её]т|придут|получит|получат)(?![а-яё])";
const PROMISE: Record<"ru" | "en" | "es", RegExp> = {
  ru: new RegExp(`(клиент|вам)[^.;]{0,30}${GOES}|${GOES}[^.;]{0,30}(клиент|вам)`, "i"),
  en: /\b(client|customer)\b[^.;]{0,30}\b(gets|receives|will get|will receive)\b|\b(goes|go|will go|will be sent) to the (client|customer)\b|\byou(?: will|['’]ll) (get|receive)\b/i,
  es: /\bcliente\b[^.;]{0,30}\b(recibe|recibirá)\b|\b(va|llega|llegará|se envía|se enviará) al cliente\b|\brecibirá (un|una|su|la|el)\b/i,
};

/** the money of a refund, not a document: cut out before the check, the rest of the string is still checked */
const MONEY = /(деньги уйдут клиенту|the money goes to the client|el dinero va al cliente)/gi;

/** key → why it is no such promise (a new line needs its reason) */
const ALLOWED: Record<string, string> = {
  // what the client will see in what the person is about to send by hand
  "ue.check.noPriceHint": "a warning before the person's own «Send»",
  "ue.check.forceHint": "a warning before the person's own «Send»",
  "ue.check.moduleHint": "a warning before the person's own «Send»",
  "ue.sendWays.lang.en": "the language of what the person sends",
  "ue.sendWays.lang.es": "the language of what the person sends",
  "ue.sendWays.lang.ru": "the language of what the person sends",
  "est.nt.lang": "the language of the estimate's text",
  "w2m.rcpt.lang": "the language of the receipt the person sends",
  "mod.gutters.card.docDrawingEst": "what is inside the estimate",
  // true: the server or the store does it by itself, nothing is sent to anyone
  "cn.nextSub": "the credit is applied to the next invoice by itself",
  "c5280.sheet.advance": "money moves to an invoice, nothing is sent",
  // says the opposite, or is not said about a sending
  "c5280.sheet.pay": "«it doesn't go to the client by itself»",
  "legal.terms.4.b": "terms: the company is the sender of its SMS and letters",
  "team.inviteHint.link": "the person who invites gets the link on this screen",
  "ds.proto.barNote": "the design system's showcase, demo words",
  "ds.cw.declinedRisk": "the design system's showcase, demo words",
};

describe("unit:noFalseSendWords", () => {
  for (const [lang, dict] of Object.entries({ ru, en, es }) as ["ru" | "en" | "es", Record<string, string>][]) {
    it(`${lang}: no promise that something goes or comes to the client by itself`, () => {
      const bad = Object.entries(dict)
        .filter(([k, v]) => !(k in ALLOWED) && PROMISE[lang].test(v.replace(MONEY, "")))
        .map(([k, v]) => `${k}: ${v}`);
      expect(bad).toEqual([]);
    });
  }
});
