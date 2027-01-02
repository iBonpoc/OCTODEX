// Каждый JSX-элемент (и createElement): вид, где стоит, компонент, вариант, общий/свой, токены и числа руками.
// Отсюда же — шапки, поля, селекторы, окна, меню, плашки и прочие виды: свой CSV и расхождения на каждый.
module.exports = (ctx) => {
  const { L, row } = ctx;
  const { ts, jsx, tagName, attr, attrExpr, attrText, words, walk, rel, files, sf, clean, fileOf } = L;
  const KINDS = [
    ["шапки", /^(ObjectHeader|ObjectHeaderBar|HeadSummary|HeaderButton|HeaderIcon|HeaderIcons|HomeHeader|ScreenHeader|ModulePage|ObjectScreen|ViewScreen|EditorScreen|ListScreen|OverviewScreen|CalendarScreen|GuideScreen|TemplateFrame|Screen|Stack|Stack\.Screen|CardHead)$/],
    ["кнопки", /^(Button|IconButton|ButtonMenu|ButtonPair|ButtonRow|ToolButton|ActionBar|CardBar|MainStep|ActionRow|ToolCell|Press|Pressable|Touchable\w*|LinkRow|FracKey|FracKeys|CreateButton|MoreButton|HelpButton|Fab|Link)$/],
    ["вкладки", /^(ViewTabs|ViewSwitch|Segmented|ModeToggle|ModeRow|FilterBar|FilterRow|FilterChips|Tabs|Tabs\.Screen|TabBar|SideNav|NativeTabs)$/],
    ["выключатели, отметки, выбор", /^(Toggle|ToggleRow|Switch|CheckMark|CheckList|CheckItem|ChecklistProgress|DoneCircle|DoneMark|SelectedCheck|OptionRow|OptionRows|OptionTiles|ChoiceRow|ChoiceList|ChoiceGroup|ChoiceChips|ChoiceRowLead|MultiChips|TagChip)$/],
    ["селекторы", /^(SelectField|SelectBar|PickerSheet|DateField|DayStrip|WeekStrip|MonthPick|MonthHead|MonthArrows|DayCell|TimeSlot|TimeStack|ColorField|ArcColorPicker|PeopleField|PeoplePicker|NumberBar|NumberTrio|Stepper|Slider|Tape|DatePick|ServiceCategoryPicker|SourcePicker|StatusPicker)$/],
    ["поля", /Field$|^(TextInput|SearchEntry|Labeled|FieldGroup|FieldRow|FieldHint|FieldError|FieldAnchor|RequiredMark)$/],
    ["окна", /^(Sheet|ConfirmDialog|InputDialog|Modal|Scrim|FullscreenOverlay|UnsavedAsk|UnsavedAskSheet|WhyNotSheet|SheetFooter|SheetScroll|DocViewerHost|FooterArea)$|Sheet$|Dialog$/],
    ["меню и «?»", /^(Menu|StatusMenu|ActionList|HelpButton|NavMenu)$/],
    ["плашки, статусы, уведомления", /^(StatusPill|StatusChip|StatusNote|TonePill|CountPill|SyncBadge|Banner|ToastProvider|Meter|ProgressBar|ProgressWords|HiddenMark|BorderLabel|AccessNote|GuideNote|WaitNote|Hints|UpdateBar|MetaTag|Steps)$|(Banner|Note|Notice|Badge|Pill)$/],
    ["пусто, загрузка, ошибка", /^(Empty|EmptyFilter|EmptySearch|LoadFailed|Skeleton|SkeletonShape|NotFound|PageNotFound|PullRefreshBox|RefreshControl|ActivityIndicator)$/],
    ["карточки, строки, группы", /^(Card|ListCard|ListCardHeader|ListGroup|GroupedList|GroupRow|GroupRowBody|GroupHead|GroupHelp|GroupHairline|ListRow|ListPanel|RowLead|RowVerb|SectionTitle|SwipeRow|FoldRow|QueueCard|QueueLine|NowCard|StatTile|StatGrid|CardGrid|CardList|CardLead|ContactRow|FactLine|Figures|FigureRow|SumRow|SummaryLine|SummaryPlate|MetaLine|StepLine|Collapsible)$|(Card|Row|Block|Tile)$/],
    ["значки и картинки", /^(Icon|IconKey|IconRow|Image|Avatar|BrandMark)$/],
    ["текст", /^(T|Text|Txt)$/],
    ["графика и холст", /^(Svg|Path|Line|Circle|Rect|Polygon|Polyline|G|SvgText|Ellipse|Defs|ClipPath|LinearGradient|RadialGradient|Stop|Pattern|Mask|Use|Image2|Canvas|TSpan|SvgPath|SvgImage)$/],
    ["разметка", /^(View|Animated\.View|RowView|Grid|Divider|ScrollView|FlatList|SectionList|KeyboardAvoidingView|SafeAreaView|Fragment|Background|GestureDetector|Glass|NestRadius|ReadOnly|FormMain|OneColumn)$/],
    ["анимации", /^Animated\./],
  ];
  const VARIANT = ["variant", "size", "tone", "kind", "type", "status", "separate", "compact", "full", "quiet", "strong", "big", "bare", "flat", "soft", "sub", "kindName", "mode"];

  const rows = [];
  const look = (el) => {
    const tk = [], hand = [];
    for (const p of el.attributes.properties) {
      if (!p.initializer || !ts.isJsxExpression(p.initializer) || !p.initializer.expression) continue;
      const name = p.name.getText();
      if (!/style|size|color|gap|width|height|radius|pad|margin|duration|^(x|y|r|rx|strokeWidth|fill|stroke|opacity)$/i.test(name)) continue;
      walk(p.initializer.expression, (n) => {
        if (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n)) { const s = n.getText(); if (/^(space|spaceHalf|rhythm|radius|size|component|font|layout|drawing|motion|z)\b/.test(s)) tk.push(s); else if (/^c\.[a-z]\w*/i.test(s) || /^theme\./.test(s)) tk.push(s); }
        if (ts.isNumericLiteral(n) && n.text !== "0" && n.text !== "1" && !(ts.isElementAccessExpression(n.parent) && n.parent.argumentExpression === n)) hand.push((n.parent && ts.isPropertyAssignment(n.parent) ? n.parent.name.getText() : name) + ":" + n.text);
        if (ts.isStringLiteralLike(n) && /^#[0-9a-f]{3,8}$|^rgba?\(/i.test(n.text)) hand.push(name + ":" + n.text);
      });
    }
    return { токены: [...new Set(tk)].join(" "), числа_руками: [...new Set(hand)].join(" ") };
  };
  const labelOf = (el) => {
    const e = attrExpr(el, "title") || attrExpr(el, "label") || attrExpr(el, "text") || attrExpr(el, "accessibilityLabel") || attrExpr(el, "a11y") || attrExpr(el, "placeholder") || attrExpr(el, "name");
    if (e) return words(e);
    if (/^(T|Text)$/.test(tagName(el)) && ts.isJsxOpeningElement(el)) return el.parent.children.map((c) => (ts.isJsxExpression(c) && c.expression ? words(c.expression) : c.getText().trim())).filter(Boolean).join(" ").slice(0, 80);
    return "";
  };
  const kindOf = (t, o) => {
    for (const [k, re] of KINDS) if (re.test(t)) return k;
    if (o.origin.startsWith("свой") || o.origin.startsWith("общий")) return "составные блоки";
    return /^[a-z]/.test(t) ? "веб-элементы" : "служебное (провайдеры, ворота)";
  };
  for (const el of jsx) {
    const t = tagName(el), o = L.originOf(el);
    const kind = kindOf(t, o);
    rows.push(row(kind, el, {
      компонент: t, вариант_размер: VARIANT.filter((k) => attr(el, k)).map((k) => k + "=" + attrText(el, k)).join(" ") || "по умолчанию",
      общий_свой: o.origin + (o.def && o.origin === "свой" ? " (" + o.def + ")" : ""), ...look(el), надпись: labelOf(el),
    }));
  }
  // разметка, созданная кодом (веб-файлы)
  for (const f of files)
    walk(sf.get(f), (n) => {
      if (ts.isCallExpression(n) && /(^|\.)createElement$/.test(n.expression.getText()) && n.arguments[0]) {
        const t = n.arguments[0].getText().replace(/['"]/g, "");
        rows.push(row("createElement", n, { компонент: t, вариант_размер: "", общий_свой: "свой", надпись: "" }));
      }
    });
  rows.sort((a, b) => a.файл.localeCompare(b.файл) || a.строка - b.строка);
  ctx.elements = rows;
  ctx.write("elements.csv", rows);

  // полнота: по каждому имени компонента
  const names = [...new Set(jsx.map(tagName))].sort();
  const byName = new Map();
  for (const x of rows) if (x.вид !== "createElement") { if (!byName.has(x.компонент)) byName.set(x.компонент, []); byName.get(x.компонент).push(x.файл + ":" + x.строка); }
  // один общий проход по тексту: <Имя
  const textAll = new Map();
  for (const f of files) {
    if (!f.endsWith("x")) continue;
    clean.get(f).split("\n").forEach((ln, i) => {
      const re = /(?<![\w$.\]\)])<([A-Za-z][\w.]*)(?=\s|\/|>|<|$)/g;
      let m;
      while ((m = re.exec(ln))) { if (!byName.has(m[1])) continue; if (!textAll.has(m[1])) textAll.set(m[1], []); textAll.get(m[1]).push(rel(f) + ":" + (i + 1)); }
    });
  }
  const total = [], totalText = [], generics = [];
  const perName = [];
  for (const t of names) {
    const a = byName.get(t) || [], b = textAll.get(t) || [];
    const count = (l) => l.reduce((m, k) => m.set(k, (m.get(k) || 0) + 1), new Map());
    const A = count(a), B = count(b), lost = [], extra = [];
    for (const k of new Set([...A.keys(), ...B.keys()])) {
      const d = (A.get(k) || 0) - (B.get(k) || 0);
      if (!d) continue;
      // тип-параметр с тем же именем (<T>, <K extends …>) — не элемент
      const src = clean.get(files.find((f) => rel(f) === k.slice(0, k.lastIndexOf(":")))).split("\n")[Number(k.slice(k.lastIndexOf(":") + 1)) - 1];
      if (d < 0 && new RegExp("<" + t + "(,| extends |>\\s*\\()").test(src)) { generics.push(k + " — <" + t + "> здесь тип-параметр, не элемент"); continue; }
      (d < 0 ? lost : extra).push(k);
    }
    perName.push({ t, n: a.length, noShow: a.filter((k) => !L.isShowcase(k)).length, lost, extra });
    total.push(...a); totalText.push(...b);
  }
  ctx.perName = perName;
  ctx.checks.push({ name: "все JSX-элементы (по " + names.length + " именам)", ast: total.length, text: totalText.length, astNoShow: total.filter((k) => !L.isShowcase(k)).length,
    lost: perName.flatMap((x) => x.lost.map((k) => x.t + " " + k)), extra: perName.flatMap((x) => x.extra.map((k) => x.t + " " + k)), why: generics });
  ctx.write && require("fs").writeFileSync(require("path").join(ctx.OUT, "по-компонентам.csv"), "компонент,в_описи,без_витрины,не_найдено,лишнее\n" + perName.map((x) => [x.t, x.n, x.noShow, x.lost.length, x.extra.length].join(",")).join("\n") + "\n");

  // контрольные числа руководителя: *Field и адреса
  const fieldRows = rows.filter((x) => /Field$/.test(x.компонент));
  ctx.fieldNames = Object.entries(fieldRows.filter((x) => x.зона !== "витрина").reduce((m, x) => ((m[x.компонент] = (m[x.компонент] || 0) + 1), m), {})).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", ");
  ctx.control = {
    "окна <Sheet": rows.filter((x) => x.компонент === "Sheet" && x.зона !== "витрина").length,
    "кнопки <Button": rows.filter((x) => x.компонент === "Button" && x.зона !== "витрина").length,
    "<IconButton": rows.filter((x) => x.компонент === "IconButton" && x.зона !== "витрина").length,
    "Pressable": rows.filter((x) => x.компонент === "Pressable" && x.зона !== "витрина").length,
    "TextInput": rows.filter((x) => x.компонент === "TextInput" && x.зона !== "витрина").length,
    "поля *Field": fieldRows.filter((x) => x.зона !== "витрина").length,
    "<Banner": rows.filter((x) => x.компонент === "Banner" && x.зона !== "витрина").length,
    "файлы-адреса в app/ (без _layout)": files.filter((f) => rel(f).startsWith("app/") && !/_layout/.test(f)).length,
  };

  // виды: свой CSV и расхождения
  const FILES = { шапки: "headers", поля: "fields", селекторы: "selectors", окна: "windows", "меню и «?»": "menus", "плашки, статусы, уведомления": "banners", "пусто, загрузка, ошибка": "states", "выключатели, отметки, выбор": "choices", "карточки, строки, группы": "cards" };
  for (const [kind, name] of Object.entries(FILES)) ctx.write(name + ".csv", rows.filter((x) => x.вид === kind));
  ctx.diff.push({
    file: "РАСХОЖДЕНИЯ-виды.md",
    text: () => "# Расхождения: шапки, поля, селекторы, окна, меню, плашки, пустые, выбор, карточки, текст\n\nВитрина не считается. Группа — вид или экран/окно, вариант — компонент и его пропы.\n" +
      Object.keys(FILES).map((kind) => {
        const list = rows.filter((x) => x.вид === kind && x.зона !== "src/ui");
        return ctx.variants(kind, list, (x) => (/^(Field|Sheet)/.test(x.компонент) ? x.компонент : kind), (x) => x.компонент + " " + x.вариант_размер) +
          ctx.variants(kind + ": общий или свой", list, () => kind, (x) => x.общий_свой.replace(/ \(.*\)/, "")) +
          `\n### ${kind}: свои составные (не из общего набора)\n\n` + [...new Set(list.filter((x) => x.общий_свой.startsWith("свой")).map((x) => x.компонент))].sort().map((c) => `- ${c}: ${list.filter((x) => x.компонент === c).map((x) => x.файл + ":" + x.строка).join(", ")}`).join("\n") + "\n";
      }).join("") +
      ctx.variants("Окна: как устроен низ и заголовок", rows.filter((x) => x.компонент === "Sheet" && x.зона !== "src/ui"), () => "Sheet", (x) => { const el = jsx.find((e) => rel(fileOf(e)) === x.файл && L.lineOf(e) === x.строка && tagName(e) === "Sheet"); return [...el.attributes.properties].map((p) => (p.name ? p.name.getText() : "...")).filter((n) => !/^(testID|visible|open|key|onClose|title|children)$/.test(n)).sort().join(" ") || "только заголовок"; }) +
      ctx.variants("Текст: вариант T", rows.filter((x) => x.компонент === "T"), () => "T", (x) => x.вариант_размер),
  });
};
