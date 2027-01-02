// Стрелки: где стоит и что делает нажатие. Все упоминания chevron, знаки ›‹⌄⌃❯▸▾ и неявные стрелки ListRow / FoldRow.
module.exports = (ctx) => {
  const { L, row } = ctx;
  const { ts, files, sf, walk, rel, jsx, tagName, attr, attrExpr, attrText, words, fileOf, lineOf } = L;
  const ARROW = /[›‹⌄⌃❯▸▾]/;
  const does = (expr, f) => {
    if (!expr) return "";
    let body = expr;
    if (ts.isIdentifier(expr)) walk(sf.get(f), (n) => { if ((ts.isVariableDeclaration(n) || ts.isFunctionDeclaration(n)) && n.name && n.name.getText() === expr.text) body = ts.isVariableDeclaration(n) ? n.initializer || expr : n; });
    const s = body.getText().replace(/\s+/g, " ");
    let m;
    if ((m = s.match(/router\.(push|replace|navigate)\(\s*([^;]{0,60})/))) return "переход → " + m[2].replace(/[)}]+\s*$/, "");
    if (/router\.(back|dismiss)/.test(s)) return "назад";
    if (/Linking\.openURL/.test(s)) return "наружу";
    if ((m = s.match(/\bset([A-Z]\w*)\(([^)]{0,20})/))) return (/!/.test(m[2]) ? "раскрыть/свернуть: set" : "окно или состояние: set") + m[1];
    return "действие: " + s.slice(0, 50);
  };
  /** что нажимается: сам элемент или ближайший предок с onPress */
  const press = (node) => {
    const self = node.attributes ? node : null;
    if (self && attr(self, "onPress")) return [tagName(self), does(attrExpr(self, "onPress"), fileOf(self))];
    for (const fr of L.chain(node)) {
      if (fr.el === "{}" || fr.el === "call") continue;
      const a = attrExpr(fr.node, "onPress") || attrExpr(fr.node, "onChange") || attrExpr(fr.node, "onToggle");
      if (a) return [tagName(fr.node), does(a, fileOf(fr.node))];
    }
    return ["", "сама не нажимается (или нажатие задано внутри компонента)"];
  };
  const hostEl = (n) => { for (let p = n; p && !ts.isSourceFile(p); p = p.parent) { if (ts.isJsxOpeningElement(p) || ts.isJsxSelfClosingElement(p)) return p; if (ts.isJsxElement(p)) return p.openingElement; } return null; };
  const rows = [];
  const add = (kind, n, what, extra = {}) => {
    const el = hostEl(n);
    const [host, act] = el ? press(el) : ["", ""];
    rows.push(row("стрелка", n, { компонент: el ? tagName(el) : "код", вариант_размер: kind, общий_свой: el ? L.originOf(el).origin : "", надпись: what, где: host ? "внутри " + host : el ? "в " + tagName(el) : "в данных или расчёте", что_делает: act, ...extra }));
  };
  for (const f of files) {
    const isDict = /\/i18n\/(ru|en|es)[^/]*\.ts$/.test(f);
    walk(sf.get(f), (n) => {
      const text = ts.isIdentifier(n) || ts.isStringLiteralLike(n) || ts.isJsxText(n) ? n.text : [ts.SyntaxKind.TemplateHead, ts.SyntaxKind.TemplateMiddle, ts.SyntaxKind.TemplateTail, ts.SyntaxKind.RegularExpressionLiteral].includes(n.kind) ? n.getText() : null;
      if (text === null) return;
      const hits = text.match(/chevron/g);
      if (hits) for (let i = 0; i < hits.length; i++) add("значок chevron", n, text.slice(0, 40));
      if (ARROW.test(text) && !(ts.isIdentifier(n))) {
        if (isDict) { if (/\/ru[^/]*\.ts$/.test(f)) rows.push(row("стрелка", n, { компонент: "надпись i18n", вариант_размер: "знак в тексте", надпись: text.slice(0, 80), где: n.parent.name ? n.parent.name.getText() : "", что_делает: "видна там, где показан ключ" })); }
        else add("знак в тексте", n, text.trim().slice(0, 60));
      }
    });
  }
  for (const el of jsx) {
    const t = tagName(el);
    if (!/^(ListRow|FoldRow)$/.test(t) || (t === "ListRow" && !attr(el, "onPress")) || attrText(el, "chevron") === "false" || attr(el, "chevron")) continue;
    rows.push(row("стрелка", el, { компонент: t, вариант_размер: "рисуется по умолчанию", общий_свой: "общий (src/ui)", надпись: words(attrExpr(el, "title")), где: "в " + t, что_делает: t === "FoldRow" ? "раскрыть/свернуть" : does(attrExpr(el, "onPress"), fileOf(el)) }));
  }
  rows.sort((a, b) => a.файл.localeCompare(b.файл) || a.строка - b.строка);
  ctx.arrows = rows;
  ctx.write("arrows.csv", rows, ["где", "что_делает"]);
  ctx.check("стрелка: слово chevron в коде", rows.filter((x) => x.вариант_размер === "значок chevron").map((x) => x.файл + ":" + x.строка), /chevron/g);

  ctx.diff.push({
    file: "РАСХОЖДЕНИЯ-стрелки.md",
    text: () => {
      const app = rows.filter((x) => x.зона !== "витрина");
      return "# Расхождения: стрелки\n\nСтрока описи — одно упоминание (значок, проп, знак), не обязательно одна видимая стрелка.\n" +
        ctx.variants("Что делает нажатие там, где стрелка", app, (x) => x.вариант_размер, (x) => x.что_делает.replace(/ →.*|: .*/, "")) +
        ctx.variants("Какой знак на каком компоненте", app, (x) => x.компонент, (x) => x.вариант_размер + " " + (x.надпись.match(/chevron\w*|[›‹⌄⌃❯▸▾]/) || [""])[0]);
    },
  });
};
