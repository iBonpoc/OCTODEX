// Опись v2 (только чтение). Каждая строка с JSX/элементом — один вид и одна зона.
const fs = require("fs"), path = require("path");
const APP = path.resolve(__dirname, "..", "..", "..", "apps", "mobile");
const ROOT = APP + "/src";
const files = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (!/\/i18n$/.test(p)) walk(p); }
    else if (/\.(tsx|ts)$/.test(e.name) && !/\.test\./.test(e.name) && e.name !== "seed.ts") files.push(p);
  }
})(ROOT);
const rel = (p) => path.relative(APP, p);
const C = (n) => new RegExp("<(" + n + ")[\\s/>]");
const KINDS = [
  ["01-шапки", C("ObjectHeader|ObjectHeaderBar|HeadSummary|HeaderButton|HeaderIcon|ModulePage|ObjectScreen|ViewScreen|EditorScreen|ListScreen|OverviewScreen|CalendarScreen|GuideScreen|ScreenHeader|screenHeader"), /headerTitle|headerLeft|headerRight|headerStyle|headerShown|setOptions\(|headerBackVisible/],
  ["02-кнопки", C("Button|IconButton|ButtonMenu|ButtonPair|ButtonRow|ToolButton|ActionBar|CardBar|MainStep|ActionRow|ToolCell|Press|LinkRow|FracKey|FracKeys|MorePlace"), C("Pressable|TouchableOpacity|TouchableHighlight|TouchableWithoutFeedback|TouchableNativeFeedback")],
  ["03-вкладки", C("ViewTabs|ViewSwitch|Segmented|ModeToggle|ModeRow|FilterBar|FilterRow|FilterHeaderState|StatusPicker|FilterChips"), /<Tabs[\s>]|tabBar|NativeTabs|<TabBar|<SideNav/],
  ["04-выключатели-чекбоксы-радио", C("Toggle|ToggleRow|CheckMark|CheckList|CheckItem|ChecklistProgress|DoneCircle|DoneMark|SelectedCheck|OptionRow|OptionRows|OptionTiles|ChoiceRow|ChoiceList|ChoiceGroup|ChoiceChips|ChoiceRowLead|RowDone|MultiChips|TagChip"), /<Switch[\s/>]|checkbox|radio/],
  ["05a-селектор-список", C("SelectField|SelectBar|PickerSheet|ButtonMenu"), null],
  ["05b-селектор-дата", C("DateField|DayStrip|WeekStrip|MonthPick|MonthHead|MonthArrows|DayCell"), null],
  ["05c-селектор-время", C("TimeSlot|TimeStack|TimerLine"), null],
  ["05d-селектор-цвет", C("ColorField|ArcColorPicker"), null],
  ["05e-селектор-человек", C("PeopleField|PeoplePicker"), null],
  ["05f-селектор-количество", C("NumberField|NumberBar|NumberTrio|Stepper|PctUsdField"), null],
  ["05g-селектор-барабан-шкала", C("Slider|Tape|FracKeys"), null],
  ["06-текстовые-поля-поиск", C("TextField|MultiValueField|SearchEntry|Labeled|FieldGroup|FieldRow|FieldHint|FieldError|FieldAnchor|RequiredMark"), C("TextInput")],
  ["07-карточки-строки-группы", C("Card|ListCard|ListCardHeader|ListGroup|GroupRow|GroupRowBody|GroupHead|GroupHelp|GroupHairline|ListRow|ListPanel|RowView|RowLine|RowLead|RowVerb|SectionTitle|SwipeRow|FoldRow|QueueCard|QueueLine|NowCard|StatTile|StatGrid|CardGrid|CardList|CardLead|ContactRow|FactLine|Figures|FigureRow|SumRow|SummaryLine|SummaryPlate"), null],
  ["08-плашки-тосты-счётчики", C("StatusPill|StatusChip|StatusNote|TonePill|CountPill|SyncBadge|Banner|ToastProvider|Meter|ProgressBar|ProgressWords|HiddenMark|BorderLabel|AccessNote|GuideNote|WaitNote|Hints|Toast"), /<[A-Za-z]*[Tt]oast[\s/>]/],
  ["09-окна", C("Sheet|ConfirmDialog|InputDialog|Scrim|FullscreenOverlay|UnsavedAsk|UnsavedAskSheet|WhyNotSheet|SheetFooter|InSheetFooter|SheetHelp|SheetScroll|DocViewerHost|SheetGround|FooterArea"), C("Modal")],
  ["10-меню-и-знак-вопроса", C("Menu|MenuItem|HelpButton|StatusMenu"), /ellipsis|["']more["']|⋯|["']help["']/],
  ["11-пусто-загрузка-ошибка-сеть", C("Empty|EmptyFilter|EmptySearch|LoadFailed|Skeleton|SkeletonShape|NotFound|PageNotFound|PullRefreshBox|ScrollFadeRow"), /ActivityIndicator/],
  ["12-стрелки", /<Icon[^>]*name=["'`]chevron|\bchevron\s*[=:]/, /[›‹⌄⌃❯]/],
  ["13-анимации", /motion\.|durPress|dur[A-Z]\w*/, /withTiming|withSpring|Animated\.(timing|spring)|LayoutAnimation|duration\s*:\s*\d|Easing\./],
  ["14-текст", /<T[\s/>]/, /<Text[\s>]|<Txt[\s>]/],
  ["16-значки", C("Icon|IconKey|IconRowItem"), null],
  ["17-графика-svg-холст", C("Path|Rect|Line|Circle|Svg|Polygon|G|Text"), /<(Svg|Path|Line|Circle|Rect)[\s/>]/],
  ["15-разметка-View", /<(Row|Divider|Grid|Columns|Spacer|Stack)[\s/>]/, /<View[\s>]/],
];
const GEN = /\b(Array|Promise|Record|Map|Set|Partial|Omit|Pick|Readonly|Required|ReturnType|Extract|NonNullable|Awaited|Exclude|Ref|State|Dispatch|Props|Context|Maybe|Nullable|Iterable|Generator|ReadonlyArray|MutableRefObject|RefObject|SetStateAction)<[^\n]*/g;
const ZONES = [
  ["клиенту (/p /f PDF письма подпись)", /\/src\/(app\/(p|f)\/|features\/(estimate\/(ClientView|sign\/|NotesTermsView|TotalsBreakdown)|EstimateView|DocPagesView|PhotoPageView|PageCopies|ClientDocSheet|DocLanguage)|(docPdf|estimatePdf|workOrderPdf|poPdf|docPages|docQr|docFonts|estimateDoc|docSheet|docViewer|docViewRule|docViewStore)\b)/],
  ["карточка клиента (мастер)", /\/src\/(app\/client\/|features\/client\/)/],
  ["холст Gutters", /\/modules\/gutters\/(canvas|draw)\//],
  ["модуль Gutters (прочее)", /\/modules\/gutters\//],
  ["оболочка: навигация", /\/src\/nav\//],
  ["src/ui (сами компоненты)", /\/src\/ui\//],
];
const LIT = [
  [/\b(fontSize|lineHeight|letterSpacing|borderRadius|borderWidth|padding\w*|margin\w*|gap|rowGap|columnGap|width|height|minHeight|minWidth|maxWidth|maxHeight|top|left|right|bottom|size|hitSlop|opacity|elevation|shadowRadius|radius)\s*:\s*-?\d+(\.\d+)?/, "число"],
  [/#[0-9a-fA-F]{3,8}\b|rgba?\(/, "цвет"],
  [/duration\s*:\s*\d+/, "время"],
];
const rows = [], lits = [];
let jsxTotal = 0, comments = 0;
for (const f of files) {
  const r = rel(f);
  const zone = (ZONES.find(z => z[1].test(f)) || [ "экраны и окна приложения" ])[0];
  const lines = fs.readFileSync(f, "utf8").split("\n");
  lines.forEach((raw, i) => {
    const isComment = /^\s*(\/\/|\*|\/\*|\{\/\*)/.test(raw); if (isComment) { comments++; return; }
    const ln = raw.replace(GEN, "");
    const t = raw.trim().slice(0, 120).replace(/[,"\r]/g, (c) => (c === "," ? ";" : "'"));
    for (const [re, kind] of LIT) {
      const m = ln.match(re);
      if (m) lits.push([r, i + 1, kind, m[0].replace(/[,"]/g, "'").slice(0, 50), zone, t]);
    }
    if (!/<[A-Z][A-Za-z0-9]*[\s/>]|<[a-z]+[\s>]/.test(ln) && !/<(T|Txt|Text|View|Icon)[\s/>]/.test(ln)) {
      if (!/ActivityIndicator|Modal|Pressable|Touchable|TextInput|Switch|chevron|Chevron|›|‹|⌄|⌃|toast|Toast|motion\.|withTiming|withSpring|duration|Easing|headerTitle|setOptions|tabBar|Tabs/.test(ln)) return;
    }
    jsxTotal++;
    let k = null;
    for (const [id, common, raw2] of KINDS) {
      const hitC = common.test(ln), hitR = raw2 && raw2.test(ln);
      if (hitC || hitR) { k = [id, hitC, hitR]; break; }
    }
    const litN = LIT.reduce((a, [re]) => a + (re.test(ln) ? 1 : 0), 0);
    if (!k) { rows.push(["99-прочее", zone, r, i + 1, "", "прочее", t, litN]); return; }
    const [id, hitC, hitR] = k;
    const tagM = ln.match(/<([A-Za-z][A-Za-z0-9]*)[\s/>]/);
    const via = hitC && !hitR ? "через общий" : "мимо";
    rows.push([id, zone, r, i + 1, tagM ? tagM[1] : "", via, t, litN]);
  });
}
const OUT = path.resolve(__dirname);
fs.writeFileSync(OUT + "/places.csv", "вид,зона,файл,строка,тег,через,фрагмент,литералы\n" + rows.map(r => r.join(",")).join("\n") + "\n");
fs.writeFileSync(OUT + "/literals.csv", "файл,строка,тип,значение,зона,фрагмент\n" + lits.map(r => r.join(",")).join("\n") + "\n");
const per = {}, zon = {};
for (const r of rows) { const k = r[0]; per[k] = per[k] || { n: 0, via: 0, mimo: 0 }; per[k].n++; per[k][r[5] === "через общий" ? "via" : "mimo"]++; zon[r[1]] = (zon[r[1]] || 0) + 1; }
const mode = process.argv[2] || "";
if (mode === "--count") { const id = process.argv[3]; console.log(rows.filter(r => r[0] === id).length); process.exit(0); }
if (mode === "--sum") { const n = Object.values(per).reduce((a, v) => a + v.n, 0); console.log("строк по видам:", n, "| строк JSX всего:", jsxTotal, n === jsxTotal ? "— сходится" : "— НЕ СХОДИТСЯ"); process.exit(0); }
if (mode === "--table") { for (const [k, v] of Object.entries(per).sort()) console.log([k, v.n, v.via, v.mimo, rows.filter(r => r[0] === k && r[7] > 0).length].join("|")); process.exit(0); }
console.log(JSON.stringify({ comments, files: files.length, jsxLines: jsxTotal, rows: rows.length, literalLines: lits.length, per, zones: zon }, null, 1));
