/**
 * #4506: the nightly full matrix starts at 10:17 UTC by itself — a scheduled task of the lead dispatches Checks with the input
 * `nightly=true` (GitHub's own cron queues scheduled runs 15–21 h late and skipped 01.12). The cron stays as a fallback; when it
 * comes late on a commit whose nightly is already done, it repeats that result instead of running the matrix again.
 * A nightly run is named «Checks · nightly» (checks.yml `run-name`): the API gives no inputs of a run, its `display_title` it does —
 * this script and release.yml (the TestFlight batch) know the nightly by it. `isNightly` and `repeatOf` are pure
 * (apps/mobile/test/nightlyRun.test.ts).
 *   node scripts/nightlyRun.cjs dup        (job pause)  → dup=true|false, prev=<conclusion of the nightly it repeats>
 */
const NIGHTLY_TITLE = "Checks · nightly";
const WINDOW_MS = 24 * 60 * 60 * 1000;

/** a run of Checks that is the nightly: the cron, or by hand / by the lead's task with nightly=true (its title says so) */
const isNightly = (run) => !!run && (run.event === "schedule" || (run.event === "workflow_dispatch" && run.display_title === NIGHTLY_TITLE));

/**
 * The finished nightly this one repeats: the same commit, within the last 24 h, not this run. One still running does not count —
 * its result is not known yet (this run then does the whole matrix: more minutes, never a wrong colour). Two finished on the
 * commit (both ran whole, side by side) — a red one wins over a green one: red stays red (code review of #4506).
 * @param {Array<{id: number|string, event: string, display_title?: string, head_sha: string, status: string, conclusion: string|null, created_at: string}>} runs
 * @param {{sha: string, ownId: number|string, now: number}} me
 * @returns {{id: string, conclusion: string} | null}
 */
function repeatOf(runs, { sha, ownId, now }) {
  const done = (Array.isArray(runs) ? runs : [])
    .filter((r) => isNightly(r) && r.head_sha === sha && String(r.id) !== String(ownId) && r.status === "completed")
    .filter((r) => r.conclusion !== "cancelled" && r.conclusion !== "skipped")
    .filter((r) => now - Date.parse(r.created_at) < WINDOW_MS)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const pick = done.find((r) => r.conclusion !== "success") || done[0];
  return pick ? { id: String(pick.id), conclusion: String(pick.conclusion) } : null;
}

module.exports = { NIGHTLY_TITLE, WINDOW_MS, isNightly, repeatOf };

if (require.main === module) {
  const { execFileSync } = require("node:child_process");
  const fs = require("node:fs");
  const env = process.env;
  const out = (k, v) => env.GITHUB_OUTPUT && fs.appendFileSync(env.GITHUB_OUTPUT, `${k}=${v}\n`);
  if (process.argv[2] !== "dup") { console.error("usage: nightlyRun.cjs dup"); process.exit(2); }
  const me = { event: env.EVENT_NAME, display_title: env.RUN_TITLE };
  if (!isNightly(me)) { console.log("not the nightly"); out("dup", "false"); process.exit(0); }
  if (!/^[0-9a-f]{40}$/.test(env.HEAD_SHA || "")) { console.error("bad commit"); process.exit(1); }
  const read = () => execFileSync("gh", ["api", `repos/${env.GITHUB_REPOSITORY}/actions/workflows/checks.yml/runs?head_sha=${env.HEAD_SHA}&per_page=50`,
    "--jq", ".workflow_runs[] | {id, event, display_title, head_sha, status, conclusion, created_at} | @json"], { encoding: "utf8" })
    .split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
  // the API failed twice (a limit, a 5xx): not known — the whole matrix (more minutes, never a wrong colour)
  let runs = [];
  try { runs = read(); } catch { try { runs = read(); } catch (e) { console.log(`::warning::the runs of this commit could not be read (${String(e && e.message).split("\n")[0]}): the full matrix`); } }
  const prev = repeatOf(runs, { sha: env.HEAD_SHA, ownId: env.GITHUB_RUN_ID, now: Date.now() });
  if (prev) console.log(`the nightly of this commit is done (run ${prev.id}, ${prev.conclusion}): no matrix again — «checks» repeats it`);
  else console.log("the first nightly of this commit today: the full matrix");
  out("dup", prev ? "true" : "false");
  out("prev", prev ? prev.conclusion : "");
  out("prev_id", prev ? prev.id : "");
}
