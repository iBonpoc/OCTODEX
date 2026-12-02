/**
 * #3692 (decision 12.11, #638): the support address is hello@gorix.app — no `.example` placeholder anywhere in the app (screens,
 * i18n, config). Red before the fix (`support@gorix.example` in src/config/support.ts), green after.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SUPPORT_EMAIL, SUPPORT_PLACEHOLDER } from "../src/config/support";

const SRC = join(__dirname, "../src");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });

describe("unit:supportAddress — the real support address (#3692)", () => {
  it("the address is the one the founder chose, not a placeholder", () => {
    expect(SUPPORT_EMAIL).toBe("hello@gorix.app");
    expect(SUPPORT_PLACEHOLDER).toBe(false);
  });
  it("no e-mail on a reserved `.example` domain anywhere in src (screens, i18n, config)", () => {
    const bad = files(SRC).flatMap((f) => (/[\w.+-]+@[\w-]+(\.[\w-]+)*\.example\b/.test(readFileSync(f, "utf8")) ? [f.slice(SRC.length + 1)] : []));
    expect(bad).toEqual([]);
  });
});
