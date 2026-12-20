/**
 * #3220 (founder 30.11.2026, fast mode until the launch): every green push to main releases the database and the WEB app
 * (gorix.expo.app — the founder looks in Safari); the phone update (EAS Update, channel preview — what the TestFlight build
 * takes) goes out only as a batch: by hand (workflow_dispatch) and, #3906, once a day after the NIGHTLY full matrix — only when
 * it is green and exactly the commit it checked (workflow_run.head_sha), only when the app changed since the last batch (tag
 * `released-native`). The web never goes back: a nightly commit older than the live web goes to the phone only.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const rel = readFileSync(join(__dirname, "..", "..", "..", ".github", "workflows", "release.yml"), "utf8");
const job = (name: string) => {
  const m = rel.match(new RegExp(`^  ${name}:\\n([\\s\\S]*?)(?=^  [a-z0-9-]+:\\n|(?![\\s\\S]))`, "m"));
  if (!m) throw new Error(`job ${name} not found in release.yml`);
  return m[1];
};
const step = (j: string, name: string) => {
  const i = j.indexOf(`- name: ${name}`);
  if (i < 0) throw new Error(`step ${name} not found`);
  const next = j.indexOf("\n      - ", i + 1);
  return j.slice(i, next < 0 ? undefined : next);
};

describe("release.yml: the web app on every green push, the phone update in a TestFlight batch (#3220)", () => {
  it("starts after Checks of main and by hand; no clock of its own (#3906: a clock sent a commit the nightly never saw)", () => {
    expect(rel).toMatch(/workflow_run:\n\s+workflows: \[Checks\]/);
    expect(rel).toMatch(/\n  workflow_dispatch:\n/);
    expect(rel).not.toMatch(/^\s+schedule:/m);
    expect(rel).not.toMatch(/- cron:/);
  });
  it("the phone update and its check run only in a batch; the web app, its tag and the database only with web=true", () => {
    const p = job("publish");
    expect(step(p, "Publish the Expo Go update (channel preview)")).toContain("if: needs.gate.outputs.native == 'true'");
    expect(step(p, "Check that Expo serves the new update")).toContain("if: needs.gate.outputs.native == 'true'");
    expect(step(p, "Mark this commit the last TestFlight batch (tag `released-native`)")).toContain("if: needs.gate.outputs.native == 'true'");
    for (const s of ["Build the web app", "Deploy the web app (production)", "Mark this commit released (tag `released`)"])
      expect(step(p, s)).toContain("if: needs.gate.outputs.web == 'true'");
    expect(job("migrate")).toContain("if: needs.gate.outputs.go == 'true' && needs.gate.outputs.web == 'true'");
    // a failed migration still stops the publish; skipped only in the phone-only batch
    expect(p).toContain("needs.migrate.result == 'success' || (needs.migrate.result == 'skipped' && needs.gate.outputs.web != 'true')");
  });
  it("the database still goes before the app: publish needs migrate", () => {
    expect(job("publish")).toMatch(/needs: \[gate, migrate\]/);
  });
});

/**
 * The gate itself, run for real (#3906): its script from release.yml in bash against a throwaway git repo with `origin/main`
 * and the tags `released` / `released-native`. Commits: O (app, an old batch) → A (app) → B (app) → C (docs).
 */
const gateScript = () => {
  const g = job("gate");
  const m = g.match(/- id: g\n[\s\S]*?run: \|\n([\s\S]*)$/);
  if (!m) throw new Error("the gate step g has no run block");
  return m[1].split("\n").map((l) => l.replace(/^ {10}/, "")).join("\n");
};
const git = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
function repo() {
  const d = mkdtempSync(join(tmpdir(), "gate-"));
  git(d, "init", "-q", "-b", "work");
  git(d, "config", "user.email", "t@t");
  git(d, "config", "user.name", "t");
  const commit = (file: string) => { writeFileSync(join(d, file), file + Math.random()); git(d, "add", "."); git(d, "commit", "-qm", file); return git(d, "rev-parse", "HEAD"); };
  const O = commit("app-o.ts");
  const A = commit("app-a.ts");
  const B = commit("app-b.ts");
  const C = commit("notes.md");
  return { d, O, A, B, C };
}
type Ev = { event_name: "workflow_run" | "workflow_dispatch"; ev?: string; res?: string; head?: string; title?: string; runs?: [string, string | null][] | "fail" };
function runGate(d: string, main: string, tags: Record<string, string>, e: Ev) {
  git(d, "update-ref", "refs/remotes/origin/main", main);
  for (const [t, sha] of Object.entries(tags)) git(d, "tag", "-f", t, sha);
  const vals: Record<string, string> = {
    "github.event_name": e.event_name,
    "github.event.workflow_run.head_sha": e.head ?? "",
    "github.event.workflow_run.event": e.ev ?? "",
    "github.event.workflow_run.conclusion": e.res ?? "",
  };
  const script = gateScript().replace(/\$\{\{ ([^}]+?) \}\}/g, (_, k: string) => {
    if (!(k in vals)) throw new Error(`unknown expression ${k}`);
    return vals[k];
  });
  const out = join(d, ".out");
  writeFileSync(out, "");
  // a fake gh (#4881): the push Checks runs of a newer app commit (status, conclusion) from FAKE_JSON; the script's own `--jq` filter is run by
  // real jq on it; "fail" = GitHub unreadable. Default: one run in progress
  mkdirSync(join(d, ".bin"));
  const runs = e.runs ?? [["in_progress", null]];
  writeFileSync(join(d, ".bin", "runs.json"), JSON.stringify({ workflow_runs: runs === "fail" ? [] : runs.map(([status, conclusion]) => ({ status, conclusion })) }));
  writeFileSync(join(d, ".bin", "gh"), `#!/bin/bash\n[ "${runs === "fail" ? "1" : ""}" = "1" ] && exit 1\nwhile [ $# -gt 0 ]; do [ "$1" = "--jq" ] && { shift; expr="$1"; }; shift; done\njq -r "$expr" "${join(d, ".bin", "runs.json")}"\n`, { mode: 0o755 });
  const log = execFileSync("bash", ["-e", "-c", script], { cwd: d, encoding: "utf8", env: { ...process.env, PATH: `${join(d, ".bin")}:${process.env.PATH}`, GITHUB_REPOSITORY: "o/r", GITHUB_OUTPUT: out, GH_REF: "refs/heads/main", GH_TOKEN: "x", RUN_TITLE: e.title ?? "" } });
  const o = Object.fromEntries(readFileSync(out, "utf8").trim().split("\n").filter(Boolean).map((l) => l.split("=") as [string, string]));
  return { ...o, log };
}

describe("release.yml gate, run for real: the TestFlight batch = the commit the green nightly checked (#3906)", () => {
  it("a green nightly on A while main is already at B: the phone gets A (not B), the web stays at B", () => {
    const { d, O, A, B } = repo();
    try {
      const r = runGate(d, B, { released: B, "released-native": O }, { event_name: "workflow_run", ev: "schedule", res: "success", head: A });
      expect(r).toMatchObject({ go: "true", sha: A, native: "true", web: "false" });
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
  it("a red nightly sends nothing", () => {
    const { d, B } = repo();
    try {
      expect(runGate(d, B, {}, { event_name: "workflow_run", ev: "schedule", res: "failure", head: B })).toMatchObject({ go: "false" });
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
  it("a green nightly on the commit already out on the phone and the web: nothing goes", () => {
    const { d, B } = repo();
    try {
      expect(runGate(d, B, { released: B, "released-native": B }, { event_name: "workflow_run", ev: "schedule", res: "success", head: B })).toMatchObject({ go: "false" });
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
  it("a green nightly where only docs changed since the last batch: no phone update", () => {
    const { d, B, C } = repo();
    try {
      const r = runGate(d, C, { released: C, "released-native": B }, { event_name: "workflow_run", ev: "schedule", res: "success", head: C });
      expect(r).toMatchObject({ go: "false" });
      expect(r.log).toContain("only docs since the last one");
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
  it("a green nightly that also catches a missed web release: phone and web together", () => {
    const { d, A, B } = repo();
    try {
      expect(runGate(d, B, { released: A, "released-native": A }, { event_name: "workflow_run", ev: "schedule", res: "success", head: B })).toMatchObject({ go: "true", sha: B, native: "true", web: "true" });
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
  it("a green push of main: the web only, never the phone", () => {
    const { d, A, B } = repo();
    try {
      expect(runGate(d, B, { released: A, "released-native": A }, { event_name: "workflow_run", ev: "push", res: "success", head: B })).toMatchObject({ go: "true", sha: B, native: "false", web: "true" });
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
  // #4881 (20.12): merges came faster than a Checks run; the waiting run of the newer commit was replaced (cancelled), so the green older
  // commit was skipped as «a newer app commit releases itself» and the site stood still for 1.5 h
  it("a green push on A while the newer app commit B has NO live Checks (cancelled/red): A goes out", () => {
    const { d, A, B, O } = repo();
    try {
      const r = runGate(d, B, { released: O, "released-native": O }, { event_name: "workflow_run", ev: "push", res: "success", head: A, runs: [["completed", "cancelled"]] });
      expect(r).toMatchObject({ go: "true", sha: A, native: "false", web: "true" });
      expect(r.log).toContain("releasing this green commit");
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
  it("a green push on A while B's Checks are running: B releases itself, A stays", () => {
    const { d, A, B, O } = repo();
    try {
      const r = runGate(d, B, { released: O, "released-native": O }, { event_name: "workflow_run", ev: "push", res: "success", head: A, runs: [["in_progress", null]] });
      expect(r).toMatchObject({ go: "false" });
      expect(r.log).toContain("a newer app commit on main releases itself");
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
  it("a newer app commit that is only WAITING (queued/pending — the next merge replaces it) does not hold A back: A goes out (shift 62, same day)", () => {
    const { d, A, B, O } = repo();
    try {
      const r = runGate(d, B, { released: O, "released-native": O }, { event_name: "workflow_run", ev: "push", res: "success", head: A, runs: [["queued", null], ["pending", null]] });
      expect(r).toMatchObject({ go: "true", sha: A, web: "true" });
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
  it("a newer app commit whose Checks went RED releases nothing: A goes out; a GREEN one releases itself: A stays", () => {
    const { d, A, B, O } = repo();
    try {
      expect(runGate(d, B, { released: O, "released-native": O }, { event_name: "workflow_run", ev: "push", res: "success", head: A, runs: [["completed", "failure"]] })).toMatchObject({ go: "true", sha: A });
    } finally { rmSync(d, { recursive: true, force: true }); }
    const r2 = repo();
    try {
      expect(runGate(r2.d, r2.B, { released: r2.O, "released-native": r2.O }, { event_name: "workflow_run", ev: "push", res: "success", head: r2.A, runs: [["completed", "success"]] })).toMatchObject({ go: "false" });
    } finally { rmSync(r2.d, { recursive: true, force: true }); }
  });
  it("GitHub unreadable: the old rule (a newer app commit releases itself) — never a release by guess", () => {
    const { d, A, B, O } = repo();
    try {
      expect(runGate(d, B, { released: O, "released-native": O }, { event_name: "workflow_run", ev: "push", res: "success", head: A, runs: "fail" })).toMatchObject({ go: "false" });
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
  it("newer commits that are only docs never hold the release back", () => {
    const { d, B, C, O } = repo();
    try {
      expect(runGate(d, C, { released: O, "released-native": O }, { event_name: "workflow_run", ev: "push", res: "success", head: B, runs: [["completed", "cancelled"]] })).toMatchObject({ go: "true", sha: B, web: "true" });
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
  it("the web never goes back: a green older commit already behind the released tag does not go out", () => {
    const { d, A, B } = repo();
    try {
      expect(runGate(d, B, { released: B, "released-native": B }, { event_name: "workflow_run", ev: "push", res: "success", head: A, runs: [["completed", "cancelled"]] })).toMatchObject({ go: "false" });
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
  // #4506: the nightly starts at 10:17 UTC as a dispatch of Checks titled «Checks · nightly» (nightly=true) — the batch as after the cron
  it("a green nightly dispatch (titled «Checks · nightly») on A: the phone gets A, as after the cron", () => {
    const { d, O, A, B } = repo();
    try {
      const r = runGate(d, B, { released: B, "released-native": O }, { event_name: "workflow_run", ev: "workflow_dispatch", title: "Checks · nightly", res: "success", head: A });
      expect(r).toMatchObject({ go: "true", sha: A, native: "true", web: "false" });
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
  it("a green full run by hand (a dispatch without nightly) releases nothing — the batch by hand is Release → Run workflow", () => {
    const { d, O, B } = repo();
    try {
      const r = runGate(d, B, { released: O, "released-native": O }, { event_name: "workflow_run", ev: "workflow_dispatch", title: "Checks", res: "success", head: B });
      expect(r).toMatchObject({ go: "false" });
      expect(r.log).toContain("checks event workflow_dispatch");
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
  it("by hand: the whole of current main, phone included", () => {
    const { d, B } = repo();
    try {
      expect(runGate(d, B, { released: B, "released-native": B }, { event_name: "workflow_dispatch" })).toMatchObject({ go: "true", sha: B, native: "true", web: "true" });
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
});
