import { describe, expect, it } from "vitest";
import { jobSectionKeys, jobSectionOf, jobShortLine } from "@/features/job/sections";

describe("вкладки карточки работы (#5105)", () => {
  it("пять вкладок по порядку", () => {
    expect(jobSectionKeys({ sums: true, invoices: true, orders: true })).toEqual(["overview", "visits", "money", "files", "history"]);
  });
  it("пустой вкладки «Деньги» нет; мастеру со счётами или заказами она есть", () => {
    expect(jobSectionKeys({ sums: false, invoices: false, orders: false })).toEqual(["overview", "visits", "files", "history"]);
    expect(jobSectionKeys({ sums: false, invoices: true, orders: false })).toContain("money");
    expect(jobSectionKeys({ sums: false, invoices: false, orders: true })).toContain("money");
  });
  it("старый ?tab= открывает новое место", () => {
    for (const old of ["estimates", "invoices", "expenses", "orders"]) expect(jobSectionOf(old)).toBe("money");
    expect(jobSectionOf("photos")).toBe("files");
    expect(jobSectionOf("notes")).toBe("history");
    for (const k of ["overview", "visits", "money", "files", "history"]) expect(jobSectionOf(k)).toBe(k);
    expect(jobSectionOf(undefined)).toBe("overview");
    expect(jobSectionOf("toString")).toBe("overview");
  });
  it("строка под названием: выезды и имена; без выездов — хвост названия", () => {
    expect(jobShortLine(2, "2 выезда", ["Alex Petrov", "Alex Petrov", "Dmitry K"], "tile")).toBe("2 выезда · Alex, Dmitry");
    expect(jobShortLine(1, "1 выезд", [], "tile")).toBe("1 выезд");
    expect(jobShortLine(0, "0 выездов", [], "tile")).toBe("tile");
    expect(jobShortLine(0, "0 выездов", [])).toBeUndefined();
    // every visit is over — no «Ближайший выезд» says the job's name, the tail stays here
    expect(jobShortLine(2, "2 выезда", ["Alex Petrov"], "tile", false)).toBe("tile · 2 выезда · Alex");
  });
});
