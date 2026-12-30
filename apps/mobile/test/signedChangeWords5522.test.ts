/** #5522: what is said before the client is asked (С5, С15, С18), «Уже заказано» of the job's real materials, and the question on leaving */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import type { SignedChangeDoc } from "../src/features/changeOrder/signedChange";
import { boughtText, leaveAsk, signedNotes } from "../src/features/changeOrder/signedChangeWords";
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
  it("«downspout 10 ft, elbow 3»", () => expect(boughtText([{ itemId: "a", name: "downspout", unit: "ft", qty: "10" }, { itemId: "b", name: "elbow", unit: "ea", qty: "3" }])).toBe("downspout 10\u00a0ft, elbow 3"));
  it("leaving: «Убрать правку» | «Оставить черновик» in one row, the way back is not a third button", () => {
    const a = leaveAsk(t, "Убрать D3"), l = confirmLayout(a.actions, !!a.close);
    expect([a.title, a.close, l.how, l.order.map((x) => x.label)]).toEqual(["Клиент ещё не согласился", "Продолжить правку", "row", ["Убрать правку", "Оставить черновик"]]);
  });
});
