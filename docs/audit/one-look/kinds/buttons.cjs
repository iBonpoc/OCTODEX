// Кнопки: вид и размер, место, сколько действий рядом, что делает нажатие.
module.exports = (ctx) => {
  const { L, row } = ctx;
  const { ts, jsx, tagName, attr, attrText, attrExpr, words, files, sf, walk, rel, lineOf, fileOf } = L;
  const ONE = /^(Button|IconButton|HeaderButton|HeaderIcon|ToolButton|CreateButton|MoreButton|HelpButton|LinkRow|Press|Pressable|TouchableOpacity|TouchableHighlight|TouchableWithoutFeedback|MainStep|ToolCell|FracKey|Fab)$/;
  const BAR = /^(ButtonPair|ButtonRow|ButtonMenu|ActionBar|CardBar|HeaderIcons|ActionRow|FracKeys)$/;
  const DATA_PROP = /^(create|more|icons|actions?|main|second|side|items|empty|menu|buttons|primary|secondary|footer|headerActions)$/;
  const isBtnTag = (t) => ONE.test(t) || BAR.test(t);

  // ---- место ----
  const IN = (re, el) => re.test(el);
  const placeFrame = (node) => (fr, i, c) => {
    const { el, prop } = fr;
    const self = node === fr.node;
    if (self) return null;
    const win = () => c.slice(i).some((x) => /^(Sheet|PickerSheet|Menu|StatusMenu|Modal|SheetFooter)$/.test(x.el));
    if (IN(/^(ConfirmDialog|InputDialog)$/, el) || (el === "call" && /^ask/.test(prop))) return "окно по центру";
    if (/^header(Right|Left|Title)?$/.test(prop) || IN(/^(HeaderButton|HeaderIcons|ScreenHeader|ObjectHeader|ObjectHeaderBar|HomeHeader)$/, el) || (el !== "{}" && /^(icons|more)$/.test(prop)) || (el === "{}" && /^(icons|more|headerRight|headerLeft)$/.test(prop))) return "шапка";
    if (IN(/^(Empty|EmptyFilter|EmptySearch|LoadFailed|NotFound|PageNotFound)$/, el) || prop === "empty") return "пусто";
    if (IN(/^(Banner|StatusNote|NowCard|AccessNote|GuideNote|WaitNote|Hints|QueueCard|UpdateBar)$/, el)) return "плашка";
    if (/Field$|^(SearchEntry|Labeled|TextInput)$/.test(el)) return "поле";
    if (IN(/^(ListRow|GroupRow|ContactRow|SwipeRow|SumRow|FactLine|SummaryLine|ToggleRow|OptionRow|ChoiceRow|QueueLine|FigureRow)$/, el)) return "строка";
    if (IN(/^(ActionBar|CardBar|MainStep|SheetFooter)$/, el) || /^(footer|bar|bottomBar)$/.test(prop)) return win() ? "окно снизу · низ" : "низ страницы";
    if (IN(/^(Sheet|PickerSheet|Menu|StatusMenu)$/, el)) return "окно снизу";
    if (IN(/^(Modal|FullscreenOverlay|DocViewerHost)$/, el)) return "на весь экран";
    if (IN(/^(Card|ListCard|ListGroup|GroupedList|FieldGroup|CardList|StatTile|SummaryPlate|HeadSummary|FoldRow|CheckList)$/, el)) return "блок";
    return null;
  };
  const placeOf = (node) => {
    const t = node.tagName && tagName(node);
    if (t && /^(HeaderButton|HeaderIcon)$/.test(t)) return "шапка";
    if (t === "CardBar" || t === "ActionBar") return L.windowOf(node) ? "окно снизу · низ" : "низ страницы";
    const got = [...new Set(L.climb(node, placeFrame(node)))];
    if (!got.length) return "на странице (вне блока)";
    return got.length > 1 ? "разные: " + got.sort().join(" / ") : got[0];
  };

  // ---- действия рядом ----
  function countButtons(n) {
    if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) {
      const el = ts.isJsxElement(n) ? n.openingElement : n, t = tagName(el);
      return ONE.test(t) ? 1 : 0;
    }
    if (ts.isConditionalExpression(n)) return Math.max(countButtons(n.whenTrue), countButtons(n.whenFalse));
    let s = 0; ts.forEachChild(n, (c) => { s += countButtons(c); }); return s;
  }
  const neighbours = (el) => {
    const self = ts.isJsxOpeningElement(el) ? el.parent : el;
    for (let p = self.parent; p; p = p.parent) {
      if (ts.isJsxAttribute(p)) {
        const host = p.parent.parent;
        if (BAR.test(tagName(host))) {
          let s = 0;
          for (const a of host.attributes.properties) if (a.initializer && a !== undefined) s += countButtons(a.initializer);
          return String(Math.max(1, s));
        }
      }
      if (ts.isJsxElement(p) || ts.isJsxFragment(p)) {
        let s = 0; for (const c of p.children) s += countButtons(c);
        return String(Math.max(1, s));
      }
      if (ts.isFunctionLike(p) && ts.isCallExpression(p.parent) && /\.map$/.test(p.parent.expression.getText())) return "список";
    }
    return "1";
  };

  // ---- что делает ----
  function does(expr, f) {
    if (!expr) return "—";
    let body = expr;
    if (ts.isIdentifier(expr)) {
      walk(sf.get(f), (n) => {
        if ((ts.isVariableDeclaration(n) || ts.isFunctionDeclaration(n)) && n.name && n.name.getText() === expr.text) body = ts.isVariableDeclaration(n) ? n.initializer || expr : n;
      });
    }
    const s = body.getText().replace(/\s+/g, " ");
    let m;
    if ((m = s.match(/router\.(push|replace|navigate|dismissTo)\(\s*([^;]{0,60})/))) return "переход → " + m[2].replace(/[)}]+\s*$/, "");
    if (/router\.(back|dismiss)/.test(s)) return "назад";
    if (/Linking\.openURL/.test(s)) return "наружу (телефон, сайт, карта)";
    if (/\bask\w*\(\{/.test(s)) return "подтверждение";
    if ((m = s.match(/\bset([A-Z]\w*)\(/))) return "состояние/окно: set" + m[1];
    if (/toast\.show/.test(s)) return "тост";
    return "действие: " + s.slice(0, 50);
  }

  const variantOf = (el, t) => {
    const parts = [];
    if (t === "Button") parts.push(attrText(el, "variant") || "primary");
    else if (attr(el, "variant")) parts.push(attrText(el, "variant"));
    if (attr(el, "size")) parts.push("size=" + attrText(el, "size"));
    else if (t === "Button") parts.push("size=обычный");
    for (const k of ["full", "grow", "shrink", "oneLine", "tone", "equal", "fill", "keepRow", "halves"]) if (attr(el, k)) parts.push(k + (attrText(el, k) === "true" ? "" : "=" + attrText(el, k)));
    if (t === "Button") parts.push(attr(el, "icon") ? "значок+слово" : "слово");
    return parts.join(" ");
  };
  const handStyle = (el) => {
    const tk = [], hand = [];
    const a = attrExpr(el, "style");
    if (a) walk(a, (n) => {
      if (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n)) { const s = n.getText(); if (/^(space|spaceHalf|rhythm|radius|size|component|font|layout)\b/.test(s)) tk.push(s); }
      if (ts.isNumericLiteral(n) && n.text !== "0" && !(ts.isElementAccessExpression(n.parent) && n.parent.argumentExpression === n)) hand.push((n.parent && ts.isPropertyAssignment(n.parent) ? n.parent.name.getText() + ":" : "") + n.text);
    });
    return { токены: [...new Set(tk)].join(" "), числа_руками: hand.join(" ") };
  };

  const rows = [];
  for (const el of jsx) {
    const t = tagName(el);
    if (!isBtnTag(t)) continue;
    const o = L.originOf(el);
    const label = attrExpr(el, "label") || attrExpr(el, "accessibilityLabel") || attrExpr(el, "a11y") || attrExpr(el, "title");
    let child = "";
    if (!label && ts.isJsxOpeningElement(el)) walk(el.parent, (n) => { if (!child && ts.isCallExpression(n) && n.expression.getText() === "t") child = words(n); });
    rows.push(row(BAR.test(t) ? "ряд кнопок" : "кнопка", el, {
      компонент: t, вариант_размер: variantOf(el, t), общий_свой: o.origin, ...handStyle(el),
      надпись: label ? words(label) : child || (attr(el, "icon") || attr(el, "name") ? "значок " + (attrText(el, "icon") || attrText(el, "name")) : ""),
      место: placeOf(el), действий_рядом: BAR.test(t) ? String(Math.max(1, [...el.attributes.properties].reduce((a, p) => a + (p.initializer ? countButtons(p.initializer) : 0), 0))) : neighbours(el),
      что_делает: BAR.test(t) ? "ряд" : does(attrExpr(el, "onPress"), fileOf(el)),
    }));
  }
  // кнопки, заданные данными: create / more / icons / actions / main / second / items …
  const dataRows = [];
  for (const f of files) {
    walk(sf.get(f), (n) => {
      if (!ts.isObjectLiteralExpression(n)) return;
      const names = new Map(n.properties.filter((p) => p.name).map((p) => [p.name.getText(), p]));
      const label = names.get("label") || names.get("title") || names.get("a11y");
      if (!label || !(names.has("onPress") || names.has("key") || names.has("icon"))) return;
      const c = L.chain(n);
      const host = c.find((x) => x.el !== "{}" && x.el !== "call" && DATA_PROP.test(x.prop));
      const ask = c.find((x) => x.el === "call" && /^ask/.test(x.prop));
      if (!host && !ask) return;
      const val = (p) => (p ? (ts.isPropertyAssignment(p) ? p.initializer : p.name) : null);
      const hostName = ask && !host ? "подтверждение" : host.el + "." + host.prop;
      const inner = c.find((x) => x.el === "{}" && /^(main|second|side)$/.test(x.prop));
      let place;
      if (ask && !host) place = "окно по центру";
      else if (/^(ActionBar|CardBar)$/.test(host.el)) place = L.windowOf(host.node) ? "окно снизу · низ" : "низ страницы";
      else if (/^(icons|more|create)$/.test(host.prop)) place = "шапка";
      else if (/^(Menu|StatusMenu|ActionList|ButtonMenu|PickerSheet)$/.test(host.el)) place = "окно снизу";
      else if (host.prop === "empty" || /^Empty/.test(host.el)) place = "пусто";
      else if (host.node.tagName) place = placeOf(host.node);
      else place = "блок";
      dataRows.push(row("действие данными", n, {
        компонент: hostName + (inner ? "." + inner.prop : ""), вариант_размер: ["variant", "tone", "danger"].map((k) => (names.get(k) && val(names.get(k)) ? k + "=" + val(names.get(k)).getText().replace(/'/g, "") : "")).filter(Boolean).join(" ") || "по умолчанию",
        общий_свой: "данные в общий компонент", надпись: words(val(label)), место: place, действий_рядом: "",
        что_делает: does(val(names.get("onPress")), f),
      }));
    });
  }
  // «действий рядом» для данных: соседи в том же списке того же свойства
  const byHost = new Map();
  for (const x of dataRows) { const k = x.файл + "|" + x.компонент; byHost.set(k, (byHost.get(k) || 0) + 1); }
  for (const x of dataRows) x.действий_рядом = String(byHost.get(x.файл + "|" + x.компонент));

  const all = rows.concat(dataRows).sort((a, b) => a.файл.localeCompare(b.файл) || a.строка - b.строка);
  ctx.buttons = all;
  ctx.write("buttons.csv", all, ["место", "действий_рядом", "что_делает"]);

  // полнота: по каждому компоненту
  const names = ["Button", "IconButton", "HeaderButton", "HeaderIcon", "ToolButton", "CreateButton", "MoreButton", "HelpButton", "LinkRow", "Press", "Pressable", "TouchableOpacity", "MainStep", "ToolCell", "FracKey", "Fab", "ButtonPair", "ButtonRow", "ButtonMenu", "ActionBar", "CardBar", "HeaderIcons", "ActionRow", "FracKeys"];
  for (const t of names) ctx.check("<" + t, rows.filter((x) => x.компонент === t).map((x) => x.файл + ":" + x.строка), new RegExp("(?<![\\w$.\\]])<" + t + "(?![\\w.])(?=\\s|/|>|<|$)", "g"));

  ctx.diff.push({
    file: "РАСХОЖДЕНИЯ-кнопки.md",
    text: () => {
      const app = all.filter((x) => x.зона !== "src/ui");
      const btn = app.filter((x) => x.компонент === "Button" || x.компонент === "IconButton");
      const kit = all.filter((x) => x.зона === "src/ui" && (x.компонент === "Button" || x.компонент === "IconButton"));
      const look = (x) => x.компонент + " " + x.вариант_размер.replace(/ ?значок\+слово| ?слово/g, "").trim();
      return "# Расхождения: кнопки\n\nГруппа — место и сколько действий рядом. Вариант — компонент, вид, размер, растяжение. Витрина не считается; кнопки внутри самих общих компонентов (`src/ui`) — отдельным разделом в конце: там вид выбирается пропами.\n" +
        ctx.variants("Button и IconButton по месту и числу действий", btn, (x) => x.место + " · рядом " + (x.действий_рядом === "1" || x.действий_рядом === "2" ? x.действий_рядом : x.действий_рядом === "список" ? "список" : "3+"), look) +
        ctx.variants("Кнопки по месту (без учёта соседей)", btn, (x) => x.место, look) +
        ctx.variants("Значок или слово по месту", btn, (x) => x.место, (x) => (x.компонент === "IconButton" ? "значок" : x.вариант_размер.includes("значок+слово") ? "значок и слово" : "слово")) +
        ctx.variants("Действия, заданные данными (шапка, меню, нижняя панель)", app.filter((x) => x.вид === "действие данными"), (x) => x.место, (x) => x.компонент + " " + x.вариант_размер) +
        ctx.variants("Одна надпись — сколько видов", btn.filter((x) => x.надпись.startsWith("«")), (x) => x.надпись, look) +
        ctx.variants("Нажимаемое мимо Button и IconButton", app.filter((x) => /^(Press|Pressable|TouchableOpacity|LinkRow|ToolButton|ToolCell)$/.test(x.компонент)), (x) => x.место, (x) => x.компонент + " · " + x.общий_свой) +
        ctx.variants("Внутри общих компонентов src/ui", kit, (x) => x.файл, look);
    },
  });
};
