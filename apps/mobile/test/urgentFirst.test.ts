import { describe, expect, it } from "vitest";
import { urgentFirst } from "../src/features/urgency";

const verb = () => undefined;
const L = (kind: string, status: string, name: string, v: unknown = verb, refId = `r-${name}`) => ({ kind, status, name, verb: v, refId });

describe("urgentFirst (#4894, founder 20.12 on #4652, variant «А»; the lead's threshold 15 min)", () => {
  it("red before orange, in the order of the list", () => {
    const lines = [L("late", "warn", "A"), L("late", "bad", "B"), L("lead", "bad", "C")];
    expect(urgentFirst(lines, "director")?.line.name).toBe("B");
    expect(urgentFirst(lines, "director")?.urgency).toBe("bad");
  });
  it("a lead waiting under the «bad» minutes (warn) is NOT urgent — it stays in the list", () => {
    expect(urgentFirst([L("lead", "warn", "A")], "director")).toBeUndefined();
    expect(urgentFirst([L("lead", "bad", "A")], "dispatcher")?.urgency).toBe("bad");
  });
  it("a late visit is urgent: orange (attention gives `late` as warn)", () => {
    expect(urgentFirst([L("late", "warn", "B")], "dispatcher")?.urgency).toBe("warn");
  });
  it("my OWN late visit is not the office's urgent card: the card stays that visit with «В пути» (owner-operator, review 20.12)", () => {
    const own = new Set(["v-mine"]);
    expect(urgentFirst([L("late", "warn", "Me", verb, "v-mine")], "director", own)).toBeUndefined();
    // another crew's late visit still is; a lead is never «own»
    expect(urgentFirst([L("late", "warn", "Me", verb, "v-mine"), L("late", "warn", "Ivan", verb, "v-ivan")], "director", own)?.line.name).toBe("Ivan");
    expect(urgentFirst([L("lead", "bad", "Angela", verb, "v-mine")], "director", own)?.line.name).toBe("Angela");
  });
  it("a checklist left undone, estimates, invoices, a no-show are never urgent here", () => {
    for (const k of ["visitMissed", "visitNoShow", "overdue", "estimate", "unassigned"]) expect(urgentFirst([L(k, "bad", "X")], "director"), k).toBeUndefined();
  });
  it("a line without a step cannot be the card's button", () => {
    expect(urgentFirst([L("lead", "bad", "A", null)], "director")).toBeUndefined();
  });
  it("a tech never gets it: their «Сейчас» is their own visit", () => {
    expect(urgentFirst([L("lead", "bad", "A")], "tech")).toBeUndefined();
  });
  it("sales and a status that is not a clock (ok / info) — nothing for ok, the lead for sales", () => {
    expect(urgentFirst([L("lead", "ok", "A")], "sales")).toBeUndefined();
    expect(urgentFirst([L("lead", "bad", "A")], "sales")?.line.name).toBe("A");
  });
});
