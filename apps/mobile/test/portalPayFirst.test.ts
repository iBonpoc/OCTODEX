import { describe, expect, it } from "vitest";
import { payFirstId } from "../src/features/portalPayFirst";

// DS §1.1 П2 (#5205): one filled button on a screen — on the client's page it is the pay button of one invoice
describe("payFirstId: which unpaid invoice gets the filled button", () => {
  const inv = (id: string, dueDate?: string) => ({ id, dueDate });
  const all = () => true;
  it("the earliest due date, not the first in the list", () => {
    expect(payFirstId([inv("a", "2026-12-05"), inv("b", "2026-11-01")], all)).toBe("b");
  });
  it("without a date goes last; a tie keeps the list order", () => {
    expect(payFirstId([inv("a"), inv("b", "2026-12-05"), inv("c", "2026-12-05")], all)).toBe("b");
    expect(payFirstId([inv("a"), inv("b")], all)).toBe("a");
  });
  it("only among those that still ask for money", () => {
    expect(payFirstId([inv("a", "2026-11-01"), inv("b", "2026-12-05")], (x) => x.id !== "a")).toBe("b");
    expect(payFirstId([inv("a")], () => false)).toBeUndefined();
  });
});
