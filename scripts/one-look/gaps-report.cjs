/* Distances and tabs of a --gaps run → $OL_OUT/gaps.md: «pair → which distances in px and how often → examples». */
const fs = require("node:fs");
const OUT = process.env.OL_OUT;
const screenOf = (p) => p.replace(/\/[a-z]{1,3}\d+(?=\/|$)|\/[\w-]*demo[\w-]*|\/[0-9a-f]{8}-[\w-]+|\/(cat|sup|jt|tpl|act|pay)-[\w-]+/g, "/[id]");
const gaps = new Map(), tabs = new Map(), safe = new Map();
for (const line of fs.readFileSync(`${OUT}/records.jsonl`, "utf8").split("\n")) {
  if (!line.startsWith('{"t":')) continue;
  const r = JSON.parse(line);
  r.screen = screenOf(r.path);
  if (r.t === "gap") gaps.set([r.w, r.pair, r.px, r.screen, r.a, r.b].join("|"), r);
  else if (r.t === "safe") safe.set([r.edge, r.where, r.px, r.screen, r.a].join("|"), r);
  else tabs.set([r.w, r.part, r.screen, r.testid, r.item, r.gaps, r.radius, r.font].join("|"), r);
}
const count = (list, key) => {
  const m = new Map();
  for (const x of list) m.set(key(x), (m.get(key(x)) || 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]);
};
const cell = (c) => String(c).replace(/\|/g, "/");
const table = (head, rows) => `\n| ${head.join(" | ")} |\n|${head.map(() => "---").join("|")}|\n${rows.map((r) => `| ${r.map(cell).join(" | ")} |`).join("\n")}\n`;
const all = [...gaps.values()];
const where = (r) => `${r.screen} · ${r.a} · ${r.file}`;
const widths = [...new Set(all.map((r) => r.w))].sort((a, b) => a - b);
let md = `Замеров (разных мест): ${all.length}; по ширинам: ${widths.map((w) => `${w} — ${all.filter((r) => r.w === w).length}`).join(", ")}. Экранов: ${new Set(all.map((r) => r.screen)).size}.\n`;
for (const w of widths) {
  const here = all.filter((r) => r.w === w);
  const pairs = count(here, (r) => r.pair).filter(([, n]) => n >= Number(process.env.OL_MIN || 5));
  md += `\n## ${w}\n` + table(["пара", "мест", "px (раз)", "разных", "примеры: самое частое · самое редкое"], pairs.map(([pair, n]) => {
    const list = here.filter((r) => r.pair === pair);
    const px = count(list, (r) => r.px);
    const ex = (v) => { const r = list.find((x) => x.px === v); return `${v}: ${where(r)}`; };
    return [pair, n, px.slice(0, 7).map(([v, k]) => `${v} (${k})`).join(", ") + (px.length > 7 ? " …" : ""), px.length, [ex(px[0][0]), px.length > 1 ? ex(px[px.length - 1][0]) : ""].filter(Boolean).join(" · ")];
  }));
  md += `\nПар реже 5 мест: ${count(here, (r) => r.pair).length - pairs.length}.\n`;
}
const t = [...tabs.values()];
md += "\n## Вкладки всех видов\n" + table(["часть", "ширина", "мест", "высота пункта", "между пунктами", "скругление", "кегль", "значок", "от левого края", "снизу", "пример"], count(t, (r) => `${r.part}|${r.w}`).sort((a, b) => a[0].localeCompare(b[0])).map(([k, n]) => {
  const [part, w] = k.split("|");
  const list = t.filter((r) => r.part === part && String(r.w) === w);
  const vals = (f) => count(list, (r) => r[f]).slice(0, 4).map(([v, c]) => `${v} (${c})`).join(", ");
  return [part, w, n, vals("item"), vals("gaps"), vals("radius"), vals("font"), vals("icon"), vals("left"), vals("bottom"), `${list[0].screen} · ${list[0].testid}`];
}));
if (safe.size) {
  const s = [...safe.values()];
  md += "\n## Безопасные зоны (390, верх 47 и низ 34)\n" + table(["край", "где", "мест", "px до зоны (раз)", "примеры"], count(s, (r) => `${r.edge}|${r.where}`).map(([k, n]) => {
    const [edge, where] = k.split("|");
    const list = s.filter((r) => r.edge === edge && r.where === where);
    const px = count(list, (r) => r.px).sort((a, b) => a[0] - b[0]);
    const ex = (v) => { const r = list.find((x) => x.px === v); return `${v}: ${r.screen} · ${r.a} · ${r.file}`; };
    return [edge, where, n, px.map(([v, c]) => `${v} (${c})`).slice(0, 12).join(", ") + (px.length > 12 ? " …" : ""), [ex(px[0][0]), ex(count(list, (r) => r.px)[0][0])].join(" · ")];
  }));
}
fs.writeFileSync(`${OUT}/gaps.md`, md);
console.log(md.slice(0, 3000));
