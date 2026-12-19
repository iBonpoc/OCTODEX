/**
 * #4741 мера Д: a red guard says HOW to fix it, so nobody pushes a guess (4 pushes in a row on one docsLibrary).
 * `hintFor(text)` is pure: the first line of a failed log (or a `--kind` of a guard job) -> {id, why, fix} from the table of
 * CHECKS.md §9. The CLI runs in `if: failure()` steps of .github/workflows/checks.yml and writes the hint into the run summary
 * ($GITHUB_STEP_SUMMARY) and a ::notice. It never fails the job (exit 0): the hint is advice, the guard stays the judge.
 *   node scripts/failureHint.cjs --kind rule22|scenarios|numbers      node scripts/failureHint.cjs --log <file>
 */
const LOCAL = "`npm run check:pr` у себя гоняет ровно эти сторожа до пуша";

/** [match, hint]: `match` is tested on the log text; the order is the priority */
const TABLE = [
  [/PR не ссылается на задачу до-1\.0|rule22/i, { id: "182", why: "Rule 22: задача PR не в вехе «Запуск 1.0» и не в контейнере этапа", fix: "поставьте веху: `env -u GH_TOKEN gh api -X PATCH repos/<repo>/issues/N -F milestone=1` (команда — в тексте ошибки) или добавьте в тело PR `Refs #N` задачи из вехи; затем перезапуск job'а (правка тела сама проверку не запускает)" }],
  [/без сценариев|ДАНО\s*\/\s*КОГДА|scenarioGuard/i, { id: "61, 90, 110", why: "в новом разделе спеки нет сценариев «С1. ДАНО / КОГДА / ТОГДА»", fix: "допишите сценарии в разделе или пометьте `<!-- без сценариев: причина -->`; локально `npm run check:scenarios`" }],
  [/numbersGuard|номер.*(занят|зарезервирован)|уникальн/i, { id: "1 (§1)", why: "номер миграции / e2e / T занят или зарезервирован за другой задачей", fix: "возьмите следующий свободный номер (supabase/migrations/RESERVED.md, e2e/specs), переименуйте файл и ссылки на него; `node scripts/numbersGuard.cjs` с BASE_SHA" }],
  [/docsLibrary\.test/, { id: "72, 100", why: "новый документ без строки «Статус:» в первых строках или без строки в README своей папки", fix: "добавьте «Статус: …» в начало документа и строку с его именем в `docs/<папка>/README.md`; `cd apps/mobile && npx vitest run test/docsLibrary.test.ts`" }],
  [/nestedRadius\.test/, { id: "(новая, #4698)", why: "фиксированное скругление вместо токена роли (вложенные радиусы)", fix: "возьмите радиус из токенов по роли (DS §6.1а) или впишите исключение поимённо в сторож; `npx vitest run test/nestedRadius.test.ts`" }],
  [/leaveGuardForms\.test/, { id: "(новая, #2010)", why: "экран формы без защиты ухода (`useLeaveGuard`, `dirty`, `back={guard.back}`)", fix: "подключите `useLeaveGuard({ dirty… })` и `<Screen form back={guard.back}>`, как в соседнем экране-форме" }],
  [/serverCatalog\.test/, { id: "113, 122", why: "новая функция базы открыта для anon или не в списке серверных вызовов", fix: "`revoke all … from public, anon` и явный `grant execute` (правило 18); добавьте функцию в список сторожа" }],
  [/workflowScopes\.test|persist-credentials/, { id: "182", why: "checkout в workflow без `persist-credentials: false`", fix: "добавьте `with: persist-credentials: false` к каждому `actions/checkout`" }],
  [/e2eWaitGuard|e2eSilentSkipGuard/, { id: "3", why: "в e2e проглочено ожидание (`.catch(() => {})`) или тихий пропуск", fix: "ждите то, что проверяете; вместо `.catch(() => {})` — `.then(() => true, () => false)` и проверка результата" }],
];

/** log text or guard kind -> hint | null */
function hintFor(text) {
  const t = String(text || "");
  const hit = TABLE.find(([re]) => re.test(t));
  return hit ? hit[1] : null;
}

const KINDS = { rule22: "PR не ссылается на задачу до-1.0", scenarios: "без сценариев", numbers: "numbersGuard" };

/** the lines of a hint, for a summary or a comment */
function format(h) {
  return [`**Как чинить** (CHECKS.md §9 №${h.id}): ${h.why}.`, `Исправление: ${h.fix}.`, `${LOCAL}.`].join("\n");
}

module.exports = { TABLE, KINDS, hintFor, format };

if (require.main === module) {
  const fs = require("node:fs");
  const argv = process.argv.slice(2);
  const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  let text = "";
  if (arg("--kind")) text = KINDS[arg("--kind")] || "";
  else if (arg("--log")) { try { text = fs.readFileSync(arg("--log"), "utf8"); } catch { text = ""; } }
  const h = hintFor(text);
  if (!h) { console.log("failureHint: подсказки для этой ошибки нет — см. CHECKS.md §9"); process.exit(0); }
  const out = format(h);
  console.log(`::notice title=Как чинить::${out.replace(/\n/g, " ")}`);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n### Как чинить\n${out}\n`);
  process.exit(0);
}
