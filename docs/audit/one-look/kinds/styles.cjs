// Значения оформления: радиусы, шрифты, высоты и размеры, цвета, тени — токеном или руками. Только код, комментарии не считаются.
module.exports = (ctx) => {
  const { L, row } = ctx;
  const { ts, files, sf, walk, rel, lineOf } = L;
  const GROUPS = [
    ["скругление", /^(border\w*Radius|radius|rx)$/],
    ["шрифт", /^(fontSize|fontWeight|fontFamily|lineHeight|letterSpacing)$/],
    ["размер", /^(width|height|minWidth|minHeight|maxWidth|maxHeight|hitSlop)$/],
    ["линия и тень", /^(border\w*Width|shadow\w+|elevation|boxShadow|strokeWidth|outlineWidth)$/],
    ["положение и слой", /^(top|left|right|bottom|zIndex)$/],
    ["прозрачность", /^(opacity|fillOpacity|strokeOpacity)$/],
    ["цвет (свойство)", /^(color|backgroundColor|border\w*Color|tintColor|shadowColor|fill|stroke|placeholderTextColor)$/],
    ["время", /^(duration|delay)$/],
  ];
  const COLOR = /(?<![\w&])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])|rgba?\([^)]*\)|hsla?\([^)]*\)/g;
  const rows = [];
  for (const f of files) {
    const dict = /\/i18n\/(ru|en|es)[^/]*\.ts$/.test(f);
    walk(sf.get(f), (n) => {
      let key, expr;
      if (ts.isPropertyAssignment(n) && ts.isObjectLiteralExpression(n.parent)) { key = n.name.getText().replace(/['"]/g, ""); expr = n.initializer; }
      else if (ts.isJsxAttribute(n) && n.initializer) { key = n.name.getText(); expr = ts.isJsxExpression(n.initializer) ? n.initializer.expression : n.initializer; }
      if (key && expr) {
        const g = GROUPS.find(([, re]) => re.test(key));
        if (g) {
          const s = expr.getText().replace(/\s+/g, " ");
          const tk = s.match(/\b((space|spaceHalf|rhythm|radius|size|component|font|layout|motion|drawing|print|z|theme|themes)\b[\w.\[\]]*|c\.[a-z]\w*|colors?\.\w+)/g) || [];
          const hand = [];
          walk(expr, (x) => {
            if (ts.isNumericLiteral(x) && x.text !== "0" && x.text !== "1" && !(ts.isElementAccessExpression(x.parent) && x.parent.argumentExpression === x)) hand.push(x.text);
            if (ts.isStringLiteralLike(x) && (x.text.match(COLOR) || (g[0] === "размер" && /^\d+%$/.test(x.text)))) hand.push(x.text);
          });
          if (tk.length || hand.length) rows.push(row(g[0], n, { компонент: key, вариант_размер: s.slice(0, 60), общий_свой: rel(f).startsWith("ui/") ? "в общем компоненте" : "на месте", токены: [...new Set(tk)].join(" "), числа_руками: hand.join(" "), надпись: "" }));
        }
      }
      // цвета прямо в строках (в том числе CSS шаблонов)
      const raw = ts.isStringLiteralLike(n) || (n.kind >= ts.SyntaxKind.TemplateHead && n.kind <= ts.SyntaxKind.TemplateTail) ? n.getText() : null;
      if (raw && !dict) { const m = raw.match(COLOR); if (m) rows.push(row("цвет (записан значением)", n, { компонент: "строка", вариант_размер: m.length + " шт.", общий_свой: rel(f).startsWith("ui/") ? "в общем компоненте" : "на месте", токены: "", числа_руками: [...new Set(m)].join(" "), надпись: "" })); }
    });
  }
  rows.sort((a, b) => a.файл.localeCompare(b.файл) || a.строка - b.строка);
  ctx.styles = rows;
  ctx.write("styles.csv", rows);
  ctx.diff.push({
    file: "РАСХОЖДЕНИЯ-значения.md",
    text: () => {
      const app = rows.filter((x) => x.зона !== "витрина");
      const val = (x) => (x.токены || x.вариант_размер) + (x.числа_руками && x.токены ? " + руками" : "");
      return "# Расхождения: скругления, шрифты, размеры, цвета, тени\n" +
        ["скругление", "шрифт", "линия и тень", "прозрачность", "время"].map((g) => ctx.variants(g, app.filter((x) => x.вид === g), (x) => x.компонент, val)).join("") +
        "\n## Вписано руками (мимо токенов)\n\n| вид | файл:строка | свойство | значение |\n|---|---|---|---|\n" +
        app.filter((x) => x.числа_руками).map((x) => `| ${x.вид} | ${x.файл}:${x.строка} | ${x.компонент} | ${x.числа_руками.replace(/\|/g, "\\|")} |`).join("\n") + "\n";
    },
  });
};
