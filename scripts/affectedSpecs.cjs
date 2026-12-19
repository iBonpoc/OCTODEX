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

/** the testID strings of one removed source line: whole ids, the static start of a template («row-${id}» → «row-»); an expression
 *  that is neither (testID={variable}) cannot be read — it is returned as `unparsed` */
function testIdsOf(line) {
  const ids = [];
  const unparsed = [];
  // also props that carry a testID: valueTestID=, openTestID=, testIDBase= …
  for (const m of line.matchAll(/\b\w*[tT]estID\w*(?:=\{?|:\s*)(`[^`]*`|"[^"]*"|'[^']*')?(\{?[^\s}>,;]*)?/g)) {
    const lit = m[1];
    if (lit) {
      const body = lit.slice(1, -1);
      const prefix = lit[0] === "`" ? body.split("${")[0] : body;
      if (prefix.length >= 3) ids.push(prefix);
      else unparsed.push(lit);
    } else if (/^\w*[tT]estID\w*(?:=\{|:)/.test(m[0])) unparsed.push(m[0].replace(/\s+/g, " ").trim());
  }
  return { ids, unparsed };
}

/** one removed i18n value -> its longest plain piece (a placeholder splits the text), or null when too short */
function textPiece(raw) {
  return raw.replace(/\\"/g, '"').split(/\{\w+\}/).sort((a, b) => b.length - a.length)[0].trim();
}

/** what the branch removed or changed that a spec could read: i18n texts (any language, also a value on the next line), testIDs.
 *  `warnings` — what could not be searched (a too short text, a testID that is a variable): never lost silently */
function removedTokens(diff) {
  const texts = new Set();
  const ids = new Set();
  const warnings = [];
  let pendingKey = false;
  for (const { file, line } of removedLines(diff)) {
    if (I18N_RE.test(file)) {
      let raw = null;
      const m = /^\s*"[\w.-]+":\s*"((?:[^"\\]|\\.)*)"/.exec(line);
      if (m) { raw = m[1]; pendingKey = false; }
      else if (/^\s*"[\w.-]+":\s*$/.test(line)) { pendingKey = true; continue; }
      else if (pendingKey) { const v = /^\s*"((?:[^"\\]|\\.)*)"/.exec(line); if (v) raw = v[1]; pendingKey = false; }
      if (raw !== null) {
        const piece = textPiece(raw);
        if (piece.length >= MIN_LEN) texts.add(piece);
        else if (piece) warnings.push(`короткий текст «${piece}» не искался (слишком общий): проверьте спеки вручную`);
      }
    } else if (SRC_RE.test(file)) {
      const t = testIdsOf(line);
      for (const id of t.ids) ids.add(id);
      for (const u of t.unparsed) warnings.push(`testID не разобран: ${u} (${file}) — найдите спеки вручную`);
    }
  }
  return { texts: [...texts], ids: [...ids], warnings: [...new Set(warnings)] };
}

/** specs: {name: text} (e2e/specs/*, e2e/cloud/specs/*; helpers e2e/*.cjs have `helper: true` in `helpers`) ->
 *  [{spec, why: [..]}] sorted by name. A helper that reads the old text reaches every spec that requires it. */
function affected(diff, specs, helpers = {}) {
  const { texts, ids } = removedTokens(diff);
  const reads = (text) => {
    const why = [];
    for (const t of texts) if (text.includes(t)) why.push(`текст «${t.length > 40 ? t.slice(0, 40) + "…" : t}»`);
    for (const id of ids) if (text.includes(id)) why.push(`testID ${id}`);
    return why;
  };
  const hits = new Map();
  const add = (spec, why) => hits.set(spec, [...(hits.get(spec) ?? []), ...why]);
  for (const [spec, text] of Object.entries(specs)) { const why = reads(text); if (why.length) add(spec, why); }
  for (const [helper, text] of Object.entries(helpers)) {
    const why = reads(text);
    if (!why.length) continue;
    const base = helper.split("/").pop().replace(/\.cjs$/, "");
    const re = new RegExp(`require\\(["'](?:\\.\\.?/)+${base}(?:\\.cjs)?["']\\)`);
    for (const [spec, t] of Object.entries(specs)) if (re.test(t)) add(spec, why.map((w) => `${w} (в хелпере ${base})`));
  }
  return [...hits].map(([spec, why]) => ({ spec, why })).sort((a, b) => a.spec.localeCompare(b.spec));
}

/** what `--run` does with the hits: local specs up to RUN_MAX run; the rest, and the cloud specs, are NAMED, never dropped silently.
 *  `run` empty -> nothing is started (check:e2e without names would be the full run, rule 13) */
function runPlan(hits, max = RUN_MAX) {
  const names = hits.map((h) => h.spec);
  const cloud = names.filter((n) => n.startsWith("e2e/cloud/"));
  const local = names.filter((n) => !n.startsWith("e2e/cloud/"));
  return { run: local.slice(0, max), notRun: local.slice(max), cloud };
}

module.exports = { RUN_MAX, runPlan, removedLines, removedTokens, testIdsOf, affected };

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
  const helpers = {};
  const hdir = path.join(root, "apps/mobile/e2e");
  for (const sub of ["", "cloud"]) {
    const d = path.join(hdir, sub);
    if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) if (f.endsWith(".cjs") && f !== "run.cjs") helpers[`e2e/${sub ? sub + "/" : ""}${f}`] = fs.readFileSync(path.join(d, f), "utf8");
  }
  const hits = affected(diff, specs, helpers);
  const warnings = removedTokens(diff).warnings;
  for (const w of warnings) console.log(`⚠ ${w}`);
  if (!hits.length) { console.log(`affectedSpecs: разобранные тексты и testID ни одна спека не читает${warnings.length ? " — но есть непроверенное (⚠ выше)" : ""}.`); process.exit(0); }
  console.log(`affectedSpecs: ${hits.length} спек читают изменённое:`);
  for (const h of hits) console.log(`  ${h.spec} — ${h.why.slice(0, 3).join("; ")}`);
  if (process.argv.includes("--run")) {
    const plan = runPlan(hits);
    if (plan.cloud.length) console.log(`\n⚠ облачные спеки не запускаются здесь (CHECKS §9 №6, местный Supabase): ${plan.cloud.join(", ")}`);
    if (plan.notRun.length) console.log(`\n⚠ не запущены (больше ${RUN_MAX}): ${plan.notRun.join(", ")}\n  запустите сами: npm run check:e2e -- --all-layouts <спека>`);
    if (!plan.run.length) { console.log("\nлокальных спек для запуска нет — ничего не запущено (check:e2e без имён был бы полным прогоном)."); process.exit(plan.cloud.length ? 3 : 0); }
    console.log(`\nзапускаю ${plan.run.length} спек на 6 видах:`);
    const r = spawnSync("npm", ["run", "check:e2e", "--", "--all-layouts", ...plan.run.map((x) => x.replace(/^e2e\/specs\//, ""))], { cwd: root, stdio: "inherit" });
    if (r.error || r.status === null) { console.error(`affectedSpecs: запуск не завершился (${r.error ? r.error.message : "сигнал " + r.signal})`); process.exit(1); }
    // 3 = everything that ran is green, but some specs were NOT run: not a clean pass
    process.exit(r.status ? r.status : plan.notRun.length || plan.cloud.length ? 3 : 0);
  }
  console.log("\nзапустить: `npm run check:e2e:affected -- --run` (или `npm run check:e2e -- --all-layouts <спека>`).");
}
