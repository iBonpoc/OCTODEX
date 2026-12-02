import { describe, expect, it } from "vitest";
import { SIGN_MIN, signPress } from "../src/features/signatureGate";

// #3131 В3а, DS §11 п.3: «Подтвердить подпись» всегда активна — без росчерка нажатие даёт ошибку, а не бледную кнопку
describe("signPress — что делает «Подтвердить подпись»", () => {
  const stroke = "M1 1L".padEnd(SIGN_MIN, "9");
  it("без росчерка или со случайным касанием — ошибка «нужна подпись»", () => {
    expect(signPress("")).toBe("need");
    expect(signPress("M1 1L2 2")).toBe("need");
  });
  it("с росчерком — подтверждение", () => {
    expect(stroke.length).toBe(SIGN_MIN);
    expect(signPress(stroke)).toBe("confirm");
  });
  it("просмотр «как клиент» и неготовая форма — нажатие ничего не делает", () => {
    expect(signPress(stroke, { readOnly: true })).toBe("off");
    expect(signPress("", { disabled: true })).toBe("off");
  });
});
