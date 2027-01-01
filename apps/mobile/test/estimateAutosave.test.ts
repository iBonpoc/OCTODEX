/** #5571 (PR 10–11): a draft of an estimate saves itself — when, what stands in the way, the word in the header. The screen — e2e 5602 */
import { describe, expect, it } from "vitest";
import { holdOf, saidHold, savesItself, saveWord } from "@/features/estimate/autosave";

describe("unit:estimateAutosave — which estimate saves itself", () => {
  it("a new one and a draft; never one the client has got, a template, a signed one kept aside", () => {
    const at = { template: false, aside: false, gone: false };
    expect([undefined, "draft"].map((status) => savesItself({ ...at, status: status as never }))).toEqual([true, true]);
    for (const status of ["sent", "viewed", "declined", "expired", "awaiting_countersign", "approved"]) expect(savesItself({ ...at, status: status as never })).toBe(false);
    expect(savesItself({ ...at, template: true })).toBe(false);
    expect(savesItself({ ...at, aside: true, status: "draft" })).toBe(false);
    // deleted on another device while it was open: never made again by itself
    expect(savesItself({ ...at, gone: true })).toBe(false);
  });
});

describe("unit:estimateAutosave — what stands in the way", () => {
  const ok = { badNumber: false, badRow: false, client: true, address: true, lines: true, lead: false, served: true, mayHere: true, gate: "go" as const };
  it("nothing — it goes", () => expect(holdOf(ok)).toBeNull());
  it("each reason by its name", () => {
    expect(holdOf({ ...ok, badNumber: true })).toBe("number");
    expect(holdOf({ ...ok, badRow: true })).toBe("row");
    expect(holdOf({ ...ok, client: false })).toBe("client");
    expect(holdOf({ ...ok, address: false })).toBe("address");
    expect(holdOf({ ...ok, lines: false })).toBe("lines");
    expect(holdOf({ ...ok, lead: true })).toBe("lead");
    expect(holdOf({ ...ok, served: false })).toBe("noService");
    expect(holdOf({ ...ok, mayHere: false })).toBe("notHere");
  });
  it("another version, a signature, a deleted one — never over it; not read yet — later", () => {
    for (const gate of ["signed", "await", "conflict", "missing"] as const) expect(holdOf({ ...ok, badNumber: true, client: false, gate })).toBe("changed");
    expect(holdOf({ ...ok, gate: "wait" })).toBe("later");
  });
  it("said in the quiet line: a new estimate without a line says nothing; the newer version has its own line", () => {
    expect(saidHold("client", { isNew: true, lines: false })).toBeUndefined();
    expect(saidHold("client", { isNew: true, lines: true })).toBe("client");
    expect(saidHold("lines", { isNew: false, lines: false })).toBe("lines");
    expect(saidHold("changed", { isNew: false, lines: true })).toBeUndefined();
    expect(saidHold(null, { isNew: false, lines: true })).toBeUndefined();
  });
});

describe("unit:estimateAutosave — the word in the header", () => {
  const at = { unsaved: false, held: false, waits: false, online: true, here: false, full: false };
  it("untouched — the hour of the last save; changed — saving, then saved", () => {
    expect(saveWord(at)).toBe("last");
    expect(saveWord({ ...at, unsaved: true, here: true })).toBe("saving");
    expect(saveWord({ ...at, waits: true, here: true })).toBe("saving");
    expect(saveWord({ ...at, here: true })).toBe("saved");
  });
  it("never «saved» while it is on this phone only", () => {
    expect(saveWord({ ...at, unsaved: true, held: true })).toBe("phone");
    expect(saveWord({ ...at, waits: true, online: false, here: true })).toBe("phone");
    expect(saveWord({ ...at, unsaved: true, online: false })).toBe("phone");
  });
  it("the phone takes no edits — no word of a save", () => expect(saveWord({ ...at, unsaved: true, held: true, full: true })).toBe("none"));
});
