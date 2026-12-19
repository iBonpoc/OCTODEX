/**
 * #4741 мера 2: a task labelled «до-1.0» gets the milestone «Запуск 1.0» by itself, so Rule 22 (scripts/rule22.cjs) never
 * fails on "task not in the milestone". `needsMilestone` is pure; the CLI part is run by .github/workflows/milestone-auto.yml
 * on `issues: labeled/opened` (ISSUE_NUMBER, GITHUB_REPOSITORY, GH_TOKEN with issues: write). Pull requests are never touched.
 */
const LABEL = "до-1.0";
const MILESTONE = "Запуск 1.0";
const SKIP_LABEL = "после-1.0";

/** issue: {labels: string[], milestone?: string|null, pull_request?: boolean} -> true when the milestone must be set */
function needsMilestone(issue) {
  if (!issue || issue.pull_request) return false;
  if (issue.milestone) return false; // never move a task out of another milestone
  if ((issue.labels || []).includes(SKIP_LABEL)) return false;
  return (issue.labels || []).includes(LABEL);
}

/** the command that fixes a task by hand (printed by rule22.cjs) */
const MILESTONE_NUMBER = 1; // «Запуск 1.0» (checked with `gh api repos/<repo>/milestones`); cloud chats allow only `gh api`, not `gh issue edit`
const fixCommand = (n, repo = "ibonpoc/octodex") => `env -u GH_TOKEN gh api -X PATCH repos/${repo}/issues/${n} -F milestone=${MILESTONE_NUMBER}`;

module.exports = { LABEL, MILESTONE, SKIP_LABEL, needsMilestone, fixCommand, MILESTONE_NUMBER };

if (require.main === module) {
  const { execFileSync } = require("node:child_process");
  const repo = process.env.GITHUB_REPOSITORY;
  const n = process.env.ISSUE_NUMBER;
  const api = (p, extra = []) => JSON.parse(execFileSync("gh", ["api", ...extra, p], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }) || "null");
  const i = api(`repos/${repo}/issues/${n}`);
  const issue = { labels: i.labels.map((l) => (typeof l === "string" ? l : l.name)), milestone: i.milestone?.title ?? null, pull_request: !!i.pull_request };
  if (!needsMilestone(issue)) { console.log(`#${n}: nothing to do`); process.exit(0); }
  const ms = api(`repos/${repo}/milestones?state=all&per_page=100`).find((m) => m.title === MILESTONE);
  if (!ms) { console.log(`::error::milestone «${MILESTONE}» not found`); process.exit(1); }
  execFileSync("gh", ["api", "-X", "PATCH", `repos/${repo}/issues/${n}`, "-F", `milestone=${ms.number}`], { stdio: "inherit" });
  console.log(`#${n}: milestone «${MILESTONE}» set`);
}
