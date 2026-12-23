import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * One design system (rule 32): nothing else in the repository may carry its name, and no old folder may hold a file a chat loads by
 * itself (a nested CLAUDE.md / AGENTS.md) — an archive read as a rule brings the old look back (founder, 23.12.2026, #5087).
 */
const ROOT = path.join(__dirname, "..", "..", "..");
const LIVE = "design/gorix-ds/GORIX-DS.md";
const SELF_LOADED = ["CLAUDE.md", "AGENTS.md", "SKILL.md"];

const walk = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const twins = (files: readonly string[]): string[] =>
  files.filter((f) => f !== LIVE && (path.posix.basename(f) === "GORIX-DS.md" || path.posix.basename(f) === "DESIGN-SYSTEM.md" || SELF_LOADED.includes(path.posix.basename(f))));

const files = ["design", "docs"].flatMap((d) => walk(path.join(ROOT, d))).map((f) => path.relative(ROOT, f).split(path.sep).join("/"));

describe("one design system", () => {
  it("no second GORIX-DS.md and no self-loaded rules in design/ and docs/", () => {
    expect(files).toContain(LIVE);
    expect(twins(files)).toEqual([]);
  });
  it("every document of design/archive says in its first line that it is not a rule", () => {
    const old = files.filter((f) => f.startsWith("design/archive/") && f.endsWith(".md"));
    expect(old.length).toBeGreaterThan(0);
    expect(old.filter((f) => !/не правил/i.test(fs.readFileSync(path.join(ROOT, f), "utf8").split("\n")[0]!))).toEqual([]);
  });
  it("the check catches a twin (it does not pass idly)", () => {
    expect(twins([LIVE, "design/archive/x/GORIX-DS.md", "docs/old/CLAUDE.md", "docs/a.md"])).toEqual(["design/archive/x/GORIX-DS.md", "docs/old/CLAUDE.md"]);
  });
});
