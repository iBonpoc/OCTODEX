import { describe, expect, it } from "vitest";
import { urgentFirst } from "../src/features/urgency";

const verb = () => undefined;
const L = (kind: string, status: string, name: string, v: unknown = verb) => ({ kind, status, name, verb: v });

describe("urgentFirst (#4894, founder 20.12 on #4652, variant «А»)", () => {
  it("red before orange, in the order of the list", () => {
    const lines = [L("lead", "warn", "A"), L("late", "bad", "B"), L("lead", "bad", "C")];
    expect(urgentFirst(lines, "director")?.line.name).toBe("B");
    expect(urgentFirst(lines, "director")?.urgency).toBe("bad");
  });
  it("only orange: the first orange one", () => {
    const r = urgentFirst([L("estimate", "warn", "E"), L("lead", "warn", "A"), L("late", "warn", "B")], "dispatcher");
    expect(r?.line.name).toBe("A");
    expect(r?.urgency).toBe("warn");
  });
  it("estimates, invoices and tasks are never urgent; a line without a step cannot be the card's button", () => {
    expect(urgentFirst([L("overdue", "bad", "I"), L("estimate", "bad", "E")], "director")).toBeUndefined();
    expect(urgentFirst([L("lead", "bad", "A", null)], "director")).toBeUndefined();
  });
  it("a tech never gets it: their «Сейчас» is their own visit", () => {
    expect(urgentFirst([L("lead", "bad", "A")], "tech")).toBeUndefined();
  });
  it("nothing urgent — undefined (the next visit, as before)", () => {
    expect(urgentFirst([], "director")).toBeUndefined();
    expect(urgentFirst([L("lead", "info", "A")], "director")).toBeUndefined();
  });
});
