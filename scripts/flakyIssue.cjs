/**
 * #4741 мера Г2: a flaky e2e spec (green only on the retry, apps/mobile/e2e/flaky.cjs) never goes quiet: ONE task per spec
 * «мигалка e2e: <спека>» (open, found by its exact title), labels nightly-red + до-1.0, milestone «Запуск 1.0»; a repeat is a
 * counter COMMENT, never a second task. `collect`, `decide` and `commentFor` are pure; the CLI reads the flaky.json files the
 * e2e jobs uploaded (dir argument), and talks to GitHub through `gh api` (GH_TOKEN with issues: write, the PR's repository only).
 */
const TITLE_PREFIX = "мигалка e2e: ";
const LABELS = ["nightly-red", "до-1.0"];
const MILESTONE = "Запуск 1.0";
const MARK = "🔁 Мигалка снова";

/** text from a log goes into a PUBLIC task as a code span: a bare «@390» / «@name» would notify other accounts (security-check #4771) */
const code = (t) => `\`${String(t ?? "").replace(/[`\r\n]+/g, " ").trim()}\``;

/** [{runs:[{tag, firstError}]}, …] (the content of every flaky.json) -> [{spec, tags:[], firstError}] one per spec, by name */
function collect(files) {
  const bySpec = new Map();
  for (const f of files) for (const r of f.runs ?? []) {
    const spec = String(r.tag).split(" @")[0];
    const e = bySpec.get(spec) ?? { spec, tags: [], firstError: String(r.firstError ?? "").split("\n")[0].slice(0, 200) };
    if (!e.tags.includes(r.tag)) e.tags.push(r.tag);
    bySpec.set(spec, e);
  }
  return [...bySpec.values()].sort((a, b) => a.spec.localeCompare(b.spec));
}

const titleOf = (spec) => `${TITLE_PREFIX}${spec}`;

/** the text of a counter comment; `<!-- flaky-run:ID -->` makes a re-run of the same workflow run a no-op */
function commentFor({ entry, pr, runId, runUrl, count }) {
  return `${MARK} (№${count}): ${entry.tags.map(code).join("; ")}\nPR #${pr}, [прогон](${runUrl}). Первая ошибка: ${entry.firstError ? code(entry.firstError) : "—"}\n<!-- flaky-run:${runId} -->`;
}

/** entry + the open task with that exact title (or null) + its comments' texts -> what to do */
function decide({ entry, existing, comments = [], pr, runId, runUrl }) {
  if (!existing) {
    return {
      action: "create", title: titleOf(entry.spec), labels: LABELS, milestone: MILESTONE,
      body: `Спека \`${entry.spec}\` зелёная только на повторе (PR #${pr}, [прогон](${runUrl})).\n\n- Виды: ${entry.tags.map(code).join("; ")}\n- Первая ошибка: ${entry.firstError ? code(entry.firstError) : "—"}\n\nПовтор не лечит: найти причину (CHECKS.md §9 №3, 8, 11, 179, 180 — ожидание, жест после шторки, часы), починить или записать в §9. Закрыть, когда спека две недели не попадала в мигалки. Счётчик — комментарии «${MARK}».\n\n<!-- flaky-run:${runId} -->`,
    };
  }
  if (comments.some((c) => c.includes(`<!-- flaky-run:${runId} -->`))) return { action: "none", why: "this run is already counted" };
  const count = comments.filter((c) => c.startsWith(MARK)).length + 2; // the first occurrence is the task itself
  return { action: "comment", number: existing.number, body: commentFor({ entry, pr, runId, runUrl, count }) };
}

module.exports = { code, TITLE_PREFIX, LABELS, MILESTONE, MARK, collect, titleOf, commentFor, decide };

if (require.main === module) {
  const { execFileSync } = require("node:child_process");
  const fs = require("node:fs");
  const path = require("node:path");
  const dir = process.argv[2];
  const { GITHUB_REPOSITORY: repo, PR_NUMBER: pr, RUN_ID: runId, GITHUB_SERVER_URL: server = "https://github.com" } = process.env;
  const runUrl = `${server}/${repo}/actions/runs/${runId}`;
  const gh = (args, input) => JSON.parse(execFileSync("gh", ["api", ...args], { encoding: "utf8", input, stdio: [input ? "pipe" : "ignore", "pipe", "inherit"] }) || "null");
  // several pages arrive as separate JSON documents; --slurp makes them one array of pages
  const ghAll = (args) => (gh(["--paginate", "--slurp", ...args]) || []).flat();
  const walk = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name === "flaky.json" ? [path.join(d, e.name)] : [])) : []);
  const files = walk(dir).map((f) => JSON.parse(fs.readFileSync(f, "utf8")));
  const entries = collect(files);
  if (!entries.length) { console.log("flakyIssue: no flaky runs"); process.exit(0); }
  const ms = gh([`repos/${repo}/milestones?state=all&per_page=100`]).find((m) => m.title === MILESTONE);
  const open = ghAll(["-X", "GET", `repos/${repo}/issues`, "-f", "state=open", "-f", "labels=nightly-red", "-f", "per_page=100"]);
  let failed = 0;
  for (const entry of entries) {
    try {
      const existing = (open || []).find((i) => !i.pull_request && i.title === titleOf(entry.spec)) || null;
      const comments = existing ? ghAll([`repos/${repo}/issues/${existing.number}/comments?per_page=100`]).map((c) => c.body) : [];
      const d = decide({ entry, existing, comments, pr, runId, runUrl });
      if (d.action === "create") {
        const made = gh(["-X", "POST", `repos/${repo}/issues`, "--input", "-"], JSON.stringify({ title: d.title, body: d.body, labels: d.labels, ...(ms ? { milestone: ms.number } : {}) }));
        console.log(`flakyIssue: task #${made.number} «${d.title}»`);
      } else if (d.action === "comment") {
        gh(["-X", "POST", `repos/${repo}/issues/${d.number}/comments`, "--input", "-"], JSON.stringify({ body: d.body }));
        console.log(`flakyIssue: comment on #${d.number} (${entry.spec})`);
      } else console.log(`flakyIssue: ${entry.spec} — ${d.why}`);
    } catch (e) { failed++; console.log(`::warning::flakyIssue: ${entry.spec}: ${String(e.message).slice(0, 200)}`); }
  }
  process.exit(failed ? 1 : 0);
}
