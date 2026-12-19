/**
 * #4741 мера В: `npm run check:e2e:affected` — which e2e specs read what this branch changed (CHECKS §9 №2, §10 п.4/6: «переименовал
 * надпись — нашёл во всех e2e»), found by the diff instead of by memory. A text or a testID that the branch REMOVED or CHANGED is
 * looked for in e2e/specs and e2e/cloud/specs; every spec naming it is listed. `--run` runs them on all 6 views (the author's
 * own e2e, rule 13), at most RUN_MAX of them. Local help only: CI is untouched (scripts/e2eScope.cjs decides there).
 * `affected` and `removedTokens` are pure.
 */
const RUN_MAX = 12;
const I18N_RE = /^apps\/mobile\/src\/i18n\/(?:ru|en|es)\.ts$/;
const SRC_RE = /^apps\/mobile\/src\/.*\.(?:tsx?|json)$/;
const MIN_LEN = 4; // shorter texts match everything

/** removed lines of a `git diff -U0` text -> [{file, line}] */
function removedLines(diff) {
  const out = [];
  let file = null;
  for (const l of String(diff).split("\n")) {
    const f = /^--- a\/(.+)$/.exec(l);
    if (f) { file = f[1]; continue; }
    if (l.startsWith("-") && !l.startsWith("---") && file) out.push({ file, line: l.slice(1) });
  }
  return out;
}

/** what the branch removed or changed that a spec could read: i18n texts (any language), testIDs */
function removedTokens(diff) {
  const texts = new Set();
  const ids = new Set();
  for (const { file, line } of removedLines(diff)) {
    if (I18N_RE.test(file)) {
      const m = /^\s*"[\w.-]+":\s*"((?:[^"\\]|\\.)*)"/.exec(line);
      if (m) {
        // a placeholder splits the text: the longest plain piece is what a spec would type or read
        const piece = m[1].replace(/\\"/g, '"').split(/\{\w+\}/).sort((a, b) => b.length - a.length)[0].trim();
        if (piece.length >= MIN_LEN) texts.add(piece);
      }
    } else if (SRC_RE.test(file)) {
      for (const m of line.matchAll(/testID(?:=\{?|:\s*)["'`]([\w:.-]+?)["'`]/g)) ids.add(m[1]);
    }
  }
  return { texts: [...texts], ids: [...ids] };
}

/** specs: {name: text} -> [{spec, why: [..]}] sorted by name */
function affected(diff, specs) {
  const { texts, ids } = removedTokens(diff);
  const hits = [];
  for (const [spec, text] of Object.entries(specs)) {
    const why = [];
    for (const t of texts) if (text.includes(t)) why.push(`текст «${t.length > 40 ? t.slice(0, 40) + "…" : t}»`);
    for (const id of ids) if (text.includes(id)) why.push(`testID ${id}`);
    if (why.length) hits.push({ spec, why });
  }
  return hits.sort((a, b) => a.spec.localeCompare(b.spec));
}

module.exports = { RUN_MAX, removedLines, removedTokens, affected };

if (require.main === module) {
  const { execFileSync, spawnSync } = require("node:child_process");
  const fs = require("node:fs");
  const path = require("node:path");
  const root = path.resolve(__dirname, "..");
  const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8", maxBuffer: 256 << 20, stdio: ["ignore", "pipe", "pipe"] });
  let base = "";
  try { base = git("merge-base", "origin/main", "HEAD").trim(); } catch { /* no origin/main */ }
  if (!base) { console.error("affectedSpecs: нет origin/main — `git fetch origin main`."); process.exit(1); }
  const diff = git("diff", "-U0", base, "--", "apps/mobile/src", "packages");
  const specs = {};
  for (const dir of ["apps/mobile/e2e/specs", "apps/mobile/e2e/cloud/specs"]) {
    const abs = path.join(root, dir);
    if (fs.existsSync(abs)) for (const f of fs.readdirSync(abs)) if (f.endsWith(".cjs")) specs[`${dir}/${f}`.replace("apps/mobile/", "")] = fs.readFileSync(path.join(abs, f), "utf8");
  }
  const hits = affected(diff, specs);
  if (!hits.length) { console.log("affectedSpecs: изменённые/удалённые тексты и testID ни одна спека не читает."); process.exit(0); }
  console.log(`affectedSpecs: ${hits.length} спек читают изменённое:`);
  for (const h of hits) console.log(`  ${h.spec} — ${h.why.slice(0, 3).join("; ")}`);
  if (process.argv.includes("--run")) {
    const local = hits.map((h) => h.spec).filter((s) => !s.startsWith("e2e/cloud/")).slice(0, RUN_MAX);
    console.log(`\nприпускаю ${local.length} спек на 6 видах (облачные — по CHECKS §9 №6, отдельно):`);
    const r = spawnSync("npm", ["run", "check:e2e", "--", "--all-layouts", ...local.map((s) => s.replace(/^e2e\/specs\//, ""))], { cwd: root, stdio: "inherit" });
    process.exit(r.status ?? 1);
  }
  console.log("\nзапустить: `npm run check:e2e:affected -- --run` (или `npm run check:e2e -- --all-layouts <спека>`).");
}
