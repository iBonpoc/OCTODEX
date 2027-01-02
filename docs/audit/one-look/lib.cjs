// Разбор кода (AST) для описи «Единый вид» (#5151). Только чтение.
const fs = require("fs"), path = require("path");
const REPO = path.resolve(__dirname, "..", "..", "..");
const ts = require(require.resolve("typescript", { paths: [REPO] }));
const SRC = path.join(REPO, "apps/mobile/src");
const ROOTS = [SRC, path.join(REPO, "supabase/functions")];

const files = [];
for (const root of ROOTS)
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== "node_modules") walk(p); }
      else if (/\.tsx?$/.test(e.name) && !/\.(test|d)\./.test(e.name)) files.push(p);
    }
  })(root);
files.sort();

const rel = (p) => path.relative(REPO, p).replace(/^apps\/mobile\/src\//, "");
const isShowcase = (r) => /^(features\/showcase\/|app\/settings\/design-system\/)/.test(r);
const src = new Map(files.map((f) => [f, fs.readFileSync(f, "utf8")]));
const sf = new Map(files.map((f) => [f, ts.createSourceFile(f, src.get(f), ts.ScriptTarget.Latest, true, f.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS)]));
const lineOf = (n) => { const s = n.getSourceFile(); return s.getLineAndCharacterOfPosition(n.getStart(s)).line + 1; };
const fileOf = (n) => n.getSourceFile().fileName;
const walk = (n, fn) => { fn(n); ts.forEachChild(n, (c) => walk(c, fn)); };

// ---------- токены (значения в px) ----------
const tokens = (() => {
  const out = {};
  const js = ts.transpileModule(fs.readFileSync(path.join(REPO, "packages/design-tokens/src/index.ts"), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function("exports", "require", "module", js)(out, () => ({}), { exports: out });
  return out;
})();

// ---------- русские надписи ----------
const ru = new Map();
for (const f of files.filter((f) => /\/i18n\/ru[^/]*\.ts$/.test(f)))
  walk(sf.get(f), (n) => {
    if (ts.isPropertyAssignment(n) && ts.isStringLiteralLike(n.initializer) && ts.isStringLiteralLike(n.name)) ru.set(n.name.text, n.initializer.text);
  });
/** человеческий текст выражения: t('k') → «надпись» */
function words(expr) {
  if (!expr) return "";
  const parts = [];
  walk(expr, (n) => {
    if (ts.isStringLiteralLike(n) && ru.has(n.text)) parts.push("«" + ru.get(n.text) + "»");
    else if (ts.isStringLiteralLike(n) && n.parent && ts.isJsxAttribute(n.parent)) parts.push("«" + n.text + "»");
  });
  if (!parts.length) parts.push(expr.getText());
  return [...new Set(parts)].join(" / ").replace(/\s+/g, " ").slice(0, 100);
}

// ---------- импорты ----------
function resolveSpec(from, spec) {
  let base;
  if (spec.startsWith("@/")) base = path.join(SRC, spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(from), spec);
  else return null;
  for (const c of [base, base + ".ts", base + ".tsx", base + ".web.tsx", base + ".native.tsx", base + ".web.ts", base + ".native.ts", base + "/index.ts", base + "/index.tsx"]) if (src.has(c)) return c;
  return null;
}
const imports = new Map(); // file → Map(local → {file, name, module})
const reexports = new Map(); // file → [{file, names: Map|null}]
const importers = new Map(); // file → Set(files)
for (const f of files) {
  const m = new Map(); imports.set(f, m);
  const re = []; reexports.set(f, re);
  const edge = (to) => { if (to) { if (!importers.has(to)) importers.set(to, new Set()); importers.get(to).add(f); } };
  walk(sf.get(f), (n) => {
    if (ts.isImportDeclaration(n)) {
      const spec = n.moduleSpecifier.text, to = resolveSpec(f, spec), c = n.importClause;
      edge(to);
      if (!c) return;
      if (c.name) m.set(c.name.text, { file: to, name: "default", module: spec });
      const b = c.namedBindings;
      if (b && ts.isNamespaceImport(b)) m.set(b.name.text, { file: to, name: "*", module: spec });
      if (b && ts.isNamedImports(b)) for (const e of b.elements) m.set(e.name.text, { file: to, name: (e.propertyName || e.name).text, module: spec });
    } else if (ts.isExportDeclaration(n) && n.moduleSpecifier) {
      const to = resolveSpec(f, n.moduleSpecifier.text); edge(to);
      const names = n.exportClause && ts.isNamedExports(n.exportClause) ? new Map(n.exportClause.elements.map((e) => [e.name.text, (e.propertyName || e.name).text])) : null;
      if (to) re.push({ file: to, names });
    } else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && n.arguments[0] && ts.isStringLiteralLike(n.arguments[0])) edge(resolveSpec(f, n.arguments[0].text));
    else if (ts.isCallExpression(n) && n.expression.getText() === "require" && n.arguments[0] && ts.isStringLiteralLike(n.arguments[0])) edge(resolveSpec(f, n.arguments[0].text));
  });
}
/** где на самом деле объявлено имя, импортированное из файла (сквозь barrel) */
function defFile(file, name, seen = new Set()) {
  if (!file || seen.has(file)) return file;
  seen.add(file);
  let local = false;
  walk(sf.get(file), (n) => {
    if ((ts.isFunctionDeclaration(n) || ts.isVariableDeclaration(n) || ts.isClassDeclaration(n)) && n.name && ts.isIdentifier(n.name) && n.name.text === name) local = true;
  });
  if (local) return file;
  for (const r of reexports.get(file)) {
    if (r.names && r.names.has(name)) return defFile(r.file, r.names.get(name), seen);
    if (!r.names) { const d = defFile(r.file, name, seen); if (d && d !== r.file) return d; let has = false; walk(sf.get(r.file), (n) => { if ((ts.isFunctionDeclaration(n) || ts.isVariableDeclaration(n)) && n.name && n.name.text === name) has = true; }); if (has) return r.file; }
  }
  return file;
}

// ---------- компоненты и их вызовы ----------
const tagName = (el) => el.tagName.getText();
const jsx = []; // все открывающие / самозакрывающиеся элементы
for (const f of files) walk(sf.get(f), (n) => { if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) jsx.push(n); });

/** функция верхнего уровня, внутри которой стоит узел */
function owner(n) {
  let last = null;
  for (let p = n; p && !ts.isSourceFile(p); p = p.parent) {
    if (ts.isFunctionDeclaration(p) && p.name) last = p.name.text;
    else if (ts.isVariableDeclaration(p) && ts.isIdentifier(p.name) && p.parent.parent && ts.isVariableStatement(p.parent.parent) && ts.isSourceFile(p.parent.parent.parent)) last = p.name.text;
  }
  return last;
}
const usages = new Map(); // "file#Name" → [jsx node]
for (const el of jsx) {
  const f = fileOf(el), name = tagName(el).split(".")[0];
  if (!/^[A-Z]/.test(name)) continue;
  const imp = imports.get(f).get(name);
  const to = imp ? (imp.file ? defFile(imp.file, imp.name === "default" ? name : imp.name) : null) : f;
  if (!to) continue;
  const key = to + "#" + (imp && imp.name !== "default" ? imp.name : name);
  if (!usages.has(key)) usages.set(key, []);
  usages.get(key).push(el);
}

// ---------- экран ----------
const routeOf = (r) => "/" + r.replace(/^app\//, "").replace(/\.tsx?$/, "").replace(/\(tabs\)\//, "").replace(/(^|\/)index$/, "");
// экраны модулей объявлены в module.ts: `draw: () => require("./draw/DrawScreen").default` → /module/<модуль>/draw
const moduleRoutes = new Map();
for (const f of files.filter((f) => /\/modules\/[^/]+\/module\.ts$/.test(f)))
  walk(sf.get(f), (n) => {
    if (!ts.isPropertyAssignment(n) || !ts.isArrowFunction(n.initializer)) return;
    const m = n.initializer.getText().match(/require\(["']([^"']+)["']\)/), to = m && resolveSpec(f, m[1]);
    if (to) moduleRoutes.set(to, "/module/" + path.basename(path.dirname(f)) + "/" + n.name.getText().replace(/["']/g, ""));
  });
const screenMemo = new Map();
function screens(f) {
  if (screenMemo.has(f)) return screenMemo.get(f);
  const out = new Set(), seen = new Set([f]), q = [f];
  while (q.length) {
    const x = q.shift(), r = rel(x);
    if (r.startsWith("app/")) { out.add(routeOf(r)); continue; }
    if (moduleRoutes.has(x)) { out.add(moduleRoutes.get(x)); continue; }
    if (r.startsWith("ui/") || /^modules\/(registry|[^/]+\/module)\.ts$/.test(r)) continue;
    for (const p of importers.get(x) || []) if (!seen.has(p)) { seen.add(p); q.push(p); }
  }
  const list = [...out].sort();
  screenMemo.set(f, list);
  return list;
}
function screenText(f) {
  const r = rel(f);
  if (r.startsWith("supabase/")) return "сервер: " + r.split("/")[2];
  if (r.startsWith("ui/")) return "общий компонент (везде, где вызван)";
  const all = screens(f), real = all.filter((x) => r.startsWith("app/") || !x.startsWith("/settings/design-system"));
  const s = real.length ? real : all;
  if (!s.length) return r.startsWith("nav/") ? "оболочка (навигация)" : "без адреса: " + r;
  return s.slice(0, 3).join(" ") + (s.length > 3 ? ` (+${s.length - 3})` : "");
}

const attr = (el, name) => el.attributes.properties.find((a) => ts.isJsxAttribute(a) && a.name.getText() === name);
const attrExpr = (el, name) => { const a = attr(el, name); if (!a || !a.initializer) return null; return ts.isJsxExpression(a.initializer) ? a.initializer.expression : a.initializer; };
const attrText = (el, name) => { const a = attr(el, name); if (!a) return ""; if (!a.initializer) return "true"; const e = attrExpr(el, name); return e ? (ts.isStringLiteralLike(e) ? e.text : e.getText().replace(/\s+/g, " ").slice(0, 60)) : ""; };

/**
 * Цепочка предков узла: [{el: имя тега, prop: через какое свойство, node}] от ближнего к дальнему.
 * Переменная с разметкой и помощник-функция продолжаются в месте, где они вставлены.
 */
function chain(node, depth = 0) {
  const out = [];
  let n = node;
  while (n.parent && !ts.isSourceFile(n.parent)) {
    const p = n.parent;
    if (ts.isJsxElement(p) && n !== p.openingElement && n !== p.closingElement) out.push({ el: tagName(p.openingElement), prop: "children", node: p.openingElement });
    else if (ts.isJsxAttribute(p)) { const el = p.parent.parent; out.push({ el: tagName(el), prop: p.name.getText(), node: el }); n = el; if (ts.isJsxOpeningElement(el)) n = el.parent; continue; }
    else if (ts.isPropertyAssignment(p) && n === p.initializer) out.push({ el: "{}", prop: p.name.getText(), node: p });
    else if (ts.isCallExpression(p) && p.expression !== n) out.push({ el: "call", prop: p.expression.getText(), node: p });
    else if ((ts.isVariableDeclaration(p) && ts.isIdentifier(p.name)) || (ts.isFunctionDeclaration(p) && p.name)) {
      const name = p.name.text;
      if (name !== owner(node) && depth < 4) {
        let scope = p; while (scope.parent && !ts.isSourceFile(scope.parent) && !ts.isFunctionLike(scope.parent)) scope = scope.parent;
        let use = null;
        walk(scope.parent || scope, (x) => {
          if (use || !ts.isIdentifier(x) || x.text !== name || x === p.name) return;
          for (let q = x.parent; q; q = q.parent) { if (q === p) return; if (ts.isJsxExpression(q) || ts.isJsxOpeningElement(q) || ts.isJsxSelfClosingElement(q)) { use = x; return; } }
        });
        if (use) return out.concat(chain(use, depth + 1));
      }
    }
    n = p;
  }
  return out;
}
/** цепочка с подъёмом в места, где вызван охватывающий компонент (пока test не найдёт совпадение). Возвращает список совпадений */
function climb(node, test, depth = 0, seen = new Set()) {
  const c = chain(node);
  for (let i = 0; i < c.length; i++) { const hit = test(c[i], i, c); if (hit) return [hit]; }
  const name = owner(node), key = fileOf(node) + "#" + name;
  if (!name || depth > 4 || seen.has(key)) return [];
  seen.add(key);
  const out = [];
  for (const u of (usages.get(key) || []).slice(0, 40)) if (!isShowcase(rel(fileOf(u)))) out.push(...climb(u, test, depth + 1, seen));
  return out;
}

const WINDOW = /^(Sheet|ConfirmDialog|InputDialog|Modal|FullscreenOverlay|PickerSheet|UnsavedAskSheet|WhyNotSheet|Menu|StatusMenu)$/;
const winMemo = new Map();
const winNodes = new Map(); // узел → ["файл:строка"] окон вокруг него
/** окно, в котором стоит узел (сам элемент-окно считается своим окном) */
function windowOf(node) {
  if (winMemo.has(node)) return winMemo.get(node);
  const of = (el, name) => `${name} ${words(attrExpr(el, "title") || attrExpr(el, "label")) || "(без заголовка)"}`;
  let res;
  const at = [];
  const hit = (el, name) => { at.push(rel(fileOf(el)) + ":" + lineOf(el)); return of(el, name); };
  if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && WINDOW.test(tagName(node))) res = [hit(node, tagName(node))];
  else res = climb(node, (fr) => (fr.el !== "{}" && fr.el !== "call" && WINDOW.test(fr.el) ? hit(fr.node, fr.el) : null));
  winNodes.set(node, [...new Set(at)]);
  res = [...new Set(res)];
  const txt = res.length ? "окно: " + res.slice(0, 2).join("; ") + (res.length > 2 ? ` (+${res.length - 2})` : "") : "";
  winMemo.set(node, txt);
  return txt;
}
const windowsAt = (n) => { windowOf(n); return winNodes.get(n) || []; };
const whereOf = (n) => { const w = windowOf(n); return screenText(fileOf(n)) + (w ? " · " + w : ""); };

/** общий (src/ui), модуль, свой (объявлен в экранах), системный (React Native и библиотеки) */
function originOf(el) {
  const f = fileOf(el), name = tagName(el).split(".")[0];
  const imp = imports.get(f).get(name);
  if (imp && !imp.file) return { origin: "системный (" + imp.module + ")", def: "" };
  const d = imp ? defFile(imp.file, imp.name === "default" ? name : imp.name) : f;
  if (!/^[A-Z]/.test(name)) return { origin: "системный", def: "" };
  const r = rel(d);
  if (r.startsWith("ui/")) return { origin: "общий (src/ui)", def: r };
  return { origin: r.startsWith("nav/") ? "общий (nav)" : "свой", def: r };
}

// ---------- независимый подсчёт: текст без комментариев ----------
function stripComments(s) {
  let out = "", i = 0, q = null; const stack = [];
  while (i < s.length) {
    const c = s[i], d = s[i + 1];
    if (q) {
      if (c === "\\") { out += c + (d || ""); i += 2; continue; }
      if (q === "`" && c === "$" && d === "{") { stack.push(0); q = null; out += "${"; i += 2; continue; }
      if (c === q || (c === "\n" && q !== "`")) q = null;
      out += c; i++; continue;
    }
    if (c === "/" && d === "/" && s[i - 1] !== ":" && s[i - 1] !== "\\") { while (i < s.length && s[i] !== "\n") i++; continue; }
    if (c === "/" && d === "*" && !/[\w]/.test(s[i - 1] || "")) { const e = s.indexOf("*/", i + 2); const cut = s.slice(i, e < 0 ? s.length : e + 2); out += cut.replace(/[^\n]/g, " "); i += cut.length; continue; }
    if (c === "'" || c === '"') { const end = s.indexOf(c, i + 1), nl = s.indexOf("\n", i + 1); if (end > 0 && (nl < 0 || end < nl)) q = c; }
    else if (c === "`") q = c;
    if (stack.length) { if (c === "{") stack[stack.length - 1]++; else if (c === "}") { if (stack[stack.length - 1] === 0) { stack.pop(); q = "`"; out += c; i++; continue; } stack[stack.length - 1]--; } }
    out += c; i++;
  }
  return out;
}
const clean = new Map(files.map((f) => [f, stripComments(src.get(f))]));

module.exports = { ts, fs, path, REPO, SRC, files, src, sf, clean, rel, isShowcase, lineOf, fileOf, walk, tokens, ru, words, jsx, tagName, attr, attrExpr, attrText, owner, usages, imports, importers, reexports, resolveSpec, defFile, chain, climb, windowOf, windowsAt, whereOf, screenText, screens, originOf, WINDOW };
