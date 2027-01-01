/**
 * #2195 п.3 (design review of #2186): «Как рисовать» and the line's hint in the words of the pointer. A finger (a phone, a tablet
 * app) — «пальцем», «двумя пальцами» as before; a mouse (the web page with a fine pointer) — «мышью», and the 4th step says where
 * the canvas moves and zooms with the wheel (#4058: the wheel moves, Ctrl / ⌘ + the wheel zooms; before it, «⋯ → Весь рисунок»).
 */
import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";
import { ru } from "../src/i18n/ru";
import { icons } from "@octo/design-tokens";
import { HELP_STEPS, helpDevice, helpText, stepKey, stepsFor } from "../src/modules/gutters/draw/helpSteps";

const tr = (d: Record<string, string>) => (k: string) => d[k] ?? `<${k}>`;

describe("#2195 п.3: the steps in the words of the pointer", () => {
  it("a finger: the old words, no mouse", () => {
    const txt = helpText(tr(ru) as never, false);
    expect(txt).toMatch(/проведите пальцем/);
    expect(txt).toMatch(/Двумя пальцами/);
    expect(txt).not.toMatch(/мыш/);
  });
  it("a mouse: «мышью», no «пальц», the wheel moves and Ctrl / ⌘ + the wheel zooms (#4058) — in every language", () => {
    const txt = helpText(tr(ru) as never, true);
    expect(txt).toMatch(/проведите мышью/);
    expect(txt).not.toMatch(/пальц/i);
    for (const d of [ru, en, es] as Record<string, string>[]) {
      expect(d[stepKey("zoom", true)]).toMatch(/^Ctrl\/⌘\s\+\s/);
      expect(d["mod.gutters.draw.hint.lineMouse"]).toBeTruthy();
    }
    expect(helpText(tr(en) as never, true)).not.toMatch(/finger/i);
    expect(helpText(tr(es) as never, true)).not.toMatch(/dedo/i);
  });
  it("only the drawing and the zoom steps change; the downspout and the length are the same for both", () => {
    for (const s of ["ds", "len"]) expect(stepKey(s, true)).toBe(stepKey(s, false));
    for (const s of ["line", "zoom"]) expect(stepKey(s, true)).not.toBe(stepKey(s, false));
  });
});

describe("#2195 п.6: the zoom step has its own picture", () => {
  it("not the magnifier (read as «search») and not «Открыть» (`expand`); the drawing is like no other in the set", () => {
    const zoom = HELP_STEPS.find((s) => s.key === "zoom")!;
    expect(zoom.icon).toBe("pinch");
    const all = icons as Record<string, string>;
    const same = Object.keys(all).filter((k) => k !== "pinch" && all[k] === all.pinch);
    expect(same).toEqual([]);
    // the steps of «Как рисовать» — each its own picture (rule 32)
    const named = HELP_STEPS.map((s) => s.icon).filter((i) => !i.startsWith("tool:"));
    expect(new Set(named.map((i) => all[i])).size).toBe(named.length);
  });
});

/**
 * #4097 (founder, #4092): «когда телефонная версия, я не думаю, что там нужно писать Ctrl плюс колесо приблизить… для десктопной,
 * планшетной версии… разные надписи должны быть». Spec 33 П44: С1 a phone — fingers only; С2 the tablet app — fingers and a 5th step
 * for its trackpad or mouse; С3 a computer — the mouse and Ctrl/⌘ + the wheel.
 */
describe("#4097: the steps of the device", () => {
  const langs = [ru, en, es] as Record<string, string>[];
  it("the device: the site by its pointer, the app — an iPad, an Android tablet by its short side, else a phone", () => {
    expect(helpDevice({ os: "web", w: 390, h: 844, fine: false })).toBe("touch");
    expect(helpDevice({ os: "web", w: 390, h: 844, fine: true })).toBe("mouse"); // a narrow window of a computer is still a mouse
    expect(helpDevice({ os: "web", w: 1280, h: 800, fine: true })).toBe("mouse");
    expect(helpDevice({ os: "ios", isPad: false, w: 932, h: 430, fine: false })).toBe("touch"); // an iPhone on its side is a phone
    expect(helpDevice({ os: "ios", isPad: true, w: 744, h: 1133, fine: false })).toBe("tablet"); // an iPad mini
    expect(helpDevice({ os: "android", w: 412, h: 915, fine: false })).toBe("touch");
    expect(helpDevice({ os: "android", w: 1280, h: 800, fine: false })).toBe("tablet");
  });
  it("С1 a phone: fingers — no Ctrl, no wheel, no mouse, no trackpad, in every language", () => {
    for (const d of langs) {
      const txt = helpText(tr(d) as never, "touch");
      expect(txt).not.toMatch(/ctrl|⌘|колес|wheel|rueda|мыш|mouse|ratón|тачпад|trackpad/i);
      expect(txt.split("\n")).toHaveLength(6); // #5523: the aim first; the 6th — the turn by two fingers and the toolbar held (a phone has no button and no grip for them)
      expect(d["mod.gutters.draw.help.move"]).toBeTruthy();
    }
  });
  it("С2 the tablet app: the finger's 5 steps and a 6th — its trackpad or mouse (spec 33 П42), its own picture", () => {
    for (const d of langs) {
      const lines = helpText(tr(d) as never, "tablet").split("\n");
      expect(lines).toHaveLength(6);
      expect(lines.slice(0, 5)).toEqual(helpText(tr(d) as never, "touch").split("\n").slice(0, 5));
      expect(lines[5]).toMatch(/^6\. /);
      expect(d["mod.gutters.draw.help.zoomPad"]).toBeTruthy();
      expect(lines[5]).not.toMatch(/ctrl|⌘/i); // iPadOS: the wheel moves, a trackpad pinch zooms — no Ctrl + wheel there
    }
    const all = icons as Record<string, string>;
    const named = stepsFor("tablet").map((s) => s.icon).filter((i) => !i.startsWith("tool:"));
    expect(new Set(named.map((i) => all[i])).size).toBe(named.length); // rule 32: one picture per step
  });
  it("С3 a computer: the mouse and Ctrl/⌘ + the wheel; no 6th step", () => {
    for (const d of langs) {
      const lines = helpText(tr(d) as never, "mouse").split("\n");
      expect(lines).toHaveLength(5);
      expect(lines[4]).toMatch(/Ctrl\/⌘/);
    }
  });
});
