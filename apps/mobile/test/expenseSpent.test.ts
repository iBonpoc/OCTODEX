import { describe, expect, it } from "vitest";
import { expenseTitle, spentLabel } from "../src/features/expenseAmount";

const fmt = (c: number) => `$${(c / 100).toLocaleString("en-US")}`;

describe("unit:expenseSpent — #3231", () => {
  it("money spent is said with its minus: the month's line, the day, the row", () => {
    expect(spentLabel(137500, fmt)).toBe("−$1,375");
    // never a double minus, whatever sign the sum came with
    expect(spentLabel(-137500, fmt)).toBe("−$1,375");
  });
  it("an expense with no store picked is named by its kind, never an empty row", () => {
    const kind = (k: string) => `kind:${k}`;
    expect(expenseTitle({ vendor: "Chevron", category: "fuel" }, kind)).toBe("Chevron");
    expect(expenseTitle({ vendor: "  ", category: "fuel" }, kind)).toBe("kind:fuel");
    expect(expenseTitle({ vendor: "", category: "dump" }, kind)).toBe("kind:dump");
  });
});
