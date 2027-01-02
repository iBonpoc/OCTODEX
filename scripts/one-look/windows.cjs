/*
 * The windows of the app and how to open each one: the scenarios of the screenshot audit (docs/audit/all-screens, branch
 * shots/all-screens), walked with the collector instead of a camera. Run by trial.cjs --windows.
 *   OL_REF — where the scenarios are read from (default origin/shots/all-screens)
 */
const fs = require("node:fs");
const path = require("node:path");
const { execFile, execFileSync } = require("node:child_process");

const ROOT = path.join(__dirname, "../..");
const SECTIONS = (process.env.OL_SECTIONS || "menus screens states gutters people money settings work client pdf extra").split(" ");
/** windows that appeared after the audit's list was made: same shape as its scenarios */
const EXTRA = `const h_ = (h, id) => h.page.getByTestId(id).locator("visible=true").first();
module.exports = [
  { name: "extra-draft-facts", title: "Черновик сметы · «Связано»", kind: "sheet", keys: ["features/estimate/DraftScreen.tsx:129"], expect: '[data-testid="est-fold"]',
    run: async (h) => {
      // the demo has no draft: e6 is made one, with a date it is valid until (the row of the window is shown only then)
      await h.go("/today");
      await h.page.waitForTimeout(800);
      await h.go("/leads");
      await h.page.waitForFunction(() => !!localStorage.getItem("octo.db.v5"));
      const box = await h.page.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
      Object.assign(box.db.estimates.find((e) => e.id === "e6"), { status: "draft", sentAt: undefined, validUntil: "2030-01-31" });
      await h.seed("octo.db.v5", box);
      await h.go("/estimate/e6");
      await h_(h, "est-facts-open").click();
      await h_(h, "est-fold").waitFor();
    } },
];
`;
const REF = process.env.OL_REF || "origin/shots/all-screens";

/** the scenarios in a folder of their own beside links to the app; their camera replaced by the collector */
function prepare(out) {
  const dir = path.join(out, "windows");
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const tar = execFileSync("git", ["archive", REF, "docs/audit/all-screens/shoot.cjs", "docs/audit/all-screens/scen"], { cwd: ROOT, maxBuffer: 1e8 });
  execFileSync("tar", ["x", "-C", dir], { input: tar });
  fs.writeFileSync(path.join(dir, "docs/audit/all-screens/scen/extra.cjs"), EXTRA);
  for (const x of ["apps", "node_modules"]) fs.symlinkSync(path.join(ROOT, x), path.join(dir, x));
  const shoot = path.join(dir, "docs/audit/all-screens/shoot.cjs");
  const src = fs.readFileSync(shoot, "utf8");
  const cut = /\/\/ тосты живут 5 с[\s\S]*?await page\.screenshot\(\{ path: path\.join\(SHOTS, file\)[^\n]*\n/;
  if (!cut.test(src)) throw new Error("shoot.cjs of the audit changed: the place of the camera was not found");
  fs.writeFileSync(shoot, src.replace(cut, "await page.evaluate(async () => { window.__olScan?.(); await window.__olMeasure?.(); });\n"));
  return dir;
}

async function walk(out, layouts, env, jobs = 3) {
  const dir = prepare(out);
  const at = path.join(dir, "docs/audit/all-screens");
  const fail = path.join(out, "fail");
  fs.mkdirSync(fail, { recursive: true });
  const run = (section, { width, theme }, only) => new Promise((done) => {
    const args = ["-r", path.join(__dirname, "hook.cjs"), path.join(at, "shoot.cjs"), section, `--width=${width}`, `--theme=${theme}`, ...(only ? [`--only=${only}`] : [])];
    execFile("node", args, { env: { ...env, FAILDIR: fail }, maxBuffer: 1e8, timeout: 45 * 60_000 }, (e, stdout) => { console.log(`windows ${section} ${width}: ${(stdout.match(/^✓/gm) || []).length} ok, ${(stdout.match(/^✗/gm) || []).length} failed${e ? ` (ended: ${e.message.split("\n")[0]})` : ""}`); done(); });
  });
  const queue = layouts.flatMap((l) => SECTIONS.map((s) => [s, l]));
  await Promise.all(Array.from({ length: jobs }, async () => { while (queue.length) await run(...queue.shift()); }));
  // what failed beside the others gets one more try alone
  const results = () => fs.readdirSync(path.join(at, "results")).flatMap((f) => Object.values(JSON.parse(fs.readFileSync(path.join(at, "results", f), "utf8"))).map((r) => ({ ...r, section: f.replace(/-\d+-\w+\.json$/, "") })));
  for (const l of layouts) for (const s of SECTIONS) {
    const bad = results().filter((r) => r.section === s && r.width === l.width && r.status !== "снято" && !/^\/?$/.test(r.note) && r.keys).map((r) => r.name);
    const skipped = new Set(require(path.join(at, "scen", `${s}.cjs`)).filter((x) => x.skip).map((x) => x.name));
    const again = bad.filter((n) => !skipped.has(n));
    if (again.length) await run(s, l, again.join(","));
  }
  fs.writeFileSync(path.join(out, "windows.json"), JSON.stringify(results(), null, 1));
}

module.exports = { walk };
