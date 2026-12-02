/**
 * Daily «Ошибки приложения» (#1555, spec 78 §5, §3.5 Б3). Reads platform.errors_counts(7) through the Supabase Management API
 * (the release key, environment `release`) and keeps ONE open task «Ошибки приложения» with the top 10 groups; a new group
 * that reached ≥ 3 companies gets its own task «ошибка».
 * THE REPOSITORY IS PUBLIC: the task shows NOTHING the app sent — no message, stack, route, company or person. Only the
 * server's fingerprint (a hash, first 12 characters), the kind, the version and build, and numbers. The texts of a group are
 * read in Studio: `select * from platform.errors_summary(7) where fingerprint like '<12 chars>%'`.
 * The answer of the database is never printed to the log. `bodyOf` / `spreadOf` are pure (apps/mobile/test/clientErrorsIssue.test.ts).
 */
const TITLE = "Ошибки приложения (ежедневная сводка)";
const LABEL = "ошибка";
const KINDS = new Set(["js", "render", "outbox", "sync"]);
const SPREAD = 3;

/** small numbers are shown as «<3»: «1 company, 1 person» in a public task would point at one company (security-check №5) */
const shown = (n) => (n < 3 ? "<3" : String(n));
const int = (v) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.floor(Number(v)) : 0);
/** one group, with only the fields that may be shown: anything else of the row is dropped here */
function safeRow(r) {
  const fp = typeof r?.fingerprint === "string" && /^[0-9a-f]{64}$/.test(r.fingerprint) ? r.fingerprint.slice(0, 12) : null;
  if (!fp) return null;
  return {
    fp,
    kind: KINDS.has(r.kind) ? r.kind : "?",
    version: typeof r.app_version === "string" && /^(\d{1,3}\.\d{1,3}\.\d{1,3}|other)$/.test(r.app_version) ? r.app_version : "?",
    build: r.build == null ? "—" : String(int(r.build)),
    records: int(r.records),
    companies: int(r.companies),
    people: int(r.people),
  };
}

/** the task's text: a table of numbers inside a code block; the rows the app's data could not shape */
function bodyOf(rows, runUrl) {
  const safe = (rows || []).map(safeRow).filter(Boolean).slice(0, 10);
  const lines = safe.map((g) => `${g.fp}  ${g.kind.padEnd(6)} ${g.version.padEnd(8)} ${g.build.padStart(6)} ${String(g.records).padStart(7)} ${shown(g.companies).padStart(9)} ${shown(g.people).padStart(6)}`);
  return [
    "Сводка за 7 дней (#1555, спека 78 §5). Только числа: репозиторий публичный — тексты ошибок, маршруты и компании здесь не показываются.",
    "Тексты группы — в Studio: `select * from platform.errors_summary(7) where fingerprint like '<отпечаток>%'`.",
    "",
    "```",
    "отпечаток     вид    версия   сборка записей компаний  людей",
    ...(lines.length ? lines : ["(ошибок нет)"]),
    "```",
    "",
    `Прогон: ${String(runUrl || "").replace(/[^A-Za-z0-9:/._-]/g, "")}`,
  ].join("\n");
}

/** the groups that need their own task: ≥ 3 companies and no task for their fingerprint yet */
function spreadOf(rows, knownFps) {
  return (rows || []).map(safeRow).filter((g) => g && g.companies >= SPREAD && !knownFps.includes(g.fp));
}
const spreadTitle = (g) => `Ошибка приложения ${g.fp} (${g.kind}) — у ${g.companies} компаний`;
const spreadBody = (g, runUrl) =>
  [
    `Группа ошибок с отпечатком \`${g.fp}\` (вид ${g.kind}, версия ${g.version}, сборка ${g.build}) встретилась у ${g.companies} компаний, ${shown(g.people)} человек, записей ${g.records} (#1555).`,
    "Текст — только в Studio: `select * from platform.errors_summary(7) where fingerprint like '" + g.fp + "%'`.",
    `Прогон: ${String(runUrl || "").replace(/[^A-Za-z0-9:/._-]/g, "")}`,
  ].join("\n");

module.exports = { TITLE, LABEL, SPREAD, shown, safeRow, bodyOf, spreadOf, spreadTitle, spreadBody };

if (require.main === module) {
  const { execFileSync } = require("node:child_process");
  const gh = (a) => execFileSync("gh", a, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const repo = process.env.GITHUB_REPOSITORY;
  const runUrl = process.env.RUN_URL || "";
  const ref = process.env.PROJECT_REF;
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  (async () => {
    const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query: "select * from platform.errors_counts(7)" }),
    });
    // the answer is never printed: only its status
    if (!res.ok) {
      console.log(`client errors: the query was refused (HTTP ${res.status})`);
      process.exit(1);
    }
    const rows = await res.json();
    const open = JSON.parse(gh(["issue", "list", "-R", repo, "--state", "open", "--search", `"${TITLE}" in:title`, "--json", "number,title"]) || "[]").find((i) => i.title === TITLE);
    const body = bodyOf(rows, runUrl);
    if (open) gh(["issue", "edit", String(open.number), "-R", repo, "--body", body]);
    else gh(["issue", "create", "-R", repo, "--title", TITLE, "--body", body]);
    const known = JSON.parse(gh(["issue", "list", "-R", repo, "--state", "all", "--label", LABEL, "--search", "\"Ошибка приложения\" in:title", "--limit", "200", "--json", "title"]) || "[]")
      .map((i) => (/Ошибка приложения ([0-9a-f]{12})/.exec(i.title) || [])[1])
      .filter(Boolean);
    const spread = spreadOf(rows, known);
    for (const g of spread) gh(["issue", "create", "-R", repo, "--title", spreadTitle(g), "--label", LABEL, "--body", spreadBody(g, runUrl)]);
    console.log(`client errors: ${Array.isArray(rows) ? rows.length : 0} groups; the summary ${open ? "updated" : "created"}; new spread tasks ${spread.length}`);
  })().catch((e) => {
    console.log(`client errors: failed (${e && e.name ? e.name : "error"})`);
    process.exit(1);
  });
}
