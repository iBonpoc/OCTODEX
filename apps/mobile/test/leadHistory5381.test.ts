/**
 * #5381 PR 2 (orchestrator 25.12): «История» of a lead — an estimate's event is named without the estimate's title (the title
 * holds the address, «…, CA 91367, CA 91367» on the founder's screens); its number and its screen travel apart, «›» opens it.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("expo-localization", () => ({ getLocales: () => [{ languageCode: "ru" }] }));
import { makeSeed } from "../src/data/seed";
import { leadTimeline, timelineText } from "../src/features/leads";
import { tFor } from "../src/i18n";

describe("#5381: an estimate in the lead's history", () => {
  const db = makeSeed("en");
  const lead = db.leads.find((l) => l.id === "l5")!;
  const sent = leadTimeline(db, lead).find((e) => e.id === "es-e6")!;

  it("the name of the event has no title and no number in it", () => {
    for (const [lang, words] of [["ru", "Смета отправлена"], ["en", "Estimate sent"], ["es", "Presupuesto enviado"]] as const) expect(timelineText(sent, tFor(lang))).toBe(words);
  });
  it("the number and the way to the document are beside it", () => {
    expect(sent.doc).toEqual({ number: "EST-0006", href: "/estimate/e6" });
  });
});
