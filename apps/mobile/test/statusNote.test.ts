/** unit:statusNote — #5151 (#4344, DS §13.2 «решение рядом»): StatusNote carries its one way out; the places that drew a warning by hand use it. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const src = (p: string) => readFileSync(join(__dirname, "..", "src", p), "utf8");

describe("StatusNote: a button under the words", () => {
  const note = src("ui/statusNote.tsx");
  it("`action` is the shared secondary Button with its label, press and testID", () => {
    expect(note).toMatch(/action\?: \{ label: string; onPress: \(\) => void; testID\?: string \}/);
    expect(note).toMatch(/<Button label=\{action\.label\} variant="secondary" onPress=\{action\.onPress\} testID=\{action\.testID\} \/>/);
  });
  it("without `action` the note is the line alone", () => expect(note).toMatch(/if \(!action\) return line;/));
  it("the request page and the storage screen say their error with it", () => {
    for (const f of ["app/f/[token].tsx", "features/StorageReadError.tsx"]) {
      expect(src(f), f).toMatch(/<StatusNote tone="bad"[^\n]* action=\{\{/);
    }
  });
});
