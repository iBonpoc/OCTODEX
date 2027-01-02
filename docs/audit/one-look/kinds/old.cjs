// Старое: «не используется» — только если нет ни импорта, ни вызова; токены-двойники — «одна роль» и «разные роли».
module.exports = (ctx) => {
  const { L } = ctx;
  const { ts, fs, path, REPO, files, sf, walk, rel, isShowcase, defFile, imports } = L;
  const save = (name, head, rows) => fs.writeFileSync(path.join(ctx.OUT, name), [head.join(","), ...rows.map((r) => r.map((v) => { v = String(v).replace(/\s+/g, " "); return /[",;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(","))].join("\n") + "\n");

  // ---- экспорты src/ui: кто импортирует и вызывает ----
  const testFiles = [];
  (function dive(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (e.name !== "node_modules") dive(p); } else if (/\.(tsx?|cjs)$/.test(e.name)) testFiles.push([p, fs.readFileSync(p, "utf8")]); } })(path.join(REPO, "apps/mobile/test"));
  const ex = new Map(); // "file#name"
  for (const f of files.filter((f) => rel(f).startsWith("ui/")))
    for (const st of sf.get(f).statements) {
      if (!(ts.getCombinedModifierFlags(st.declarationList ? st.declarationList.declarations[0] : st) & ts.ModifierFlags.Export)) continue;
      if (ts.isInterfaceDeclaration(st) || ts.isTypeAliasDeclaration(st)) continue;
      const names = ts.isVariableStatement(st) ? st.declarationList.declarations.filter((d) => ts.isIdentifier(d.name)).map((d) => d.name) : st.name ? [st.name] : [];
      for (const n of names) ex.set(f + "#" + n.text, { f, name: n.text, decl: n, by: new Set(), own: 0 });
    }
  // импорт (в том числе через barrel и namespace)
  for (const f of files)
    for (const [local, imp] of imports.get(f)) {
      if (!imp.file) continue;
      if (imp.name === "*") { walk(sf.get(f), (n) => { if (ts.isPropertyAccessExpression(n) && n.expression.getText() === local) { const e = ex.get(defFile(imp.file, n.name.text) + "#" + n.name.text); if (e) e.by.add(rel(f)); } }); continue; }
      const e = ex.get(defFile(imp.file, imp.name) + "#" + imp.name);
      if (e) e.by.add(rel(f));
    }
  // динамический import()/require с обращением по имени и ссылки внутри своего файла
  for (const e of ex.values()) {
    walk(sf.get(e.f), (n) => { if (ts.isIdentifier(n) && n.text === e.name && n !== e.decl) e.own++; });
    e.tests = testFiles.filter(([, s]) => new RegExp("\\b" + e.name + "\\b").test(s) && new RegExp("ui/(templates/)?" + path.basename(e.f).replace(/\.tsx?$/, "") + "\\b").test(s)).length;
  }
  const ui = [...ex.values()].map((e) => {
    const by = [...e.by], screens = by.filter((r) => !r.startsWith("ui/") && !isShowcase(r)), kit = by.filter((r) => r.startsWith("ui/")), show = by.filter(isShowcase);
    const status = screens.length ? "используется на экранах" : kit.length ? "только внутри src/ui" : show.length ? "только витрина" : e.own ? "только в своём файле" : e.tests ? "только в тестах" : "не используется";
    return [e.name, rel(e.f), status, screens.length, kit.length, show.length, e.own, e.tests, screens.slice(0, 6).join(" ")];
  }).sort((a, b) => a[2].localeCompare(b[2]) || a[0].localeCompare(b[0]));
  save("old-ui.csv", ["имя", "файл", "статус", "файлов_экранов", "файлов_src_ui", "файлов_витрины", "обращений_в_своём_файле", "файлов_тестов", "примеры"], ui);

  // ---- токены с одним значением ----
  const decl = new Map(); // name → {block → value}
  const dir = path.join(REPO, "design/gorix-ds/tokens");
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".css"))) {
    const css = fs.readFileSync(path.join(dir, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const re = /([^{}]+)\{([^{}]*)\}/g; let m;
    while ((m = re.exec(css))) {
      const sel = m[1].trim().replace(/\s+/g, " ");
      for (const d of m[2].split(";")) { const p = d.match(/^\s*(--[\w-]+)\s*:\s*([\s\S]+?)\s*$/); if (p) { if (!decl.has(p[1])) decl.set(p[1], { file, by: {} }); decl.get(p[1]).by[sel] = p[2]; } }
    }
  }
  const resolve = (v, sel, seen = 0) => v.replace(/var\((--[\w-]+)\)/g, (all, n) => { const d = decl.get(n); if (!d || seen > 8) return all; return resolve(d.by[sel] ?? d.by[":root"] ?? Object.values(d.by)[0], sel, seen + 1); });
  const groups = new Map();
  for (const [name, d] of decl) {
    const key = Object.entries(d.by).map(([sel, v]) => sel + "=" + resolve(v, sel).toLowerCase()).sort();
    // значение по всем темам сразу: двойник — только если совпадают все
    const sig = [...new Set(key.map((k) => k.slice(k.indexOf("=") + 1)))].join(" | ");
    if (!groups.has(sig)) groups.set(sig, []);
    groups.get(sig).push(name);
  }
  const roleName = (n) => n.replace(/^--(c|color|motion|component|layout)-/, "--").replace(/^--/, "").replace(/\bduration\b/, "dur");
  const alias = (a, b) => Object.values(decl.get(a).by).some((v) => v.trim() === "var(" + b + ")");
  const out = [];
  for (const [value, names] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
    if (names.length < 2) continue;
    // одна роль: ссылка одного на другое или одинаковое имя после приставки набора
    const parent = new Map(names.map((n) => [n, n]));
    const find = (x) => (parent.get(x) === x ? x : find(parent.get(x)));
    for (const a of names) for (const b of names) if (a < b && (alias(a, b) || alias(b, a) || roleName(a) === roleName(b))) parent.set(find(a), find(b));
    const sets = new Map(); for (const n of names) { const r = find(n); if (!sets.has(r)) sets.set(r, []); sets.get(r).push(n); }
    for (const s of sets.values()) if (s.length > 1) out.push(["одна роль под двумя именами", value, s.length, s.join(" ")]);
    if (sets.size > 1) out.push(["разные роли с одним значением", value, names.length, names.join(" ")]);
  }
  out.sort((a, b) => a[0].localeCompare(b[0]));
  save("old-tokens.csv", ["тип", "значение", "имён", "имена"], out);

  // ---- «›» в документах дизайн-системы ----
  const arrows = [];
  for (const f of fs.readdirSync(path.join(REPO, "design/gorix-ds")).filter((f) => f.endsWith(".md")))
    fs.readFileSync(path.join(REPO, "design/gorix-ds", f), "utf8").split("\n").forEach((ln, i) => { if (ln.includes("›")) arrows.push([f, i + 1, ln.slice(0, 160)]); });
  save("ds-arrow-lines.csv", ["файл", "строка", "фрагмент"], arrows);

  // ---- долг и одобренные исключения сторожей ----
  const ds = JSON.parse(fs.readFileSync(path.join(REPO, "apps/mobile/test/dsExceptions.json"), "utf8"));
  const flat = (o) => Object.entries(o || {});
  save("debt-by-guard.csv", ["сторож:ключ", "файлов", "мест"], flat(ds.debt).map(([k, v]) => [k, Object.keys(v).length, Object.values(v).reduce((a, n) => a + (typeof n === "number" ? n : 1), 0)]));
  fs.writeFileSync(path.join(ctx.OUT, "approved-exceptions.json"), JSON.stringify(ds.approved || {}, null, 2) + "\n");

  const count = (s) => ui.filter((r) => r[2] === s).length;
  ctx.old = { ui: ui.length, unused: count("не используется"), ownOnly: count("только в своём файле"), show: count("только витрина"), kit: count("только внутри src/ui"), one: out.filter((r) => r[0].startsWith("одна")).length, many: out.filter((r) => r[0].startsWith("разные")).length, dsArrows: arrows.length };
  console.log("старое:", JSON.stringify(ctx.old));
};
