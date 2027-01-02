// Вызовы: тосты, подтверждения, переходы, наружу, анимации, вибрация, пуш-уведомления сервера.
module.exports = (ctx) => {
  const { L, row } = ctx;
  const { ts, files, sf, walk, rel, words, lineOf } = L;
  const GROUPS = [
    ["тост", /(^|\.)toast\.show$/],
    ["переход", /^router\.(push|replace|back|navigate|dismiss|dismissTo|dismissAll)$/],
    ["наружу и системные окна", /^(Linking\.(openURL|openSettings)|Share\.share|Alert\.alert|window\.(confirm|alert|open|prompt))$/],
    ["анимация", /^(withTiming|withSpring|withDelay|withSequence|withRepeat|withDecay|Animated\.(timing|spring|loop|sequence|parallel)|LayoutAnimation\.\w+)$/],
    ["вибрация", /^(haptic|haptics\.\w+|Haptics\.\w+|tapHaptic|hapticTap|hapticSuccess|hapticWarn\w*|haptic\w+)$/],
  ];
  const rows = [];
  for (const f of files) {
    const askers = new Set(["ask", "askWin"]);
    walk(sf.get(f), (n) => {
      if (ts.isVariableDeclaration(n) && ts.isArrayBindingPattern(n.name) && n.initializer && /^use\w*Confirm\(/.test(n.initializer.getText()) && n.name.elements[1]) askers.add(n.name.elements[1].name.getText());
    });
    walk(sf.get(f), (n) => {
      if (!ts.isCallExpression(n)) return;
      const callee = n.expression.getText().replace(/\s+/g, "").replace(/\?\./g, ".");
      const group = askers.has(callee) ? "подтверждение" : (GROUPS.find(([, re]) => re.test(callee)) || [])[0];
      if (!group) return;
      const [a, b, c] = n.arguments;
      let variant = "", label = "", tokens = "", hand = "";
      if (group === "тост") {
        label = words(a);
        const opts = c && ts.isObjectLiteralExpression(c) ? c.properties.map((p) => p.getText().replace(/\s+/g, " ")).join(", ") : c ? c.getText() : "";
        variant = [b && b.getText() !== "undefined" ? "с «Вернуть»" : "без «Вернуть»", opts].filter(Boolean).join(" · ");
      } else if (group === "подтверждение") {
        if (a && ts.isObjectLiteralExpression(a)) {
          const get = (k) => a.properties.find((p) => p.name && p.name.getText() === k);
          label = get("title") ? words(get("title").initializer || get("title").name) : "";
          const acts = get("actions") || get("buttons");
          const tones = []; if (acts) walk(acts, (x) => { if (ts.isPropertyAssignment(x) && x.name.getText() === "tone") tones.push(x.initializer.getText().replace(/["']/g, "")); });
          variant = (get("tone") ? "tone=" + get("tone").getText().split(":")[1] + " " : "") + (tones.length ? "кнопки: " + tones.join("+") : a.properties.map((p) => p.name && p.name.getText()).filter((k) => k && k !== "title").join(" "));
        } else { label = a ? words(a) : ""; variant = "задан переменной"; }
      } else if (group === "анимация") {
        const txt = n.arguments.map((x) => x.getText()).join(" ").replace(/\s+/g, " ");
        tokens = (txt.match(/\b(motion|spring|ease|durPress|dur[A-Z]\w*|component)[\w.\[\]]*/g) || []).join(" ");
        const nums = []; if (b) walk(b, (x) => { if (ts.isNumericLiteral(x) && x.text !== "0" && x.text !== "1") nums.push((x.parent.name ? x.parent.name.getText() + ":" : "") + x.text); });
        if (/Delay|Repeat/.test(callee) && a && ts.isNumericLiteral(a) && a.text !== "0") nums.push(a.text);
        hand = nums.join(" "); variant = tokens ? "по токенам" : nums.length ? "числа руками" : b ? "настройка переменной" : "настройка по умолчанию";
      } else { label = a ? words(a) : ""; variant = callee; }
      rows.push(row(group, n, { компонент: callee, вариант_размер: variant, общий_свой: rel(f).startsWith("ui/") ? "в общем компоненте" : "на месте", токены: tokens, числа_руками: hand, надпись: label }));
    });
  }
  // пуш-уведомления клиентам и сотрудникам: тексты на сервере
  for (const f of files.filter((f) => rel(f).startsWith("supabase/functions/send-push/")))
    walk(sf.get(f), (n) => {
      if (ts.isVariableDeclaration(n) && /^(TITLES|FALLBACK|OPEN)$/.test(n.name.getText()) && n.initializer && ts.isObjectLiteralExpression(n.initializer))
        for (const p of n.initializer.properties) rows.push(row("пуш-уведомление", p, { компонент: n.name.getText(), вариант_размер: p.name.getText(), общий_свой: "сервер", надпись: p.initializer.getText().replace(/\s+/g, " ").slice(0, 100) }));
    });
  rows.sort((a, b) => a.файл.localeCompare(b.файл) || a.строка - b.строка);
  ctx.calls = rows;
  ctx.write("calls.csv", rows);

  const keys = (re) => rows.filter((x) => re.test(x.компонент)).map((x) => x.файл + ":" + x.строка);
  ctx.check("вызов toast.show", keys(/(^|\.)toast\.show$/), /(?<![\w$])toast\??\.show\(/g);
  ctx.check("вызов router.*", keys(/^router\./), /(?<![\w$.])router\??\.(push|replace|back|navigate|dismiss|dismissTo|dismissAll)\(/g);
  ctx.check("вызов Linking.*", keys(/^Linking\./), /(?<![\w$.])Linking\??\.(openURL|openSettings)\(/g);
  ctx.check("вопрос-подтверждение ask(…)", rows.filter((x) => x.вид === "подтверждение").map((x) => x.файл + ":" + x.строка), /(?<![\w$.])(ask|askWin|confirmRefused)\(/g,
    { explain: (k, d) => { if (d > 0) return null; const [r, l] = [k.slice(0, k.lastIndexOf(":")), Number(k.slice(k.lastIndexOf(":") + 1))]; const line = L.clean.get(files.find((f) => rel(f) === r)).split("\n")[l - 1]; return /function ask\w*\(|\bask\w*\([\w$]+\??:|^\s*ask\w*\(\w+\)\s*\{/.test(line) ? "объявление, не вызов: " + line.trim().slice(0, 80) : null; } });
  ctx.check("анимация withTiming/withSpring", keys(/^with(Timing|Spring)$/), /(?<![\w$.])with(Timing|Spring)\(/g);

  ctx.diff.push({
    file: "РАСХОЖДЕНИЯ-вызовы.md",
    text: () => {
      const app = rows.filter((x) => x.зона !== "витрина");
      const by = (g) => app.filter((x) => x.вид === g);
      return "# Расхождения: тосты, подтверждения, анимации, вибрация\n" +
        ctx.variants("Тосты: с «Вернуть», тон", by("тост"), () => "toast.show", (x) => x.вариант_размер.replace(/act:[^,]+/, "act").replace(/grow:[^,]+/, "grow")) +
        ctx.variants("Подтверждения: набор кнопок", by("подтверждение"), () => "ask", (x) => x.вариант_размер) +
        ctx.variants("Анимации: откуда настройка", by("анимация"), (x) => x.компонент, (x) => x.вариант_размер) +
        ctx.variants("Наружу и системные окна", by("наружу и системные окна"), () => "вызовы", (x) => x.компонент);
    },
  });
};
