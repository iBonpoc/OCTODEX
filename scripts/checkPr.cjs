/**
 * #4741 мера 1: `npm run check:pr` — the process and source guards that CI runs on a PR, run by the author BEFORE the push:
 * numbers (numbersGuard), scenarios (scenarioGuard), Rule 22 (rule22), and the source guards in unit tests (docsLibrary,
 * nestedRadius, leaveGuardForms, serverCatalog, migrationGuard). The pre-push hook (scripts/hooks/pre-push) calls it with --hook.
 * Rule 22 needs the task: --task N, else the open PR of the branch, else the number at the end of the branch name.
 * Pure parts (`taskFromBranch`, `hookDecision`, `GUARD_TESTS`) are tested in apps/mobile/test/checkPr.test.ts.
 */
/** `npm test` (vitest) does NOT check types: a type error in a test went red in CI on #4769 (19.12). check:pr runs `npm run typecheck`
 *  too (~40 s); CHECK_PR_TYPES=0 skips it for a quick push of a docs-only change */
const typesEnabled = (env) => env.CHECK_PR_TYPES !== "0";

const GUARD_TESTS = ["docsLibrary", "nestedRadius", "leaveGuardForms", "serverCatalog", "migrationGuard"];

/** "claude/cards-logic-4692" -> 4692; no trailing number -> null */
function taskFromBranch(branch) {
  const m = /-(\d{3,5})$/.exec(String(branch || ""));
  return m ? Number(m[1]) : null;
}

/** What the pre-push hook does: {action: "run"|"skip"|"allow", message} */
function hookDecision({ branch, deleting, hasModules, override }) {
  if (deleting) return { action: "skip", message: "" };
  if (!/^claude\//.test(branch || "")) return { action: "skip", message: "" };
  if (override) return { action: "allow", message: `PUSH_OVERRIDE: check:pr пропущен (${override}); причина записана в .git/push-override.log`, log: true };
  if (!hasModules) return { action: "allow", message: "check:pr пропущен: нет node_modules — выполните `npm install` в корне, затем `npm run check:pr` (пуш не заблокирован)." };
  return { action: "run", message: "" };
}

/** where Rule 22 gets its task: the branch's open PR, a task number, or nowhere (the first push is always before the PR: only a warning) */
function rule22Source({ pr, task }) {
  return pr ? "pr" : task ? "task" : "none";
}

module.exports = { typesEnabled, GUARD_TESTS, taskFromBranch, hookDecision, rule22Source };

if (require.main === module) {
  const { spawnSync, execFileSync } = require("node:child_process");
  const fs = require("node:fs");
  const path = require("node:path");
  const root = path.resolve(__dirname, "..");
  const argv = process.argv.slice(2);
  const hook = argv.includes("--hook");
  const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const tryGit = (...a) => { try { return git(...a); } catch { return ""; } };
  const hasModules = fs.existsSync(path.join(root, "node_modules/.bin/vitest")) || fs.existsSync(path.join(root, "apps/mobile/node_modules/.bin/vitest"));
  const branch = process.env.CHECK_PR_BRANCH || tryGit("rev-parse", "--abbrev-ref", "HEAD");

  if (hook) {
    const d = hookDecision({ branch, deleting: process.env.PUSH_DELETING === "1", hasModules, override: process.env.PUSH_OVERRIDE });
    if (d.message) console.error(`[pre-push] ${d.message}`);
    if (d.log) fs.appendFileSync(path.join(root, ".git/push-override.log"), `${new Date().toISOString()} ${branch} ${process.env.PUSH_OVERRIDE}\n`);
    if (d.action !== "run") process.exit(0);
  } else if (!hasModules) {
    console.error("check:pr: нет node_modules — выполните `npm install` в корне и повторите.");
    process.exit(1);
  }

  tryGit("fetch", "-q", "origin", "main");
  const base = tryGit("merge-base", "origin/main", "HEAD");
  if (!base) { console.error("check:pr: нет origin/main — выполните `git fetch origin main`."); process.exit(hook ? 0 : 1); }
  const failures = [];
  const step = (name, cmd, args, env = {}, cwd = root) => {
    console.log(`\n▶ ${name}`);
    const r = spawnSync(cmd, args, { cwd, stdio: "inherit", env: { ...process.env, BASE_SHA: base, HEAD_SHA: "HEAD", ...env } });
    if (r.status !== 0) failures.push(name);
  };

  step("numbers (e2e/migration numbers unique)", process.execPath, ["scripts/numbersGuard.cjs"]);
  step("scenarios (С1 ДАНО/КОГДА/ТОГДА in new spec sections)", process.execPath, ["scripts/scenarioGuard.cjs"]);

  // Rule 22: the task from --task, the branch's open PR, or the branch name; no gh / no task — told, not blocked
  const files = tryGit("diff", "--name-only", base, "HEAD").split("\n").filter(Boolean);
  const repo = process.env.GITHUB_REPOSITORY || (/github\.com[:/]([^/]+\/[^/.]+)/.exec(tryGit("remote", "get-url", "origin")) || [])[1];
  // cloud chats: only `env -u GH_TOKEN gh api` works; elsewhere plain `gh` (the first form fails without `env`/with another auth)
  const ghRun = (cmd, a) => JSON.parse(execFileSync(cmd, a, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) || "null");
  const ghApi = (p) => { try { return ghRun("env", ["-u", "GH_TOKEN", "gh", "api", p]); } catch { try { return ghRun("gh", ["api", p]); } catch { return null; } } };
  const runRule22 = async () => {
    console.log("\n▶ rule 22 (task of the stage / milestone «Запуск 1.0»)");
    if (!repo || ghApi(`repos/${repo}`) === null) return console.log("rule 22 не проверено: gh не отвечает (CI проверит)");
    const pr = (ghApi(`repos/${repo}/pulls?head=${repo.split("/")[0]}:${branch}&state=open`) || [])[0];
    const task = Number(arg("--task")) || taskFromBranch(branch);
    if (rule22Source({ pr, task }) === "none") return console.log("rule 22 не проверено: у ветки ещё нет PR и в имени нет номера задачи (первый пуш до PR — норма); `npm run check:pr -- --task N` проверит. CI проверит после PR.");
    const res = await require("./rule22.cjs").decide({
      body: pr ? pr.body : `Closes #${task}`, prLabels: pr ? pr.labels.map((l) => l.name) : [], files,
      getIssue: async (n) => { const i = ghApi(`repos/${repo}/issues/${n}`); return i && !i.pull_request ? { labels: i.labels.map((l) => (typeof l === "string" ? l : l.name)), milestone: i.milestone?.title ?? null } : null; },
      getParent: async (n) => { const p = ghApi(`repos/${repo}/issues/${n}/parent`); return p ? p.number : null; },
    });
    if (res.ok) return console.log(res.skip ? `skipped: ${res.skip}` : res.message);
    console.log(`✖ ${res.message}`);
    failures.push("rule 22");
  };

  runRule22().then(() => {
    step(`source guards (${GUARD_TESTS.join(", ")})`, "npx", ["vitest", "run", ...GUARD_TESTS.map((t) => `test/${t}.test.ts`)], {}, path.join(root, "apps/mobile"));
    if (typesEnabled(process.env)) step("types (tsc, ~40 s; CHECK_PR_TYPES=0 skips)", "npm", ["run", "typecheck"]);
    else console.log("\n▶ types: skipped (CHECK_PR_TYPES=0)");
    if (failures.length) {
      console.error(`\ncheck:pr ✖ упало: ${failures.join("; ")}. Исправьте до пуша (CHECKS.md §9). Обход — PUSH_OVERRIDE=причина (записывается).`);
      process.exit(1);
    }
    console.log("\ncheck:pr ✔ все сторожа процесса зелёные");
  });
}
