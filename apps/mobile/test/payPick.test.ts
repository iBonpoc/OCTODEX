/** unit:payPick — #4858 PR3б-2: «Способ ⌄» of a payment (PaySheet, the deposit, the visit) from the company's ways. */
import { describe, expect, it } from "vitest";
import { payPicks, payWayProblem, pickedMethod, paymentWayName, PICK_OTHER } from "../src/features/payments/payWays";
import type { PayWay } from "../src/data/types";
import { tFor } from "../src/i18n/translate";
import { ru } from "../src/i18n/ru";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";

const t = tFor("ru");
const z: PayWay = { id: "zelle-1", kind: "zelle", handle: "office@example.com", on: true };
const v: PayWay = { id: "venmo-1", kind: "venmo", handle: "@gorix-demo", on: true };
const c: PayWay = { id: "check-1", kind: "check", handle: "GoRix Demo", on: true };
const b: PayWay = { id: "other-1", kind: "other", label: "Binance", handle: "ID 4821", on: true };
const off: PayWay = { id: "paypal-1", kind: "paypal", handle: "pay@x.com", on: false };

describe("unit:payPick — #4858 PR3б-2 (этап 0 — 7890215112 п.3, 7)", () => {
  it("first card · cash · check, then the company's switched-on ways in its order, «Другое…» last", () => {
    const keys = payPicks({ ways: [v, off, c, z, b] }, t).map((p) => [p.key, p.method, p.name]);
    expect(keys).toEqual([
      ["card", "card", "Карта (свой терминал)"],
      ["cash", "cash", "Наличные"],
      ["check", "check", "Чек"],
      ["venmo", "venmo", "Venmo"],
      ["zelle", "zelle", "Zelle"],
      ["way:other-1", "other", "Binance"],
      [PICK_OTHER, "other", "Другое…"],
    ]);
  });
  it("the company's check is the «Чек» above, a switched-off way is not offered", () => {
    const ks = payPicks({ ways: [c, off] }, t).map((p) => p.key);
    expect(ks).not.toContain("way:check-1");
    expect(ks).not.toContain("paypal");
  });
  it("two ways of one kind: the second has its own key", () => {
    const z2: PayWay = { id: "zelle-2", kind: "zelle", handle: "b@x.com", on: true };
    expect(payPicks({ ways: [z, z2] }, t).map((p) => p.key)).toEqual(["card", "cash", "check", "zelle", "way:zelle-2", PICK_OTHER]);
  });
  it("never saved a list — Zelle stays (as before); a saved list, even empty, is as it is (crm-review: a removed way never comes back)", () => {
    expect(payPicks({}, t).map((p) => p.key)).toEqual(["card", "cash", "check", "zelle", PICK_OTHER]);
    expect(payPicks(undefined, t).map((p) => p.key)).toEqual(["card", "cash", "check", "zelle", PICK_OTHER]);
    expect(payPicks({ ways: [] }, t).map((p) => p.key)).toEqual(["card", "cash", "check", PICK_OTHER]);
    // the old field's Zelle is that way, not a second one
    expect(payPicks({ zelle: "a@b.com" }, t).filter((p) => p.method === "zelle")).toHaveLength(1);
  });
  it("#4573: nothing picked is nothing recorded — never quietly the card", () => {
    const ps = payPicks({ ways: [v] }, t);
    expect(pickedMethod(ps, "", "")).toEqual({ ready: false, missing: "way" });
    expect(payWayProblem(pickedMethod(ps, "", ""), t)).toEqual({ id: "pay-way", text: "Выберите способ оплаты" });
    expect(payWayProblem(pickedMethod(ps, PICK_OTHER, " "), t)).toMatchObject({ id: "pay-name" });
    expect(payWayProblem(pickedMethod(ps, "cash", ""), t)).toBeNull();
  });
  it("#4573: no word promises a charge the app does not make (RU / EN / ES)", () => {
    for (const [lang, d] of Object.entries({ ru, en, es }) as [string, Record<string, string>][]) {
      const bad = Object.entries(d).filter(([, w]) => /tap to pay|принять картой|карта к телефону|charge card|card to the phone|cobrar con tarjeta|tarjeta al teléfono/i.test(w)).map(([k]) => k);
      expect(bad, lang).toEqual([]);
    }
  });
  it("picked: the method and the name of an «Other» (the company's or typed); «Другое…» without a name is not ready", () => {
    const ps = payPicks({ ways: [v, b] }, t);
    expect(pickedMethod(ps, "venmo", "")).toEqual({ method: "venmo", ready: true });
    expect(pickedMethod(ps, "way:other-1", "")).toEqual({ method: "other", methodLabel: "Binance", ready: true });
    expect(pickedMethod(ps, PICK_OTHER, "  Crypto  ")).toEqual({ method: "other", methodLabel: "Crypto", ready: true });
    expect(pickedMethod(ps, PICK_OTHER, "   ")).toEqual({ ready: false, missing: "name" });
    // a key gone from the list (the way was switched off meanwhile) — not quietly the card: nothing until picked again
    expect(pickedMethod(ps, "way:gone", "")).toEqual({ ready: false, missing: "way" });
  });
  it("a payment's way in words: the name of an «Other», else the method's word", () => {
    expect(paymentWayName({ method: "other", methodLabel: "Binance" }, t)).toBe("Binance");
    expect(paymentWayName({ method: "other" }, t)).toBe("Другое");
    expect(paymentWayName({ method: "venmo" }, t)).toBe("Venmo");
    expect(paymentWayName({ method: "card" }, t)).toBe(t("pay.card"));
  });
});
