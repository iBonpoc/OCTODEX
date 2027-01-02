// Расхождения по видам — отдельный файл на каждый. Витрина не считается.
module.exports = (ctx) => {
  const { L } = ctx;
  const { jsx, rel, lineOf, fileOf, tagName } = L;
  const app = (l) => l.filter((x) => x.зона !== "витрина");
  const esc = (s) => String(s).replace(/\|/g, "\\|");
  const table = (head, list, cells) => "\n" + head + "\n" + head.replace(/[^|]+/g, "---") + "\n" + list.map((x) => "| " + cells(x).map(esc).join(" | ") + " |").join("\n") + "\n";
  const own = (list) => { const o = list.filter((x) => x.общий_свой.startsWith("свой")); return "\n## Свои составные (не из общего набора)\n\n" + ([...new Set(o.map((x) => x.компонент))].sort().map((c) => `- ${c}: ${o.filter((x) => x.компонент === c).map((x) => x.файл + ":" + x.строка).join(", ")}`).join("\n") || "нет") + "\n"; };
  const add = (file, title, text) => ctx.diff.push({ file: "РАСХОЖДЕНИЯ-" + file + ".md", text: () => "# Расхождения: " + title + "\n" + text() });
  const kind = (k) => app(ctx.elements).filter((x) => x.вид === k && x.зона !== "src/ui");
  const simple = (file, k, extra = () => "") => add(file, k, () => {
    const list = kind(k);
    return ctx.variants("Одна надпись — разными деталями", list.filter((x) => x.надпись.startsWith("«")), (x) => x.надпись, (x) => x.компонент) +
      ctx.variants("Компонент и его пропы", list, (x) => x.компонент, (x) => x.вариант_размер) + ctx.variants("Общий или свой", list, () => k, (x) => x.общий_свой.replace(/ \(.*\)/, "")) + extra(list) + own(list);
  });
  const buttonsAt = (re, title) => ctx.variants(title, app(ctx.buttons).filter((x) => re.test(x.место || "") && x.зона !== "src/ui" && (x.компонент === "Button" || x.компонент === "IconButton")), (x) => x.место, (x) => x.компонент + " " + x.вариант_размер.replace(/ ?значок\+слово| ?слово/g, ""));
  const propsOf = (x) => { const el = jsx.find((e) => rel(fileOf(e)) === x.файл && lineOf(e) === x.строка && tagName(e) === x.компонент); return el.attributes.properties.map((p) => (p.name ? p.name.getText() : "...")).filter((n) => !/^(testID|visible|open|key|onClose|title|children|label|value|onChange\w*|accessibilityLabel)$/.test(n)).sort().join(" ") || "только основные"; };

  simple("окна", "окна", (list) => buttonsAt(/^окно/, "Кнопки в окне") + ctx.variants("Окно Sheet: чем настроено", list.filter((x) => x.компонент === "Sheet"), () => "Sheet", propsOf));
  simple("поля", "поля", (list) => ctx.variants("Поле: какие свойства заданы", list.filter((x) => /Field$/.test(x.компонент)), (x) => x.компонент, propsOf));
  simple("селекторы", "селекторы");
  simple("выбор", "выключатели, отметки, выбор");
  simple("карточки-и-строки", "карточки, строки, группы", (list) => ctx.variants("Строка и карточка: что внутри задано", list.filter((x) => /^(GroupRow|ListRow|Card|ListCard|ListGroup)$/.test(x.компонент)), (x) => x.компонент, propsOf));
  simple("меню-и-знак-вопроса", "меню и «?»");
  simple("шапки", "шапки", (list) => ctx.variants("Экраны: какой шаблон", list.filter((x) => /Screen$|^ModulePage$/.test(x.компонент)), () => "шаблон экрана", (x) => x.компонент));
  simple("пусто-загрузка-ошибка", "пусто, загрузка, ошибка", (list) => buttonsAt(/^пусто/, "Кнопки на пустом месте") + ctx.variants("Пустой экран: что задано", list.filter((x) => x.компонент === "Empty"), () => "Empty", propsOf));

  add("плашки-и-тосты", "плашки и тосты", () => {
    const list = kind("плашки, статусы, уведомления");
    return ctx.variants("Плашки и статусы: компонент и тон", list, (x) => x.компонент, (x) => x.вариант_размер) +
      ctx.variants("Тосты: с «Вернуть», тон", app(ctx.calls).filter((x) => x.вид === "тост"), () => "toast.show", (x) => x.вариант_размер.replace(/act:[^,]+/, "act").replace(/grow:[^,]+/, "grow")) +
      ctx.variants("Подтверждения: набор кнопок", app(ctx.calls).filter((x) => x.вид === "подтверждение"), () => "ask", (x) => x.вариант_размер) + own(list);
  });
  add("анимации", "анимации", () => {
    const list = app(ctx.calls).filter((x) => x.вид === "анимация");
    return ctx.variants("Откуда настройка", list, (x) => x.компонент, (x) => x.вариант_размер) +
      ctx.variants("Какой токен", list.filter((x) => x.токены), (x) => x.компонент, (x) => x.токены) +
      table("| файл:строка | вызов | настройка | руками |", list.filter((x) => x.вариант_размер !== "по токенам"), (x) => [x.файл + ":" + x.строка, x.компонент, x.вариант_размер, x.числа_руками]);
  });
  const hand = (list) => table("| файл:строка | свойство | значение |", list.filter((x) => x.числа_руками), (x) => [x.файл + ":" + x.строка, x.компонент, x.числа_руками]);
  const val = (x) => (x.токены || x.вариант_размер) + (x.числа_руками && x.токены ? " + руками" : "");
  add("текст", "размеры и жирность текста", () => {
    const t = app(ctx.elements).filter((x) => x.вид === "текст"), s = app(ctx.styles).filter((x) => x.вид === "шрифт");
    const props = (x) => { const el = jsx.find((e) => rel(fileOf(e)) === x.файл && lineOf(e) === x.строка && tagName(e) === x.компонент); return el.attributes.properties.map((p) => p.getText().replace(/\s+/g, " ")).filter((p) => /^(v|variant|size|w|weight|bold|semi|strong|tone|mut|dim|num)\b/.test(p) && !/^tone/.test(p)).sort().join(" ") || "обычный"; };
    return ctx.variants("Вариант текста T (размер и жирность задаются пропами)", t.filter((x) => x.компонент === "T"), () => "T", props) +
      ctx.variants("Шрифт, заданный стилем мимо варианта", s, (x) => x.компонент, val) + "\n## Вписано руками\n" + hand(s);
  });
  add("скругления", "скругления и линии", () => {
    const r = app(ctx.styles).filter((x) => x.вид === "скругление"), l = app(ctx.styles).filter((x) => x.вид === "линия и тень");
    return ctx.variants("Скругление", r, (x) => x.компонент, val) + ctx.variants("Линии и тени", l, (x) => x.компонент, val) + "\n## Вписано руками\n" + hand(r.concat(l));
  });
  const zone = (file, title, test) => add(file, title, () => {
    const el = ctx.elements.filter((x) => test(x.файл) && x.вид !== "разметка"), st = ctx.styles.filter((x) => test(x.файл)), css = ctx.spacing.filter((x) => test(x.файл));
    return ctx.variants("Отступы", css.filter((x) => x.как_задано !== "ноль"), (x) => x.свойство, (x) => (x.px !== "" ? x.px + " px" : x.значение)) +
      ctx.variants("Значения оформления", st, (x) => x.вид, (x) => (x.токены || x.числа_руками || x.вариант_размер)) +
      ctx.variants("Кнопки, поля, плашки, окна", el.filter((x) => ["кнопки", "поля", "плашки, статусы, уведомления", "окна", "пусто, загрузка, ошибка"].includes(x.вид)), (x) => x.компонент, (x) => x.вариант_размер) +
      "\n## Вписано руками\n" + hand(st.concat(css));
  });
  zone("страницы-клиента", "страницы клиента (/p, /f)", (f) => /^app\/(p|f)\//.test(f) || /ClientDocSheet|ClientView/.test(f));
  zone("PDF", "PDF-документы", (f) => /docSheet|docPages|Pdf\.ts|pdf|\/shop\/sheet|estimateDoc|docFonts|docQr/.test(f));
  zone("холст-gutters", "холст Gutters", (f) => /^modules\/gutters\/(canvas|draw)\//.test(f));
  add("письма", "письма", () => {
    const l = ctx.letters;
    return "\nВ репозитории два шаблона (`magic-link.html`, `confirmation.html`), это письмо с кодом входа; файлы одинаковые. Язык — только английский.\n" +
      table("| файл:строка | тег | стиль | текст |", l, (x) => [x.файл + ":" + x.строка, x.компонент, x.вариант_размер, x.надпись]);
  });
  add("пуш-уведомления", "пуш-уведомления", () => table("| файл:строка | набор | ключ | тексты |", ctx.calls.filter((x) => x.вид === "пуш-уведомление"), (x) => [x.файл + ":" + x.строка, x.компонент, x.вариант_размер, x.надпись]));
};
