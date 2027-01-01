/** #5610: a full e2e run in parts — every spec in exactly one part, the parts equal by time, two processes per CI job. */
import { mkdtempSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const { split, timeOf } = require("../e2e/shard.cjs");
const { pairArgs, mark, runPair } = require("../e2e/pair.cjs");

const files: string[] = readdirSync(join(__dirname, "../e2e/specs")).filter((f) => f.endsWith(".cjs"));
const sum = (part: string[]) => part.reduce((a, f) => a + timeOf(f), 0);
/** the shards of the three parts of the matrix, as pair.cjs asks for them */
const shards = (k: number) => pairArgs([`--shard=${k}/3`]).map((a: string[]) => a[a.length - 1].slice("--shard=".length).split("/").map(Number));

describe("parts by time", () => {
  it("every spec is in exactly one part, for any number of parts", () => {
    for (const n of [1, 2, 3, 6]) expect(split(files, n).flat().sort()).toEqual([...files].sort());
  });

  it("the two processes of the three jobs of a view take every spec exactly once", () => {
    const six = split(files, 6);
    const taken = [1, 2, 3].flatMap((k) => shards(k).flatMap(([part, of]: number[]) => { expect(of).toBe(6); return six[part - 1]; }));
    expect(taken.sort()).toEqual([...files].sort());
  });

  it("the parts differ by no more than one spec", () => {
    for (const n of [3, 6]) {
      const sums = split(files, n).map(sum);
      expect(Math.max(...sums) - Math.min(...sums)).toBeLessThanOrEqual(Math.max(...files.map((f) => timeOf(f))));
      expect(Math.max(...sums)).toBeLessThan((sums.reduce((a: number, b: number) => a + b, 0) / n) * 1.02);
    }
  });

  it("the same list gives the same parts in any order; a new spec gets the average time and is not lost", () => {
    expect(split([...files].reverse(), 6)).toEqual(split(files, 6));
    const times = { "a.cjs": 10, "b.cjs": 2 };
    expect(timeOf("new.cjs", times)).toBe(6);
    expect(split(["a.cjs", "b.cjs", "new.cjs"], 2, times)).toEqual([["a.cjs"], ["b.cjs", "new.cjs"]]);
  });
});

/** a stand-in for run.cjs: writes what it was given; FAIL names the part that ends red, FLAKY — both report one flaky run */
const FAKE = `
const fs = require("node:fs"), path = require("node:path");
const part = process.argv.find((a) => a.startsWith("--shard=")).slice(8);
console.log("shard " + part);
console.log("::warning title=x::y");
if (process.env.FLAKY) fs.writeFileSync(path.join(process.env.E2E_OUT, "flaky.json"), JSON.stringify({ at: "t", runs: [{ tag: part }] }));
process.exitCode = process.env.FAIL === part ? 1 : 0;
`;

async function pair(env: Record<string, string>) {
  const out = mkdtempSync(join(tmpdir(), "pair-"));
  const runner = join(out, "fake.cjs");
  writeFileSync(runner, FAKE);
  const lines: string[] = [];
  const code = await runPair(["--no-build", "--shard=2/3"], { runner, out, env: { ...process.env, ...env }, write: (l: string) => lines.push(l) });
  return { code, out, lines };
}

describe("two processes in one job (e2e/pair.cjs)", () => {
  it("green only when both are; each has its own folder and log, its lines are marked", async () => {
    const ok = await pair({});
    expect(ok.code).toBe(0);
    expect(ok.lines).toContain("[1] shard 3/6");
    expect(ok.lines).toContain("[2] shard 4/6");
    expect(ok.lines).toContain("::warning title=x::y");
    expect(readFileSync(join(ok.out, "p1/run.log"), "utf8")).toContain("shard 3/6");
    expect(readFileSync(join(ok.out, "p2/run.log"), "utf8")).toContain("shard 4/6");
    expect(existsSync(join(ok.out, "flaky.json"))).toBe(false);
    for (const red of ["3/6", "4/6"]) expect((await pair({ FAIL: red })).code).toBe(1);
  });

  it("the flaky runs of both go into the one file CI uploads", async () => {
    const { out } = await pair({ FLAKY: "1" });
    expect(JSON.parse(readFileSync(join(out, "flaky.json"), "utf8")).runs).toEqual([{ tag: "3/6" }, { tag: "4/6" }]);
  });

  it("refuses to build the web app twice", async () => {
    await expect(runPair([])).rejects.toThrow("--no-build");
    expect(mark("x", 1)).toBe("[1] x");
  });
});
