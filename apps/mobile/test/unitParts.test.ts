/** The unit tests run in parts side by side (founder 23.12.2026: «как мы можем ускорить работу»). Faster must not mean fewer: every part of the
 *  split runs, every workspace with tests is named, and a red or skipped part keeps «checks» from being green. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = new URL("../../../", import.meta.url);
const yml = readFileSync(new URL(".github/workflows/checks.yml", root), "utf8");
const job = (name: string) => new RegExp(`^  ${name}:\\n([\\s\\S]*?)(?=^  [a-z0-9-]+:\\n|(?![\\s\\S]))`, "m").exec(yml)?.[1] ?? "";

describe("checks.yml: unit tests in parts", () => {
  it("the matrix has every part of --shard=k/N", () => {
    const parts = /part: \[([\d, ]+)\]/.exec(job("unit"))![1]!.split(",").map(Number);
    const n = Number(/--shard=\$\{\{ matrix\.part \}\}\/(\d+)/.exec(job("unit"))![1]);
    expect(parts).toEqual(Array.from({ length: n }, (_, i) => i + 1));
  });
  it("every workspace with a test script is run: the app in «unit», the packages in «fast»", () => {
    const named = [...`${job("unit")}${job("fast")}`.matchAll(/-w (\S+)/g)].map((m) => m[1]);
    const have = ["apps", "packages"].flatMap((d) => readdirSync(new URL(`${d}/`, root)).map((n) => `${d}/${n}`))
      .filter((p) => existsSync(new URL(`${p}/package.json`, root)) && JSON.parse(readFileSync(new URL(`${p}/package.json`, root), "utf8")).scripts?.test);
    expect([...new Set(named)].sort()).toEqual(have.sort());
    expect(job("fast")).toContain("npm test --prefix design/gorix-ds");
  });
  it("«checks» waits for the parts and is green only when they are", () => {
    expect(job("checks")).toMatch(/needs: \[[^\]]*\bunit\b/);
    expect(job("checks")).toContain('[ "${{ needs.unit.result }}" = "success" ]');
  });
});
