/** #5522: what is said before the client is asked (С5, С15, С18), «Уже заказано» of the job's real materials, and the question on leaving */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import type { SignedChangeDoc } from "../src/features/changeOrder/signedChange";
import { answerText, boughtText, leaveAsk, madeLineText, ownDocText, signedHelp, signedNotes, wayText } from "../src/features/changeOrder/signedChangeWords";
import { tFor } from "../src/i18n/translate";
import { confirmLayout } from "../src/ui/confirmLayout";

const t = tFor("ru");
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
    expect(madeLineText(t, l({ name: "Estimate discount 12.5%", made: { role: "discount" } }))).toBe("Скидка по смете 12.5 %");
    expect(madeLineText(t, l({ name: "Kept for materials", made: { role: "keep" } }))).toBe("Оставлено за материалы");
    expect(madeLineText(t, l({ name: "x", unitPriceCents: -100, taxable: false, made: { role: "keep" } }))).toBe("Оставленное за материалы, возврат · без налога");
    expect(madeLineText(t, l({ name: "Downspout", quantity: "10", unit: "ft", made: { role: "part" } }))).toBe("Downspout × 10\u00a0ft");
  });
  it("leaving: «Убрать правку» | «Оставить черновик» in one row, the way back is not a third button", () => {
    const a = leaveAsk(t, "Убрать D3"), l = confirmLayout(a.actions, !!a.close);
    expect([a.title, a.close, l.how, l.order.map((x) => x.label)]).toEqual(["Клиент ещё не согласился", "Продолжить правку", "row", ["Убрать правку", "Оставить черновик"]]);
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
    expect([-1, 1, 0].map((c) => ownDocText(t, c).split("меняется. ")[1])).toEqual(["Это отдельный документ с минусом.", "Это отдельный документ с доплатой.", "Это отдельный документ, сумма та же."]);
    expect(wayText(t, "manual")).toContain("изменятся сразу");
    expect(wayText(t, "on_site")).toContain("изменятся сразу");
    expect(wayText(t, "link")).toContain("До его ответа всё как было");
  });
  it("the card: waiting — what a «no» leaves; declined — all as it was; an ordinary change order and an agreed one — nothing", () => {
    const co = (status: "draft" | "sent" | "approved" | "declined", part = true) => ({ status, lines: [{ id: "a", name: "x", quantity: "1", unitPriceCents: 1, ...(part ? { made: { role: "part" as const, module: "gutters", of: "m", key: "k" } } : {}) }] });
    expect(answerText(t, co("sent"))).toContain("Если клиент откажется");
    expect(answerText(t, co("declined"))).toBe("Чертёж и сумма остались прежними.");
    expect([co("draft"), co("approved"), co("sent", false), co("declined", false)].map((x) => answerText(t, x))).toEqual([null, null, null, null]);
  });
  it("leaving says who sees the draft and that nothing has changed yet", () => expect(leaveAsk(t, "Убрать D3").text).toBe("Убрать D3: черновик видите только вы. Чертёж и сумма пока прежние."));
});
