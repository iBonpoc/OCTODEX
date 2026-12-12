/** e2e 149 (CI 08.11): a blob: of another page is dead — never loaded; one of this page, a file and an https address are.
 *  #516: the module has no copy of the rule — a measurement's photo goes by the core's `features/photoUri` (one rule, it survives a reload). */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { liveUri, madeHere } from "../src/features/photoUri";

describe("liveUri", () => {
  it("a blob: made on this page loads; one from before a reload does not; files and server addresses do", () => {
    madeHere("blob:http://x/1");
    expect(liveUri("blob:http://x/1")).toBe("blob:http://x/1");
    expect(liveUri("blob:http://x/old")).toBeUndefined();
    expect(liveUri("file:///var/photo.jpg")).toBe("file:///var/photo.jpg");
    expect(liveUri("https://cdn/x.jpg")).toBe("https://cdn/x.jpg");
    expect(liveUri(undefined)).toBeUndefined();
    expect(liveUri("blob:http://x/1", new Set())).toBeUndefined();
  });
});

describe("#516: Gutters uses the core's photo rule, no copy of its own", () => {
  const src = (p: string) => join(__dirname, "..", "src", p);
  it("no modules/gutters/photoUri.ts", () => expect(existsSync(src("modules/gutters/photoUri.ts"))).toBe(false));
  it("the measurement's data and photos import @/features/photoUri", () => {
    expect(readFileSync(src("modules/gutters/data.ts"), "utf8")).toContain('from "@/features/photoUri"');
    expect(readFileSync(src("modules/gutters/draw/Photos.tsx"), "utf8")).toContain('from "@/features/photoUri"');
  });
});
