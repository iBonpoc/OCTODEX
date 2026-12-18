/**
 * #4661 PR-3 («Дизайн-аудит GoRix» п.7, DS §7.4 «Загрузка»): a button whose work is going — nothing for 0.3 s (no flash), then a
 * spinner in its words' place, after 10 s with no answer or on a failure «Нет ответа · Повторить» and a press repeats.
 */
import { describe, expect, it } from "vitest";
import { motion } from "@octo/design-tokens";
import { buttonPhase, buttonPressable, buttonSpinner, buttonWords, isPending } from "../src/ui/buttonBusy";

const FAILED = "Нет ответа · Повторить";

describe("Button loading (DS §7.4)", () => {
  it("idle: its own words, pressable, no spinner", () => {
    const ph = buttonPhase({ busy: false, elapsedMs: 0, failed: false });
    expect(ph).toBe("idle");
    expect(buttonPressable(ph)).toBe(true);
    expect(buttonSpinner(ph)).toBe(false);
    expect(buttonWords(ph, "Сохранить", FAILED)).toBe("Сохранить");
  });
  it("the first 0.3 s: no spinner (a quick save does not flash), but a second press is not taken", () => {
    const ph = buttonPhase({ busy: true, elapsedMs: motion.spinnerDelayMs - 1, failed: false });
    expect(ph).toBe("wait");
    expect(buttonSpinner(ph)).toBe(false);
    expect(buttonPressable(ph)).toBe(false);
    expect(buttonWords(ph, "Сохранить", FAILED)).toBe("Сохранить");
  });
  it("after 0.3 s: the spinner, not pressable", () => {
    const ph = buttonPhase({ busy: true, elapsedMs: motion.spinnerDelayMs, failed: false });
    expect(ph).toBe("spinner");
    expect(buttonSpinner(ph)).toBe(true);
    expect(buttonPressable(ph)).toBe(false);
  });
  it("no answer for 10 s: «Нет ответа · Повторить», pressable again", () => {
    expect(motion.actionTimeoutMs).toBe(10000);
    const ph = buttonPhase({ busy: true, elapsedMs: motion.actionTimeoutMs, failed: false });
    expect(ph).toBe("failed");
    expect(buttonPressable(ph)).toBe(true);
    expect(buttonWords(ph, "Сохранить", FAILED)).toBe(FAILED);
  });
  it("the work failed: the same «Нет ответа · Повторить»", () => {
    const ph = buttonPhase({ busy: false, elapsedMs: 0, failed: true });
    expect(ph).toBe("failed");
    expect(buttonWords(ph, "Отправить", FAILED)).toBe(FAILED);
  });
  it("a repeated press goes again (failed is not kept while the new one goes)", () => {
    expect(buttonPhase({ busy: true, elapsedMs: 0, failed: true })).toBe("wait");
  });
  it("only a Promise is followed", () => {
    expect(isPending(Promise.resolve())).toBe(true);
    expect(isPending(undefined)).toBe(false);
    expect(isPending(3)).toBe(false);
    expect(isPending(null)).toBe(false);
  });
});
