/**
 * #5151 «испытание токенами» — change a token in ONE place and see what follows. Nothing is committed to the app.
 *   node scripts/one-look/trial.cjs --role radius.button=27     one role, a value seen by the eye
 *   node scripts/one-look/trial.cjs                             every token at once, each with a mark of its own (tokens.cjs)
 *   … [--no-build] [--shots <dir>] [spec …]                     specs of apps/mobile/e2e to walk besides the sweep of routes
 *   … --windows                                                 also every window of the screenshot audit (windows.cjs)
 *   node scripts/one-look/trial.cjs --gaps --windows            no marks: the real distances on the screens and the tabs
 *   node scripts/one-look/trial.cjs --insets --windows          the same at 390 with a phone's safe zones: how close things come
 * One build for all: the values are swapped when the app starts. Records → $OL_OUT (default: <tmp>/one-look).
 */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { fingerprints, instrument } = require("./tokens.cjs");

const ROOT = path.join(__dirname, "../..");
const APP = path.join(ROOT, "apps/mobile");
const OUT = process.env.OL_OUT || path.join(os.tmpdir(), "one-look");
const args = process.argv.slice(2);
const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
const roles = args.flatMap((a, i) => (args[i - 1] === "--role" ? [a.split("=")] : []));
const specs = args.filter((a, i) => !a.startsWith("--") && !["--role", "--shots"].includes(args[i - 1]));
fs.mkdirSync(OUT, { recursive: true });

/** exported component → its file under src (the React tree of the unminified build names them) */
function names() {
  const map = {};
  (function walk(d) {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name);
      if (f.isDirectory()) walk(p);
      else if (/\.tsx$/.test(f.name))
        for (const m of fs.readFileSync(p, "utf8").matchAll(/^(?:export )?(?:default )?function ([A-Z]\w*)/gm)) map[m[1]] ??= path.relative(path.join(APP, "src"), p);
    }
  })(path.join(APP, "src"));
  return map;
}

const fp = fingerprints();
const insets = args.includes("--insets");
const gaps = insets || args.includes("--gaps");
const set = gaps ? {} : roles.length ? Object.fromEntries(roles.map(([k, v]) => [k, Number.isNaN(Number(v)) ? v : Number(v)])) : fp.set;
fs.writeFileSync(path.join(OUT, "trial.json"), JSON.stringify(set));
fs.writeFileSync(path.join(OUT, "names.json"), JSON.stringify(names()));
fs.rmSync(path.join(OUT, "records.jsonl"), { force: true });

if (!args.includes("--no-build")) {
  // Ctrl-C or a timeout stops the export; this process lives on until the tokens are put back
  for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => {});
  const restore = instrument();
  try {
    execFileSync("npx", ["expo", "export", "--platform", "web", "--no-minify", "--clear"], { cwd: APP, stdio: "inherit" });
  } finally {
    restore();
  }
}
const env = { ...process.env, OL_OUT: OUT, ...(gaps ? { OL_GAPS: "1" } : {}), ...(insets ? { OL_INSETS: "1" } : {}), ...(opt("--shots") ? { OL_SHOTS: path.resolve(opt("--shots")) } : {}) };
if (env.OL_SHOTS) fs.mkdirSync(env.OL_SHOTS, { recursive: true });
const node = (a) => { try { execFileSync("node", ["-r", path.join(__dirname, "hook.cjs"), ...a], { cwd: APP, env, stdio: "inherit" }); } catch (e) { console.log(`(ended with ${e.status})`); } };
(async () => {
  node([path.join(__dirname, "sweep.cjs")]);
  if (args.includes("--windows")) {
    const layouts = insets ? [{ width: 390, theme: "dark" }] : [{ width: 390, theme: "dark" }, ...(gaps ? [{ width: 820, theme: "dark" }] : []), { width: 1280, theme: "light" }];
    await require("./windows.cjs").walk(OUT, layouts, env, Number(process.env.OL_JOBS || 3));
  }
  if (specs.length) node(["e2e/run.cjs", "--no-build", ...specs]);
  execFileSync("node", [path.join(__dirname, gaps ? "gaps-report.cjs" : "report.cjs")], { env: { ...env, OL_ROLES: JSON.stringify(roles.map(([k]) => k)) }, stdio: "inherit" });
})();
