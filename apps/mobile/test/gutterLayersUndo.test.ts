/**
 * #3983 (#1206, #1498 п.7): the «Слои» rows of the canvas flip with a press on the whole row (`ToggleRow`, DS Н-48), not only on a lone
 * switch; ↶ / ↷ look off (`disabled`) when there is nothing to step to — an open window's edits count as a step back.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const screen = readFileSync(new URL("../src/modules/gutters/draw/DrawScreen.tsx", import.meta.url), "utf8");

describe("unit:gutterLayersUndo (#3983)", () => {
  it("«Слои»: a ToggleRow per layer, no lone Toggle", () => {
    expect(screen).toContain('<ToggleRow variant="row" label={t(`mod.gutters.draw.layer.${l}`)}');
    expect(screen).not.toMatch(/<Toggle\s/);
  });
  it("↶ off with no past and no open window; ↷ off with no future or an open window", () => {
    expect(screen).toContain("const canUndo = hist.past.length > 0 || !!winDraft;");
    expect(screen).toContain("const canRedo = hist.future.length > 0 && !winDraft;");
    expect(screen).toMatch(/icon="undo"[^\n]*disabled=\{!canUndo\}/);
    expect(screen).toMatch(/icon="redo"[^\n]*disabled=\{!canRedo\}/);
  });
});
