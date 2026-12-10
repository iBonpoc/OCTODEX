/**
 * #4071: the scenario guard in `npm run check` (CHECKS §9 №90, №110, №157 — three times red only on CI). Locally there is no
 * BASE_SHA, and `scenarioGuard.cjs` without it skips silently; this wrapper gives it the branch's base with `origin/main`
 * (`git merge-base HEAD origin/main`) and returns its exit code. No `origin/main` (or no common history) — a loud warning and 0:
 * the check is not passed in silence, but a fresh clone without the remote branch is not stopped either.
 */
const { execFileSync, spawnSync } = require("node:child_process");
const path = require("node:path");

const cwd = process.env.SCENARIO_CWD || process.cwd();
const git = (...a) => execFileSync("git", a, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const skip = (why) => {
  console.log(`⚠ сторож сценариев пропущен: ${why} (git fetch origin main — и снова npm run check)`);
  process.exit(0);
};

let base;
try {
  git("rev-parse", "--verify", "-q", "origin/main");
} catch {
  skip("нет origin/main");
}
try {
  base = git("merge-base", "HEAD", "origin/main");
} catch {
  skip("нет общей истории с origin/main");
}
const r = spawnSync(process.execPath, [path.join(__dirname, "scenarioGuard.cjs")], { cwd, stdio: "inherit", env: { ...process.env, BASE_SHA: base, HEAD_SHA: "HEAD" } });
process.exit(r.status ?? 1);
