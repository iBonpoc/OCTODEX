/** #5571 (PR 10–11): a draft of an estimate saves itself — when, what stands in the way, the word in the header. The screen — e2e 5602 */
import { rejectedOf } from "@/data/outboxRejected";
import { draftOnDevice, type EstimateDraft } from "@/features/estimateDraft";
import { describe, expect, it } from "vitest";
import { holdOf, isPlaceRefusal, isVersionRefusal, refusedAtOf, refusedSaves, saidHold, savesItself, saveWord, stillRefused } from "@/features/estimate/autosave";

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
  const ok = { badNumber: false, badRow: false, client: true, address: true, lines: true, lead: false, served: true, mayHere: true, refused: false, gate: "go" as const };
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
  const at = { unsaved: false, held: false, waits: false, online: true, here: false, full: false, refused: false };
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
  it("…nor after it, while what waits is on the phone only", () => {
    expect(saveWord({ ...at, waits: true, online: false, here: true, full: true })).toBe("none");
    expect(saveWord({ ...at, here: true, full: true })).toBe("saved");
  });
  it("the server refused it — never «saved», whatever else is true", () => {
    for (const x of [{ here: true }, { unsaved: true }, { unsaved: true, held: true }, { waits: true }, { unsaved: true, full: true }]) expect(saveWord({ ...at, ...x, refused: true })).toBe("refused");
  });
});

describe("unit:estimateAutosave — a refusal", () => {
  const E = "11111111-0000-4000-8000-000000000001", who = "22222222-0000-4000-8000-000000000002";
  const op = (hint: string, over: object = {}, error = "no") =>
    rejectedOf({ id: "q1", at: "2027-01-01T00:00:00Z", tries: 0, op: { k: "estimate.save", id: E, versionId: "v", customerId: "c", propertyId: "p", title: "t", doc: {}, ...over } } as never, error, 0, { userId: who, companyId: "co" } as never, hint)!;
  const base = { base: { versionId: "v0", rowVersion: 1 } };
  const inTrash = (k: "customer" | "lead") => op(`${k}_in_trash`, { leadId: "l" }, `${k}_in_trash: 33333333-0000-4000-8000-000000000003`);
  it("every refusal of this estimate is found: an edit, a new one that is not on the server, one in «Корзина»; another estimate's is not", () => {
    for (const r of [op("row_version_conflict", base), op("property_deleted", base), op("property_deleted"), op("customer_merged", { leadId: "l" }), op(""), inTrash("customer"), inTrash("lead")]) {
      expect(refusedSaves([r], E)).toEqual([r]);
      expect(refusedSaves([r], who)).toEqual([]);
    }
  });
  it("the card keeps the server's own reason: the screen says what to change", () => {
    expect([op("property_deleted", base), op("customer_merged", { leadId: "l" }), op("")].map((r) => r.cause)).toEqual(["property_deleted", "customer_merged", undefined]);
  });
  it("only the client, the address or the lead stops «Готово»; a value in a line does not", () => {
    expect([op("property_deleted", base), op("customer_merged", base), op("lead_client_changed", base), op("estimate_client_changed", base), inTrash("lead"), inTrash("customer")].map(isPlaceRefusal)).toEqual(Array(6).fill(true));
    expect([op("", base), op("some_new_reason", base)].map(isPlaceRefusal)).toEqual([false, false]);
  });
  it("only another version is compared at «Готово»", () => {
    expect([op("row_version_conflict", base), op("property_deleted", base), inTrash("lead")].map(isVersionRefusal)).toEqual([true, false, false]);
  });
  it("not repeated by itself to the same client and address; another one — it goes", () => {
    const at = refusedAtOf(op("property_deleted", base)), none = () => false;
    expect(stillRefused(at, { customerId: "c", propertyId: "p" }, none)).toBe(true);
    expect(stillRefused(at, { customerId: "c", propertyId: "p2" }, none)).toBe(false);
    expect(stillRefused(undefined, { customerId: "c", propertyId: "p" }, none)).toBe(false);
  });
  it("«Корзина»: until the client or the lead is back; a lead — whoever the client is", () => {
    const c = refusedAtOf(inTrash("customer")), l = refusedAtOf(inTrash("lead"));
    expect([stillRefused(c, { customerId: "c", propertyId: "p" }, () => false), stillRefused(c, { customerId: "c2", propertyId: "p" }, () => false), stillRefused(c, { customerId: "c", propertyId: "p" }, () => true)]).toEqual([true, false, false]);
    expect([stillRefused(l, { customerId: "c2", propertyId: "p" }, () => false), stillRefused(l, { customerId: "c", propertyId: "p" }, () => true)]).toEqual([true, false]);
  });
});

describe("unit:estimateAutosave — the card of a refusal goes only when these edits are written on the phone", () => {
  const d = (title: string) => ({ ctx: "edit|e", at: new Date().toISOString(), estimateId: "e", customerId: "c", propertyId: "p", title, doc: { options: [{ id: "o", name: "", lines: [] }], settings: {} }, checkPrice: [], wantCatalog: [] }) as never as EstimateDraft;
  const disk = (raw: string | null) => ({ getItem: async () => raw });
  it("the same edits — yes; older ones, none, a phone that does not answer — no", async () => {
    expect(await draftOnDevice("k", d("new"), disk(JSON.stringify([d("new")])))).toBe(true);
    expect(await draftOnDevice("k", d("new"), disk(JSON.stringify([d("old")])))).toBe(false);
    expect(await draftOnDevice("k", d("new"), disk(null))).toBe(false);
    expect(await draftOnDevice("k", d("new"), { getItem: async () => { throw new Error("full"); } })).toBe(false);
  });
});
