/** #5639: the feed of a card — an event of public.card_history in words, the notes of the phone laid over, the pages put together. */
import { describe, expect, it } from "vitest";
import { cardNotes, eventLine, joinPages, localLines, underLine, withNotes, type CardEvent, type FeedCtx } from "../src/features/card/historyLines";
import { clientHistory } from "../src/features/clients";
import { makeSeed } from "../src/data/seed";
import { moneyText, plural, translate, type Lang } from "../src/i18n/translate";
import type { Note } from "../src/data/types";

const db = makeSeed();
const AT = "2026-12-31T23:46:00.000Z";
const M = db.members[1]!;
const est = db.estimates.find((e) => e.customerId)!;
const ctx = (over: Partial<FeedCtx> = {}, lang: Lang = "ru"): FeedCtx => ({
  db, role: "director", mode: "demo", type: "customer", id: est.customerId!,
  t: (k, p) => translate(lang, k, p), tn: (b, n, p) => plural(lang, b, n, p), money: moneyText,
  day: (iso) => `день ${iso.slice(8, 10)}`, monthDay: (iso) => `день ${iso.slice(8, 10)}`, dayOf: (k) => `день ${k}`, time: (iso) => `${Number(iso.slice(11, 13)) % 12 || 12}:${iso.slice(14, 16)} ${Number(iso.slice(11, 13)) < 12 ? "AM" : "PM"}`, ...over,
});
const ev = (o: Partial<CardEvent>): CardEvent => ({ id: "x:1", at: AT, event: "sent", et: "estimate", eid: est.id, number: "EST-0006", actor_type: "user", actor_id: M.id, cents: null, data: {}, ...o });

describe("eventLine: what happened, who, when", () => {
  it("on a client the estimate is its number, on the estimate itself — the word; the sum is the event's", () => {
    const a = eventLine(ev({ cents: 77236 }), ctx());
    expect(a).toMatchObject({ title: "EST-0006 отправлена", who: M.name, cents: 77236, href: `/estimate/${est.id}`, icon: "send" });
    const own = eventLine(ev({}), ctx({ type: "estimate", id: est.id }));
    expect(own.title).toBe("Смета отправлена");
    expect(own.href).toBeUndefined();
  });
  it("the client opened it: said in the title, nobody under it", () => {
    expect(eventLine(ev({ event: "viewed", actor_type: "customer", actor_id: null }), ctx())).toMatchObject({ title: "Клиент открыл EST-0006", who: undefined, icon: "eye" });
    expect(eventLine(ev({ event: "viewed", actor_type: "customer" }), ctx({ type: "estimate", id: est.id })).title).toBe("Клиент открыл смету");
  });
  it("signed: by the name on the signature, else «Клиент»", () => {
    expect(eventLine(ev({ event: "approved", actor_type: "customer", data: { name: "Linda A." } }), ctx()).who).toBe("Linda A.");
    expect(eventLine(ev({ event: "approved", actor_type: "customer" }), ctx()).who).toBe("Клиент");
  });
  it("«was → is»: the name, the total in dollars, the lines; the insides are not said beside them", () => {
    const l = eventLine(ev({ event: "changed", data: { from: "2026-12-31T23:31:00.000Z", changes: { total_cents: { o: 69800, n: 77236 }, content: {}, title: { o: "Carpet", n: "Carpet, bulb" }, items: { o: 3, n: 4 } } } }), ctx());
    expect(l.title).toBe("EST-0006 изменена");
    expect(l.lines).toEqual(["Название: Carpet → Carpet, bulb", "Итого: $698.00 → $772.36", "Позиций: 3 → 4"]);
    expect(underLine(l, ctx())).toBe(`${M.name} · 11:31–11:46\u00a0PM`);
  });
  it("only the insides changed — «Содержание»", () => {
    expect(eventLine(ev({ event: "changed", data: { changes: { content: {} } } }), ctx()).lines).toEqual(["Содержание"]);
  });
  it("one field of a client is the title, its values stand without the field's name", () => {
    const c = { et: "customer", eid: est.customerId!, number: "CLT-0003", event: "changed" };
    expect(eventLine(ev({ ...c, data: { changes: { display_name: { o: "Linda Alvares", n: "Linda Alvarez" } } } }), ctx())).toMatchObject({ title: "Имя изменено", lines: ["Linda Alvares → Linda Alvarez"] });
    expect(eventLine(ev({ ...c, data: { changes: { phones: { o: ["+16265550142"], n: ["+16265550142", "+16265550143"] } } } }), ctx()).lines).toEqual(["(626)\u00a0555-0143"]);
    expect(eventLine(ev({ ...c, data: { changes: { emails: { o: ["a@b.co"], n: null } } } }), ctx()).lines).toEqual(["a@b.co → убрано"]);
    expect(eventLine(ev({ ...c, data: { changes: { status: { o: "active", n: "archived" } } } }), ctx())).toMatchObject({ title: "Клиент убран в архив", lines: [] });
    expect(eventLine(ev({ ...c, data: { changes: { display_name: { o: "A", n: "B" }, company_name: { o: null, n: "ACME" } } } }), ctx())).toMatchObject({ title: "Данные клиента изменены", lines: ["Имя: A → B", "Компания: ACME"] });
  });
  it("the gate code: that it changed, never the code", () => {
    const l = eventLine(ev({ et: "property", eid: "p", number: null, event: "changed", data: { changes: { access: {} } } }), ctx());
    expect(l).toMatchObject({ title: "Адрес изменён", lines: ["Доступ на объект"] });
  });
  it("a record the phone does not know is not called removed", () => {
    const l = eventLine(ev({ et: "job", eid: "j", number: "JOB-1", event: "changed", data: { changes: { property_id: { o: "gone", n: "gone2" } } } }), ctx());
    expect(l.lines).toEqual(["Адрес"]);
  });
  it("a visit: when and who goes; moved — to when; cancelled — why", () => {
    const v = { et: "visit", eid: "no-such", number: null };
    expect(eventLine(ev({ ...v, event: "created", data: { starts_at: "2027-01-01T16:00:00Z", people: [M.id] } }), ctx())).toMatchObject({ title: "Выезд назначен: день\u00a001, 4:00\u00a0PM", lines: [`Едут: ${M.name}`], href: undefined });
    expect(eventLine(ev({ ...v, event: "changed", data: { changes: { starts_at: { o: "2027-01-01T16:00:00Z", n: "2027-01-02T16:00:00Z" }, ends_at: { o: "a", n: "b" } } } }), ctx())).toMatchObject({ title: "Выезд перенесён на день\u00a002, 4:00\u00a0PM", lines: ["Начало: день\u00a001, 4:00\u00a0PM → день\u00a002, 4:00\u00a0PM"] });
    expect(eventLine(ev({ ...v, event: "cancelled", data: { reason: "client_cancelled", text: "Уехал" } }), ctx()).lines).toEqual(["Причина: Клиент отменил", "Уехал"]);
  });
  it("files: counted by kind, in the words of the number", () => {
    expect(eventLine(ev({ event: "files", data: { photos: 2, documents: 3 } }), ctx())).toMatchObject({ title: "EST-0006: добавлено 5 файлов", lines: ["2 фото, 3 документа"], icon: "image" });
    expect(eventLine(ev({ et: "customer", eid: est.customerId!, number: null, event: "files", actor_type: "customer", actor_id: null, data: { photos: 0, documents: 1 } }), ctx())).toMatchObject({ title: "Добавлен 1 документ", who: "Клиент", icon: "doc" });
  });
  it("a code is never shown: an unknown event, an unknown reason, a service word", () => {
    for (const lang of ["ru", "en", "es"] as const) {
      const l = eventLine(ev({ et: "widget", event: "teleported", data: { reason: "some_code", body: "reopened" } }), ctx({}, lang));
      expect([l.title, ...l.lines].join(" ")).not.toMatch(/teleported|some_code|reopened|h5639|widget/);
      expect(l.title.length).toBeGreaterThan(0);
    }
  });
  it("a technician is not led to an estimate he may not open", () => {
    expect(eventLine(ev({}), ctx({ role: "tech", db: { ...db, visits: [], jobs: [] } })).href).toBeUndefined();
  });
  it("every event the server writes has words in three languages", () => {
    const all: Record<string, string[]> = {
      estimate: ["created", "sent", "resent", "viewed", "changed", "approved", "countersigned", "declined", "expired", "cancelled_by_customer", "declined_by_company", "reopened", "link_revoked", "link_reissued", "signed_copy_link", "deleted", "restored", "sms", "email", "call"],
      invoice: ["created", "sent", "changed", "void"], change_order: ["created", "sent", "approved", "declined"],
      purchase_order: ["created", "sent", "partially_received", "received", "cancelled"], payment: ["paid", "voided", "returned", "failed", "refunded"],
      job: ["created", "completed", "closed", "cancelled", "on_hold", "reopened", "changed", "assigned", "call", "sms", "email", "task_done"],
      visit: ["created", "en_route", "on_site", "started", "completed", "cancelled", "no_show", "assigned", "unassigned", "changed"],
      lead: ["created", "stage", "changed", "edited", "moved", "intake", "assigned", "marketplace", "reply", "deleted", "restored", "call", "sms", "email"],
      customer: ["created", "changed", "merged", "do_not_service_set", "do_not_service_lifted", "deleted", "restored"], property: ["created", "changed"],
    };
    for (const lang of ["ru", "en", "es"] as const) for (const [et, list] of Object.entries(all)) for (const event of list) {
      const l = eventLine(ev({ et, eid: "q", event, number: "N-1", data: { to: et === "lead" ? "won" : M.id, name: "Bob" } }), ctx({}, lang));
      expect(l.title, `${lang} ${et}.${event}`).not.toBe(translate(lang, "h5639.other"));
      expect(l.title, `${lang} ${et}.${event}`).not.toMatch(/h5639|[{}]/);
    }
  });
});

describe("the notes of the phone over the server's lines", () => {
  const note = (id: string, o: Partial<Note> = {}): Note => ({ id, subjectType: "customer", subjectId: est.customerId!, body: id, visibility: "team", pinned: false, authorId: db.me, at: AT, ...o });
  const srv = (id: string, at = AT) => eventLine(ev({ id: `note:${id}`, event: "note", et: "customer", at, data: { body: "old words" } }), ctx());
  it("a note written here stands at once and waits; one the server has is not twice", () => {
    const r = withNotes([srv("a")], [note("a"), note("b")], new Set(), ctx(), { server: true });
    expect(r.items.map((l) => [l.noteId, l.waiting])).toEqual([["b", true], ["a", undefined]]);
    expect(underLine(r.items[0]!, ctx())).toContain("ждёт отправки");
  });
  it("deleted here — gone; pinned here — on top", () => {
    const r = withNotes([srv("a"), srv("b")], [note("b", { pinned: true })], new Set(["a"]), ctx(), { server: true });
    expect(r.items).toEqual([]);
    expect(r.pinned.map((l) => l.noteId)).toEqual(["b"]);
    expect(underLine(r.pinned[0]!, ctx())).toBe(`${db.members.find((m) => m.id === db.me)!.name} · день\u00a031, 11:46\u00a0PM`);
  });
  it("an older note is not pulled over what is not read yet", () => {
    const r = withNotes([srv("a")], [note("a"), note("old", { at: "2026-01-01T00:00:00.000Z" })], new Set(), ctx(), { server: true, floor: AT });
    expect(r.items.map((l) => l.noteId)).toEqual(["a"]);
  });
  it("another's private note is not shown", () => {
    expect(cardNotes({ ...db, notes: [note("p", { visibility: "private", authorId: "someone" }), note("m", { visibility: "private" })] }, "customer", est.customerId!).map((n) => n.id)).toEqual(["m"]);
  });
  it("without the server: the phone's own history in the same look, no note twice", () => {
    const own = localLines(clientHistory(db, est.customerId!, "director"), ctx());
    expect(own.length).toBeGreaterThan(0);
    expect(own.some((l) => l.icon === "note")).toBe(false);
  });
});

describe("joinPages", () => {
  const e = (id: string, at: string) => ev({ id, at });
  it("the first page again keeps what was read below it, without a repeat", () => {
    const had = { items: [e("b", "2026-02-02T00:00:00Z"), e("a", "2026-01-01T00:00:00Z")], pinned: [], more: false, total: 2 };
    const first = { items: [e("c", "2026-03-03T00:00:00Z"), e("b", "2026-02-02T00:00:00Z")], pinned: [], more: true, total: 3 };
    expect(joinPages(first, had)).toMatchObject({ more: false, total: 3, items: [{ id: "c" }, { id: "b" }, { id: "a" }] });
    expect(joinPages({ ...first, more: false }, had).items).toHaveLength(2);
  });
});
