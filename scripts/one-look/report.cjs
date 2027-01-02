/* Records of a trial run → tables ($OL_OUT/report.md). The source of every value is read back from its mark (tokens.cjs). */
const fs = require("node:fs");
const { fingerprints, rgb } = require("./tokens.cjs");

const OUT = process.env.OL_OUT;
const trial = JSON.parse(fs.readFileSync(`${OUT}/trial.json`, "utf8"));
const single = JSON.parse(process.env.OL_ROLES || "[]");
const { set, numberOf, colorOf } = fingerprints();
/** the parts that only carry a look given by another one */
const CARRIERS = new Set(["Press", "Tap", "T", "Icon", "Row", "Col", "NestRadius"]);

const uniq = new Map();
for (const line of fs.readFileSync(`${OUT}/records.jsonl`, "utf8").split("\n")) {
  if (!line) continue;
  const r = JSON.parse(line);
  r.ui = r.chain.find((n) => !CARRIERS.has(n)) || (r.chain.includes("T") ? "T" : r.chain[0]) || "(сам экран)";
  r.screen = r.path.replace(/\/[a-z]{1,3}\d+(?=\/|$)|\/[\w-]*demo[\w-]*|\/(cat|sup|jt|tpl)-[\w-]+/g, "/[id]");
  const key = JSON.stringify([r.ui, r.v, r.owner, r.tag, r.testid.replace(/\d+/g, "#"), r.p, r.root]);
  if (!uniq.has(key)) uniq.set(key, r);
}
const recs = [...uniq.values()];
const where = (r) => `${r.screen} · ${r.testid || r.text || r.tag} · ${r.ownerFile || (r.chain[0] ? "src/ui" : "?")}`;
const count = (list, key) => {
  const m = new Map();
  for (const x of list) m.set(key(x), (m.get(key(x)) || 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]);
};
let md = `Элементов (разных): ${recs.length}. Экранов: ${new Set(recs.map((r) => r.screen)).size}. Частей src/ui и экранных: ${new Set(recs.map((r) => r.ui)).size}.\n`;
const table = (head, rows) => { md += `\n| ${head.join(" | ")} |\n|${head.map(() => "---").join("|")}|\n${rows.map((r) => `| ${r.map((c) => String(c).replace(/\|/g, "/")).join(" | ")} |`).join("\n")}\n`; };

if (single.length) {
  for (const role of single) {
    const v = trial[role];
    const hit = recs.filter((r) => Object.values(r.p).some((x) => x === `${v}px` || x === v));
    md += `\n## ${role} = ${v}: стали такими\n`;
    table(["часть", "элементов", "пример"], count(hit, (r) => r.ui).map(([k, n]) => [k, n, where(hit.find((r) => r.ui === k))]));
  }
  fs.writeFileSync(`${OUT}/report.md`, md);
  console.log(md);
  process.exit(0);
}

/** tokens written as another token: their own mark here, one source in the file */
const ALIAS = { "component.sheetRadius": "radius.sheet", "component.tip.radius": "radius.tip", "component.checkbox.radius": "radius.checkbox", "component.figureRow.iconRadius": "radius.inner" };
/** "12.0156px" → the token; a whole number → written by hand; anything else — counted from tokens */
const nums = [...numberOf.keys()].sort((a, b) => a - b);
function source(text, unit) {
  const x = parseFloat(text) * (unit === "ms" ? 1000 : 1);
  if (!x || Math.abs(x) >= 999) return null;
  const hit = nums.find((n) => Math.abs(n - Math.abs(x)) < 0.006);
  if (hit !== undefined) return ALIAS[numberOf.get(hit)] ?? numberOf.get(hit);
  return Math.abs(x - Math.round(x)) < 0.002 ? `целое ${Math.round(x * 100) / 100}` : `расчёт ≈${Math.round(x * 10) / 10}`;
}
const colour = (text) => {
  const c = rgb(text.replace(/^rgb\(([^)]*)\)$/, "rgba($1, 1)"));
  if (!c || c[3] === 0) return null;
  const t = colorOf.get(c.slice(0, 3).join(","));
  return t ? t.replace(/^(themes|accents\.yellow)\.(dark|light)\./, "цвет ") .replace(/^accents\.yellow\./, "цвет ") : `мимо темы ${text}`;
};
const PROPS = {
  "скругление": (r) => (r.p.radius ? r.p.radius.split(" ").map((x) => (x.endsWith("%") ? "круг %" : source(x))) : []),
  "мин. высота": (r) => [r.p.minHeight && source(r.p.minHeight)],
  "внутренний отступ": (r) => ["paddingTop", "paddingBottom", "paddingLeft", "paddingRight"].map((k) => r.p[k] && source(r.p[k])),
  "внешний отступ": (r) => ["marginTop", "marginBottom"].map((k) => r.p[k] && source(r.p[k])),
  "зазор": (r) => ["rowGap", "columnGap"].map((k) => r.p[k] && source(r.p[k])),
  "размер значка": (r) => [r.tag === "svg" && r.chain.includes("Icon") && r.p.height && source(r.p.height)],
  "кегль": (r) => [r.p.fontSize && source(r.p.fontSize)],
  "длительность": (r) => [r.p.transition, r.p.animation].flatMap((x) => (x ? x.split(", ").map((d) => source(d, "ms")) : [])),
  "цвет": (r) => ["color", "background", "borderColor", "stroke"].map((k) => r.p[k] && colour(r.p[k])),
};
const uses = []; // { prop, src, r }
for (const r of recs) for (const [prop, read] of Object.entries(PROPS)) for (const src of new Set(read(r).filter(Boolean))) uses.push({ prop, src, r });
fs.writeFileSync(`${OUT}/uses.json`, JSON.stringify(uses.map((u) => [u.prop, u.src, u.r.ui, u.r.v, where(u.r)])));

/** role → the part, the property, the one token it should follow */
const ROLES = [
  ["Кнопка: скругление", ["Button"], "скругление", /^radius\.button$/],
  ["Кнопка-значок: скругление", ["IconButton", "HeaderButton"], "скругление", /^radius\.iconButton$/],
  ["Поле: скругление", ["TextField", "SelectField"], "скругление", /^radius\.field$/],
  ["Карточка: скругление", ["Card"], "скругление", /^radius\.card$/, true],
  ["Окно снизу: скругление", ["Glass"], "скругление", /^radius\.sheet$/],
  ["Тост: скругление", ["OneToast"], "скругление", /^radius\.toast$/],
  ["Сегменты: скругление", ["Segmented"], "скругление", /^radius\.segment$/],
  ["Вкладки экрана: скругление", ["Tabs"], "скругление", /^radius\.tab$/],
  ["Фильтры и чипы выбора: скругление", ["FilterBar", "ChipsRow", "MultiChips"], "скругление", /^radius\.filter$/],
  ["Бейдж статуса: скругление", ["StatusPill", "StatusChip"], "скругление", /^radius\.badge$/],
  ["Плашка: скругление", ["Banner"], "скругление", /^component\.banner\.radius$/],
  ["Кнопка: высота", ["Button"], "мин. высота", /^component\.button\.|^component\.mainBar$/],
  ["Поле: высота", ["TextField", "SelectField"], "мин. высота", /^component\.field\.|^size\.fieldPhone$/],
  ["Кнопка: отступы", ["Button"], "внутренний отступ", /^space\.|^component\.button\./],
  ["Поле: отступы", ["TextField", "SelectField"], "внутренний отступ", /^space\.|^component\.(field|floatField)\./],
  ["Карточка: отступы", ["Card"], "внутренний отступ", /^rhythm\.(cardPad|rowGap)$/, true],
  ["Кнопка: кегль", ["Button"], "кегль", /^font\.size\.button$/],
  ["Поле: кегль ввода", ["TextField"], "кегль", /^font\.size\.(input|body|caption|micro)$/],
];
md += "\n## Роли: один ли источник\n";
const roleRows = [];
const misses = [];
for (const [name, parts, prop, ok, rootOnly] of ROLES) {
  const all = uses.filter((u) => u.prop === prop && parts.includes(u.r.ui) && (!rootOnly || u.r.root));
  if (!all.length) { roleRows.push([name, "обход не встретил", "—", "—", "—"]); continue; }
  const good = all.filter((u) => ok.test(u.src));
  const derived = all.filter((u) => u.src.startsWith("расчёт"));
  const bad = all.filter((u) => !ok.test(u.src) && !u.src.startsWith("расчёт"));
  const srcs = count(all, (u) => (u.src.startsWith("расчёт") ? "расчёт из токенов" : u.src)).map(([k, n]) => `${k} (${n})`);
  roleRows.push([name, srcs.length === 1 && !bad.length ? "да" : `нет: ${srcs.slice(0, 6).join(", ")}${srcs.length > 6 ? ` …ещё ${srcs.length - 6}` : ""}`, good.length, derived.length, bad.length]);
  if (bad.length) misses.push([name, bad]);
}
for (const v of ["display", "title", "heading", "body", "caption", "micro", "figure", "figureSm"]) {
  const all = uses.filter((u) => u.prop === "кегль" && u.r.v === v && u.r.chain[0] === "T");
  if (!all.length) continue;
  const bad = all.filter((u) => u.src !== `font.size.${v}` && !u.src.startsWith("расчёт"));
  const srcs = count(all, (u) => u.src).map(([k, n]) => `${k} (${n})`);
  roleRows.push([`Текст «${v}»: кегль`, srcs.length === 1 && !bad.length ? "да" : `нет: ${srcs.slice(0, 6).join(", ")}`, all.length - bad.length, 0, bad.length]);
  if (bad.length) misses.push([`Текст «${v}»: кегль`, bad]);
}
table(["роль", "один источник?", "по своему токену", "расчётом из токенов", "мимо"], roleRows);

/** the roles by part: every property of every part of the role → the sources it reads */
// [role, parts, whole]: «whole» — everything the part draws (a bar, a menu); else only what this part is the nearest to
const GROUPS = [
  ["Шапка экрана и окна", "HeaderBar HeaderBig HeaderPlate HeaderStill SheetHead HomeHeader", true],
  ["Кнопки шапки", "HeaderButton HeaderIcon HeaderBack HeaderClose HeaderIcons MoreButton MenuButton"],
  ["Нижняя полоса вкладок", "TabBar", true],
  ["Боковое меню (820 и 1280)", "SideNav", true],
  ["Вкладки записи", "ViewTabs Tabs ViewSteps", true],
  ["Переключатель", "Segmented ViewSwitch", true],
  ["Фильтры", "FilterBar FilterRow", true],
  ["Чипы", "ChipsRow ChoiceChips MultiChips ChipStrip", true],
  ["Меню (☰, «⋯», статус, действия)", "Drawer MenuRow Menu StatusMenu ActionList ButtonMenu ActionRow", true],
  ["Уведомления: плашка, тост, строка", "Banner OneToast ToastView StatusNote GuideNote WaitNote", true],
  ["Галочки", "CheckMark SelectedCheck DoneCircle DoneMark", true],
  ["Строки выбора с галочкой", "ChoiceRow CheckList"],
  ["Выключатели", "Toggle ModeToggle", true],
  ["Строка с выключателем", "ToggleRow"],
  ["«＋»", "Fab FabSheet CreateButton", true],
  ["Диалоги-вопросы", "ConfirmDialog UnsavedAskSheet WhyNotSheet", true],
  ["Нижняя панель кнопок", "CardBar ActionBar SheetFooter FooterArea", true],
];
md += "\n## Роли по частям: что откуда читают\n";
table(["роль", "свойство", "источники (элементов)"], GROUPS.flatMap(([name, parts, whole]) => {
  const set = new Set(parts.split(" "));
  const mine = uses.filter((u) => u.prop !== "цвет" && (whole ? u.r.chain.some((c) => set.has(c)) : set.has(u.r.ui)));
  if (!mine.length) return [[name, "—", "обход не встретил"]];
  return ["скругление", "мин. высота", "внутренний отступ", "зазор", "кегль", "размер значка"].map((p) => {
    const list = mine.filter((u) => u.prop === p);
    const srcs = count(list, (u) => (u.src.startsWith("расчёт") ? "расчёт" : u.src));
    return [name, p, srcs.slice(0, 6).map(([k, n]) => `${k} (${n})`).join(", ") + (srcs.length > 6 ? ` …ещё ${srcs.length - 6}` : "")];
  }).filter((r) => r[2]);
}));

md += "\n## Цвета: токен темы → сколько элементов\n";
const colours = uses.filter((u) => u.prop === "цвет");
table(["цвет темы", "элементов"], count(colours.filter((u) => !u.src.startsWith("мимо")), (u) => u.src.replace("цвет ", "")));
md += `\nМимо темы: ${count(colours.filter((u) => u.src.startsWith("мимо")), (u) => u.src.replace("мимо темы ", "")).slice(0, 12).map(([k, n]) => `${k} (${n})`).join(", ")}\n`;

md += "\n## Где не изменилось бы (по роли: значение, экран · элемент · файл)\n";
for (const [name, bad] of misses) {
  md += `\n**${name}**\n`;
  const groups = count(bad, (u) => `${u.src} · ${u.r.ownerFile || "src/ui"} · ${u.r.testid.replace(/\d+/g, "#") || u.r.tag}`);
  for (const [k, n] of groups.slice(0, 10)) {
    const u = bad.find((x) => `${x.src} · ${x.r.ownerFile || "src/ui"} · ${x.r.testid.replace(/\d+/g, "#") || x.r.tag}` === k);
    md += `- ${u.src} — ${where(u.r)}${n > 1 ? ` (×${n})` : ""}\n`;
  }
  if (groups.length > 10) md += `- …ещё ${groups.length - 10} мест\n`;
}

md += "\n## Какие роли слиплись в один токен (меняешь одно — меняется и это)\n";
const byToken = new Map();
for (const u of uses) {
  if (u.prop === "цвет" || /^(целое|расчёт|мимо|круг)/.test(u.src)) continue;
  if (!byToken.has(u.src)) byToken.set(u.src, new Map());
  const m = byToken.get(u.src);
  m.set(u.r.ui, (m.get(u.r.ui) || 0) + 1);
}
const shared = [...byToken].filter(([t, m]) => m.size > 1 && /^(radius|component|size|font|rhythm|motion)\./.test(t)).sort((a, b) => b[1].size - a[1].size);
table(["токен", "частей", "кто читает (элементов)"], shared.map(([t, m]) => [t, m.size, [...m].sort((a, b) => b[1] - a[1]).slice(0, 9).map(([k, n]) => `${k} ${n}`).join(", ") + (m.size > 9 ? " …" : "")]));

md += "\n## Не из токена напрямую: целое число (написано в коде или округлённый расчёт) и чужой цвет\n";
const hand = uses.filter((u) => /^(целое|мимо)/.test(u.src));
table(["что", "мест", "чаще всего", "пример"], count(hand, (u) => u.prop).map(([p, n]) => {
  const list = hand.filter((u) => u.prop === p);
  return [p, n, count(list, (u) => u.src).slice(0, 5).map(([k, c]) => `${k} (${c})`).join(", "), where(list[0].r)];
}));

md += "\n## Токены размеров, которых обход не увидел ни на одном элементе\n";
const seenTokens = new Set(uses.map((u) => u.src));
const unseen = Object.keys(set).filter((k) => /^(radius|size|font\.size|rhythm|motion)\./.test(k) && !seenTokens.has(k));
md += `\n${unseen.join(", ") || "нет"}\n`;
fs.writeFileSync(`${OUT}/report.md`, md);
console.log(md);
