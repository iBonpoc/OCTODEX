/**
 * #4022 (a module: pages of the drawing in an estimate fold): `Collapsible` takes a `preview` — a picture at the heading's right,
 * `component.collapsible.preview` 64 × 40. It is part of the heading (the tap opens the part; no button of its own for VoiceOver),
 * the showcase shows it (Части → объект), DS §12 names it.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { component } from "@octo/design-tokens";

const read = (f: string) => readFileSync(join(__dirname, "..", f), "utf8");
const ui = read("src/ui/collapsible.tsx");

describe("Collapsible: the preview slot (#4022)", () => {
  it("the size is a token: 64 × 40", () => {
    expect(component.collapsible.preview).toEqual({ w: 64, h: 40 });
  });
  it("the preview sits inside the heading's Press (the tap opens), sized by the token, hidden from VoiceOver", () => {
    const press = ui.slice(ui.indexOf("<Press"), ui.indexOf("</Press>"));
    expect(press).toMatch(/testID=\{`\$\{testID\}-preview`\}/);
    expect(press).toMatch(/width: component\.collapsible\.preview\.w, height: component\.collapsible\.preview\.h/);
    expect(press).toMatch(/pointerEvents="none"/);
    expect(press).toMatch(/accessibilityElementsHidden/);
  });
  it("no preview — the heading as before (the rules unchanged)", () => {
    expect(ui).toMatch(/\{preview \? \(/);
    expect(ui).toMatch(/preview\?: ReactNode;/);
  });
  it("the showcase shows it", () => {
    expect(read("src/features/showcase/PartsObject.tsx")).toMatch(/testID="showcase-collapsible-preview"[\s\S]{0,80}preview=\{/);
  });
});
