import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { changedSince } from "./gitBase";

const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "gitbase-"));

/** a repository as CI's test job has it: no `origin/main`, the PR's base is a commit named in I18N_BASE */
function ciRepo() {
  const d = tmp();
  git(d, "init", "-q");
  fs.writeFileSync(path.join(d, "a.md"), "1\n");
  git(d, "add", "."); git(d, "commit", "-qm", "base");
  const base = git(d, "rev-parse", "HEAD");
  fs.mkdirSync(path.join(d, "design/gorix-ds"), { recursive: true });
  fs.writeFileSync(path.join(d, "design/gorix-ds/documents.md"), "x\n");
  git(d, "add", "."); git(d, "commit", "-qm", "the PR");
  return { d, base };
}

describe("the base a diff guard compares with (#5402)", () => {
  it("CI without origin/main: the PR's base from I18N_BASE, so the changed files are seen", () => {
    const { d, base } = ciRepo();
    expect(changedSince(d, { I18N_BASE: base, GITHUB_EVENT_NAME: "pull_request" })).toEqual(["design/gorix-ds/documents.md"]);
  });

  it("a PR with nothing to compare with is an error, never a silent pass; elsewhere — null", () => {
    const { d } = ciRepo();
    expect(() => changedSince(d, { GITHUB_EVENT_NAME: "pull_request" })).toThrow(/I18N_BASE/);
    expect(() => changedSince(d, { I18N_BASE: "0123456789012345678901234567890123456789", GITHUB_EVENT_NAME: "pull_request" })).toThrow(/I18N_BASE/);
    expect(changedSince(d, {})).toBeNull();
  });
});
