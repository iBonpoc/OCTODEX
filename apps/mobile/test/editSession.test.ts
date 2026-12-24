/**
 * #2381 (К1, ревью 2): what the estimate editor does with an edit of a saved estimate — pure, so every rule is a unit test
 * (the screen — e2e 523). Red before the module (no such file), green after; each case names the review point it closes.
 */
import { describe, expect, it } from "vitest";
import { baseOfSave, termsFollowed, barSteps, doneAction, gateAtOpen, gateBeforeSave, markOf, takeMine } from "../src/features/estimate/editSession";

const est = (status: string, savedAt?: string) => ({ status, doc: savedAt === undefined ? {} : { savedAt } }) as never;

describe("unit:editSession — «Готово»", () => {
  it("Р1: a saved estimate with no edits — «Готово» only closes (nothing written, «sent» untouched)", () => {
    expect(doneAction({ existing: true, dirty: false })).toBe("close");
    expect(doneAction({ existing: true, dirty: true })).toBe("save");
    expect(doneAction({ existing: false, dirty: false })).toBe("save");
  });
  it("Р1 / e2e 72: a DRAFT with no edits but a stale document (the client became tax exempt) — it saves, the tax goes off", () => {
    expect(doneAction({ existing: true, dirty: false, stale: true, status: "draft" })).toBe("save");
  });
  it("№23: a sent or signed estimate only looked at — «Готово» closes though stale: money never changes from a look (sent never → draft)", () => {
    for (const status of ["sent", "viewed", "awaiting_countersign", "approved"]) expect(doneAction({ existing: true, dirty: false, stale: true, status }), status).toBe("close");
  });
  it("Р1: no edits, saved on another phone meanwhile — no conflict asked (it only closes)", () => {
    expect(doneAction({ existing: true, dirty: false })).toBe("close");
  });
});

describe("unit:editSession — what stands before the save", () => {
  it("a new estimate goes", () => expect(gateBeforeSave({ isEdit: false, dirty: true, storeLoaded: true })).toBe("go"));
  it("signed meanwhile → signed; the client signed → await", () => {
    expect(gateBeforeSave({ isEdit: true, live: est("approved", "a"), base: "a", dirty: true, storeLoaded: true })).toBe("signed");
    expect(gateBeforeSave({ isEdit: true, live: est("awaiting_countersign", "a"), base: "a", dirty: true, storeLoaded: true })).toBe("await");
  });
  it("saved on another phone: the mark in the document differs → conflict («≠», never «>»)", () => {
    expect(gateBeforeSave({ isEdit: true, live: est("sent", "b"), base: "a", dirty: true, storeLoaded: true })).toBe("conflict");
    expect(gateBeforeSave({ isEdit: true, live: est("sent", "a"), base: "a", dirty: true, storeLoaded: true })).toBe("go");
  });
  it("Р3/Р5: the estimate not in the store — «missing» only once the store is loaded, else wait (never made again with the same id)", () => {
    expect(gateBeforeSave({ isEdit: true, live: undefined, base: "a", dirty: true, storeLoaded: true })).toBe("missing");
    expect(gateBeforeSave({ isEdit: true, live: undefined, base: "a", dirty: true, storeLoaded: false })).toBe("wait");
  });
  it("Р6: an old estimate without its own mark — the base is \"\" — no false conflict when the server's updated_at moves", () => {
    expect(markOf(est("sent"))).toBe("");
    expect(gateBeforeSave({ isEdit: true, live: est("sent"), base: "", dirty: true, storeLoaded: true })).toBe("go");
  });
  it("an edit's draft without its base (an older build dropped it, rule 16) → conflict, asked", () => {
    expect(gateBeforeSave({ isEdit: true, live: est("sent", "a"), base: undefined, dirty: true, storeLoaded: true })).toBe("conflict");
  });
});

describe("unit:editSession — at the opening", () => {
  it("no edit on the phone — nothing asked", () => expect(gateAtOpen({ hasEditDraft: false, live: est("approved", "a"), base: "a", storeLoaded: true })).toBe("go"));
  it("Р2/Р7: signed or awaiting with edits on the phone — asked; deleted — once loaded", () => {
    expect(gateAtOpen({ hasEditDraft: true, live: est("approved", "a"), base: "a", storeLoaded: true })).toBe("signed");
    expect(gateAtOpen({ hasEditDraft: true, live: est("awaiting_countersign", "a"), base: "a", storeLoaded: true })).toBe("await");
    expect(gateAtOpen({ hasEditDraft: true, live: undefined, base: "a", storeLoaded: true })).toBe("missing");
    expect(gateAtOpen({ hasEditDraft: true, live: undefined, base: "a", storeLoaded: false })).toBe("wait");
  });
});

describe("unit:editSession — the conflict's answer", () => {
  it("Р4: only «Мои правки» is mine; «Назад» / Esc (null) and «Их версию» are not", () => {
    expect(takeMine("mine")).toBe(true);
    expect(takeMine(null)).toBe(false);
    expect(takeMine("back")).toBe(false);
    expect(takeMine("theirs")).toBe(false);
  });
});

describe("unit:editSession — the bar of the editor of a document sent to the client (#2935, «как у Джобер»)", () => {
  const base = { mayShare: true, signed: false, hasLines: true, dirty: false };
  it("sendable: the main one at the bottom is «Отправить», «Готово» the second (red before: «Готово» main, the send a header icon)", () => {
    expect(barSteps(base)).toEqual({ main: "send", second: "done", cancel: null });
  });
  it("sendable with edits: «Отменить» goes into «⋯» (the bar holds «Итого · Готово · Отправить»)", () => {
    expect(barSteps({ ...base, dirty: true })).toEqual({ main: "send", second: "done", cancel: "more" });
  });
  it("the tech (no send, #1113): «Готово» stays the main one, «Отменить» beside it with edits (#2381)", () => {
    expect(barSteps({ ...base, mayShare: false })).toEqual({ main: "done", second: null, cancel: null });
    expect(barSteps({ ...base, mayShare: false, dirty: true })).toEqual({ main: "done", second: null, cancel: "bar" });
  });
  it("signed: no send, no «Отменить» — «Готово» only", () => {
    expect(barSteps({ ...base, signed: true, dirty: true })).toEqual({ main: "done", second: null, cancel: null });
  });
  it("already sent (status not draft): «Отправить изменения», «Готово» beside it (red before: «Отправить» for a sent one, CRM review)", () => {
    expect(barSteps({ ...base, sent: true })).toEqual({ main: "sendChanges", second: "done", cancel: null });
    expect(barSteps({ ...base, sent: true, dirty: true })).toEqual({ main: "sendChanges", second: "done", cancel: "more" });
    expect(barSteps({ ...base, sent: false })).toEqual({ main: "send", second: "done", cancel: null });
  });
  it("already sent but signed or the tech's: no send at all — «Готово» main", () => {
    expect(barSteps({ ...base, sent: true, signed: true })).toEqual({ main: "done", second: null, cancel: null });
    expect(barSteps({ ...base, sent: true, mayShare: false })).toEqual({ main: "done", second: null, cancel: null });
  });
  it("no line yet: the first step adds one (#2387), nothing to send", () => {
    expect(barSteps({ ...base, hasLines: false, dirty: true })).toEqual({ main: "add", second: null, cancel: null });
  });
});

describe("unit:editSession — the server's version a save says (#5245, #795)", () => {
  const v = (rowVersion: number) => ({ versionId: "v1", rowVersion });
  const live = (mark: string | undefined, rowVersion: number, status: "draft" | "sent" | "awaiting_countersign" = "draft") => ({ status, doc: { savedAt: mark } as never, serverVersion: v(rowVersion) });
  it("«Мои правки» at «Готово»: the version the person was asked about, not the one the edit began from (red before)", () => {
    expect(baseOfSave({ base: v(3), mark: "t1", live: live("t2", 5), mine: true })).toEqual(v(5));
  });
  it("the same save, its version moved by this phone's own send since the editor opened — no false conflict (red before)", () => {
    expect(baseOfSave({ base: v(3), mark: "t1", live: live("t1", 4), mine: false })).toEqual(v(4));
    expect(baseOfSave({ base: undefined, mark: "t1", live: live("t1", 4), mine: false })).toEqual(v(4));
  });
  it("another save there and nobody asked, or an old estimate without the mark: the first version, the server decides", () => {
    expect(baseOfSave({ base: v(3), mark: "t1", live: live("t2", 5), mine: false })).toEqual(v(3));
    expect(baseOfSave({ base: v(3), mark: "", live: live(undefined, 5), mine: false })).toEqual(v(3));
    expect(baseOfSave({ base: v(3), mark: "t1", live: undefined, mine: false })).toEqual(v(3));
  });
  it("another phone sent it meanwhile (the same mark, not a draft now): the first version — the server refuses, nothing is unsent silently", () => {
    expect(baseOfSave({ base: v(3), mark: "t1", live: live("t1", 4, "sent"), mine: false })).toEqual(v(3));
    expect(baseOfSave({ base: v(3), mark: "t1", live: live("t2", 5, "sent"), mine: true })).toEqual(v(5));
  });
  it("signed there meanwhile, «Сохранить и снять подпись» said here: the version now, while the lines are the ones the edit began from", () => {
    expect(baseOfSave({ base: v(3), mark: "t1", live: live("t1", 5, "awaiting_countersign"), mine: false })).toEqual(v(5));
    expect(baseOfSave({ base: v(3), mark: "t1", live: live("t2", 5, "awaiting_countersign"), mine: false })).toEqual(v(3));
  });
  it("«Готово» with nothing edited saves only the Terms that followed the new client — never over another save", () => {
    const l = { doc: { savedAt: "t1", terms: "EN" } as never };
    expect(termsFollowed({ dirty: false, mark: "t1", live: l, terms: "ES" })).toBe(true);
    expect(termsFollowed({ dirty: false, mark: "t1", live: l, terms: "EN" })).toBe(false);
    // another phone saved other Terms: the editor only looked at closes, as before
    expect(termsFollowed({ dirty: false, mark: "t0", live: l, terms: "ES" })).toBe(false);
    expect(termsFollowed({ dirty: true, mark: "t1", live: l, terms: "ES" })).toBe(false);
  });
  it("lines on the phone the server refused: never taken for its version", () => {
    expect(baseOfSave({ base: v(3), mark: "t1", live: live("t1", -1), mine: true })).toEqual(v(3));
  });
});
