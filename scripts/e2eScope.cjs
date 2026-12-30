/**
 * Which e2e a Checks run does (rule 26 stop of 18.11: 9 PRs × the full matrix held every runner, merging waited over an hour).
 * - push to main, the nightly run, a manual run, and a PR labelled «к-влитию»: the FULL matrix — every spec at all 3 widths ×
 *   2 themes, each view in 3 parts.
 * - a PR without the label: only the specs the PR added or changed (e2e/specs/*.cjs), at all 6 views in ONE job
 *   (run.cjs --all-layouts); none changed — no e2e at all. A changed e2e helper (e2e/*.cjs outside specs/: run.cjs, helpers)
 *   reaches every spec, so it gets the full matrix. Types, unit and database tests run as always.
 * The lead merges only after the full run: putting the label on starts it (pull_request «labeled»).
 * - a DRAFT PR without the label (#3117 А): no e2e and no iOS/Android bundle at all — only the quick checks (pause, fast,
 *   numbers, rule22, scenarios). «Ready for review» (pull_request «ready_for_review») starts the usual run; the label still
 *   starts the full matrix, draft or not.
 * FAST MODE until the launch (#3220, founder 30.11.2026): the lead merges on the PR's own green checks — the label «к-влитию» is
 * optional; a push to main runs, like a PR, only the specs the push changed (a helper — the full matrix); the FULL matrix runs
 * nightly on main and by hand (workflow_dispatch). Before stage 6 set FAST_MODE = false: a push to main runs the full matrix again.
 * A SHARED COMPONENT (#3807, CHECKS §9 №130–131): a PR changing apps/mobile/src/ui/** also runs every spec that names a testID
 *   of that component or of the files using it (`uiReach`): the component and the ui files built on it, then every source
 *   importing one of them; their testIDs (whole, a fixed start «co-${id}» → «co-», a component's fixed end «${testID}-check»
 *   → «-check») are looked for in the specs. Reaching more than UI_WIDE specs — the full matrix (one job of so many is slower
 *   than the matrix). Twice on 02.12 a PR was green on its own specs and main went red on others reading its component.
 * ONLY THE LOOK (#4711, founder 19.12.2026): a PR whose every file is the look — tokens (packages/design-tokens/**), the DS
 *   (design/gorix-ds/**), shared components (apps/mobile/src/ui/**) or the showcase (apps/mobile/src/features/showcase/**) —
 *   runs no e2e: types, unit tests, guards and the web/phone bundles only; the screens are checked in one batch by the nightly
 *   full matrix (10:17 UTC), a red night reverts the culprit. Unit tests (apps/mobile/test/**) beside the look do not count.
 *   One file anywhere else — the usual order above.
 * THE CLOUD SCENARIOS (№222, №226): the CLI also says `cloud=true|false` (`cloudNeeded`) — whether a PR must run them; the draft
 *   state and the label do not matter for it.
 * `decide` is pure; the CLI part reads the diff and the PR's labels NOW (a re-run keeps the old payload, see pipelinePause #1253).
 */
const MERGE_LABEL = "к-влитию";
const FAST_MODE = true;
const ALL_VIEWS = ["390-dark", "390-light", "820-dark", "820-light", "1280-dark", "1280-light"];
const SPEC_RE = /^apps\/mobile\/e2e\/specs\/([\w.-]+\.cjs)$/;
const HELPER_RE = /^apps\/mobile\/e2e\/[\w.-]+\.cjs$/;
const UI_RE = /^apps\/mobile\/src\/ui\/([\w.-]+)\.tsx?$/;
/** more specs than this reached by a shared component — the full matrix (#3807) */
const UI_WIDE = 60;
/** the main path for the smoke job of a push to main (#4881): estimate builder, invoice + payments, lead → estimate */
const SMOKE_SPECS = ["01-estimate-builder.cjs", "03-invoices-partial.cjs", "4321-lead-estimate-client-on-save.cjs"];

/** the look only (#4711; #4838 fast lane: + the texts ru/en/es.ts, not i18n's code): tokens, the DS, shared components, the showcase, the strings */
const VIEW_RE = /^(?:packages\/design-tokens\/|design\/gorix-ds\/|apps\/mobile\/src\/ui\/|apps\/mobile\/src\/features\/showcase\/|apps\/mobile\/src\/i18n\/(?:ru|en|es)\.ts$)/;

/** the cloud scenarios (.github/workflows/cloud.yml) on a PR: the server, the scenarios and what they are built from, the app code
 *  that talks to the server, the client page /p/ and the store. #4881: src/data/** and src/features/** as a whole are not here
 *  (almost every PR touched them); the nightly covers them */
const CLOUD_RE = /^(?:supabase\/|scripts\/cloud-seed\.mjs$|apps\/mobile\/e2e\/cloud\/|apps\/mobile\/e2e\/(?:serve|h)\.cjs$|apps\/mobile\/src\/cloud\/|apps\/mobile\/src\/app\/p\/|apps\/mobile\/src\/data\/store\.tsx$|\.github\/workflows\/cloud\.yml$)/;

/** must this PR run the cloud scenarios? `paths` — all its files (deleted ones and both sides of a rename too); unknown or empty → yes */
function cloudNeeded(paths) {
  const ps = (Array.isArray(paths) ? paths : []).map((p) => String(p).trim()).filter(Boolean);
  return !ps.length || ps.some((p) => CLOUD_RE.test(p));
}

/** unit tests and guards (apps/mobile/test/**): they change nothing in the app and run on every PR anyway — they do not stop a
 *  look-only PR (lead, shift 53, 19.12.2026, after #4719); e2e specs and helpers live in apps/mobile/e2e/, not here */
const UNIT_TEST_RE = /^apps\/mobile\/test\//;

/** every path is the look (#4711) or a unit test, and at least one is the look; an empty or unknown list is not */
function viewOnly(paths) {
  const ps = (Array.isArray(paths) ? paths : []).map((p) => String(p).trim()).filter(Boolean);
  return ps.some((p) => VIEW_RE.test(p)) && ps.every((p) => VIEW_RE.test(p) || UNIT_TEST_RE.test(p));
}

/** #4838 guard: the strings of ru/en/es.ts that this diff removed or changed (`git diff -U0` of the i18n files) and that an e2e spec
 *  or helper still reads — a spec looks for the OLD text, so such a PR is not «only the look». `sources`: {path: text}. → [{text, in}] */
function i18nTextsRead(diff, sources) {
  const { removedTokens } = require("./affectedSpecs.cjs");
  const { texts } = removedTokens(diff);
  const hits = [];
  for (const t of texts) {
    const files = Object.keys(sources).filter((f) => sources[f].includes(t));
    if (files.length) hits.push({ text: t, in: files });
  }
  return hits;
}

/** a changed e2e helper (e2e/*.cjs, not a spec) among the paths */
function helperChanged(paths) {
  return (Array.isArray(paths) ? paths : []).some((p) => HELPER_RE.test(String(p).trim()));
}

/** the spec files (basenames) among the PR's added / changed / renamed paths */
function specsFrom(paths) {
  return [...new Set((Array.isArray(paths) ? paths : []).map((p) => SPEC_RE.exec(String(p).trim())?.[1]).filter(Boolean))].sort();
}

/** the shared components (src/ui modules, not tests) among the paths — #3807 */
function uiChanged(paths) {
  return [...new Set((Array.isArray(paths) ? paths : []).map((p) => UI_RE.exec(String(p).trim())?.[1]).filter((m) => m && !/\.test$/.test(m)))].sort();
}

/** the ui modules a source imports: «@/ui/x», «…/ui/x»; inside src/ui also «./x» */
function uiImports(path, src) {
  const out = new Set();
  const inUi = /^apps\/mobile\/src\/ui\//.test(path);
  for (const m of String(src).matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) {
    const r = /(?:^@|\/)ui\/([\w.-]+)$/.exec(m[1]) || (inUi ? /^\.\/([\w.-]+)$/.exec(m[1]) : null);
    if (r) out.add(r[1]);
  }
  return out;
}

/** the testIDs a source names: whole ids, the fixed starts of template ones («co-${id}» → «co-») and their fixed ends
 *  («${testID}-check» → «-check»); shorter than 3 characters — too common to tell a spec by */
function testIds(src) {
  const ids = new Set(), prefixes = new Set(), suffixes = new Set();
  const s = String(src);
  for (const m of s.matchAll(/testID\s*[=:]\s*/g)) {
    let i = m.index + m[0].length, expr = "";
    if (s[i] === "{") {
      for (let depth = 0; i < s.length; i++) {
        const c = s[i];
        if (c === "{") depth++;
        else if (c === "}" && --depth === 0) break;
        expr += c;
      }
    } else expr = (/^(?:"[^"\n]*"|'[^'\n]*'|`[^`\n]*`)/.exec(s.slice(i)) || [""])[0];
    for (const q of expr.matchAll(/"([^"\n]+)"|'([^'\n]+)'/g)) {
      const v = q[1] ?? q[2];
      if (/^[\w-]{3,}$/.test(v)) ids.add(v);
    }
    for (const q of expr.matchAll(/`([^`\n]*)`/g)) {
      const parts = q[1].split(/\$\{[^}]*\}/);
      if (parts.length === 1) { if (/^[\w-]{3,}$/.test(parts[0])) ids.add(parts[0]); continue; }
      if (/^[\w-]{3,}$/.test(parts[0])) prefixes.add(parts[0]);
      if (/^-[\w-]{3,}$/.test(parts[parts.length - 1])) suffixes.add(parts[parts.length - 1]);
    }
  }
  return { ids, prefixes, suffixes };
}

const esc = (t) => t.replace(/[-]/g, "\\-");
/**
 * the specs a change of shared components reaches (#3807)
 * @param {{changedUi: string[], sources: Record<string, string>, specs: Record<string, string>}} a  sources: repo path → text of
 *   apps/mobile/src; specs: spec basename → text
 * @returns {{modules: string[], users: string[], specs: string[]}}
 */
function uiReach({ changedUi, sources, specs }) {
  const mods = new Set(changedUi);
  const imps = Object.fromEntries(Object.entries(sources).map(([p, src]) => [p, uiImports(p, src)]));
  const modOf = (p) => UI_RE.exec(p)?.[1];
  // the ui files built on a changed one change with it
  for (let grew = true; grew; ) {
    grew = false;
    for (const p of Object.keys(sources)) {
      const m = modOf(p);
      if (m && !mods.has(m) && [...imps[p]].some((x) => mods.has(x))) { mods.add(m); grew = true; }
    }
  }
  const users = Object.keys(sources).filter((p) => (modOf(p) && mods.has(modOf(p))) || [...imps[p]].some((x) => mods.has(x))).sort();
  const res = [];
  for (const p of users) {
    const t = testIds(sources[p]);
    t.ids.forEach((x) => res.push(new RegExp(`["'\`]${esc(x)}["'\`]`)));
    t.prefixes.forEach((x) => res.push(new RegExp(`["'\`]${esc(x)}`)));
    // a component's own fixed end («${testID}-check»): a screen's ends are its own business
    if (modOf(p)) t.suffixes.forEach((x) => res.push(new RegExp(`${esc(x)}["'\`\\]]`)));
  }
  const hit = Object.entries(specs).filter(([, txt]) => res.some((re) => re.test(txt))).map(([n]) => n).sort();
  return { modules: [...mods].sort(), users, specs: hit };
}

/**
 * @param {{event: string, labels: string[], changedSpecs: string[] | null, helper?: boolean, draft?: boolean,
 *   uiSpecs?: string[] | null, paths?: string[] | null}} a  changedSpecs null = the diff is unknown; helper = an e2e helper changed; draft = the PR is a
 *   draft now; uiSpecs = the specs a changed shared component reaches (uiReach), null = it could not be read; paths = all the
 *   PR's added / changed / renamed / deleted files (#4711 viewOnly), null = unknown
 * @returns {{mode: "full" | "changed" | "none", views: string[], parts: number[], specs: string[], draft: boolean, web?: boolean, message: string}}
 *   draft true = a draft without the label: e2e and the bundle are skipped (checks.yml reads it as green); web true = a look-only
 *   PR (#4711): no e2e, but the web build still runs (checks.yml build-web)
 */
function decide({ event, labels, changedSpecs, helper = false, draft = false, uiSpecs = [], fast = FAST_MODE, paths = null, i18nRead = [] }) {
  const full = (why) => ({ mode: "full", views: ALL_VIEWS, parts: [1, 2, 3], specs: [], draft: false, message: `full e2e matrix: ${why}` });
  if (event === "push" && fast) {
    // fast mode (#3220), queue stop 20.12 (#4881, lead's decision on the founder's «почему так долго»): a push to main runs ONE smoke job —
    // the main path (estimate builder, invoice and payments, lead → estimate) at 390 light, ≤ 5 min. The specs a commit changed already ran on its
    // PR at all 6 views; the full matrix is the nightly's (a red night = revert the culprit, CHECKS §9 №200). Before the launch (FAST_MODE =
    // false) a push runs the full matrix again. A helper change or an unreadable diff no longer widens a push to 12 jobs.
    return { mode: "changed", views: ["smoke"], parts: [1], specs: SMOKE_SPECS, draft: false, message: `fast mode (#3220, #4881): a push to main runs the smoke specs at 390 light only: ${SMOKE_SPECS.join(" ")}; the full matrix runs nightly` };
  }
  if (event !== "pull_request") return full(`«${event}»`);
  if ((labels || []).includes(MERGE_LABEL)) return full(`label «${MERGE_LABEL}»`);
  if (draft === true) return { mode: "none", views: [], parts: [], specs: [], draft: true, message: "draft PR: no e2e and no bundle until «Ready for review» or the label «" + MERGE_LABEL + "»" };
  if (changedSpecs == null) return full("the PR's diff could not be read");
  if (helper) return full("an e2e helper changed (it reaches every spec)");
  // #4711: only the look — no e2e on the PR, the nightly full matrix checks the screens
  if (viewOnly(paths) && i18nRead && i18nRead.length) return full(`a text of ru/en/es.ts that e2e specs still read changed («${i18nRead[0].text.slice(0, 40)}» in ${i18nRead[0].in[0]}) — not the fast lane of the look (#4838)`);
  if (viewOnly(paths)) return { mode: "none", views: [], parts: [], specs: [], draft: false, lane: "view", message: "only the look changed (#4711, fast lane #4838): types, unit tests and guards only — no e2e, no web build, no database tests; the nightly full matrix checks the screens" };
  // #3807: a shared component — every spec naming its testIDs (or those of the screens built on it)
  if (uiSpecs == null) return full("a shared component (src/ui) changed and its specs could not be found");
  if (uiSpecs.length > UI_WIDE) return full(`a shared component (src/ui) changed: it reaches ${uiSpecs.length} specs (more than ${UI_WIDE})`);
  const own = specsFrom(changedSpecs.map((s) => (s.includes("/") ? s : `apps/mobile/e2e/specs/${s}`)));
  const specs = [...new Set([...own, ...uiSpecs])].sort();
  if (!specs.length) return { mode: "none", views: [], parts: [], specs, draft: false, message: `no spec changed: e2e skipped until the label «${MERGE_LABEL}»` };
  const ui = uiSpecs.length ? `; a shared component (src/ui) changed — its ${uiSpecs.length} specs too` : "";
  return { mode: "changed", views: ["all"], parts: [1], specs, draft: false, message: `only the PR's specs at all 6 views: ${specs.join(" ")}${ui} (full matrix after the label «${MERGE_LABEL}»)` };
}

module.exports = { SMOKE_SPECS, MERGE_LABEL, FAST_MODE, ALL_VIEWS, UI_WIDE, VIEW_RE, UNIT_TEST_RE, CLOUD_RE, cloudNeeded, viewOnly, i18nTextsRead, specsFrom, helperChanged, uiChanged, uiImports, testIds, uiReach, decide };

if (require.main === module) {
  const { execFileSync } = require("node:child_process");
  const fs = require("node:fs");
  const env = process.env;
  const sh = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  let labels = String(env.PR_LABELS || "").split(",").map((s) => s.trim()).filter(Boolean);
  let changedSpecs = null;
  let helper = false;
  let draft = env.PR_DRAFT === "true";
  let uiSpecs = [];
  let paths = null;
  let i18nRead = [];
  if (env.EVENT_NAME === "pull_request") {
    // the labels and the draft state the PR has NOW (a removed label counts as removed, «ready for review» as not a draft);
    // the payload only when GitHub cannot be read
    try {
      const pr = JSON.parse(sh("gh", ["api", `repos/${env.GITHUB_REPOSITORY}/pulls/${env.PR_NUMBER}`, "--jq", "{labels: [.labels[].name], draft: .draft}"]));
      labels = pr.labels.map((s) => String(s).trim()).filter(Boolean);
      draft = pr.draft === true;
    } catch { /* the payload's labels and draft */ }
    // the PR's own changes: from the merge-base of its head (main moving on adds nothing here)
    try {
      // #4711: every file the PR touches — deleted ones and both sides of a rename too (a screen moved into src/ui is not the look)
      paths = sh("git", ["diff", "--name-only", "--no-renames", `${env.BASE_SHA}...${env.PR_HEAD_SHA}`]).split("\n").map((s) => s.trim()).filter(Boolean);
      const amr = sh("git", ["diff", "--name-only", "--diff-filter=AMR", `${env.BASE_SHA}...${env.PR_HEAD_SHA}`]).split("\n");
      changedSpecs = specsFrom(amr);
      helper = helperChanged(amr);
      const changedUi = uiChanged(amr);
      if (changedUi.length) {
        // #3807: the specs the shared component reaches, read from the checkout (the PR's code)
        try {
          const path = require("node:path");
          const root = path.resolve(__dirname, "..");
          const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
          const sources = Object.fromEntries(walk(path.join(root, "apps/mobile/src")).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f))
            .map((f) => [path.relative(root, f).split(path.sep).join("/"), fs.readFileSync(f, "utf8")]));
          const specDir = path.join(root, "apps/mobile/e2e/specs");
          const specs = Object.fromEntries(fs.readdirSync(specDir).filter((f) => f.endsWith(".cjs")).map((f) => [f, fs.readFileSync(path.join(specDir, f), "utf8")]));
          uiSpecs = uiReach({ changedUi, sources, specs }).specs;
          console.log(`shared components changed: ${changedUi.join(" ")} — ${uiSpecs.length} specs name their testIDs`);
        } catch { uiSpecs = null; }
      }
      // #4838: a look-only PR that changed a ru/en/es.ts text — does an e2e spec or helper still read the old text? (cheap grep)
      const i18nPaths = paths.filter((p) => /^apps\/mobile\/src\/i18n\/(?:ru|en|es)\.ts$/.test(p));
      if (viewOnly(paths) && i18nPaths.length) {
        const diff = sh("git", ["diff", "-U0", "--no-renames", `${env.BASE_SHA}...${env.PR_HEAD_SHA}`, "--", ...i18nPaths]);
        const path = require("node:path");
        const e2e = path.resolve(__dirname, "../apps/mobile/e2e");
        const walk = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])) : []);
        const sources = Object.fromEntries(walk(e2e).filter((f) => f.endsWith(".cjs")).map((f) => [path.relative(e2e, f).split(path.sep).join("/"), fs.readFileSync(f, "utf8")]));
        i18nRead = i18nTextsRead(diff, sources);
      }
    } catch { changedSpecs = null; paths = null; }
  } else if (env.EVENT_NAME === "push") {
    // fast mode (#3220): what this push brought to main (before..after); an unknown «before» (a new branch, zeros) — the full matrix
    const before = String(env.BEFORE_SHA || "");
    if (/^[0-9a-f]{40}$/.test(before) && !/^0+$/.test(before)) {
      try {
        const paths = sh("git", ["diff", "--name-only", "--diff-filter=AMR", before, env.PUSH_SHA || "HEAD"]).split("\n");
        changedSpecs = specsFrom(paths);
        helper = helperChanged(paths);
      } catch { changedSpecs = null; }
    }
  }
  const r = decide({ event: env.EVENT_NAME || "", labels, changedSpecs, helper, draft, uiSpecs, paths, i18nRead });
  console.log(r.message);
  const out = [`mode=${r.mode}`, `draft=${r.draft}`, `views=${JSON.stringify(r.views)}`, `parts=${JSON.stringify(r.parts)}`, `specs=${r.specs.join(" ")}`, `lane=${r.lane || "full"}`, `cloud=${cloudNeeded(paths)}`];
  console.log(`cloud scenarios on a PR: ${cloudNeeded(paths) ? "needed" : "not needed"}`);
  if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT, out.join("\n") + "\n");
  else console.log(out.join("\n"));
}
