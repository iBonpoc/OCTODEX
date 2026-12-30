/**
 * unit:estimateConflict — #5505 п.1: a refused save of an estimate asks the person only when two versions made by hand really differ
 * (data/estimateConflict.ts), and the words of the choice say only what the server knows (features/estimateConflict.ts).
 */
import { describe, expect, it } from "vitest";
import { conflictOf, diffEstimates, sameEstimate, savedOnOf, sendHold, settleConflict, withoutSettled, withSavedOn, type TheirEstimate } from "../src/data/estimateConflict";
import { conflictLabel, conflictView, type Fmt } from "../src/features/estimateConflict";
import type { RejectedOp } from "../src/data/outboxRejected";
import type { DB, EstimateBase, EstimateDoc } from "../src/data/types";
import { tFor } from "../src/i18n/translate";

const V1: EstimateBase = { versionId: "v1", rowVersion: 3 };
const V2: EstimateBase = { versionId: "v1", rowVersion: 4 };
const line = (x: object = {}) => ({ id: "l1", name: "Gutter 5″", group: "material", quantity: "80", unit: "ft", unitPriceCents: 900, ...x });
const doc = (lines: object[] = [line()], x: object = {}): EstimateDoc =>
  ({ options: [{ id: "o1", name: "Option", lines }], settings: { discount: null, tax: { enabled: false, rateBps: 0, groups: {} }, deposit: { kind: "none" } }, savedAt: "2026-12-26T20:00:00.000Z", ...x }) as unknown as EstimateDoc;
const op = (d: EstimateDoc, x: object = {}) => ({ k: "estimate.save", id: "e1", versionId: "n", base: V1, title: "T", customerId: "c", propertyId: "p", doc: d, costs: {}, totalCents: 0, depositCents: 0, marginPct: null, ...x }) as unknown as Parameters<typeof settleConflict>[0];
const theirs = (d: EstimateDoc, x: object = {}): TheirEstimate => ({ status: "draft", title: "T", base: V2, doc: d, costs: {}, ...x });

describe("the refused save: silently, again, or a card", () => {
  const drawing = { module: "gutters", id: "m1" };
  it("С1 the app's own recount: nobody typed — the server's version stays, whatever differs", () => {
    expect(settleConflict(op(doc(), { auto: true }), theirs(doc([line({ quantity: "90" })])))).toBe("drop");
  });
  it("С1 a write of the drawing over another version: that version stays, but the drawing is said to be NOT in it — also over a sent one (red before: dropped in silence)", () => {
    const o = op(doc(), { drawing });
    expect(settleConflict(o, theirs(doc([line({ quantity: "90" })])))).toBe("behind");
    expect(settleConflict(o, theirs(doc([line({ quantity: "90" })]), { status: "sent" }))).toBe("behind");
    // it is in the estimate already; only the app's recount is there — the drawing goes over it
    expect(settleConflict(o, theirs(doc()))).toBe("drop");
    expect(settleConflict(o, theirs(withSavedOn(doc([line({ quantity: "90" })]), "web", V1, true)))).toBe("retry");
  });
  it("the drawing over an estimate the client signed meanwhile: a card (its copy), never «behind» in silence (red before)", () => {
    for (const status of ["approved", "awaiting_countersign"]) expect(settleConflict(op(doc(), { drawing }), theirs(doc([line({ quantity: "90" })]), { status }))).toBe("card");
  });
  it("the drawing, and the server's version is not read: asked again while the estimate never went to the client; else the card (red before: «behind» in silence)", () => {
    const o = op(doc(), { drawing });
    expect(settleConflict(o, null, { status: "draft" })).toBe("wait");
    for (const here of [{ status: "approved" }, { status: "awaiting_countersign" }, { status: "sent" }, { status: "draft", sentAt: "x" }, { status: "draft", lastSentAt: "x" }] as const) expect(settleConflict(o, null, here)).toBe("card");
    expect([settleConflict(o, null), settleConflict(op(doc()), null, { status: "draft" })]).toEqual(["card", "card"]);
  });
  it("never «the same»: a page's text, a line with no price, its price list item, two lines of one name the other way round (red before)", () => {
    const card = (a: EstimateDoc, b: EstimateDoc) => expect([settleConflict(op(a), theirs(b)), settleConflict(op(b), theirs(a))]).toEqual(["card", "card"]);
    card(doc(undefined, { pages: [{ id: "p", title: "Scope", body: "one" }] }), doc(undefined, { pages: [{ id: "p", title: "Scope", body: "two" }] }));
    card(doc([line({ unitPriceCents: 0, source: { module: "m", noPrice: true } })]), doc([line({ unitPriceCents: 0 })]));
    card(doc([line({ catalogItemId: "c1" })]), doc([line({ catalogItemId: "c2" })]));
    card(doc([line(), line({ id: "l2", quantity: "5" })]), doc([line({ id: "l2", quantity: "5" }), line()]));
  });
  it("С2 the same estimate on both sides: no card — another save time, other ids, the order of keys and a jsonb number are no difference", () => {
    const other = doc([{ unitPriceCents: 900, unit: "ft", quantity: 80, group: "material", name: "Gutter 5″", id: "x9", optional: false, source: { module: "gutters", key: "k", at: "later" } }], { savedAt: "2026-12-26T21:00:00.000Z" });
    expect(settleConflict(op(doc()), theirs(other))).toBe("drop");
  });
  it("С3 both changed by hand: a card; no answer from the server: a card too (nothing is lost in silence)", () => {
    expect(settleConflict(op(doc([line({ quantity: "84" })])), theirs(doc()))).toBe("card");
    expect(settleConflict(op(doc()), null)).toBe("card");
  });
  it("С4 the server has only the app's recount over the very version of this edit: the edit goes over it", () => {
    const auto = withSavedOn(doc([line({ quantity: "81" })]), "web", V1, true);
    expect(settleConflict(op(doc([line({ quantity: "84" })])), theirs(auto))).toBe("retry");
    // a person's edit under that recount, a sent estimate, or an older build's save since: a card
    expect(settleConflict(op(doc([line({ quantity: "84" })])), theirs(withSavedOn(auto, "web", V2, true)))).toBe("card");
    expect(settleConflict(op(doc([line({ quantity: "84" })])), theirs(auto, { status: "sent" }))).toBe("card");
    expect(settleConflict(op(doc([line({ quantity: "84" })])), theirs({ ...auto, savedAt: "2026-12-26T22:00:00.000Z" }))).toBe("card");
  });
  it("a cost typed by hand is a difference for who sees costs; an unknown one is not", () => {
    expect(settleConflict(op(doc(), { costs: { l1: 500 } }), theirs(doc(), { costs: { l1: 450 } }))).toBe("card");
    expect(settleConflict(op(doc(), { costs: { l1: 500 } }), theirs(doc(), { costs: undefined }))).toBe("drop");
  });
  it("the mark: where it was saved; an older build that carries it along does not lend it to its own save", () => {
    const d = withSavedOn(doc(), "web", V1);
    expect(savedOnOf(d)).toEqual({ at: d.savedAt, on: "web" });
    expect(savedOnOf({ ...d, savedAt: "2026-12-27T00:00:00.000Z" })).toBeUndefined();
    expect(withSavedOn(d, "app", V1).savedOn?.on).toBe("app");
  });
});

describe("what differs", () => {
  const diff = (a: EstimateDoc, b: EstimateDoc, ta = "T", tb = "T") => diffEstimates({ title: ta, doc: a }, { title: tb, doc: b });
  it("lines: changed, added on either side; two devices added the same thing — no difference", () => {
    const mine = doc([line({ quantity: "84" }), line({ id: "m", name: "Mine" }), line({ id: "a", name: "Both" })]);
    const their = doc([line(), line({ id: "b", name: "Both" }), line({ id: "t", name: "Theirs" })]);
    const d = diff(mine, their);
    expect(d.lines.map((l) => [l.name, l.mine?.qty, l.theirs?.qty])).toEqual([["Gutter 5″", "84", "80"], ["Mine", "80", undefined], ["Theirs", undefined, "80"]]);
    expect(d.other).toEqual([]);
  });
  it("the rest: title, discount, note, order — each said once; a tax that is off says nothing", () => {
    const s = doc().settings;
    expect(diff(doc(), doc(), "A", "B").other).toEqual(["title"]);
    expect(diff(doc(), doc(undefined, { settings: { ...s, discount: { kind: "pct", value: 5 } } })).other).toEqual(["settings"]);
    expect(diff(doc(), doc(undefined, { settings: { ...s, tax: { ...s.tax, rateBps: 1025 } } })).other).toEqual([]);
    expect(diff(doc(), doc(undefined, { note: "Hi" })).other).toEqual(["words"]);
    expect(diff(doc([line(), line({ id: "l2", name: "B" })]), doc([line({ id: "l2", name: "B" }), line()])).other).toEqual(["layout"]);
    expect(sameEstimate(diff(doc(), doc()))).toBe(true);
  });
});

const NOW = "2026-12-26T23:42:00.000Z";
const est = (d: EstimateDoc, x: object = {}) => ({ id: "e1", customerId: "c", propertyId: "p", title: "T", status: "draft", totalCents: 72000, doc: d, serverVersion: V2, ...x });
const db = (e: object) => ({ me: "u1", members: [{ id: "u1", name: "Sam Carter" }, { id: "u2", name: "Anna Lee" }], estimates: [e] }) as unknown as DB;
const card = (d: EstimateDoc, x: object = {}) => ({ id: "r1", kind: "estimate.save", what: "estimate", href: "/estimate/e1", at: NOW, error: "", reason: "estimate_changed_meanwhile", labelKey: "est.rej.changedMeanwhile", estimateEdit: { title: "T", customerId: "c", propertyId: "p", doc: d }, ...x }) as RejectedOp;
const f = (today = true): Fmt => ({ t: tFor("ru") as Fmt["t"], money: (c) => `$${(c / 100).toFixed(2)}`, time: () => "3:42 PM", day: () => "12/26/2026", today: () => today });
const view = (e: object, here: "web" | "app" = "app", today = true) => conflictView(db(e), card(doc([line({ quantity: "84" })])), here, true, f(today))!;

describe("the words", () => {
  it("С5 my own other device: who, where and when; both sums, the line, both buttons named by the place", () => {
    const v = view(est(doc(), { lastSave: { by: "u1", at: NOW, on: "web" } }));
    expect(v.title).toBe("Вы изменили смету в браузере в 3:42 PM");
    expect([v.theirs, v.mine]).toEqual([{ name: "В браузере", sum: "$720.00" }, { name: "На этом телефоне", sum: "$756.00" }]);
    expect(v.rows).toEqual([{ name: "Gutter 5″", text: "В браузере: 80 ft × $9.00\nНа этом телефоне: 84 ft × $9.00" }]);
    expect([v.keep, v.take, v.takes]).toEqual(["Оставить как в браузере", "Взять с этого телефона", true]);
  });
  it("only what is known: no device — without it; another person — his name, no gender; nobody — neutral; another day — its date", () => {
    expect(view(est(doc(), { lastSave: { by: "u1", at: NOW } })).title).toBe("Вы изменили смету в 3:42 PM");
    expect(view(est(doc(), { lastSave: { by: "u1", at: NOW } }), "app", false).title).toBe("Вы изменили смету 12/26/2026 в 3:42 PM");
    expect(view(est(doc(), { lastSave: { by: "u2", at: NOW, on: "web" } })).title).toBe("Смету изменили в 3:42 PM: Anna Lee");
    expect(view(est(doc(), { lastSave: { by: "gone", at: NOW } })).title).toBe("Смету изменили, пока ваши правки ждали отправки");
    expect(view(est(doc())).title).toBe("Смету изменили, пока ваши правки ждали отправки");
    // a browser against a browser: «как в браузере» would not tell them apart
    expect(view(est(doc(), { lastSave: { by: "u1", at: NOW, on: "web" } }), "web").keep).toBe("Оставить как сейчас");
  });
  it("С6 sent meanwhile: the edits never go into it — a copy", () => {
    const v = view(est(doc(), { status: "sent", sentAt: NOW, lastSave: { by: "u1", at: NOW, on: "web" } }));
    expect([v.title, v.takes, v.take]).toEqual(["Смету отправили клиенту в 3:42 PM", false, "Сделать копию с правками"]);
  });
  it("signed meanwhile: said so, a copy (red before: «отправили»)", () => {
    for (const status of ["approved", "awaiting_countersign"]) {
      const v = view(est(doc(), { status, approval: { at: NOW }, sentAt: NOW }));
      expect([v.title, v.takes, v.take]).toEqual(["Клиент подписал смету в 3:42 PM", false, "Сделать копию с правками"]);
    }
  });
  it("what holds the send: my refused edits, a version not read, my save on its way; nothing of another estimate", () => {
    const save = (id: string) => ({ op: op(doc(), { id }) });
    expect(sendHold(db(est(doc())), [], [], "e1")).toBeNull();
    expect(sendHold(db(est(doc())), [card(doc(), { href: "/estimate/other" })], [save("other"), { op: { k: "estimate.send", id: "e1" } as never }], "e1")).toBeNull();
    expect(sendHold(db(est(doc())), [], [save("e1")], "e1")).toBe("queue");
    expect(sendHold(db(est(doc(), { unread: true })), [], [save("e1")], "e1")).toBe("unread");
    expect(sendHold(db(est(doc(), { unread: true })), [card(doc())], [], "e1")).toBe("card");
  });
  it("the card's line says who; without prices — no sums", () => {
    const e = est(doc(), { lastSave: { by: "u2", at: NOW } });
    expect(conflictLabel(db(e), card(doc()))).toEqual({ key: "c5526.card.name", params: { who: "Anna Lee" } });
    expect(conflictLabel(db(e), card(doc(), { reason: "estimate_signed_meanwhile" }))).toBeNull();
    expect(JSON.stringify(view(est(doc(), { pricesHidden: true })))).not.toMatch(/\$/);
  });
  it("the server's version is not read yet: the phone still has the one of the edits — nobody named, nothing compared, the card stays", () => {
    const e = est(doc(), { serverVersion: V1, lastSave: { by: "u2", at: NOW } });
    const r = card(doc(), { estimateEdit: { title: "T", customerId: "c", propertyId: "p", doc: doc(), base: V1 } });
    expect(conflictLabel(db(e), r)).toEqual({ key: "c5526.card.none" });
    expect(conflictOf(db(e), r, true)).toBeNull();
    expect(withoutSettled([r], db(e), true)).toHaveLength(1);
    expect(conflictOf(db(est(doc())), r, true)).not.toBeNull();
    // the phone read a later version before its save was refused: on the screen are still the edits themselves (red before: «the same»)
    expect(conflictOf(db(est(doc(), { unread: true })), r, true)).toBeNull();
  });
  it("С7 after a read: a card whose edits are in the estimate already goes; another one, a deleted estimate — stays", () => {
    const list = [card(doc()), card(doc([line({ quantity: "84" })]), { id: "r2" }), card(doc(), { id: "r3", href: "/estimate/gone" })];
    expect(withoutSettled(list, db(est(doc())), true).map((r) => r.id)).toEqual(["r2", "r3"]);
    const none = [list[1]!];
    expect(withoutSettled(none, db(est(doc())), true)).toBe(none);
    expect(conflictOf(db(est(doc())), list[2]!, true)).toBeNull();
  });
});
