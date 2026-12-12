import { describe, expect, it } from "vitest";
import { markShown, saveMark } from "../src/modules/gutters/draw/saveMark";
import { readFileSync } from "node:fs";
import { ru } from "../src/i18n/ru";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";

/** #507: where the canvas's drawing is saved; #4129 (B′): «on the phone» is the banner under the header, in words. */
describe("the save mark", () => {
  it("not saved yet → nothing", () => {
    expect(saveMark({ saved: false, online: true, pending: 0 })).toBe("none");
    expect(saveMark({ saved: false, online: false, pending: 3 })).toBe("none");
  });
  it("saved, nothing waiting → sent (a cloud with a tick)", () => {
    expect(saveMark({ saved: true, online: true, pending: 0 })).toBe("sent");
  });
  it("saved, waiting, online → going out (a cloud with an arrow)", () => {
    expect(saveMark({ saved: true, online: true, pending: 2 })).toBe("sending");
  });
  it("saved, waiting, no connection → on the phone only", () => {
    expect(saveMark({ saved: true, online: false, pending: 1 })).toBe("phone");
  });
  it("#4125: the mark is shown only on the phone (no network); «sending» does not blink after every stroke", () => {
    expect(markShown("phone")).toBe(true);
    expect(markShown("sending")).toBe(false);
    expect(markShown("sent")).toBe(false);
    expect(markShown("none")).toBe(false);
  });
  it("#4129 B′: the banner «Нет сети — сохранено в телефоне» · «Отправится, когда будет связь»; the old mark's words are gone", () => {
    expect(ru["mod.gutters.draw.offline.title" as keyof typeof ru]).toBe("Нет сети — сохранено в телефоне");
    expect(ru["mod.gutters.draw.offline.hint" as keyof typeof ru]).toBe("Отправится, когда будет связь");
    for (const dict of [ru, en, es] as unknown as Record<string, string>[]) {
      expect(dict["mod.gutters.draw.offline.title"]).toBeTruthy();
      expect(dict["mod.gutters.draw.offline.hint"]).toBeTruthy();
      expect(Object.keys(dict).filter((k) => k.startsWith("mod.gutters.draw.save."))).toEqual([]);
    }
  });
  it("#4129: the screen puts the shared Banner (info) under the header, no round mark in the header row (the name is whole)", () => {
    const screen = readFileSync(new URL("../src/modules/gutters/draw/DrawScreen.tsx", import.meta.url), "utf8");
    expect(screen).toContain('<Banner tone="info" testID="draw-offline-banner" title={t("mod.gutters.draw.offline.title")} hint={t("mod.gutters.draw.offline.hint")} />');
    expect(screen).not.toContain('testID="draw-local"');
    // design review: one banner on the screen (DS Б9) — «Не хватает downspout» (warn) is more urgent than «Нет сети» (info)
    expect(screen).toContain("{canSave && !flat && markShown(mark) && !shortShown ? (");
    expect(screen).toContain("{shortShown ? (");
  });
});
