/**
 * #4589 (founder 17.12.2026, #4586; DS §3.1 п.10): a status in a row, a total, a card — its icon and the coloured word, no plate;
 * a frame only on the pressable one. The audit v5 «статус без значка»: the invoice rows' state and the estimate editor's state line
 * carry their icon. Brighter tones (iOS system colours) — `contrast.test.ts` holds them ≥ 4.5:1.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { themes } from "@octo/design-tokens";

const src = (p: string) => readFileSync(join(__dirname, "..", "src", p), "utf8");

describe("#4589: statuses without a plate", () => {
  it("StatusPill: no fill for any tone (bad too); the pressable one wears the field's frame", () => {
    const s = src("ui/statusPill.tsx");
    expect(s).not.toMatch(/backgroundColor:\s*status === "bad"/);
    expect(s).toMatch(/backgroundColor: "transparent"/);
    expect(s).toMatch(/borderColor: c\.bdField/);
  });
  it("StatusChip: the word in `status.text`, no `status.fill`, no frame", () => {
    const s = src("ui/controls.tsx");
    const chip = s.slice(s.indexOf("export function StatusChip"), s.indexOf("/* ---------- Toggle"));
    expect(chip).not.toMatch(/\.fill/);
    expect(chip).not.toMatch(/borderWidth/);
    expect(chip).toMatch(/c\.status\[status\]\.text/);
  });
  it("ListCard's chip: no fill; a frame only when it presses", () => {
    const s = src("ui/listCard.tsx");
    const chip = s.slice(s.indexOf("function Chip("), s.indexOf("function Chip(") + 1200);
    expect(chip).not.toMatch(/st\.fill/);
    expect(chip).toMatch(/borderWidth: onPress \? component\.hairline : 0/);
  });
  it("the invoice rows say their state with its icon (extraStatus), not grey words", () => {
    const s = src("app/invoice/index.tsx");
    expect(s).toMatch(/extraStatus: state/);
    expect(src("ui/groupedList.tsx")).toMatch(/testID="row-extra-status"/);
  });
  it("the estimate editor's state line starts with its status icon", () => {
    expect(src("features/estimate/EstimateBuilder.tsx")).toMatch(/kind: "editor", stateStatus:/);
    expect(src("ui/templates/screenHeader.tsx")).toMatch(/statusGlyph\(stateStatus\.status, stateStatus\.draft\)/);
  });
  it("the brighter tones (#4694, SPEC 18.12 «Status colours»): the dark green and orange are the bright ones, the light warn is orange-brown", () => {
    expect(themes.dark.status.ok.text).toBe("#32D74B");
    expect(themes.dark.status.warn.text).toBe("#FF9F0A");
    expect(themes.light.status.info.text).toBe("#0042E2");
    expect(themes.light.status.warn.text).toBe("#8D4000");
  });
});
