#!/usr/bin/env node
// Опись «Единый вид» (#5151), второй заход: разбор кода (AST). Код приложения не меняет.
//   node docs/audit/one-look/scan.cjs          — записать CSV и расхождения, проверить полноту
//   node docs/audit/one-look/scan.cjs --check  — только проверка полноты (код 1 при расхождении)
const L = require("./lib.cjs");
const { files, clean, rel, isShowcase, fs, path } = L;

const OUT = __dirname;
const BASE = ["вид", "файл", "строка", "зона", "экран_или_окно", "компонент", "вариант_размер", "общий_свой", "токены", "числа_руками", "надпись", "осмотрено", "снимок"];
const zone = (r) =>
  isShowcase(r) ? "витрина"
  : r.startsWith("supabase/") ? "сервер"
  : /(^app\/(p|f)\/|docSheet|docPages|Pdf\.ts|pdf|\/shop\/sheet|ClientView|ClientDocSheet)/.test(r) ? "клиенту (страницы, PDF)"
  : r.startsWith("ui/") ? "src/ui"
  : r.startsWith("nav/") ? "оболочка"
  : r.startsWith("modules/") ? "модуль Gutters"
  : "экраны";
const SEEN = "разбор кода";
const NOSHOT = "";

/** строка описи */
const row = (kind, node, extra) => {
  const f = L.fileOf(node), r = rel(f);
  return { вид: kind, файл: r, строка: L.lineOf(node), зона: zone(r), экран_или_окно: L.whereOf(node), _win: L.windowsAt(node), осмотрено: SEEN, снимок: NOSHOT, ...extra };
};
const csvCell = (v) => { v = v === undefined || v === null ? "" : String(v).replace(/\s+/g, " "); return /[",;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
const shotOf = require("./shots.cjs");
const write = (name, rows, extraCols = []) => {
  for (const x of rows) x.снимок = shotOf(x);
  const cols = [...BASE, ...extraCols];
  fs.writeFileSync(path.join(OUT, name), [cols.join(","), ...rows.map((x) => cols.map((c) => csvCell(x[c])).join(","))].join("\n") + "\n");
};

const ctx = { L, row, write, zone, OUT, checks: [], diff: [] };
/** проверка полноты: множества «файл:строка» из разбора и из независимого поиска по тексту без комментариев */
ctx.check = (name, astKeys, re, { explain, only } = {}) => {
  const textKeys = [];
  for (const f of files) {
    if (only && !only(rel(f))) continue;
    clean.get(f).split("\n").forEach((ln, i) => { const n = (ln.match(re) || []).length; for (let k = 0; k < n; k++) textKeys.push(rel(f) + ":" + (i + 1)); });
  }
  const count = (a) => a.reduce((m, k) => m.set(k, (m.get(k) || 0) + 1), new Map());
  const A = count(astKeys), T = count(textKeys), lost = [], extra = [], why = [];
  for (const k of new Set([...A.keys(), ...T.keys()])) {
    const d = (A.get(k) || 0) - (T.get(k) || 0);
    if (!d) continue;
    const reason = explain && explain(k, d);
    if (reason) why.push(k + " — " + reason);
    else (d < 0 ? lost : extra).push(k + (Math.abs(d) > 1 ? " ×" + Math.abs(d) : ""));
  }
  const noShow = (a) => a.filter((k) => !isShowcase(k)).length;
  ctx.checks.push({ name, ast: astKeys.length, text: textKeys.length, astNoShow: noShow(astKeys), lost, extra, why });
};

// порядок видов: кнопки, отступы, вкладки — первыми
for (const m of ["buttons", "spacing", "tabs", "elements", "calls", "arrows", "styles", "letters", "split", "old"]) {
  if (fs.existsSync(path.join(OUT, "kinds", m + ".cjs"))) require("./kinds/" + m + ".cjs")(ctx);
}

// ---------- расхождения ----------
/** rows → раздел «вид × место»: сколько вариантов, самый частый, выбивающиеся поимённо */
ctx.variants = (title, rows, groupBy, variantOf) => {
  const groups = new Map();
  for (const x of rows) { if (x.зона === "витрина") continue; const g = groupBy(x); if (!g) continue; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(x); }
  const out = [`\n## ${title}\n`, "| группа | мест | вариантов | самый частый | его мест | выбивается |", "|---|---:|---:|---|---:|---:|"];
  const detail = [];
  for (const [g, list] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
    const by = new Map();
    for (const x of list) { const v = variantOf(x); if (!by.has(v)) by.set(v, []); by.get(v).push(x); }
    const sorted = [...by].sort((a, b) => b[1].length - a[1].length);
    const [top, topList] = sorted[0];
    const esc = (s) => String(s).replace(/\|/g, "\\|");
    out.push(`| ${esc(g)} | ${list.length} | ${sorted.length} | ${esc(top)} | ${topList.length} | ${list.length - topList.length} |`);
    if (sorted.length > 1) {
      for (const [v, l] of sorted.slice(1)) ctx.found.push({ title, group: g, top, topCount: topList.length, total: list.length, variant: v, rows: l });
      detail.push(`\n### ${title}: ${g}\n`);
      detail.push(`Частый: **${top}** (${topList.length} из ${list.length}). Выбиваются:`);
      for (const [v, l] of sorted.slice(1)) detail.push(`- ${v} — ${l.length}: ${l.map((x) => x.файл + ":" + x.строка).join(", ")}`);
    }
  }
  return out.concat(detail).join("\n") + "\n";
};
const topTen = require("./top.cjs");
for (const d of ctx.diff) {
  ctx.found = [];
  const body = d.text(ctx), nl = body.indexOf("\n"), top = topTen(ctx.found);
  fs.writeFileSync(path.join(OUT, d.file), body.slice(0, nl + 1) + (top ? "\n" + top : "") + body.slice(nl + 1));
}

// ---------- полнота ----------
const MANAGER = {
  "окна <Sheet": [157, "2 лишних — упоминания <Sheet в комментарии ui/heldSheet.ts:28–29; настоящих окон 155"],
  "кнопки <Button": [397, ""], "<IconButton": [67, ""], "Pressable": [8, ""], "TextInput": [2, ""],
  "поля *Field": [317, "у меня все теги на «Field», в том числе SelectField, DateField и свои поля (список ниже); какие 317 считал руководитель, по числу не восстановить"],
  "<Banner": [68, "настоящих элементов 66 (независимый поиск сходится); два других в коде не нашёл"],
  "файлы-адреса в app/ (без _layout)": [83, ""],
};
const bad = ctx.checks.filter((c) => c.lost.length || c.extra.length);
const report = ["# Полнота описи (считает сам скрипт)", "", "«В описи» — строки разбора кода (AST). «В тексте» — независимый поиск по тексту без комментариев. Разница без объяснения — ошибка скрипта (код выхода 1).", "",
  "| что | в описи | в тексте | в описи без витрины | не найдено в описи | лишнее | объяснено |", "|---|---:|---:|---:|---:|---:|---:|",
  ...ctx.checks.map((c) => `| ${c.name} | ${c.ast} | ${c.text} | ${c.astNoShow} | ${c.lost.length} | ${c.extra.length} | ${c.why.length} |`),
  ...ctx.checks.filter((c) => c.why.length || c.lost.length || c.extra.length).flatMap((c) => ["", "## " + c.name, ...c.lost.map((k) => "- НЕ НАЙДЕНО: " + k), ...c.extra.map((k) => "- ЛИШНЕЕ: " + k), ...c.why.map((k) => "- " + k)])];
if (ctx.control) report.push("", "## Сверка с контрольными числами руководителя (main 07319288f, без витрины)", "", "| что | в описи | у руководителя | разница |", "|---|---:|---:|---|", ...Object.entries(ctx.control).map(([k, v]) => { const m = MANAGER[k]; return `| ${k} | ${v} | ${m ? m[0] : ""} | ${m && m[0] !== v ? m[1] : m ? "сходится" : ""} |`; }), "", "Поля по именам (без витрины): " + ctx.fieldNames);
fs.writeFileSync(path.join(OUT, "ПОЛНОТА.md"), report.join("\n") + "\n");
console.log(ctx.checks.map((c) => `${c.name}: ${c.ast}/${c.text} (без витрины ${c.astNoShow})${c.lost.length || c.extra.length ? "  НЕ СХОДИТСЯ −" + c.lost.length + " +" + c.extra.length : ""}`).join("\n"));
for (const c of bad) console.log(c.name, "lost:", c.lost.slice(0, 8), "extra:", c.extra.slice(0, 8));
process.exit(bad.length ? 1 : 0);
