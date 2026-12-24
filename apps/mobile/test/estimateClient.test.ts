/**
 * unit:estimateClient — #5245: whose estimate a save says it is, and what leaves the queue with a refused change of the client (data/estimateClient.ts);
 * the card's words and the place of its copy. Test data.
 */
import { describe, expect, it } from "vitest";
import type { Op } from "../src/cloud/ops";
import { changesClient, clientOfSave, refusedClientSave, withFirstClient } from "../src/data/estimateClient";
import { withEstimateBase } from "../src/data/estimateBase";
import type { OwnedItem } from "../src/data/outboxOwner";
import { copyMoves, rejectedOf } from "../src/data/outboxRejected";
import type { DB } from "../src/data/types";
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
  it("an editor opened with a client refused since: his lines are never «nobody touched the client»; once he is there — as usual", () => {
    const refused = { to: "V", from: at("A") };
    expect(clientOfSave(db, at("B"), { ...at("V"), from: at("V") }, false, refused)).toEqual({ ...at("V"), from: at("A") });
    expect(clientOfSave(db, at("V"), { ...at("V"), from: at("V") }, false, refused)).toEqual({ ...at("V"), from: at("V") });
    expect(clientOfSave(db, at("B"), { ...at("B"), from: at("B") }, false, refused)).toEqual({ ...at("B"), from: at("B") });
  });
});

describe("unit:estimateClient — a refused change of the client", () => {
  const run = (...items: OwnedItem[]) => refusedClientSave(items, me, items[0]!, db);
  it("the saves that go on from the chosen client leave with it, the card is the last of them", () => {
    const r = run(save("1", "A", "V"), save("2", "V", "V"), save("other", "A", "A", "e2"), save("3", "V", "G"), save("4", "G", "G"));
    expect(ids(r.gone)).toEqual(["1", "2", "3", "4"]);
    expect([r.card.id, ids(r.items), r.returned]).toEqual(["4", ["other"], false]);
  });
  it("a save made with the client the server has stays, and what follows it", () => {
    const r = run(save("1", "A", "V"), save("2", "V", "V"), save("3", "B", "B"), save("4", "B", "V"), save("5", "V", "V"));
    expect(ids(r.items)).toEqual(["3", "4", "5"]);
  });
  it("gone back to the first client: that save stays and changes nothing", () => {
    const r = run(save("1", "A", "V"), save("2", "V", "A"), save("3", "A", "A"));
    expect([ids(r.items), r.returned]).toEqual([["2", "3"], true]);
    expect(changesClient(r.items[0]!.op)).toBe(false);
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
  it("the card: one per estimate, the client's own words, «Сделать копию» goes to the client there now", () => {
    const card = rejectedOf(save("1", "A", "V"), "x", 0, me, "estimate_client_changed")!;
    expect(card).toMatchObject({ id: "est-u-e", href: "/estimate/e", labelKey: "est.rej.editsNotSaved", reason: "estimate_client_changed", estimateEdit: at("V") });
    expect(copyMoves(card)).toBe(true);
    expect(canChooseSignedMeanwhile(card, true)).toBe(true);
    expect([rejectedHint(card, "director"), rejectedHint(card, "director", false), rejectedHint(card, "tech", false)]).toEqual(["est.rej.clientChanged.why", "est.rej.notSaved.whyPlace", "est.rej.notSaved.whyOffice"]);
    // a send refused for the same reason keeps its own card (#5243)
    const sent = { ...save("2", "A", "A"), op: { k: "estimate.send", id: "e" } } as unknown as OwnedItem;
    expect(rejectedOf(sent, "x", 0, me, "estimate_client_changed")).toMatchObject({ labelKey: "est.rej.notSent" });
  });
});
