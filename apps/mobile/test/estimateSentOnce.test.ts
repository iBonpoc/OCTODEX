/**
 * #3058: an estimate that went out remembers it after an edit — «Изменена после отправки», «Отправить изменения», the price reminder
 * only on the first send. One rule (features/estimateStatus): sentOnceAt = the later of lastSentAt / sentAt.
 */
import { describe, expect, it } from "vitest";
import { changedAfterSend, draftSendKey, draftWentOut, estimateView, isFirstSend, laterIso, sentOnceAt } from "../src/features/estimateStatus";
import { sendIssues } from "../src/features/estimateDoc";
import { normalizeDB } from "../src/data/normalize";
import { makeSeed } from "../src/data/seed";

const SENT = "2026-11-25T18:00:00.000Z";
const EDIT = "2026-11-27T09:00:00.000Z";

describe("an estimate that went out (#3058)", () => {
  it("laterIso / sentOnceAt — the later moment, either may be missing", () => {
    expect(laterIso(undefined, undefined)).toBeUndefined();
    expect(laterIso(SENT, undefined)).toBe(SENT);
    expect(laterIso(SENT, EDIT)).toBe(EDIT);
    expect(sentOnceAt({ lastSentAt: SENT })).toBe(SENT);
    expect(sentOnceAt({})).toBeUndefined();
  });
  it("a draft that went out and was saved since: changed after sending, the warn chip", () => {
    const e = { status: "draft" as const, lastSentAt: SENT, savedAt: EDIT };
    expect(changedAfterSend(e)).toBe(true);
    expect(estimateView(e)).toEqual({ s: "warn", l: "oc.est.changedAfterSend" });
  });
  it("a draft never sent, or a sent one not saved since — its own status", () => {
    expect(changedAfterSend({ status: "draft", savedAt: EDIT })).toBe(false);
    expect(estimateView({ status: "draft", savedAt: EDIT }).l).toBe("st.draft");
    expect(changedAfterSend({ status: "sent", sentAt: EDIT, savedAt: SENT })).toBe(false);
    expect(changedAfterSend({ status: "sent", sentAt: SENT, savedAt: EDIT })).toBe(true);
    expect(estimateView({ status: "sent", sentAt: SENT, savedAt: EDIT }).l).toBe("st.sent");
    // #3162: not only «sent» — a client-signed estimate saved after it went is changed after it went too; before it went — not
    expect(changedAfterSend({ status: "awaiting_countersign", sentAt: SENT, savedAt: EDIT })).toBe(true);
    expect(changedAfterSend({ status: "awaiting_countersign", sentAt: EDIT, savedAt: SENT })).toBe(false);
  });
  // the cloud reads it from the sent version — test/repoSentOnce.test.ts; the editor's «Отправить изменения» — e2e 558 (#3162:
  // behaviour, not reading the source)
  it("the price reminder is said only before the first send: a draft that went out does not repeat it (isFirstSend → sendIssues, as beforeSend)", () => {
    const seed = makeSeed();
    const e0 = seed.estimates.find((e) => e.doc && e.doc.options[0]?.lines.length)!;
    const line = e0.doc!.options[0]!.lines[0]!;
    // one line with the catalog's sample price still on it
    const doc = { ...e0.doc!, options: e0.doc!.options.map((o, i) => (i ? o : { ...o, lines: o.lines.map((l) => (l.id === line.id ? { ...l, unitPriceCents: 1200, source: { module: "gutters", key: "k", testPrice: true, priceCents: 1200 } } : l)) })) } as never;
    expect(isFirstSend({ status: "draft" })).toBe(true);
    expect(sendIssues(doc, { firstSend: isFirstSend({ status: "draft" }) }).testPrice).toHaveLength(1);
    expect(isFirstSend({ status: "draft", lastSentAt: SENT })).toBe(false);
    expect(sendIssues(doc, { firstSend: isFirstSend({ status: "draft", lastSentAt: SENT }) }).testPrice).toHaveLength(0);
    expect(isFirstSend({ status: "sent", sentAt: SENT })).toBe(false);
  });
  it("old data without lastSentAt (a phone of an older version, the demo seed) loads as before: sentOnceAt falls back to sentAt", () => {
    const seed = makeSeed();
    const e6 = seed.estimates.find((e) => e.id === "e6")!;
    expect(e6.lastSentAt).toBeUndefined();
    const db = normalizeDB(seed, "demo");
    const n6 = db.estimates.find((e) => e.id === "e6")!;
    expect(n6.lastSentAt).toBeUndefined();
    expect(sentOnceAt(n6)).toBe(n6.sentAt);
    expect(n6.status).toBe(e6.status);
  });
});

describe("#3160: the card's step of a draft that went out", () => {
  it("a draft sent before (lastSentAt or sentAt) went out — «Отправить изменения»; a never-sent draft did not — «Отправить»", () => {
    expect(draftWentOut({ status: "draft", lastSentAt: SENT })).toBe(true);
    expect(draftWentOut({ status: "draft", sentAt: SENT })).toBe(true);
    expect(draftWentOut({ status: "draft" })).toBe(false);
  });
  it("only a draft: a sent one has its own step («Напомнить»), a signed one has none", () => {
    expect(draftWentOut({ status: "sent", sentAt: SENT })).toBe(false);
    expect(draftWentOut({ status: "approved", sentAt: SENT })).toBe(false);
  });
  it("the card's words for a draft's send: went out — «Отправить изменения», never sent — «Отправить» (draftSendKey, both looks of the card)", () => {
    expect(draftSendKey({ status: "draft", lastSentAt: SENT })).toBe("r1.est.sendChanges");
    expect(draftSendKey({ status: "draft", sentAt: SENT })).toBe("r1.est.sendChanges");
    expect(draftSendKey({ status: "draft" })).toBe("ue.send");
  });
});
