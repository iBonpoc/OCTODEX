/** #2166: the words after a module's trial — the director writes to us (a ready letter), the others ask the director; no payment */
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Linking: { openURL: vi.fn() } }));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn(async () => true) }));

import { Linking } from "react-native";
import * as Clipboard from "expo-clipboard";
import { SUPPORT_EMAIL } from "@/config/support";
import { tFor } from "@/i18n/translate";
import { openTrialEndMail, trialEndBanner, trialEndMail } from "@/features/trialEnd";

const t = tFor("ru") as never;
const day = () => "12 дек";

describe("trialEndBanner", () => {
  it("the director: data safe first, then «напишите нам», one action «Написать нам»", () => {
    const write = vi.fn();
    const b = trialEndBanner(true, t, write);
    expect(b.title).toBe("Пробный период закончился");
    expect(b.hint).toMatch(/^Всё, что вы внесли, сохранено.*Новое не сохранится.*напишите нам\.$/);
    expect(b.hint).not.toMatch(/оплат/i);
    expect(b.action?.label).toBe("Написать нам");
    b.action?.onPress();
    expect(write).toHaveBeenCalledOnce();
  });
  it("the others: «обратитесь к руководителю», no button", () => {
    const b = trialEndBanner(false, t, () => {});
    expect(b.hint).toMatch(/обратитесь к руководителю\.$/);
    expect(b.action).toBeUndefined();
  });
  it("no payment promised in any language", () => {
    for (const l of ["ru", "en", "es"] as const) {
      const h = trialEndBanner(true, tFor(l) as never, () => {}).hint;
      expect(h).not.toMatch(/оплат|payment|pago/i);
    }
  });
});

describe("trialEndMail", () => {
  it("to support; the subject names the module; the body — company (DBA first), its id, module, end day", () => {
    const m = trialEndMail({ id: "co-1", name: "Acme LLC", dba: "Acme Gutters" }, { name: "Gutters", trialEndsAt: "2026-12-12T08:00:00Z" }, t, day);
    expect(m.to).toBe(SUPPORT_EMAIL);
    expect(m.subject).toBe("GoRix — продолжить Gutters");
    expect(m.body.split("\n")).toEqual(["Компания: Acme Gutters", "ID компании: co-1", "Модуль: Gutters", "Пробный период закончился: 12 дек"]);
  });
  it("no company or no end day — no empty line", () => {
    const m = trialEndMail(undefined, { name: "Gutters" }, t, day);
    expect(m.body.split("\n")).toEqual(["Компания: —", "ID компании: —", "Модуль: Gutters"]);
  });
});

describe("openTrialEndMail", () => {
  const m = { to: SUPPORT_EMAIL, subject: "S p", body: "a\nb" };
  it("opens the letter with the subject and the body", async () => {
    vi.mocked(Linking.openURL).mockResolvedValueOnce(undefined);
    const copied = vi.fn();
    await openTrialEndMail(m, copied);
    expect(Linking.openURL).toHaveBeenCalledWith(`mailto:${SUPPORT_EMAIL}?subject=S%20p&body=a%0Ab`);
    expect(copied).not.toHaveBeenCalled();
  });
  it("no mail app → the address is copied and said", async () => {
    vi.mocked(Linking.openURL).mockRejectedValueOnce(new Error("no handler"));
    const copied = vi.fn();
    await openTrialEndMail(m, copied);
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(SUPPORT_EMAIL);
    expect(copied).toHaveBeenCalledWith(SUPPORT_EMAIL);
  });
});
