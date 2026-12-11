/**
 * Карточка сметы (estimate-audit/MAP.md п.4, #2640; #4015 PR 5 — одна система верха DS §12.13.0): под шапкой — строка клиента
 * (☎ · SMS · маршрут), почта и PDF — в «⋯»; ничего не уходит клиенту одним нажатием (SMS/почта открывают приложение телефона).
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { ru } from "../src/i18n/ru";

const src = fs.readFileSync(path.join(__dirname, "..", "src", "features", "EstimateCard.tsx"), "utf8");

describe("карточка сметы: значки под шапкой (#2640)", () => {
  it("значков, что шлют сразу (SMS, почта, ссылка), нет", () => {
    for (const bad of ["est-act-sms", "est-act-email", "quick.go"]) expect(src, bad).not.toContain(bad);
    // the old «Ссылка» icon (it sent at once) — exact: «est-act-copy-link» is the menu item of #2652
    expect(src).not.toMatch(/est-act-copy(?!-link)/);
  });
  it("#4015 PR 5 (DS §12.13.0 п.3): ряда значков нет — человек одной строкой `ContactRow` (☎ · SMS · маршрут); почта и PDF — в «⋯»", () => {
    expect(src).not.toContain("iconActions");
    expect(src).not.toContain('testID: "est-call"');
    expect(src).toContain('testID="est-contact"');
    expect(src).toContain('kind="document"');
    // почта открывает приложение телефона клиенту — смету она не шлёт (MAP §4: ничего не уходит одним нажатием)
    expect(src).toContain("const mail = mailtoHref(customer?.email)");
    expect(src).toContain('testID: "est-client-mail"');
    // #4093 п.б (основатель 11.12): PDF — круг «PDF» в конце пары итогов, не пункт «⋯» и не значок ряда
    expect(src).toContain('...actions.filter((x) => x.key !== "pdf").map(({ key, label, icon, destructive, testID })');
    expect(src).toContain('icon: "doc", glyph: "PDF", a11y: t("pdf4093.open"), onPress: () => pdf(), testID: "est-pdf"');
    expect((ru as Record<string, string>)["ue.openClient"]).toBe("Показать клиенту");
  });
  it("«Скопировать ссылку» (#2652): пункт «⋯» только у отправленной и дальше, с токеном, без отзыва; копирует, а не отправляет", () => {
    expect(src).toContain('testID: "est-act-copy-link"');
    expect(src).toMatch(/e\.token && !e\.linkRevokedAt && e\.status !== "draft" && e\.status !== "declined"/);
    expect(src).toContain("est.menu.copyLinkFail");
    expect(src).toContain("copyText(clientLink(e.token))");
    expect((ru as Record<string, string>)["est.menu.copyLink"]).toBe("Скопировать ссылку");
  });
  it("«Позвонить» — круг строки клиента (ContactRow сам звонит tel:), не вторая кнопка шага", () => {
    expect(src).toContain("contact={{ phone: customer.phone, email: customer.email, addr }}");
    expect(src).not.toContain("callSecond");
  });
});
