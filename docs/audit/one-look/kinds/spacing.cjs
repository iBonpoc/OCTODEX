// Отступы: каждое свойство padding/margin/gap — стили, пропсы и CSS в шаблонах (PDF, страницы клиенту, сервер).
module.exports = (ctx) => {
  const { L, row } = ctx;
  const { ts, files, sf, walk, rel, lineOf, fileOf, tagName, tokens, clean } = L;
  const KEY = /^(padding|margin)(Top|Bottom|Left|Right|Start|End|Horizontal|Vertical|Block|Inline)?(Start|End)?$|^(gap|rowGap|columnGap)$/;
  const FIELD = /Field$|^(Labeled|SearchEntry|Toggle|ToggleRow|OptionRows|OptionTiles|ChoiceList|ChoiceRow|Stepper|NumberBar|NumberTrio|SelectBar)$/;
  const BLOCK = /^(Card|ListCard|ListGroup|GroupedList|FieldGroup|CardList|Banner|StatusNote|NowCard|AccessNote|QueueCard|StatGrid|CardGrid|SummaryPlate|HeadSummary|FoldRow|CheckList|Empty|ActionRow)$/;
  const HEAD = /^(SectionTitle|GroupHead|ListCardHeader|ScreenHeader|ObjectHeader)$/;
  const BTN = /^(Button|IconButton|ButtonPair|ButtonRow)$/;

  /** значение выражения в px (по токенам пакета) */
  const px = (expr) => {
    const s = expr.getText();
    if (!/^[\s\w.\[\]()+\-*\/?:]+$/.test(s)) return null;
    try {
      const names = ["space", "spaceHalf", "rhythm", "radius", "size", "component", "font", "layout"];
      const v = new Function(...names, '"use strict";return (' + s + ")")(...names.map((n) => tokens[n]));
      return typeof v === "number" ? v : null;
    } catch { return null; }
  };
  const split = (expr) => {
    const tk = [], hand = [];
    walk(expr, (n) => {
      if (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n)) { const s = n.getText(); if (/^(space|spaceHalf|rhythm|radius|size|component|font|layout|insets|drawing|print)\b/.test(s)) tk.push(s); }
      if (ts.isNumericLiteral(n) && n.text !== "0" && !(ts.isElementAccessExpression(n.parent) && n.parent.argumentExpression === n)) hand.push(n.text);
    });
    return { tk: [...new Set(tk)].filter((a, i, all) => !all.some((b) => b !== a && b.startsWith(a + "."))).join(" "), hand: hand.join(" ") };
  };

  /** прямые дети элемента (теги), через условия и списки */
  const kids = (el) => {
    const out = [];
    const host = ts.isJsxOpeningElement(el) ? el.parent : null;
    const go = (n) => {
      if (ts.isJsxElement(n)) out.push(tagName(n.openingElement));
      else if (ts.isJsxSelfClosingElement(n)) out.push(tagName(n));
      else ts.forEachChild(n, go);
    };
    if (host) for (const c of host.children) go(c);
    return out;
  };

  const roleOf = (node, key, valueText) => {
    if (/insets|safeArea|NavInsets|navInset|useSafe|footerInset|\bbottomInset|\btopInset/i.test(valueText)) return ["безопасные зоны", ""];
    if (/keyboard|kbHeight|\bkb\b|kbd/i.test(valueText)) return ["клавиатура", ""];
    const chain = L.chain(node);
    const hi = chain.findIndex((x) => /^(style|contentContainerStyle|containerStyle|columnWrapperStyle|rowStyle|bodyStyle|headStyle)$/.test(x.prop) && x.el !== "{}" && x.el !== "call");
    const isProp = ts.isJsxAttribute(node);
    const el = isProp ? node.parent.parent : hi >= 0 ? chain[hi].node : null;
    const prop = !isProp && hi >= 0 ? chain[hi].prop : "style";
    if (!el) {
      const sheet = chain.find((x) => x.el === "call" && /StyleSheet\.create/.test(x.prop));
      const named = chain.find((x) => x.el === "{}");
      return ["стиль-заготовка (не привязан к элементу)", named ? named.prop : sheet ? "StyleSheet" : ""];
    }
    const tag = tagName(el);
    const win = L.windowOf(el) ? "в окне" : "на странице";
    const above = L.chain(el);
    const k = kids(el);
    const count = (re) => k.filter((t) => re.test(t)).length;
    const bottom = /Bottom|Vertical/.test(key);
    const isGap = /gap/i.test(key);
    const margin = /^margin/.test(key);

    if (above.some((x) => /^(footer|bar)$/.test(x.prop)) || /^(ActionBar|CardBar|SheetFooter|FooterArea)$/.test(tag)) return ["до нижней кнопки / нижняя панель", tag + " " + win];
    if (prop === "contentContainerStyle" || /^(Screen|SheetScroll|ScrollView|FlatList|SectionList)$/.test(tag)) {
      if (isGap) { if (count(FIELD) >= 2) return ["поле–поле", tag + " " + win]; return ["блок–блок", tag + " " + win]; }
      if (key === "paddingBottom") return ["низ прокрутки (до нижней кнопки или края)", tag + " " + win];
      if (key === "paddingTop") return ["верх экрана или окна", tag + " " + win];
      return [win === "в окне" ? "край окна" : "край экрана", tag];
    }
    if (/rhythm\.screen/.test(valueText)) return [win === "в окне" ? "край окна" : "край экрана", tag];
    if (isGap) {
      if (count(FIELD) >= 2) return ["поле–поле", tag + " " + win];
      if (k.length >= 2 && k[0] === "T" && count(FIELD) >= 1) return ["подпись–поле", tag + " " + win];
      if (count(HEAD) >= 1 || /rhythm\.headGap/.test(valueText)) return ["заголовок–блок", tag + " " + win];
      if (count(BLOCK) >= 2 || /rhythm\.(cardGap|blockGap)/.test(valueText)) return ["блок–блок", tag + " " + win];
      if (k.length >= 2 && count(BTN) === k.length) return ["между кнопками", tag + " " + win];
    }
    if (margin) {
      if (BLOCK.test(tag)) return ["блок–блок", tag + " " + win];
      if (FIELD.test(tag)) return ["поле–поле", tag + " " + win];
      if (HEAD.test(tag)) return ["заголовок–блок", tag + " " + win];
      if (BTN.test(tag)) return [bottom || key === "marginTop" ? "до кнопки в странице или блоке" : "между кнопками", tag + " " + win];
    }
    if (BLOCK.test(tag) || above.some((x) => BLOCK.test(x.el)) || /^(ListRow|GroupRow|ContactRow|SwipeRow|SumRow)$/.test(tag) || above.some((x) => /^(ListRow|GroupRow|ContactRow|SwipeRow|SumRow)$/.test(x.el)))
      return ["внутри блока или строки", tag + " " + win];
    if (BTN.test(tag) || above.some((x) => /^(Press|Pressable|Button)$/.test(x.el)) || /^(Press|Pressable)$/.test(tag)) return ["внутри нажимаемого", tag + " " + win];
    const style = (isProp ? "" : node.parent.getText());
    const dir = /flexDirection:\s*["']row/.test(style) || /^(RowView|Row)$/.test(tag) ? "в ряд" : "в столбец";
    if (rel(fileOf(node)).startsWith("ui/")) return ["внутри общего компонента", L.owner(node) || tag];
    if (isGap && k.length && k.every((t) => /^(Icon|T|Text|MetaTag|StatusChip|CountPill|Avatar)$/.test(t))) return ["значок–слово, строки текста", tag + " " + win];
    if (isGap) return [FIELD.test(k[0] || "") || count(FIELD) ? "поле–соседний элемент" : "между элементами " + dir + " (" + win + ")", tag];
    return [(margin ? "сдвиг отдельного элемента" : "поле вокруг обёртки") + " (" + win + ")", tag];
  };

  const rows = [];
  for (const f of files) {
    walk(sf.get(f), (n) => {
      let key, expr;
      if (ts.isPropertyAssignment(n) && ts.isObjectLiteralExpression(n.parent)) { key = n.name.getText().replace(/['"]/g, ""); expr = n.initializer; }
      else if (ts.isShorthandPropertyAssignment(n) && ts.isObjectLiteralExpression(n.parent)) { key = n.name.text; expr = n.name; }
      else if (ts.isJsxAttribute(n)) { key = n.name.getText(); if (!n.initializer) return; expr = ts.isJsxExpression(n.initializer) ? n.initializer.expression : n.initializer; if (!expr) return; }
      else return;
      if (!KEY.test(key)) return;
      const value = expr.getText().replace(/\s+/g, " ");
      const { tk, hand } = split(expr);
      const [role, on] = roleOf(n, key, value);
      const v = px(expr);
      const kind = !tk && !hand ? (v === 0 || value === "0" ? "ноль" : "вычислено") : hand ? "числа руками" : "токен";
      rows.push(row("отступ", n, { компонент: on, вариант_размер: key, общий_свой: rel(f).startsWith("ui/") ? "в общем компоненте" : "на месте", токены: tk, числа_руками: hand, надпись: "", роль: role, свойство: key, значение: value.slice(0, 80), px: v === null ? "" : v, как_задано: kind }));
    });
    // CSS внутри строк (PDF, страницы клиенту, письма)
    walk(sf.get(f), (n) => {
      if (!(ts.isStringLiteralLike(n) || n.kind === ts.SyntaxKind.TemplateHead || n.kind === ts.SyntaxKind.TemplateMiddle || n.kind === ts.SyntaxKind.TemplateTail)) return;
      const raw = n.getText();
      const re = /(?<![\w-])((padding|margin)(-(top|bottom|left|right))?|(row-|column-)?gap)\s*:\s*([^;"'`{}]*)/g;
      let m;
      while ((m = re.exec(raw))) {
        const line = lineOf(n) + raw.slice(0, m.index).split("\n").length - 1;
        rows.push({ ...row("отступ CSS", n, { компонент: "CSS в шаблоне", вариант_размер: m[1], общий_свой: "свой шаблон", токены: /\$\{|var\(/.test(m[6]) ? m[6].trim().slice(0, 50) : "", числа_руками: /\d/.test(m[6].replace(/\$\{[^}]*\}|var\([^)]*\)/g, "").replace(/\b0(px|mm|pt|em)?\b/g, "")) ? m[6].trim().slice(0, 50) : "", роль: "документ клиенту (CSS)", свойство: m[1], значение: m[6].trim().slice(0, 80), px: "", как_задано: "" }), строка: line });
      }
    });
  }
  for (const x of rows) if (x.вид === "отступ CSS") x.как_задано = x.числа_руками ? "числа руками" : "токен";
  rows.sort((a, b) => a.файл.localeCompare(b.файл) || a.строка - b.строка);
  ctx.spacing = rows;
  ctx.write("spacing.csv", rows, ["роль", "свойство", "значение", "px", "как_задано"]);

  ctx.check("отступы (стили и пропсы)", rows.filter((x) => x.вид === "отступ").map((x) => x.файл + ":" + x.строка),
    /(?<=(?:^|[{,;])\s*)(?:(?:padding|margin)(?:Top|Bottom|Left|Right|Start|End|Horizontal|Vertical|Block|Inline)?(?:Start|End)?|gap|rowGap|columnGap)\s*:(?!:)|(?<![\w$.'"-])(?:gap|rowGap|columnGap)=(?=[{"])/g,
    {
      explain: (k) => {
        const [r, line] = [k.slice(0, k.lastIndexOf(":")), Number(k.slice(k.lastIndexOf(":") + 1))];
        const f = files.find((x) => rel(x) === r);
        const text = clean.get(f).split("\n")[line - 1];
        const kinds = [];
        walk(sf.get(f), (n) => {
          if (!n.name || lineOf(n) !== line || !KEY.test(n.name.getText())) return;
          if (ts.isPropertySignature(n)) kinds.push("объявление типа");
          if (ts.isBindingElement(n) || ts.isParameter(n)) kinds.push("значение по умолчанию у параметра");
          if (ts.isVariableDeclaration(n)) kinds.push("переменная с именем отступа");
          if (ts.isShorthandPropertyAssignment(n)) kinds.push("сокращённая запись { gap }");
        });
        if (kinds.length) return [...new Set(kinds)].join(", ") + ": " + text.trim().slice(0, 80);
        let css = false, str = false;
        walk(sf.get(f), (n) => {
          if (ts.isStringLiteralLike(n) || ts.isTemplateExpression(n)) { const a = lineOf(n), b = a + n.getText().split("\n").length - 1; if (line >= a && line <= b && /(padding|margin|gap)\s*[:=]/.test(n.getText())) { str = true; if (/(padding|margin|gap)[\w-]*\s*:/.test(n.getText())) css = true; } }
        });
        if (css) return "CSS в строке — учтено строками «отступ CSS»";
        if (str) return "слово внутри строки, не отступ: " + text.trim().slice(0, 80);
        return null;
      },
    });

  ctx.diff.push({
    file: "РАСХОЖДЕНИЯ-отступы.md",
    text: () => {
      const app = rows.filter((x) => x.вид === "отступ" && x.как_задано !== "ноль");
      const val = (x) => (x.px !== "" ? x.px + " px" : x.значение) + (x.как_задано === "числа руками" ? " (руками)" : "");
      const side = (x) => (/^gap|Gap$/.test(x.свойство) ? "между" : /Horizontal|Left|Right|Start|End/.test(x.свойство) ? "по бокам" : /Top|Bottom|Vertical/.test(x.свойство) ? "сверху-снизу" : "кругом");
      const own = app.filter((x) => x.общий_свой === "на месте");
      return "# Расхождения: отступы\n\nВариант — значение в px. «Руками» — число вписано мимо токенов. Нули и витрина не считаются.\n" +
        ctx.variants("Роль отступа", app, (x) => x.роль, val) +
        ctx.variants("Роль и сторона (на экранах, без src/ui)", own, (x) => x.роль + " · " + side(x), val) +
        "\n## Числа, вписанные руками\n\n" + rows.filter((x) => x.как_задано === "числа руками" && x.зона !== "витрина").map((x) => `- ${x.файл}:${x.строка} — ${x.свойство}: ${x.значение} (${x.роль})`).join("\n") + "\n" +
        "\n## Одна роль — разными токенами с одним значением\n\n" +
        [...new Set(app.map((x) => x.роль))].map((role) => {
          const by = new Map();
          for (const x of app.filter((y) => y.роль === role && y.токены && y.px !== "" && y.зона !== "витрина")) { if (!by.has(x.px)) by.set(x.px, new Set()); by.get(x.px).add(x.токены); }
          const d = [...by].filter(([, s]) => s.size > 1).map(([v, s]) => `${v} px = ${[...s].join(", ")}`);
          return d.length ? `- ${role}: ${d.join("; ")}` : "";
        }).filter(Boolean).join("\n") + "\n";
    },
  });
};
