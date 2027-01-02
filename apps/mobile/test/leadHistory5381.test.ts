/**
 * #5381 PR 2 (orchestrator 25.12): «История» of a lead — an estimate's event is named without the estimate's title (the title
 * holds the address, «…, CA 91367, CA 91367» on the founder's screens); its number and its screen travel apart, «›» opens it.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("expo-localization", () => ({ getLocales: () => [{ languageCode: "ru" }] }));
import { makeSeed } from "../src/data/seed";
import { lastTalkAt, leadTimeline, leadTurn, timelineText } from "../src/features/leads";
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

describe("#5594: a message of a service in the lead's history", () => {
  it("the client's message is not named our reply; ours is, as before", () => {
    const db = makeSeed("en");
    const lead = db.leads[0]!;
    const row = (id: string, direction?: "in" | "out") => ({ id, subjectType: "lead" as const, subjectId: lead.id, kind: "marketplace" as const, at: "2027-01-02T10:00:00Z", body: "Hi", ...(direction ? { direction } : {}) });
    const tl = leadTimeline({ ...db, activities: [row("in", "in"), row("out", "out"), row("old")] } as typeof db, lead);
    const key = (id: string) => tl.find((e) => e.id === id)!.key;
    expect([key("in"), key("out"), key("old")]).toEqual(["tl.marketplaceIn", "tl.marketplace", "tl.marketplace"]);
    for (const [lang, words] of [["ru", "Клиент написал в X"], ["en", "Client wrote in X"], ["es", "El cliente escribió en X"]] as const)
      expect(timelineText({ key: "tl.marketplaceIn", params: { source: "X" } }, tFor(lang))).toBe(words);
  });
  it("an automatic reply after the client's message leaves the turn ours; a later one of ours takes it", () => {
    const db = makeSeed("en");
    const lead = { ...db.leads[0]!, status: "replied" as const, lastInboundAt: "2027-01-02T10:00:00Z", snoozedUntil: undefined };
    const out = (at: string, auto: boolean) => ({ id: at, subjectType: "lead" as const, subjectId: lead.id, kind: "marketplace" as const, direction: "out" as const, at, ...(auto ? { meta: { auto: "1" } } : {}) });
    const at = (...activities: ReturnType<typeof out>[]) => ({ ...db, tasks: [], visits: [], estimates: [], activities }) as unknown as typeof db;
    const now = Date.parse("2027-01-02T11:00:00Z");
    expect(leadTurn(at(out("2027-01-02T10:00:30Z", true)), lead, undefined, now).kind).toBe("reply");
    expect(lastTalkAt(at(out("2027-01-02T10:00:30Z", true)), { id: lead.id })).toBeUndefined();
    expect(leadTurn(at(out("2027-01-02T10:10:00Z", false)), lead, undefined, now).kind).toBe("wait");
  });
});
