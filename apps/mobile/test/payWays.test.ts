/** unit:payWays — #4858 PR3б-1: the company's ways to be paid in the settings (features/payments/payWays.ts). */
import { describe, expect, it } from "vitest";
import { firstFreeKind, hasPayWay, movePayWay, newPayWayId, payWayName, payWayReady, payWaysNow, removePayWay, savePayWay, togglePayWay, withPayWays, PAY_WAYS_MAX } from "../src/features/payments/payWays";
import { payWaysToDb, payWaysFrom } from "../src/cloud/companyMap";
import type { Company, PayWay } from "../src/data/types";
import { stepDone } from "../src/features/companySetup";
import { tFor } from "../src/i18n/translate";

const t = tFor("ru");
const z: PayWay = { id: "zelle-1", kind: "zelle", handle: "office@example.com", on: true };
const v: PayWay = { id: "venmo-1", kind: "venmo", handle: "@gorix-demo", on: true };
const c: PayWay = { id: "check-1", kind: "check", handle: "GoRix Demo", on: true };
const b: PayWay = { id: "other-1", kind: "other", label: "Binance", handle: "ID 4821", on: false };

describe("unit:payWays — #4858 PR3б-1", () => {
  it("С1. ДАНО компания без списка с Zelle и чеком в старых полях. ТОГДА это её способы, по порядку, включены", () => {
    expect(payWaysNow({ zelle: " office@example.com ", checkPayableTo: "GoRix Demo" })).toEqual([
      { id: "zelle-1", kind: "zelle", handle: "office@example.com", on: true },
      { id: "check-1", kind: "check", handle: "GoRix Demo", on: true },
    ]);
    expect(payWaysNow({})).toEqual([]);
    expect(payWaysNow({ zelle: "x", ways: [v] })).toEqual([v]); // a saved list wins
  });
  it("С2. ДАНО список. КОГДА сохранить. ТОГДА старые поля = первый включённый Zelle и чек; выключен — поле пустое", () => {
    const p = withPayWays({ invoiceDueDays: 15 }, [v, { ...z, on: false }, { ...z, id: "zelle-2", handle: "pay@ex.com" }, c]);
    expect(p).toMatchObject({ invoiceDueDays: 15, zelle: "pay@ex.com", checkPayableTo: "GoRix Demo" });
    expect(withPayWays({}, [v])).toMatchObject({ zelle: undefined, checkPayableTo: undefined });
  });
  it("С3. ДАНО зеркало. ТОГДА строка базы не тянет «старое поле» обратно в список (передача #4968: companyMap.withOldField)", () => {
    const ways = [v, { ...z, on: false }, c];
    const row = payWaysToDb(withPayWays({}, ways)) as { methods?: unknown };
    expect(payWaysFrom(row.methods).ways).toEqual(ways);
  });
  it("С4. «Выше» / «Ниже» — на одно место; у края — как было", () => {
    expect(movePayWay([z, v, c], "venmo-1", -1).map((w) => w.id)).toEqual(["venmo-1", "zelle-1", "check-1"]);
    expect(movePayWay([z, v, c], "venmo-1", 1).map((w) => w.id)).toEqual(["zelle-1", "check-1", "venmo-1"]);
    expect(movePayWay([z, v], "zelle-1", -1)).toEqual([z, v]);
    expect(movePayWay([z, v], "venmo-1", 1)).toEqual([z, v]);
  });
  it("С5. Добавить — в конец, с чистым текстом; заменить — на месте; не больше 12; id уникален", () => {
    expect(savePayWay([z], { id: "other-1", kind: "other", label: "  Binance ", handle: " ID 4821 ", on: true })).toEqual([z, { id: "other-1", kind: "other", label: "Binance", handle: "ID 4821", on: true }]);
    expect(savePayWay([z, v], { ...z, handle: "new@ex.com" })[0].handle).toBe("new@ex.com");
    expect(savePayWay([z], { ...v, label: "лишнее" })[1]).toEqual(v); // a name only for «Other»
    const full = Array.from({ length: PAY_WAYS_MAX }, (_, i) => ({ ...z, id: `zelle-${i + 1}` }));
    expect(savePayWay(full, v)).toHaveLength(PAY_WAYS_MAX);
    expect(newPayWayId([z, { ...z, id: "zelle-2" }], "zelle")).toBe("zelle-3");
  });
  it("С6. Выключить / удалить; готовность: у «Другого» — название, у остальных — реквизит", () => {
    expect(togglePayWay([z, v], "zelle-1")[0].on).toBe(false);
    expect(removePayWay([z, v], "zelle-1")).toEqual([v]);
    expect(payWayReady({ kind: "other", label: " " })).toBe(false);
    expect(payWayReady({ kind: "other", label: "Wise" })).toBe(true);
    expect(payWayReady({ kind: "venmo", handle: "" })).toBe(false);
    expect(payWayReady({ kind: "check", handle: "GoRix" })).toBe(true);
  });
  it("С7. Название: бренд как есть, «Чек» словом, «Другое» — своё имя", () => {
    expect([z, v, c, b].map((w) => payWayName(w, t))).toEqual(["Zelle", "Venmo", "Чек", "Binance"]);
  });
  it("С8. ДАНО в списке Zelle выключен, а старый телефон записал в старое поле другой Zelle. ТОГДА список получает новый включённый zelle-2, прежний не тронут", () => {
    const ways = [{ ...z, on: false }, v];
    const row = payWaysToDb({ ...withPayWays({}, ways), zelle: "old@phone.com" }) as { methods?: unknown };
    expect(payWaysFrom(row.methods).ways).toEqual([{ ...z, on: false }, v, { id: "zelle-2", kind: "zelle", handle: "old@phone.com", on: true }]);
  });
  it("С9. Готовность шага «Документы»: один Venmo в списке — готово; всё выключено — нет; без списка — по старым полям (code-review)", () => {
    const co = (payment: Company["payment"]) => ({ payment, estimate: { validDays: 7 } }) as unknown as Company;
    expect(hasPayWay(withPayWays({}, [v]))).toBe(true);
    expect(hasPayWay(withPayWays({}, [{ ...v, on: false }]))).toBe(false);
    expect(hasPayWay({ zelle: "office@example.com" })).toBe(true);
    expect(hasPayWay({})).toBe(false);
    expect(stepDone(co(withPayWays({}, [v])), "documents")).toBe(true);
    expect(stepDone(co(withPayWays({}, [{ ...z, on: false }])), "documents")).toBe(false);
  });
  it("С10. «＋ Добавить способ» — первый способ, которого ещё нет; все есть — «Другое»", () => {
    expect(firstFreeKind([])).toBe("zelle");
    expect(firstFreeKind([z, c])).toBe("venmo");
    expect(firstFreeKind([z, v, c, { ...v, id: "c", kind: "cash_app" }, { ...v, id: "p", kind: "paypal" }])).toBe("other");
  });
});
