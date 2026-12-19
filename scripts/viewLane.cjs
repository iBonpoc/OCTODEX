/**
 * #4838 (founder 19.12, the fast lane for the look): is this pull request only the look (tokens, the DS, src/ui, the showcase, the
 * texts ru/en/es.ts, unit tests)? One classifier — `viewOnly` of scripts/e2eScope.cjs. The job «fast» (Types, unit and database
 * tests) asks it first and, on the look, skips the database steps (PostgreSQL install, supabase tests, the live catalog): a look
 * cannot change them. Not a pull request, a draft, an unreadable file list — «full» (nothing is skipped by a guess).
 *   PR_NUMBER, GITHUB_REPOSITORY, GH_TOKEN (pull-requests: read) → `lane=view|full` into $GITHUB_OUTPUT
 */
const { viewOnly } = require("./e2eScope.cjs");

/** the PR's changed paths (both sides of a rename) from the files API pages; null = unreadable */
function pathsFrom(pages) {
  if (!Array.isArray(pages)) return null;
  const files = pages.flat();
  if (!files.length) return null;
  return files.flatMap((f) => [f && f.filename, f && f.previous_filename].filter(Boolean));
}

/** → "view" | "full" */
function laneOf({ event, paths }) {
  if (event !== "pull_request") return "full";
  return viewOnly(paths || []) ? "view" : "full";
}

module.exports = { pathsFrom, laneOf };

if (require.main === module) {
  const { execFileSync } = require("node:child_process");
  const fs = require("node:fs");
  const env = process.env;
  let paths = null;
  if (env.EVENT_NAME === "pull_request") {
    try {
      const out = execFileSync("gh", ["api", "--paginate", "--slurp", `repos/${env.GITHUB_REPOSITORY}/pulls/${env.PR_NUMBER}/files?per_page=100`], { encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "pipe"] });
      paths = pathsFrom(JSON.parse(out));
    } catch { paths = null; }
  }
  const lane = laneOf({ event: env.EVENT_NAME, paths });
  console.log(`lane=${lane}${paths ? ` (${paths.length} files)` : ""}`);
  if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT, `lane=${lane}\n`);
}
