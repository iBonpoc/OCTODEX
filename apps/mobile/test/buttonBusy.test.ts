/**
 * #4661 PR-3 («Дизайн-аудит GoRix» п.7, DS §7.4 «Загрузка»): a button whose work is going — nothing for 0.3 s (no flash), then a
 * spinner in its words' place; never pressable until the work ends — not after 10 s either (a second press would do it twice,
 * design / crm review of PR-3); a refusal is the screen's toast, not words on the button.
 */
import { describe, expect, it } from "vitest";
import { motion } from "@octo/design-tokens";
import { buttonPhase, buttonPressable, buttonSlow, buttonSpinner, isPending } from "../src/ui/buttonBusy";
import { stepsToForm } from "../src/nav/tabBarRule";

describe("Button loading (DS §7.4)", () => {
  it("idle: pressable, no spinner", () => {
    const ph = buttonPhase({ busy: false, elapsedMs: 0 });
    expect(ph).toBe("idle");
    expect(buttonPressable(ph)).toBe(true);
    expect(buttonSpinner(ph)).toBe(false);
  });
  it("the first 0.3 s: no spinner (a quick answer does not flash), but a second press is not taken", () => {
    const ph = buttonPhase({ busy: true, elapsedMs: motion.spinnerDelayMs - 1 });
    expect(ph).toBe("wait");
    expect(buttonSpinner(ph)).toBe(false);
    expect(buttonPressable(ph)).toBe(false);
  });
  it("after 0.3 s: the spinner, not pressable", () => {
    const ph = buttonPhase({ busy: true, elapsedMs: motion.spinnerDelayMs });
    expect(ph).toBe("spinner");
    expect(buttonSpinner(ph)).toBe(true);
    expect(buttonPressable(ph)).toBe(false);
  });
  it("after 10 s with no answer: told («Ждём ответа сервера»), still not pressable — no second send while the first goes", () => {
    expect(motion.actionTimeoutMs).toBe(10000);
    expect(buttonSlow(buttonPhase({ busy: true, elapsedMs: motion.actionTimeoutMs - 1 }))).toBe(false);
    const ph = buttonPhase({ busy: true, elapsedMs: motion.actionTimeoutMs * 3 });
    expect(ph).toBe("slow");
    expect(buttonSlow(ph)).toBe(true);
    expect(buttonPressable(ph)).toBe(false);
    expect(buttonSpinner(ph)).toBe(true);
  });
  it("only a Promise is followed", () => {
    expect(isPending(Promise.resolve())).toBe(true);
    expect(isPending(undefined)).toBe(false);
    expect(isPending(3)).toBe(false);
    expect(isPending(null)).toBe(false);
  });
});

describe("«Вернуться к форме» of the tab question (DS Б1)", () => {
  it("closes the cards down to the top form under them", () => {
    expect(stepsToForm(["(tabs)", "lead/new", "client/[id]"])).toBe(1);
    expect(stepsToForm(["(tabs)", "lead/new", "client/[id]", "estimate/[id]"])).toBe(2);
  });
  it("no form under the card: nothing to close", () => {
    expect(stepsToForm(["(tabs)", "client/[id]"])).toBe(0);
    expect(stepsToForm(["(tabs)"])).toBe(0);
  });
});
