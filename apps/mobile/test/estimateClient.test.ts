/**
 * unit:estimateClient — #5245: whose estimate a save says it is, and what leaves the queue with a refused change of the client (data/estimateClient.ts);
 * the card's words and the place of its copy. Test data.
 */
import { describe, expect, it } from "vitest";
import type { Op } from "../src/cloud/ops";
import { changesClient, clientOfSave, clientToFollow, clientOpened, dropClientSave, unsentClient, withFirstClient, withSentClient } from "../src/data/estimateClient";
import { withEstimateBase } from "../src/data/estimateBase";
import { dependentsOf } from "../src/data/outboxDeps";
import type { OwnedItem } from "../src/data/outboxOwner";
import { copyMoves, rejectedOf } from "../src/data/outboxRejected";
import type { DB } from "../src/data/types";
import { editClient, type EstimateDraft } from "../src/features/estimateDraft";
import { rejectedHint } from "../src/features/attention";
import { canChooseSignedMeanwhile } from "../src/features/signedMeanwhileModel";

const at = (c: string) => ({ customerId: c, propertyId: `${c}-place` });
const me = { userId: "u", companyId: "co" };
const db = { customers: [{ id: "A" }, { id: "B" }, { id: "V" }, { id: "G" }, { id: "M", mergedIntoId: "V" }] } as unknown as DB;
const save = (id: string, from: string | null, to: string, est = "e", owner = me): OwnedItem =>
  ({ id, at: "", tries: 0, owner, op: { k: "estimate.save", id: est, versionId: `${id}-v`, title: "T", doc: { options: [] }, costs: {}, ...at(to), ...(from ? { clientFrom: at(from) } : {}), base: { versionId: "v1", rowVersion: 3 } } }) as unknown as OwnedItem;
const ids = (x: readonly OwnedItem[]) => x.map((o) => o.id);

describe("unit:estimateClient — what a save says", () => {
  it("changed: another client or another address; an older build's op says nothing", () => {
    expect(changesClient(save("1", "A", "V").op)).toBe(true);
    expect(changesClient(save("1", "A", "A").op)).toBe(false);
    expect(changesClient(save("1", null, "V").op)).toBe(false);
    expect(changesClient({ ...save("1", "A", "A").op, propertyId: "A-second" } as Op)).toBe(true);
  });
  it("a new estimate — as given; a sent one keeps its client; changed in the editor — both are named", () => {
    expect(clientOfSave(db, undefined, at("A"), false)).toEqual(at("A"));
    expect(clientOfSave(db, at("A"), { ...at("V"), from: at("A") }, true)).toEqual({ ...at("A"), from: at("A") });
    expect(clientOfSave(db, at("A"), { ...at("V"), from: at("A") }, false)).toEqual({ ...at("V"), from: at("A") });
    // changed here, and a third one is there already: still said, the server decides
    expect(clientOfSave(db, at("B"), { ...at("V"), from: at("A") }, false)).toEqual({ ...at("V"), from: at("A") });
  });
  it("an editor opened with a client the server did not have yet: refused or discarded — still said; once he is there — as usual", () => {
    const from = { ...at("V"), unsent: at("A") };
    expect(clientOfSave(db, at("B"), { ...at("V"), from }, false)).toEqual({ ...at("V"), from: at("A") });
    expect(clientOfSave(db, at("V"), { ...at("V"), from }, false)).toEqual({ ...at("V"), from: at("V") });
    expect(clientOfSave(db, at("B"), { ...at("A"), from }, false)).toEqual({ ...at("B"), from: at("B") });
    // the address alone was chosen here and refused
    const second = { customerId: "A", propertyId: "A-second" };
    expect(clientOfSave(db, at("A"), { ...second, from: { ...second, unsent: at("A") } }, false)).toEqual({ ...second, from: at("A") });
    // …the same client given by another phone and read here: nothing is unsent, a later change elsewhere stays
    expect(clientOfSave(db, at("A"), { ...at("V"), from: at("V") }, false)).toEqual({ ...at("A"), from: at("A") });
  });
  it("С6: the open editor takes the estimate's new client only while the person chose none himself", () => {
    const follow = (live: string, shown: string, from: string, locked = false) => clientToFollow(db, at(live), at(shown), at(from), locked);
    expect(follow("B", "A", "A")).toEqual(at("B"));
    expect(follow("A", "A", "A")).toBeUndefined();
    // chosen here: kept, the server decides at the save
    expect(follow("B", "V", "A")).toBeUndefined();
    // chosen here and saved elsewhere the same: nothing to change
    expect(follow("V", "V", "A")).toBeUndefined();
    // one that went out keeps its client whatever the editor shows
    expect(follow("B", "V", "A", true)).toEqual(at("B"));
    // another address of the same client
    expect(clientToFollow(db, { customerId: "A", propertyId: "A-second" }, at("A"), at("A"), false)).toEqual({ customerId: "A", propertyId: "A-second" });
    // a new estimate, or an editor that does not know what it began from
    expect(clientToFollow(db, undefined, at("A"), at("A"), false)).toBeUndefined();
    expect(clientToFollow(db, at("B"), at("A"), undefined, false)).toBeUndefined();
  });
  it("С10: opened with a client the server refused — the lines are his: the editor does not pass them to another one", () => {
    expect(clientToFollow(db, at("B"), at("V"), { ...at("V"), unsent: at("A") }, false)).toBeUndefined();
  });
  it("the estimate remembers the client the server knows, through several changes, until it is his again", () => {
    expect(unsentClient(at("A"), at("V"), at("A"))).toEqual(at("A"));
    expect(unsentClient({ ...at("V"), clientUnsent: at("A") }, at("V"), at("V"))).toEqual(at("A"));
    expect(unsentClient({ ...at("V"), clientUnsent: at("A") }, at("G"), at("V"))).toEqual(at("A"));
    expect(unsentClient({ ...at("V"), clientUnsent: at("A") }, at("A"), at("V"))).toBeUndefined();
    expect([unsentClient(at("A"), at("A"), at("A")), unsentClient(undefined, at("A"), undefined)]).toEqual([undefined, undefined]);
    expect(clientOpened({ ...at("V"), clientUnsent: at("A") })).toEqual({ ...at("V"), unsent: at("A") });
  });
  it("a draft of an older build shows the estimate's client now; a draft that says what it began from keeps the choice", () => {
    const d = { ctx: "edit|e", customerId: "V", propertyId: "V-place" } as unknown as EstimateDraft;
    expect(editClient(at("B"), d)).toEqual({ ...at("B"), from: at("B") });
    expect(editClient(at("B"), { ...d, clientFrom: at("A") })).toEqual({ ...at("V"), from: at("A") });
    expect(editClient(undefined, d)).toEqual(at("V"));
  });
});

describe("unit:estimateClient — a refused change of the client", () => {
  const run = (...items: OwnedItem[]) => dropClientSave(items, me, items[0]!, db);
  it("#5618: a save sent again from a card does not hold what was typed here: never the card of it, never «gone back», never thrown away with it", () => {
    const again = (...x: Parameters<typeof save>): OwnedItem => ({ ...save(...x), resent: "card" });
    for (const re of [again("2", "V", "V"), again("2", "V", "A"), again("2", "A", "A")]) {
      const typed = save("1", "A", "V");
      const r = run(typed, re);
      expect([ids(r.gone), r.card.id, r.back, ids(r.items)]).toEqual([["1"], "1", undefined, ["2"]]);
      expect(dependentsOf([typed, re], me, "1", db)).toEqual([]);
      // the other way round: the one sent again is refused, what was typed after it stays
      const back = run(again("1", "A", "V"), { ...re, resent: undefined });
      expect([ids(back.gone), back.back, ids(back.items)]).toEqual([["1"], undefined, ["2"]]);
    }
    // the changes of one card go together
    expect(ids(run(again("1", "A", "V"), again("2", "V", "V")).gone)).toEqual(["1", "2"]);
  });
  it("the saves that go on from the chosen client leave with it, the card is the last of them", () => {
    const r = run(save("1", "A", "V"), save("2", "V", "V"), save("other", "A", "A", "e2"), save("3", "V", "G"), save("4", "G", "G"));
    expect(ids(r.gone)).toEqual(["1", "2", "3", "4"]);
    expect([r.card.id, ids(r.items), r.back]).toEqual(["4", ["other"], undefined]);
  });
  it("a save made with the client the server has stays, and what follows it", () => {
    const r = run(save("1", "A", "V"), save("2", "V", "V"), save("3", "B", "B"), save("4", "B", "V"), save("5", "V", "V"));
    expect(ids(r.items)).toEqual(["3", "4", "5"]);
  });
  it("gone back to the first client: that save stays and changes nothing", () => {
    const r = run(save("1", "A", "V"), save("2", "V", "A"), save("3", "A", "A"));
    expect([ids(r.items), r.back]).toEqual([["2", "3"], "2"]);
    expect(changesClient(r.items[0]!.op)).toBe(false);
  });
  it("only the address changed: an edit after it goes on from it; the first address again — a return", () => {
    const addr = (id: string, from: string, to: string) => { const o = save(id, "A", "A"); Object.assign(o.op, { propertyId: to, clientFrom: { customerId: "A", propertyId: from } }); return o; };
    expect(ids(run(addr("1", "p1", "p2"), addr("2", "p2", "p2")).gone)).toEqual(["1", "2"]);
    expect(run(addr("1", "p1", "p2"), addr("2", "p2", "p1")).back).toBe("2");
  });
  it("«Отменить изменение…» of the save that chose the client takes the edits counted for him, not the return", () => {
    const q = [save("1", "A", "V"), save("2", "V", "V"), save("3", "V", "A")];
    expect(ids(dependentsOf(q, me, "1"))).toEqual(["2"]);
    expect(ids(dependentsOf([save("1", "A", "A"), save("2", "A", "A")], me, "1"))).toEqual([]);
  });
  it("a card merged since is the same client; an older build's save goes by its own client; another person's stays", () => {
    const old = save("3", null, "V");
    const theirs = save("4", "V", "V", "e", { userId: "x", companyId: "co" });
    expect(ids(run(save("1", "A", "M"), save("2", "V", "V"), old, theirs).items)).toEqual(["4"]);
  });
  it("the phone: the first client, and a version no save passes with — also after another op of the estimate", () => {
    const d = { ...db, estimates: [{ id: "e", ...at("V"), serverVersion: { versionId: "v1", rowVersion: 3 } }] } as unknown as DB;
    const back = withFirstClient(d, save("1", "A", "V").op as Extract<Op, { k: "estimate.save" }>);
    expect(back.estimates[0]).toMatchObject({ ...at("A"), serverVersion: { versionId: "v1", rowVersion: -1 } });
    expect(withEstimateBase(back, "e", { versionId: "v1", rowVersion: 4 })).toBe(back);
  });
  it("the first of two changes is on the server: he is the one it knows; discarded in the middle — the earlier change still waits", () => {
    const d = (e: object) => ({ ...db, estimates: [{ id: "e", ...e }] }) as unknown as DB;
    const op = (id: string, a: string, b: string) => save(id, a, b).op as Extract<Op, { k: "estimate.save" }>;
    expect(withSentClient(d({ ...at("G"), clientUnsent: at("A") }), op("1", "A", "V")).estimates[0]!.clientUnsent).toEqual(at("V"));
    expect(withSentClient(d({ ...at("V"), clientUnsent: at("A") }), op("1", "A", "V")).estimates[0]!.clientUnsent).toBeUndefined();
    expect(withFirstClient(d({ ...at("G"), clientUnsent: at("A") }), op("2", "V", "G")).estimates[0]).toMatchObject({ ...at("V"), clientUnsent: at("A") });
  });
  it("the card: one per refused save (#5618), the client's own words, «Сделать копию» goes to the client there now", () => {
    const card = rejectedOf(save("1", "A", "V"), "x", 0, me, "estimate_client_changed")!;
    expect(card).toMatchObject({ id: "est-u-e~1", href: "/estimate/e", labelKey: "est.rej.editsNotSaved", reason: "estimate_client_changed", estimateEdit: at("V") });
    expect(copyMoves(card)).toBe(true);
    expect(canChooseSignedMeanwhile(card, true)).toBe(true);
    expect([rejectedHint(card, "director"), rejectedHint(card, "director", false), rejectedHint(card, "tech", false)]).toEqual(["est.rej.clientChanged.why", "est.rej.notSaved.whyPlace", "est.rej.notSaved.whyOffice"]);
    // a send refused for the same reason keeps its own card (#5243)
    const sent = { ...save("2", "A", "A"), op: { k: "estimate.send", id: "e" } } as unknown as OwnedItem;
    expect(rejectedOf(sent, "x", 0, me, "estimate_client_changed")).toMatchObject({ labelKey: "est.rej.notSent" });
  });
});
