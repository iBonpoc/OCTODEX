/** #5107 (founder 23.12: «зачем их хранить?»): a PR does not add pictures to git outside the folders where the code or a decision needs them. */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const SCRIPT = path.join(__dirname, "../../../scripts/imageGuard.cjs");
const { decide } = require(SCRIPT) as { decide: (added: string[]) => string[] };

describe("image guard (#5107)", () => {
  it("a screenshot outside the allowed folders is refused, whatever the case of its extension", () => {
    const bad = ["shots/4770/a.png", "docs/specs/img/x.JPG", "docs/audit/img/1/b.jpeg", "docs/prototypes/c.webp", "notes/run.mp4", "apps/mobile/e2e/out/d.png"];
    expect(decide(bad)).toEqual(bad);
  });
  it("app assets, e2e references, DS pictures and docs/design are allowed; other files are not looked at", () => {
    expect(
      decide([
        "apps/mobile/assets/brand/icon.png",
        "apps/mobile/public/icon-192.png",
        "apps/mobile/e2e/visual/ref/home-dark.png",
        "design/gorix-ds/img/a.png",
        "docs/design/2026-12-23-cards/job.jpg",
        "docs/specs/90-x.md",
        "design/gorix-ds/tokens/mark.svg",
      ]),
    ).toEqual([]);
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
    put("docs/design/kept.png", "kept");
    const base = commit();
    put("docs/old.png", "2");
    const edited = commit();
    expect(run(base).status).toBe(0);
    fs.renameSync(path.join(dir, "docs/design/kept.png"), path.join(dir, "docs/снимок.png"));
    commit();
    const r = run(edited);
    expect(r.status).toBe(1);
    expect(r.stdout).toContain("docs/снимок.png");
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
