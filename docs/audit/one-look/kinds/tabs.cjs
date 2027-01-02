// Вкладки: нижняя полоса, вкладки записи, фильтры, переключатели — что главное и что второстепенное.
module.exports = (ctx) => {
  const { L, row } = ctx;
  const { ts, jsx, tagName, attr, attrExpr, attrText, words, walk, rel, files, sf, fileOf } = L;
  const TYPES = [
    ["нижняя полоса / боковое меню", /^(Tabs|Tabs\.Screen|TabBar|SideNav|NativeTabs)$/],
    ["вкладки записи", /^(ViewTabs)$/],
    ["переключатель вида или значения", /^(Segmented|ViewSwitch|ModeToggle|ModeRow)$/],
    ["фильтры списка", /^(FilterBar|FilterRow|FilterChips|FilterHeaderState)$/],
    ["выбор статуса", /^(StatusPicker|StatusMenu)$/],
  ];
  const DATA = /^(tabs|views|filters|segments|viewTabs|filter|switcher|view)$/;

  const itemsOf = (el) => {
    const out = [];
    for (const name of ["items", "tabs", "options", "views", "filters", "segments", "modes", "values"]) {
      let e = attrExpr(el, name);
      if (!e) continue;
      if (ts.isIdentifier(e)) { const id = e.text; walk(sf.get(fileOf(el)), (n) => { if (ts.isVariableDeclaration(n) && n.name.getText() === id && n.initializer) e = n.initializer; }); }
      walk(e, (n) => { if (ts.isPropertyAssignment(n) && /^(label|title|a11y)$/.test(n.name.getText())) out.push(words(n.initializer)); });
      if (!out.length) out.push(e.getText().replace(/\s+/g, " ").slice(0, 80));
    }
    if (attr(el, "name") || attr(el, "options")) { const n = attrText(el, "name"); if (n) out.unshift(n); }
    return out.join(", ").slice(0, 200);
  };

  const rows = [];
  for (const el of jsx) {
    const t = tagName(el);
    const type = TYPES.find(([, re]) => re.test(t));
    if (!type) continue;
    rows.push(row("вкладки", el, {
      компонент: t, вариант_размер: ["variant", "size", "fit", "scroll", "icons"].filter((k) => attr(el, k)).map((k) => k + "=" + attrText(el, k)).join(" ") || "по умолчанию",
      общий_свой: L.originOf(el).origin, надпись: itemsOf(el), тип: type[0],
      что_делает: attr(el, "onChange") ? "меняет: " + attrText(el, "onChange") : attr(el, "onPick") ? "меняет: " + attrText(el, "onPick") : "",
    }));
  }
  // заданные данными в шаблонах экранов
  for (const f of files)
    walk(sf.get(f), (n) => {
      if (!ts.isJsxAttribute(n) || !DATA.test(n.name.getText())) return;
      const el = n.parent.parent, t = tagName(el);
      if (!/Screen$|^ModulePage$/.test(t)) return;
      rows.push(row("вкладки данными", n, { компонент: t + "." + n.name.getText(), вариант_размер: "задано шаблоном", общий_свой: "данные в общий шаблон", надпись: n.initializer ? words(n.initializer.expression || n.initializer) : "", тип: /filter/i.test(n.name.getText()) ? "фильтры списка" : "вкладки шаблона" }));
    });

  // главное / второстепенное: порядок на одном экране
  const RANK = { "нижняя полоса / боковое меню": 0, "вкладки записи": 1, "вкладки шаблона": 1, "переключатель вида или значения": 2, "фильтры списка": 3, "выбор статуса": 4 };
  const byScreen = new Map();
  for (const x of rows) { const k = x.экран_или_окно; if (!byScreen.has(k)) byScreen.set(k, []); byScreen.get(k).push(x); }
  for (const list of byScreen.values()) {
    const top = Math.min(...list.map((x) => RANK[x.тип]));
    for (const x of list) x.иерархия = list.length === 1 ? "единственные на экране" : RANK[x.тип] === top ? "главные" : "второстепенные";
  }
  rows.sort((a, b) => a.файл.localeCompare(b.файл) || a.строка - b.строка);
  ctx.tabs = rows;
  ctx.write("tabs.csv", rows, ["тип", "иерархия", "что_делает"]);

  for (const t of ["Tabs", "Tabs.Screen", "TabBar", "SideNav", "ViewTabs", "Segmented", "ViewSwitch", "ModeToggle", "ModeRow", "FilterBar", "FilterRow", "StatusMenu"])
    ctx.check("<" + t, rows.filter((x) => x.компонент === t).map((x) => x.файл + ":" + x.строка), new RegExp("(?<![\\w$.\\]])<" + t.replace(".", "\\.") + "(?![\\w.])(?=\\s|/|>|<|$)", "g"));

  ctx.diff.push({
    file: "РАСХОЖДЕНИЯ-вкладки.md",
    text: () => {
      const list = rows.filter((x) => x.зона !== "витрина");
      return "# Расхождения: вкладки\n" +
        ctx.variants("Тип вкладок — каким компонентом", list, (x) => x.тип, (x) => x.компонент + " " + x.вариант_размер) +
        ctx.variants("Один компонент — на разных местах", list, (x) => x.компонент, (x) => x.тип + " · " + x.иерархия) +
        "\n## Экраны, где вкладок несколько видов\n\n" +
        [...byScreen].filter(([, l]) => new Set(l.map((x) => x.компонент)).size > 1).map(([s, l]) => `- ${s}: ${l.map((x) => `${x.компонент} (${x.тип}, ${x.иерархия}) ${x.файл}:${x.строка}`).join("; ")}`).join("\n") +
        "\n\n## Все места\n\n| тип | компонент | где | файл:строка | пункты |\n|---|---|---|---|---|\n" +
        list.map((x) => `| ${x.тип} | ${x.компонент} | ${x.экран_или_окно} | ${x.файл}:${x.строка} | ${x.надпись.replace(/\|/g, "\\|")} |`).join("\n") + "\n";
    },
  });
};
