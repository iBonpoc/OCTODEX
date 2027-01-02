// Привязка строк описи к снимкам ветки shots/all-screens (index.csv: адрес или файл:строка → снимок).
const { execFileSync } = require("child_process");
const L = require("./lib.cjs");
const REF = "origin/shots/all-screens:docs/audit/all-screens/index.csv";
let text = "";
try { text = execFileSync("git", ["show", REF], { cwd: L.REPO, encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "ignore"] }); } catch { /* ветки нет — колонка скажет «нет» */ }
const cells = (ln) => { const out = []; let cur = "", q = false; for (let i = 0; i < ln.length; i++) { const c = ln[i]; if (q) { if (c === '"' && ln[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; } else if (c === '"') q = true; else if (c === ",") { out.push(cur); cur = ""; } else cur += c; } out.push(cur); return out; };
const byRoute = new Map(), byLine = new Map();
for (const ln of text.split("\n").slice(1)) {
  if (!ln) continue;
  const [key, , shot, mark, why] = cells(ln);
  const rec = { shot, ok: mark === "снято", why };
  const m = key.match(/^(.*\.tsx?):(\d+)$/);
  const map = m ? byLine : byRoute, k = m ? key : key.split("?")[0];
  const old = map.get(k);
  if (!old || (!old.ok && rec.ok) || (rec.ok && /390-dark/.test(shot) && !/390-dark/.test(old.shot))) map.set(k, rec);
}
/** окна, у которых в index есть своя строка: диапазон строк всего элемента окна */
const windows = [];
for (const [key, rec] of byLine) {
  const i = key.lastIndexOf(":"), file = key.slice(0, i), line = Number(key.slice(i + 1));
  const el = L.jsx.find((e) => L.rel(L.fileOf(e)) === file && L.lineOf(e) === line);
  if (!el) { windows.push({ file, from: line, to: line, rec }); continue; }
  const whole = L.ts.isJsxOpeningElement(el) ? el.parent : el, sf = el.getSourceFile();
  windows.push({ file, from: line, to: sf.getLineAndCharacterOfPosition(whole.end).line + 1, rec });
}
const route = (screen) => {
  if (byRoute.has(screen)) return byRoute.get(screen);
  const re = new RegExp("^" + screen.replace(/[.*+?^${}()|\\]/g, "\\$&").replace(/\[[^\]]+\]/g, "[^/]+") + "$");
  for (const [k, v] of byRoute) if (re.test(k)) return v;
  return null;
};
module.exports = (row) => {
  if (!text) return "нет: ветки shots/all-screens нет";
  const inWin = windows.filter((w) => w.file === row.файл && w.from <= row.строка && row.строка <= w.to).sort((a, b) => a.to - a.from - (b.to - b.from))[0];
  if (inWin) return inWin.rec.ok ? inWin.rec.shot + " (окно)" : "нет: окно не снято — " + inWin.rec.why.slice(0, 80);
  const own = (row._win || []).map((k) => byLine.get(k)).filter(Boolean);
  const seen = own.find((r) => r.ok);
  if (seen) return seen.shot + " (окно)";
  if (own.length) return "нет: окно не снято — " + own[0].why.slice(0, 80);
  const where = String(row.экран_или_окно || "");
  if (where.includes("окно:")) return "нет: окна нет в index.csv по файлу и строке";
  for (const s of where.split(" · ")[0].split(" ")) {
    if (!s.startsWith("/")) continue;
    const r = route(s === "/" ? "/today" : s);
    if (r && r.ok) return r.shot + " (экран " + s + "; виден ли элемент, не проверено)";
  }
  if (where.startsWith("общий компонент")) return "нет: общий компонент — смотреть снимки мест вызова";
  if (where.startsWith("сервер")) return "нет: на сервере, экрана нет";
  return "нет: адреса элемента нет в index.csv";
};
module.exports.found = !!text;
