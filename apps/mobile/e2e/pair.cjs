/**
 * Two e2e/run.cjs processes side by side in one CI job (#5610): node e2e/pair.cjs <the arguments of run.cjs>. A part k/n of
 * the job is split into the parts 2k-1 and 2k of 2n (e2e/shard.cjs), so no spec is lost. PROCESSES, not contexts of one
 * process: the runner moves the global Date for each spec (e2e/clock.cjs).
 * Each process has its own server port (any free one), browser and folder: out/p1, out/p2 (screenshots, traces, layout report,
 * run.log; a few specs name e2e/out themselves, their file names carry the spec). Its lines are printed as they come, marked
 * [1] / [2] (a «::warning» stays as it is). The flaky runs of both are put together into out/flaky.json, the file CI uploads.
 * Red when either process is red or was killed.
 */
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

/** the arguments of the two processes: --shard=k/n becomes (2k-1)/2n and 2k/2n */
function pairArgs(args) {
  const shard = args.find((a) => a.startsWith("--shard="));
  const [k, n] = (shard ? shard.slice("--shard=".length) : "1/1").split("/").map(Number);
  const rest = args.filter((a) => a !== shard);
  return [2 * k - 1, 2 * k].map((part) => [...rest, `--shard=${part}/${2 * n}`]);
}

const mark = (line, i) => (line.startsWith("::") ? line : `[${i}] ${line}`);

/** runs both, waits for both; returns the exit code of the job */
async function runPair(args, { runner = path.join(__dirname, "run.cjs"), out = path.join(__dirname, "out"), env = process.env, write = (line) => process.stdout.write(`${line}\n`) } = {}) {
  // the web build of a run without --no-build would be made twice, into one dist/
  if (!args.includes("--no-build")) throw new Error("pair.cjs needs --no-build (build the web app first)");
  const children = [];
  const codes = pairArgs(args).map((childArgs, n) => {
    const i = n + 1;
    const dir = path.join(out, `p${i}`);
    fs.rmSync(path.join(dir, "flaky.json"), { force: true });
    fs.mkdirSync(dir, { recursive: true });
    const log = fs.openSync(path.join(dir, "run.log"), "w");
    const child = spawn(process.execPath, [runner, ...childArgs], { env: { ...env, E2E_OUT: dir }, stdio: ["ignore", "pipe", "pipe"] });
    children.push(child);
    for (const stream of [child.stdout, child.stderr]) {
      let rest = "";
      const line = (l) => { fs.writeSync(log, `${l}\n`); write(mark(l, i)); };
      stream.setEncoding("utf8");
      stream.on("data", (d) => { const ls = (rest + d).split("\n"); rest = ls.pop(); ls.forEach(line); });
      stream.on("end", () => rest && line(rest));
    }
    return new Promise((r) => child.on("close", (code, signal) => { fs.closeSync(log); write(`[${i}] process ${i} ended: ${signal || `exit ${code}`}`); r(code ?? 1); }));
  });
  const stop = () => children.forEach((c) => c.kill());
  process.once("SIGINT", stop).once("SIGTERM", stop);
  const done = await Promise.all(codes);
  process.removeListener("SIGINT", stop).removeListener("SIGTERM", stop);

  const runs = [];
  let at;
  for (const i of [1, 2]) {
    const file = path.join(out, `p${i}`, "flaky.json");
    if (!fs.existsSync(file)) continue;
    const j = JSON.parse(fs.readFileSync(file, "utf8"));
    at = j.at;
    runs.push(...j.runs);
  }
  const merged = path.join(out, "flaky.json");
  fs.rmSync(merged, { force: true });
  if (runs.length) fs.writeFileSync(merged, JSON.stringify({ at, runs }, null, 2));
  return done.every((c) => c === 0) ? 0 : 1;
}

module.exports = { pairArgs, mark, runPair };

if (require.main === module) runPair(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => { console.error(e.message); process.exitCode = 2; });
