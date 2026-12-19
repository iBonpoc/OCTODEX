/**
 * #4741 мера Г: one retry of a red spec run on a PR, and the retry is NEVER silent. A run that is green only on the retry is
 * a FLAKY run: the job stays green, but it is named — a «⚠ FLAKY» line in the run summary, a ::warning annotation (seen in the
 * job's result without opening an artifact) and e2e/out/flaky.json (uploaded with the screenshots; a task per spec from it is the next step, measure Г2). Retries only with E2E_RETRY=1, which checks.yml sets for `pull_request` ONLY: the nightly full matrix,
 * a push to main and a manual run are strict (no retry). No spec is skipped: a red retry is red.
 */
const fs = require("node:fs");
const path = require("node:path");
// the runner replaces the global Date with the spec clock (e2e/clock.cjs): the report is stamped with the REAL one, taken at load
const RealDate = Date;

/** retries are on only when the workflow says so (pull_request); anything else — strict */
function retryEnabled(env) {
  return env.E2E_RETRY === "1";
}

/** a retry is made once, only for a red first attempt */
function shouldRetry({ enabled, attempt, red }) {
  return Boolean(enabled && red && attempt === 1);
}

/** runs `runOnce()` (-> null for green, else the error text); a red first attempt is repeated once when `enabled`.
 *  -> {problem, flaky}: `problem` null = green; `flaky` {tag, firstError} when green only on the retry */
async function runWithRetry(runOnce, { tag, enabled, log = console.log }) {
  let problem = await runOnce();
  if (!shouldRetry({ enabled, attempt: 1, red: problem !== null })) return { problem, flaky: null };
  log(`  ↻ повтор (один): ${tag}`);
  const again = await runOnce();
  return { problem: again, flaky: again === null ? { tag, firstError: problem } : null };
}

/** [{tag, firstError}] -> the lines shown to the reader */
function flakyLines(list) {
  return list.map((f) => `⚠ FLAKY: ${f.tag} — зелёная только на повторе (первый прогон: ${String(f.firstError || "").split("\n")[0].slice(0, 160)})`);
}

/** writes e2e/out/flaky.json, the run summary and the ::warning annotation; returns the lines (empty list — nothing written) */
function report(list, { out, summaryFile, log = console.log }) {
  if (!list.length) return [];
  const lines = flakyLines(list);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, "flaky.json"), JSON.stringify({ at: new RealDate().toISOString(), runs: list }, null, 2));
  if (summaryFile) fs.appendFileSync(summaryFile, `\n### ⚠ Мигалки e2e: ${list.length}\nСпеки, зелёные только на повторе. Задача «мигалка» создаётся по flaky.json; повтор — не лекарство.\n\n${lines.map((l) => `- ${l}`).join("\n")}\n`);
  for (const l of lines) log(l);
  log(`::warning title=FLAKY e2e (${list.length})::${list.map((f) => f.tag).join("; ")}`);
  return lines;
}

module.exports = { retryEnabled, shouldRetry, runWithRetry, flakyLines, report };
