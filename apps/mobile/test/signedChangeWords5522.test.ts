/** #5522: what is said before the client is asked (С5, С15, С18), «Уже заказано» of the job's real materials, and the question on leaving */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import type { SignedChangeDoc } from "../src/features/changeOrder/signedChange";
import { answerText, boughtText, byCents, doneText, leaveAsk, linkMessage, madeLineText, ownDocText, qtyPrice, signedHelp, signedNotes, wayStep, wayText } from "../src/features/changeOrder/signedChangeWords";
import { parseIdle } from "../src/features/changeOrder/linkIdle";
import { tFor } from "../src/i18n/translate";
import { confirmLayout } from "../src/ui/confirmLayout";

const t = tFor("ru");
const usd = (c: number) => `${c < 0 ? "-" : ""}$${(Math.abs(c) / 100).toFixed(2)}`;
const doc = (o: Partial<SignedChangeDoc> = {}) => ({ lines: [{ id: "p1", name: "Elbow" }, { id: "p2", name: "Outlet" }, { id: "p3", name: "Elbow" }] as SignedChangeDoc["lines"], checks: [], left: [], ...o });

describe("unit:signedChangeWords5522", () => {
  it("nothing to look at — nothing said", () => expect(signedNotes(t, doc(), false)).toEqual([]));
  it("one line for each reason with its parts once; the price to put is first and leads to the catalog; what is only told is last", () => {
    const n = signedNotes(t, doc({
      checks: [{ lineId: "p1", why: "recounted" }, { lineId: "p3", why: "recounted" }, { lineId: "p2", why: "no_price" }, { lineId: "p1", why: "today" }],
      left: [{ name: "Strap", key: "k", why: "no_line" }, { name: "Drain", key: "d", why: "unit" }],
    }), true);
    expect(n.map((x) => [x.id, x.tone])).toEqual([["no_price", "warn"], ["recounted", "warn"], ["drifted", "warn"], ["unit", "warn"], ["today", "info"], ["no_line", "info"]]);
    expect(n[0]).toMatchObject({ prices: true, text: "Нет цены: Outlet. Впишите её в каталоге." });
    expect(n[1]!.text).toBe("Настройки менялись после подписи. Проверьте количество: Elbow.");
    expect(n.at(-1)!.text).toBe("В смете нет такой позиции, в сумму не входит: Strap.");
  });
  it("every reason has its words in the three languages", () => {
    const all = doc({ checks: (["recounted", "by_hand", "today", "no_price", "how_it_went"] as const).map((why) => ({ lineId: "p1", why })), left: (["no_line", "not_taken", "unit"] as const).map((why) => ({ name: "X", key: "k", why })) });
    for (const l of ["ru", "en", "es"] as const) for (const n of signedNotes(tFor(l), all, true)) { expect(n.text).not.toContain("chg.sig"); expect(n.text).not.toContain("{"); }
  });
  it("«Downspout 10 ft, Elbow A 3»; two that begin alike are told by their whole name", () => {
    const a = { itemId: "a", name: "Downspout\u00a0· 2×3 · White", unit: "ft", qty: "10" }, b = { itemId: "b", name: "Elbow A · 2×3", unit: "ea", qty: "3" };
    expect(boughtText([a, b])).toBe("Downspout 10\u00a0ft, Elbow A 3");
    expect(boughtText([a, { ...a, itemId: "c", name: "Downspout · 3×4 · White", qty: "5" }])).toBe("Downspout\u00a0· 2×3 · White 10\u00a0ft, Downspout · 3×4 · White 5\u00a0ft");
  });
  it("the document's own lines are read in the person's language, not in the client's; not taxed ones told apart", () => {
    const l = (o: object) => ({ id: "x", name: "", quantity: "1", unitPriceCents: 1480, taxable: true, ...o }) as SignedChangeDoc["lines"][number];
    expect(madeLineText(t, l({ name: "Estimate discount 12.5%", made: { role: "discount" } }), usd)).toBe("Скидка по смете 12.5 %");
    expect(madeLineText(t, l({ name: "Kept for materials", made: { role: "keep" } }), usd)).toBe("Оставлено за материалы");
    expect(madeLineText(t, l({ name: "x", unitPriceCents: -100, taxable: false, made: { role: "keep" } }), usd)).toBe("Оставленное за материалы, возврат · без налога");
    expect(madeLineText(t, l({ name: "Downspout", quantity: "10", unit: "ft", made: { role: "part" } }), usd)).toBe("Downspout — 10\u00a0ft × $14.80");
    expect(madeLineText(t, l({ name: "Downspout", quantity: "10", unit: "ft", unitPriceCents: -700, made: { role: "part" } }), usd)).toBe("Downspout — 10\u00a0ft × −$7.00");
    expect(madeLineText(t, l({ name: "Elbow A", quantity: "3", unit: "ea", unitPriceCents: -700, made: { role: "part" } }), usd)).toBe("Elbow A — 3\u00a0шт.");
    expect(qtyPrice(t, l({ quantity: "2", unit: undefined, unitPriceCents: 4500 }), usd)).toBe("2 × $45.00");
  });
  it("leaving: «Отменить правку» | «Оставить черновик» in one row, the way back is not a third button", () => {
    const a = leaveAsk(t, "Убрать D3"), l = confirmLayout(a.actions, !!a.close);
    expect([a.title, a.close, l.how, l.order.map((x) => x.label)]).toEqual(["Клиент ещё не согласился", "Продолжить правку", "row", ["Отменить правку", "Оставить черновик"]]);
  });
  it("«?»: where I am with this very change as the example, what for, what to do, what a «no» leaves", () => {
    const money = (c: number) => `$${c / 100}`, parts = (cents: number, l: "ru" | "en" | "es" = "ru") => signedHelp(tFor(l), "Убрать D3", cents, money).split("\n\n");
    expect(parts(-14700)).toHaveLength(4);
    expect(parts(-14700)[0]).toContain("«Убрать D3»: клиент платит на $147 меньше");
    expect(parts(14700)[0]).toContain("на $147 больше");
    expect(parts(0)[0]).not.toContain("$");
    for (const l of ["en", "es"] as const) expect(parts(-14700, l)[0]).toContain("$147");
  });
  it("under the total: the signed estimate stays; under each way: what changes and when", () => {
    for (const c of [-1, 1, 0]) expect(ownDocText(t, c)).toBe("Отдельный документ, подписанная смета не меняется.");
    expect((["manual", "on_site", "link"] as const).map((w) => wayText(t, w))).toEqual(["Сказал «да». Меняем сразу", "Подпишет здесь. Меняем сразу", "Подпишет сам. Меняем после ответа"]);
    // one line of a row at 390: not cut with «…»
    for (const l of ["ru", "en", "es"] as const) for (const w of ["manual", "on_site", "link"] as const) expect(wayText(tFor(l), w).length, `${l} ${w}`).toBeLessThanOrEqual(38);
  });
  it("the card: waiting — what a «no» leaves; declined — all as it was; an ordinary change order and an agreed one — nothing", () => {
    const co = (status: "draft" | "sent" | "approved" | "declined", part = true) => ({ status, lines: [{ id: "a", name: "x", quantity: "1", unitPriceCents: 1, ...(part ? { made: { role: "part" as const, module: "gutters", of: "m", key: "k" } } : {}) }] });
    expect(answerText(t, co("sent"))).toContain("Если клиент откажется");
    expect(answerText(t, co("declined"))).toBe("Чертёж и сумма остались прежними.");
    expect([co("draft"), co("approved"), co("sent", false), co("declined", false)].map((x) => answerText(t, x))).toEqual([null, null, null, null]);
  });
  it("leaving says who sees the draft and that nothing has changed yet", () => expect(leaveAsk(t, "Убрать D3").text).toBe("Убрать D3: черновик только на этом телефоне. Смета и сумма прежние."));
  it("the step says what it does by the way chosen; none — only what the sheet is", () => {
    expect([null, "manual", "on_site", "link"].map((w) => wayStep(t, w as never))).toEqual(["Изменить заказ", "Клиент согласился", "Взять подпись", "Создать ссылку"]);
    expect(doneText(t, "Убрать D3", "−$146.85")).toBe("Согласие записано: убрать D3, −$146.85");
  });
  it("the lines that change no sum stand apart", () => {
    const ls = [{ id: "a", quantity: "3", unitPriceCents: -700 }, { id: "b", quantity: "2", unitPriceCents: 0 }];
    expect([byCents(ls).paid, byCents(ls).zero].map((x) => x.map((l) => l.id))).toEqual([["a"], ["b"]]);
  });
  it("the message with the link: in the client's language, what is changed, no sum; no reason or number — no holes", () => {
    const m = linkMessage("en", { number: "CO-0001", reason: "Remove D3" }, "Ivan LLC", "https://x/p/1");
    expect(m).toEqual({ text: "Ivan LLC: change order CO-0001. Remove D3. Please review and answer: https://x/p/1", subject: "Change order CO-0001 — Ivan LLC" });
    expect(linkMessage("en", {}, "Ivan LLC", "https://x/p/1").text).toBe("Ivan LLC: change order. Please review and answer: https://x/p/1");
    for (const l of ["ru", "es"] as const) expect(linkMessage(l, { number: "CO-0001", reason: "X" }, "I", "u").text).not.toMatch(/\$|chg\.|\{/);
  });
  it("«ссылка готова, не отправлена»: only ids are kept; a broken record is an empty one", () => {
    expect([parseIdle('["a",1,"b"]'), parseIdle("{"), parseIdle(null)]).toEqual([["a", "b"], [], []]);
  });
});
