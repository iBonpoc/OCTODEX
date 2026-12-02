/**
 * Re-run the pull requests that the pipeline pause stopped (#1087). Called when a stop is closed/unlabelled or a PR gets the
 * label «починка». One run at a time, oldest PR first. A run is picked only when its «checks» run FAILED and the job «pause»
 * failed in it (never a run that failed on a real test). `pickRuns` is pure.
 */
/** @param {{prs: {number: number, runs: {id: number, conclusion: string, headSha: string, pauseFailed: boolean}[]}[], prHeads: Record<number,string>}} a -> run ids */
function pickRuns({ prs, prHeads }) {
  const ids = [];
  for (const pr of [...prs].sort((a, b) => a.number - b.number)) {
    const latest = pr.runs.filter((r) => r.headSha === prHeads[pr.number]).sort((a, b) => b.id - a.id)[0];
    if (latest && latest.conclusion === "failure" && latest.pauseFailed) ids.push(latest.id);
  }
  return ids;
}
const WAIT_ROUNDS = 40; // 40 × 15 s = 10 min at most

/** is the newest run still going (queued / in progress)? then the answer is not known yet */
function waitFor(runs) {
  const latest = [...runs].sort((a, b) => b.id - a.id)[0];
  return !!latest && latest.status !== "completed";
}

/**
 * #3298: a GitHub API call that fails with a server error (HTTP 5xx: «Server Error (HTTP 502)») is tried again — one 502 used to
 * stop the whole resume (01.12.2026, run 46751099329) and no paused PR was re-run. A client error (404, 422…) is thrown at once.
 * `tries` calls at most, `pause(seconds)` between them (5, 10, …).
 */
const SERVER_ERROR_RE = /HTTP 5\d\d|Server Error/;
function withRetry(fn, { tries = 3, pause = () => {} } = {}) {
  for (let i = 1; ; i++) {
    try {
      return fn();
    } catch (e) {
      const text = `${(e && e.stderr) || ""}${(e && e.stdout) || ""}${(e && e.message) || ""}`;
      if (i >= tries || !SERVER_ERROR_RE.test(text)) throw e;
      pause(5 * i);
    }
  }
}

module.exports = { pickRuns, waitFor, withRetry, SERVER_ERROR_RE };

if (require.main === module) {
  const { execFileSync } = require("node:child_process");
  const repo = process.env.GITHUB_REPOSITORY;
  // maxBuffer: the open PR list (100 per page) is larger than the 1 MB default (ENOBUFS, 18.11.2026 #2192)
  // #3298: a GitHub server error (5xx) is tried again, up to 3 calls
  const gh = (args) => withRetry(() => execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 256 * 1024 * 1024 }), { pause: (sec) => execFileSync("sleep", [String(sec)]) });
  const api = (p, extra = []) => JSON.parse(gh(["api", "-X", "GET", ...extra, p]) || "null");
  const only = process.env.ONLY_PR ? Number(process.env.ONLY_PR) : null;
  const stops = api(`repos/${repo}/issues`, ["-f", "labels=остановка", "-f", "state=open", "-f", "per_page=100"]).filter((i) => !i.pull_request);
  const prsApi = api(`repos/${repo}/pulls`, ["-f", "state=open", "-f", "per_page=100"]).filter((p) => !only || p.number === only);
  const prs = [];
  const prHeads = {};
  for (const p of prsApi) {
    prHeads[p.number] = p.head.sha;
    if (stops.length && !p.labels.some((l) => l.name === "починка")) continue; // still paused: re-running would just pause again
    // a run still queued / in progress may be about to fail on the pause (the label came while it waited for a runner): wait for it
    let runs = [];
    for (let i = 0; i < WAIT_ROUNDS; i++) {
      runs = api(`repos/${repo}/actions/workflows/checks.yml/runs`, ["-f", `head_sha=${p.head.sha}`, "-f", "event=pull_request", "-f", "per_page=5"]).workflow_runs ?? [];
      if (!waitFor(runs)) break;
      execFileSync("sleep", ["15"]);
    }
    const rows = [];
    for (const r of runs) {
      const jobs = api(`repos/${repo}/actions/runs/${r.id}/jobs`, ["-f", "per_page=100"]).jobs ?? [];
      rows.push({ id: r.id, conclusion: r.conclusion, headSha: r.head_sha, pauseFailed: jobs.some((j) => j.name === "Pipeline pause" && j.conclusion === "failure") });
    }
    prs.push({ number: p.number, runs: rows });
  }
  for (const id of pickRuns({ prs, prHeads })) {
    console.log(`re-running run ${id}`);
    gh(["run", "rerun", String(id), "--failed", "-R", repo]);
  }
}
