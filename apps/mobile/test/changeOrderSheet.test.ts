/** unit:changeOrderSheet — the rules of the «Доп. работы» sheet (#3131 В3а, spec 82 §7): who writes, the lines, the step. */
import { describe, expect, it } from "vitest";
import type { CustomLine } from "@octo/estimating-engine";
import { addLabel, canWriteChangeOrder, cardSteps, changeOrderWriter, sheetShowsMoney, changeOrdersOf, hasApprovedChangeOrder, sheetReady, sheetWays, toChangeOrderLine, removeLimitCents, overRemoveLimit } from "../src/features/changeOrder/changeOrderSheetRule";
import type { DB } from "../src/data/types";

const NOW = Date.parse("2026-12-02T20:00:00Z");
const d = (over: { status?: string; jobClosed?: boolean; cancelledAt?: string; tech?: string | null; closed?: boolean; start?: string; est?: { createdBy?: string; leadId?: string }; leadTo?: string } = {}) =>
  ({
    me: "m1",
    jobs: [{ id: "j", status: over.status ?? "scheduled", estimateId: over.est ? "e" : undefined, ...(over.cancelledAt ? { cancelledAt: over.cancelledAt } : {}), ...(over.jobClosed ? { closed: true } : {}) }],
    visits: [
      {
        id: "v",
        jobId: "j",
        start: over.start ?? "2026-12-02T17:00:00Z",
        ...(over.closed ? { closed: true, step: "cancelled" } : {}),
        techId: over.tech === undefined ? "m1" : over.tech,
        assigneeIds: over.tech === undefined ? ["m1"] : over.tech ? [over.tech] : [],
      },
    ],
    estimates: over.est ? [{ id: "e", ...over.est }] : [],
    leads: over.leadTo ? [{ id: "l1", assigneeId: over.leadTo }] : [],
  }) as unknown as Pick<DB, "jobs" | "visits" | "me" | "estimates" | "leads">;
const line = (over: Partial<CustomLine> = {}): CustomLine => ({ id: "l", name: "Outlet install", group: "labor", quantity: "5", unit: "ea", unitPriceCents: 9000, ...over });
const money = (c: number) => `$${(c / 100).toFixed(2)}`;

describe("unit:changeOrderSheet", () => {
  it("ДАНО открытая работа. ТОГДА директор и офис пишут доп. работы всегда (как сервер)", () => {
    expect(canWriteChangeOrder(d(), "director", "j", NOW)).toBe(true);
    expect(canWriteChangeOrder(d(), "dispatcher", "j", NOW)).toBe(true);
  });
  it("мастер — только на своём засчитанном выезде этой работы: не чужом, не отменённом, не старше 14 дней (app.tech_visit_counts)", () => {
    expect(canWriteChangeOrder(d(), "tech", "j", NOW)).toBe(true);
    expect(canWriteChangeOrder(d({ tech: "m2" }), "tech", "j", NOW)).toBe(false);
    expect(canWriteChangeOrder(d({ tech: null }), "tech", "j", NOW)).toBe(false);
    expect(canWriteChangeOrder(d({ closed: true }), "tech", "j", NOW)).toBe(false);
    expect(canWriteChangeOrder(d({ start: "2026-11-01T17:00:00Z" }), "tech", "j", NOW)).toBe(false);
  });
  it("продажи — только работа своей сделки: смета его или её лид на нём (app.sales_deal_estimate); работа без сметы — нет", () => {
    expect(canWriteChangeOrder(d({ est: { createdBy: "m1" } }), "sales", "j", NOW)).toBe(true);
    expect(canWriteChangeOrder(d({ est: { createdBy: "m2", leadId: "l1" }, leadTo: "m1" }), "sales", "j", NOW)).toBe(true);
    expect(canWriteChangeOrder(d({ est: { createdBy: "m2", leadId: "l1" }, leadTo: "m2" }), "sales", "j", NOW)).toBe(false);
    expect(canWriteChangeOrder(d(), "sales", "j", NOW)).toBe(false);
  });
  it("право без проверки «работа закрыта» (changeOrderWriter): закрытая работа — право есть, писать нельзя; без права — нет обоих (ревью #3771)", () => {
    expect(canWriteChangeOrder(d({ status: "done", jobClosed: true }), "director", "j", NOW)).toBe(false);
    expect(changeOrderWriter(d({ status: "done" }), "director", "j", NOW)).toBe(true);
    expect(changeOrderWriter(d({ status: "done", est: { createdBy: "m1" } }), "sales", "j", NOW)).toBe(true);
    expect(changeOrderWriter(d({ status: "done" }), "sales", "j", NOW)).toBe(false);
    expect(changeOrderWriter(d({ tech: "m2" }), "tech", "j", NOW)).toBe(false);
    expect(changeOrderWriter(d(), "director", "missing", NOW)).toBe(false);
  });
  it("#3854. «Убрать из работ»: цена строки уходит с минусом, количество остаётся больше нуля (как требует сервер)", () => {
    const l = { id: "x", name: " Снять водосток ", quantity: "2", unitPriceCents: 5000, unit: "ea", group: "service" } as unknown as CustomLine;
    expect(toChangeOrderLine(l, true, true)).toMatchObject({ quantity: "2", unitPriceCents: -5000 });
    expect(toChangeOrderLine({ ...l, unitPriceCents: -5000 } as CustomLine, true, true).unitPriceCents).toBe(-5000);
    expect(toChangeOrderLine(l, true).unitPriceCents).toBe(5000);
  });
  it("#3854. предел минуса = сумма работы − выставленное (пол движка: счета, кроме итогового, + оплата итогового); ниже нуля — 0", () => {
    const inv = (kind: string, totalCents: number, paidCents: number) => ({ id: kind, jobId: "j", customerId: "c", dueDate: "2026-12-01", kind, totalCents, paidCents });
    const db = (invoices: unknown[]) => ({ jobs: [{ id: "j", amountCents: 120000 }], invoices }) as unknown as Pick<DB, "jobs" | "invoices">;
    expect(removeLimitCents(db([]), "j")).toBe(120000);
    expect(removeLimitCents(db([inv("deposit", 30000, 30000)]), "j")).toBe(90000);
    // the final not paid shrinks: only what is paid on it holds the floor
    expect(removeLimitCents(db([inv("deposit", 30000, 30000), inv("final", 90000, 10000)]), "j")).toBe(80000);
    expect(removeLimitCents(db([inv("deposit", 30000, 30000), inv("final", 90000, 90000)]), "j")).toBe(0);
    // a standalone invoice is no part of the job's sum
    expect(removeLimitCents(db([inv("standalone", 500000, 0)]), "j")).toBe(120000);
    expect(removeLimitCents(db([]), "nope")).toBe(0);
    expect(overRemoveLimit(-80000, 80000)).toBe(false);
    expect(overRemoveLimit(-80001, 80000)).toBe(true);
    expect(overRemoveLimit(45000, 0)).toBe(false);
  });
  it("#3853. способы в окне: офису и продажам — «Клиент согласился», «Подпись клиента», «Отправить ссылку клиенту»; мастеру — без ссылки (на странице суммы)", () => {
    expect(sheetWays(sheetShowsMoney("director"))).toEqual(["manual", "on_site", "link"]);
    expect(sheetWays(sheetShowsMoney("sales"))).toEqual(["manual", "on_site", "link"]);
    expect(sheetWays(sheetShowsMoney("tech"))).toEqual(["manual", "on_site"]);
  });
  it("суммы в шторке видят офис и продажи (они продают), мастер — нет", () => {
    expect(sheetShowsMoney("director")).toBe(true);
    expect(sheetShowsMoney("dispatcher")).toBe(true);
    expect(sheetShowsMoney("sales")).toBe(true);
    expect(sheetShowsMoney("tech")).toBe(false);
  });
  it("С18 (#3868, решение #3860): ДАНО работа «Завершена» (completed). ТОГДА доп. работы можно — как сервер", () => {
    expect(canWriteChangeOrder(d({ status: "done" }), "director", "j", NOW)).toBe(true);
    expect(canWriteChangeOrder(d({ status: "done" }), "dispatcher", "j", NOW)).toBe(true);
    // the tech on his visit of it too: app.tech_visit_counts drops only a cancelled or closed job
    expect(canWriteChangeOrder(d({ status: "done" }), "tech", "j", NOW)).toBe(true);
    expect(canWriteChangeOrder(d({ status: "done", tech: "m2" }), "tech", "j", NOW)).toBe(false);
  });
  it("ДАНО работа закрыта на сервере, отменена или её нет. ТОГДА доп. работы не пишет никто (сервер откажет job_closed)", () => {
    expect(canWriteChangeOrder(d({ status: "done", jobClosed: true }), "director", "j", NOW)).toBe(false);
    expect(canWriteChangeOrder(d({ cancelledAt: "2026-12-01T00:00:00Z" }), "director", "j", NOW)).toBe(false);
    expect(canWriteChangeOrder(d(), "director", "none", NOW)).toBe(false);
  });
  it("строка сметы → строка доп. работ: имя и кол-во без пробелов, цена, облагаемая; себестоимость — только кто её видит", () => {
    const l = line({ name: " Outlet install ", quantity: " 5 ", unitCostCents: 3000 });
    expect(toChangeOrderLine(l, true)).toEqual({ id: "l", name: "Outlet install", quantity: "5", unitPriceCents: 9000, taxable: true, group: l.group, unitCostCents: 3000 });
    expect(toChangeOrderLine(l, false)).not.toHaveProperty("unitCostCents");
    expect(toChangeOrderLine(line({ optional: true, selected: true }), false)).toMatchObject({ isOptional: true, selected: true });
  });
  it("добавить можно, когда есть хоть одна строка и у каждой имя и количество больше нуля", () => {
    expect(sheetReady([])).toBe(false);
    expect(sheetReady([line()])).toBe(true);
    expect(sheetReady([line(), line({ id: "b", name: " " })])).toBe(false);
    expect(sheetReady([line({ quantity: "0" })])).toBe(false);
    expect(sheetReady([line({ quantity: "abc" })])).toBe(false);
    expect(sheetReady([line({ quantity: "0.5" })])).toBe(true);
  });
  it("кнопка: «Добавить · +$450.00» у того, кто видит суммы; у мастера и без строк — просто «Добавить»; минус — «−$»", () => {
    expect(addLabel("Добавить", 45000, true, money)).toBe("Добавить · +$450.00");
    expect(addLabel("Добавить", -1500, true, money)).toBe("Добавить · −$15.00");
    expect(addLabel("Добавить", 45000, false, money)).toBe("Добавить");
    expect(addLabel("Добавить", 0, true, money)).toBe("Добавить");
  });
  it("доп. работы работы — по номеру, черновик без номера последним; «Смета + доп. работы» — только при одобренной", () => {
    const cos = [
      { id: "b", jobId: "j", lines: [], amountCents: 1, taxCents: 0, status: "draft" },
      { id: "a", jobId: "j", seq: 2, lines: [], amountCents: 1, taxCents: 0, status: "sent" },
      { id: "c", jobId: "j", seq: 1, lines: [], amountCents: 1, taxCents: 0, status: "declined" },
      { id: "x", jobId: "k", seq: 1, lines: [], amountCents: 1, taxCents: 0, status: "approved" },
    ] as DB["changeOrders"];
    expect(changeOrdersOf({ changeOrders: cos }, "j").map((c) => c.id)).toEqual(["c", "a", "b"]);
    expect(hasApprovedChangeOrder({ changeOrders: cos }, "j")).toBe(false);
    expect(hasApprovedChangeOrder({ changeOrders: cos }, "k")).toBe(true);
    expect(hasApprovedChangeOrder({}, "j")).toBe(false);
  });
  it("карточка: черновик — «Подпись клиента»; в «⋯» «Отправить клиенту», «Клиент согласился» и «Удалить»; без права писать — ни одного шага записи", () => {
    const dir = cardSteps({ status: "draft", role: "director", canWrite: true, showMoney: true });
    expect(dir).toEqual({ main: "sign", more: ["pdf", "send", "agree", "delete"] });
    const tech = cardSteps({ status: "draft", role: "tech", canWrite: true, showMoney: false });
    expect(tech).toEqual({ main: "sign", more: ["send", "agree", "delete"] });
    // the server would refuse (not their deal / no visit that counts / the job closed): nothing that writes, only the PDF
    expect(cardSteps({ status: "draft", role: "sales", canWrite: false, showMoney: true })).toEqual({ main: null, more: ["pdf"] });
    expect(cardSteps({ status: "sent", role: "director", canWrite: false, showMoney: true })).toEqual({ main: null, more: ["pdf"] });
  });
  it("отправленные: офису — «Клиент согласился» (по телефону), в «⋯» «Скопировать ссылку», подпись, отказ, отзыв; мастеру — подпись и «Клиент согласился» в «⋯», без ссылки (на ней суммы)", () => {
    expect(cardSteps({ status: "sent", role: "dispatcher", canWrite: true, showMoney: true })).toEqual({ main: "agree", more: ["pdf", "link", "sign", "decline", "revoke"] });
    expect(cardSteps({ status: "sent", role: "tech", canWrite: true, showMoney: false })).toEqual({ main: "sign", more: ["agree"] });
    expect(cardSteps({ status: "sent", role: "sales", canWrite: true, showMoney: true })).toEqual({ main: "sign", more: ["pdf", "link", "agree"] });
  });
  it("одобренные: «PDF клиенту»; после устного «да» подпись можно добавить — даже без права писать (сервер берёт её и на закрытой работе)", () => {
    expect(cardSteps({ status: "approved", approvalMethod: "on_site", role: "director", canWrite: true, showMoney: true })).toEqual({ main: "pdf", more: [] });
    expect(cardSteps({ status: "approved", approvalMethod: "manual", role: "director", canWrite: false, showMoney: true })).toEqual({ main: "pdf", more: ["sign"] });
    expect(cardSteps({ status: "approved", approvalMethod: "manual", role: "tech", canWrite: false, showMoney: false })).toEqual({ main: "sign", more: [] });
    expect(cardSteps({ status: "declined", role: "director", canWrite: true, showMoney: true })).toEqual({ main: null, more: ["pdf"] });
  });
  it("#3828. ДАНО устное «да» и подпись клиента уже есть (метод остался manual). ТОГДА «Подписать» больше не предлагается", () => {
    expect(cardSteps({ status: "approved", approvalMethod: "manual", signed: true, role: "director", canWrite: true, showMoney: true })).toEqual({ main: "pdf", more: [] });
    expect(cardSteps({ status: "approved", approvalMethod: "manual", signed: true, role: "tech", canWrite: false, showMoney: false })).toEqual({ main: null, more: [] });
  });
});
