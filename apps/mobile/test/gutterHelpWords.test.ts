/**
 * #2195 п.3 (design review of #2186): «Как рисовать» and the line's hint in the words of the pointer. A finger (a phone, a tablet
 * app) — «пальцем», «двумя пальцами» as before; a mouse (the web page with a fine pointer) — «мышью», and the 4th step says where
 * the canvas moves and zooms with the wheel (#4058: the wheel moves, Ctrl / ⌘ + the wheel zooms; before it, «⋯ → Весь рисунок»).
 */
import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";
import { ru } from "../src/i18n/ru";
import { helpText, stepKey } from "../src/modules/gutters/draw/helpSteps";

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
      expect(d[stepKey("zoom", true)]).toMatch(/Ctrl .*⌘\s\+\s/);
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
