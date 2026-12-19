/**
 * #4615: a measurement opened by its address before the company's data came — the canvas takes no drawing until the measurement is
 * read (a stroke made before the read was replaced by the measurement's drawing, silently); a new canvas never waits.
 * The screen's side (the waiting card takes the touches, DS §13.2 words) — e2e cloud 4615.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { waitsForRead } from "../src/modules/gutters/draw/readWait";
import { ru } from "../src/i18n/ru";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";

describe("unit:#4615 — the canvas waits for its measurement", () => {
  it("С1: opened by its address, not read — waits; read — draws", () => {
    expect(waitsForRead("m1", false)).toBe(true);
    expect(waitsForRead("m1", true)).toBe(false);
  });
  it("С2: a new canvas (no address) never waits", () => {
    expect(waitsForRead(undefined, false)).toBe(false);
    expect(waitsForRead("", false)).toBe(false);
    expect(waitsForRead(["m1", "m2"], false)).toBe(false);
  });
  it("С3: the screen shows the waiting card over the canvas, taking the touches, with the online and offline words", () => {
    const src = readFileSync(new URL("../src/modules/gutters/draw/DrawScreen.tsx", import.meta.url), "utf8");
    expect(src).toMatch(/const waitRead = waitsForRead\(params\.m, !!m\);/);
    const card = src.slice(src.indexOf("{waitRead ? ("), src.indexOf('testID="draw-loading"') + 30);
    expect(card).not.toMatch(/pointerEvents="none"/);
    expect(src).toMatch(/mod\.gutters\.draw\.loadingOffline/);
    // the false «Модуль не подключён» is not shown while the measurement is read
    expect(src).toMatch(/\{canSave \|\| waitRead \? null : \(/);
    // design-review: the toolbar looks off and takes no press while waiting; the card waits `spinnerDelayMs` online (DS Б12)
    expect(src).toMatch(/testID="draw-toolbar"[\s\S]{0,200}pointerEvents=\{waitRead \? "none" : "auto"\}/);
    expect(src).toMatch(/opacity: waitRead \? component\.dimOpacity : 1/);
    expect(src).toMatch(/setTimeout\(\(\) => setWaitShown\(true\), motion\.spinnerDelayMs\)/);
    for (const d of [ru, en, es] as Record<string, string>[]) {
      expect(d["mod.gutters.draw.loading"]).toBeTruthy();
      expect(d["mod.gutters.draw.loadingOffline"]).toBeTruthy();
      expect(d["mod.gutters.draw.loadingOfflineHint"]).toBeTruthy();
    }
  });
});
