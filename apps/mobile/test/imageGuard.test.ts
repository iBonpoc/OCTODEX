/** #5107 (founder 23.12: «зачем их хранить?»): a PR does not add pictures to git outside the folders where the code or a decision needs them. */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const SCRIPT = path.join(__dirname, "../../../scripts/imageGuard.cjs");
const { decide, approvedProblems, MAX_APPROVED } = require(SCRIPT) as {
  decide: (added: string[]) => string[];
  approvedProblems: (added: string[], sizeOf: (p: string) => number, texts: string[]) => string[];
  MAX_APPROVED: number;
};

describe("image guard (#5107)", () => {
  it("a screenshot outside the allowed folders is refused, whatever the case of its extension", () => {
    const bad = ["shots/4770/a.png", "docs/specs/img/x.JPG", "docs/audit/img/1/b.jpeg", "docs/prototypes/c.webp", "notes/run.mp4", "apps/mobile/e2e/out/d.png"];
    expect(decide(bad)).toEqual(bad);
  });
  it("app assets, e2e references, DS pictures and docs/design/approved are allowed; other files are not looked at", () => {
    expect(
      decide([
        "apps/mobile/assets/brand/icon.png",
        "apps/mobile/public/icon-192.png",
        "apps/mobile/e2e/visual/ref/home-dark.png",
        "design/gorix-ds/img/a.png",
        "docs/design/approved/5107/job.jpg",
        "docs/specs/90-x.md",
        "design/gorix-ds/tokens/mark.svg",
      ]),
    ).toEqual([]);
  });

  it("the rest of docs/design is closed: only the founder's accepted pictures, in approved/", () => {
    const bad = ["docs/design/2026-12-23-cards/job.jpg", "docs/design/a.png"];
    expect(decide(bad)).toEqual(bad);
  });

  it("approved/: a task folder, webp or jpg, up to 300 KB, linked from the DS or a spec", () => {
    const ok = "docs/design/approved/5107/home.webp";
    const link = ["![](../design/approved/5107/home.webp)"];
    expect(MAX_APPROVED).toBe(300 * 1024);
    expect(approvedProblems([ok, "apps/mobile/assets/big.png"], () => MAX_APPROVED, link)).toEqual([]);
    expect(approvedProblems([ok], () => MAX_APPROVED + 1, link).join()).toContain("300");
    expect(approvedProblems([ok], () => 1, ["no link"]).join()).toContain("ссылк");
    expect(approvedProblems(["docs/design/approved/home.webp"], () => 1, ["approved/home.webp"]).join()).toContain("номер задачи");
    expect(approvedProblems(["docs/design/approved/5107/a.png"], () => 1, ["approved/5107/a.png"]).join()).toContain("webp");
    expect(approvedProblems(["docs/design/approved/5107/README.md"], () => 1, [])).toEqual([]);
  });

  it("the run: a new or moved picture is red; an edited old one is not", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "img-"));
    const git = (...a: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: dir, encoding: "utf8" }).trim();
    const put = (f: string, body: string) => {
      fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
      fs.writeFileSync(path.join(dir, f), body);
    };
    const commit = () => (git("add", "-A"), git("commit", "-qm", "c"), git("rev-parse", "HEAD"));
    const run = (base: string) => spawnSync(process.execPath, [SCRIPT], { cwd: dir, encoding: "utf8", env: { ...process.env, BASE_SHA: base, HEAD_SHA: "HEAD" } });
    git("init", "-q");
    put("docs/old.png", "1");
    put("docs/design/approved/1/kept.jpg", "kept");
    const base = commit();
    put("docs/old.png", "2");
    const edited = commit();
    expect(run(base).status).toBe(0);
    fs.renameSync(path.join(dir, "docs/design/approved/1/kept.jpg"), path.join(dir, "docs/снимок.png"));
    commit();
    const r = run(edited);
    expect(r.status).toBe(1);
    expect(r.stdout).toContain("docs/снимок.png");
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("approved/ in the run: documents over 1 MiB are read, and a swapped picture is checked again", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "img-"));
    const git = (...a: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: dir, encoding: "utf8" }).trim();
    const put = (f: string, body: string) => {
      fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
      fs.writeFileSync(path.join(dir, f), body);
    };
    const commit = () => (git("add", "-A"), git("commit", "-qm", "c"), git("rev-parse", "HEAD"));
    const run = (base: string) => spawnSync(process.execPath, [SCRIPT], { cwd: dir, encoding: "utf8", env: { ...process.env, BASE_SHA: base, HEAD_SHA: "HEAD" } });
    git("init", "-q");
    put("design/gorix-ds/GORIX-DS.md", "approved/1/a.webp\n" + "x".repeat(2 * 1024 * 1024));
    const base = commit();
    put("docs/design/approved/1/a.webp", "small");
    const added = commit();
    const ok = run(base);
    expect(ok.stderr).toBe("");
    expect(ok.status).toBe(0);
    put("docs/design/approved/1/a.webp", "x".repeat(MAX_APPROVED + 1));
    commit();
    const big = run(added);
    expect(big.status).toBe(1);
    expect(big.stdout).toContain("300");
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
