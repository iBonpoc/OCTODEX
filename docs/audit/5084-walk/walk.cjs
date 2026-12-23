/**
 * Проход мастера касаниями по пути заказа (#5084/#5087): новый лид → замер Gutters → смета → отправка → подпись клиента (/p/) →
 * подпись компании → назначить работу → выезд → оплата остатка и депозита → «Yes, it's done».
 * Только демо: запросы к *.supabase.co отвечают 200 null, к *.stripe.com обрываются. Клиент придуманный.
 *
 * Запуск (из корня репозитория, после npm ci и `cd apps/mobile && npx expo export --platform web`):
 *   node docs/audit/5084-walk/walk.cjs [--width=390|820|1280] [--theme=dark|light] [--base=http://127.0.0.1:PORT] [--out=DIR] [--all]
 *   --base не задан — скрипт сам раздаёт apps/mobile/dist на свободном порту; --all — все пять видов (390 тёмная, 820 и 1280 обе).
 * Снимок каждого шага — <out>/<ширина>-<тема>-NN-<шаг>.png; в консоль — шаги и наблюдения (NOTE). Шаг не прошёл — FAIL и код 1.
 */
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "../../..");
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const OUT = path.resolve(arg("out", path.join(ROOT, "apps/mobile/e2e/out/walk")));
const HEIGHT = { 390: 844, 820: 1180, 1280: 800 };

async function walk(browser, BASE, width, theme) {
  const tag = `${width}-${theme}`;
  const ctx = await browser.newContext({ viewport: { width, height: HEIGHT[width] }, hasTouch: true, isMobile: width === 390, locale: "en-US", colorScheme: theme, timezoneId: "America/Los_Angeles", reducedMotion: "reduce" });
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  await ctx.route(/^https?:\/\/[^/]*supabase\.(co|in)\//, (r) => r.fulfill({ status: 200, contentType: "application/json", body: "null", headers: cors }));
  await ctx.route(/^https?:\/\/[^/]*stripe\.com\//, (r) => r.abort());
  await ctx.routeWebSocket(/supabase\.(co|in)/, (ws) => ws.close());
  // полдень по Лос-Анджелесу сегодняшнего дня: проход не зависит от часа запуска
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
  await ctx.clock.install({ time: new Date(`${day}T12:00:00-08:00`) });
  await ctx.addInitScript((t) => { if (!localStorage.getItem("octo.theme.v1")) localStorage.setItem("octo.theme.v1", JSON.stringify(t)); }, theme);
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));
  const cdp = await ctx.newCDPSession(page);

  let n = 0;
  const wait = (ms = 900) => page.waitForTimeout(ms);
  const shot = (name) => page.screenshot({ path: path.join(OUT, `${tag}-${String(++n).padStart(2, "0")}-${name}.png`) });
  const note = (s) => console.log(`  NOTE ${tag}: ${s}`);
  const step = (s) => console.log(`• ${tag}: ${s}`);
  const text = async () => (await page.locator("body").innerText()).split("\n").join(" | ");
  const btn = (name, exact = true) => page.getByRole("button", { name, ...(typeof name === "string" ? { exact } : {}) });
  const tap = async (loc, ms) => { await loc.last().tap(); await wait(ms); };
  // настоящий палец: touch-события через CDP (touchscreen в Playwright умеет только tap)
  const drag = async (x0, y0, x1, y1, steps = 20) => {
    const pt = (x, y) => [{ x: Math.round(x), y: Math.round(y), id: 1 }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt(x0, y0) });
    for (let i = 1; i <= steps; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pt(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps) }); await wait(16); }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await wait(700);
  };
  // подпись пальцем: поле целиком должно быть на экране и ничем не закрыто — иначе листаем пальцем выше поля
  const sign = async (name) => {
    const pad = page.getByLabel(/signs here/i).last();
    await pad.waitFor();
    await pad.scrollIntoViewIfNeeded();
    for (let i = 0; i < 4; i++) {
      const b = await pad.boundingBox();
      if (b.y + b.height <= HEIGHT[width] - 130) break;
      await drag(width - 20, HEIGHT[width] * 0.6, width - 20, HEIGHT[width] * 0.25, 15);
    }
    const b = await pad.boundingBox();
    await drag(b.x + 30, b.y + b.height / 2, b.x + b.width - 60, b.y + b.height / 2 + 20);
    await shot(`signed-${name}`);
  };
  const fill = async (name, v) => { const l = page.getByRole("textbox", { name }).last(); await l.tap(); await l.fill(v); };
  // главная кнопка шага: как называется и где стоит
  const mainAt = async (loc) => { const b = await loc.last().boundingBox(); return b ? `y=${Math.round(b.y)} из ${HEIGHT[width]}` : "не на экране"; };

  try {
    step("главная");
    await page.goto(BASE + "/");
    await page.getByRole("button", { name: "Create" }).or(page.getByText("Leads", { exact: true })).first().waitFor({ timeout: 30000 });
    await wait(1500);
    await shot("home");

    step("новый лид");
    await tap(page.getByRole("tab", { name: "Leads" }).or(page.getByRole("link", { name: /^Leads/ })).or(btn(/^Leads(, |$)/)).or(page.getByText("Leads", { exact: true })));
    await shot("leads");
    await tap(btn("New lead"));
    if (await page.getByRole("menuitem", { name: "New lead" }).count()) { note("«＋» открывает меню из одного пункта"); await tap(page.getByRole("menuitem", { name: "New lead" })); }
    await shot("lead-form");
    await fill("Phone", "3105550142");
    await fill("Name", "Walter Proby");
    await fill("Street, number, suite", "428 Maple Grove Ave");
    await fill("City", "Pasadena");
    await fill("State · optional", "CA");
    await fill("ZIP · optional", "91104");
    await fill("What the client needs", "New gutters and downspouts on the back of the house");
    await tap(btn("Save lead"), 1500);
    await shot("lead");

    step("замер Gutters");
    await tap(btn("Gutter measure"), 1500);
    await shot("new-drawing");
    await tap(btn(/What size, inches/));
    await tap(page.getByRole("menuitem", { name: "5″" }));
    await tap(btn("Start"), 1500);
    await shot("canvas-empty");
    const H = HEIGHT[width];
    await drag(width * 0.18, H * 0.47, width * 0.8, H * 0.47);
    await shot("length-sheet");
    await fill("ft", "40");
    await fill("in", "0");
    await tap(btn("Apply"), 1500);
    await shot("gutter");
    const outside = await page.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => !e.children.length && ["R", "L"].includes(e.textContent) && e.getBoundingClientRect().right > innerWidth - 4).map((e) => e.textContent));
    if (outside.length) note(`после ввода длины конец жёлоба «${outside}» за краем экрана`);
    await tap(btn("Downspout"));
    const r = await page.getByText("R", { exact: true }).first().boundingBox();
    await page.touchscreen.tap(r.x + r.width / 2 + 55, r.y + r.height / 2);
    await wait(1200);
    await shot("downspout-sheet");
    if (await btn("Save").last().isDisabled().catch(() => false)) note("у только что поставленного водостока «Save» неактивна, выйти можно только «Close»");
    if (await btn("Close").count()) await tap(btn("Close"));
    await shot("downspout");
    note(`заголовок холста: ${(await text()).includes("Walter Proby") ? "клиент назван" : "имени клиента на холсте нет"}`);

    step("смета");
    await tap(btn(/Make an estimate/), 2000);
    await shot("estimate-editor");
    const covered = await btn("Save and send").last().evaluate((el) => { const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return el.contains(top) ? null : (top?.textContent || "?"); }).catch(() => null);
    if (covered) note(`кнопку «Send» в редакторе сметы закрывает: «${covered.slice(0, 80)}»`);

    step("отправка");
    await tap(btn("Save and send"), 1500);
    await shot("send-check");
    if (/line not in the measurement/.test(await text())) note("«…with these prices and the line not in the measurement» — какая строка, не названо");
    await tap(btn("Send anyway"), 1500);
    await shot("send-sheet");
    await tap(btn(/^Text · /), 2000);
    await shot("estimate-sent");
    await tap(btn("Remind"), 1500);
    await shot("remind-sheet");
    await tap(btn("How the client sees it"), 2500);

    step("подпись клиента на /p/");
    await shot("client-page");
    const doc = await text();
    const pipe = doc.match(/(\d+) × (\d+)′ lengths \| (\d+)′ ×/);
    if (pipe && pipe[1] * pipe[2] !== Number(pipe[3])) note(`на /p/ у водостока «${pipe[1]} × ${pipe[2]}′ lengths», а в счёте ${pipe[3]}′`);
    const name = page.getByPlaceholder(/Your name/).last();
    await name.tap();
    await name.fill("Walter Proby");
    await tap(page.getByRole("switch", { name: /E-SIGN/ }));
    await sign("client");
    await tap(btn("Approve and sign"), 2000);
    await shot("client-signed");
    await tap(btn("Back"), 1500);

    step("подпись компании");
    await shot("awaiting-company");
    if (/Good · total/.test(await text())) note("в договоре строка «Good · total …» — вариантов в смете нет, слово «Good» непонятно");
    note(`кнопка «Sign the contract»: ${await mainAt(btn("Sign the contract"))} до прокрутки`);
    await sign("company");
    await tap(btn("Sign the contract"), 2000);
    await shot("approved");

    step("назначить работу");
    await tap(btn("Schedule the job"), 1500);
    await shot("schedule");
    await tap(page.getByRole("option", { name: /Alex Petrov/ }));
    await tap(btn("Schedule"), 1500);
    await shot("tell-client");
    await tap(btn("Not now"), 1500);
    await shot("after-schedule");

    step("дойти до выезда");
    await tap(btn("Linked"));
    await tap(btn(/^Job JOB-/), 1500);
    await shot("job");
    await tap(page.getByRole("tab", { name: /^Visits/ }));
    await tap(btn(/· 1?\d:\d\d [AP]M, Alex Petrov/), 1500);
    await shot("visit");

    step("выезд");
    await tap(btn("On my way"), 1500);
    await tap(btn("Arrived"), 1500);
    await shot("arrived");
    note(`после Arrived, до Start: статус ${/Going on/.test(await text()) ? "«Going on»" : "не «Going on»"}`);
    await tap(btn("Start"), 1500);
    if (await btn("Skip").count()) { await shot("before-photos"); await tap(btn("Skip"), 1500); }
    await shot("working");
    if (/since \d{1,2}:\d\d(?! ?[AP]M)/.test(await text())) note("таймер «since H:MM» без AM/PM");
    await tap(btn("Finish"), 1500);
    await shot("finish");
    await sign("visit");
    await tap(btn("Confirm signature"), 1500);
    await shot("checklist");
    if (await btn("Skip").count()) await tap(btn("Skip"), 2000);
    await shot("payment-step");
    const take = btn(/^(Take|Collect)\b/);
    note(`главная кнопка оплаты на выезде называется «${await take.last().innerText()}»`);
    const method = btn(/^Payment method/);
    if (await method.count()) note(`способ оплаты на выезде: ${await method.last().getAttribute("aria-label")}, ${await mainAt(method)}`);
    // с 23.12 способ не выбран заранее («Choose»): касание «Take» без него просит выбрать
    if (await method.count() && /Choose/.test(await method.last().getAttribute("aria-label"))) {
      note("способ оплаты на выезде не выбран заранее — выбираю Check");
      await tap(method);
      await tap(page.getByRole("menuitem", { name: "Check" }).or(btn("Check")));
    }
    await tap(take, 1500);
    await shot("visit-paid");

    step("оплата депозита");
    await tap(btn("Gutters — 428 Maple Grove Ave, Pasadena"), 1500);
    await shot("job-after-visit");
    note(`на работе при неоплаченном депозите: ${(await text()).match(/Paid \$[\d,.]+ · Left \$[\d,.]+/)?.[0]}; Profit ${(await text()).match(/Profit now \| (\$[\d,.]+ · \d+%)/)?.[1]}`);
    await tap(page.getByRole("tab", { name: /^Invoices/ }));
    await shot("invoices");
    note(`на одном экране: «${(await text()).match(/Left \$[\d,.]+/)?.[0]}» и «Left to collect ${(await text()).match(/Left to collect \| (\$[\d,.]+)/)?.[1]}»`);
    await tap(btn(/^Deposit, INV-/), 1500);
    await shot("deposit");
    // с 23.12 оплата на выезде закрывает и депозит: собирать тогда нечего
    if (await btn(/^(Collect \$|Take payment)/).count()) {
    await tap(btn(/^(Collect \$|Take payment)/), 1500);
    await shot("take-payment");
    await tap(btn(/^Method/));
    await tap(page.getByRole("menuitem", { name: "Check" }));
    await tap(btn(/^Record payment/), 2000);
    await shot("receipt");
    await tap(btn("Done"), 1500);
    await shot("deposit-paid");

    } else note("депозит уже оплачен оплатой на выезде");
    step("закрыть работу");
    await tap(btn(/^Back( to |$)/), 1500);
    if (!(await btn("Yes, it's done").count())) { note("после «назад» со счёта нет «Yes, it's done»"); await shot("back-from-invoice"); }
    await tap(btn("Yes, it's done"), 1500);
    await shot("done");
    const t = await text();
    note(`итог: ${/· \| Done \|/.test(t) ? "работа Done" : "статус не Done"}; ${t.match(/Paid \$[\d,.]+ · Left \$[\d,.]+/)?.[0]}`);
    if (errors.length) note(`ошибки страницы: ${[...new Set(errors)].join(" / ").slice(0, 600)}`);
    console.log(`✓ ${tag}: путь пройден`);
    return true;
  } catch (e) {
    await page.screenshot({ path: path.join(OUT, `${tag}-FAIL.png`) }).catch(() => {});
    console.log(`✗ ${tag}: ${String(e.message).split("\n").slice(0, 12).join("\n  ")}\n  ${(await text().catch(() => "")).slice(-500)}`);
    return false;
  } finally {
    await ctx.close();
  }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  let server = null;
  let BASE = arg("base");
  if (!BASE) {
    const { serveDist } = require(path.join(ROOT, "apps/mobile/e2e/serve.cjs"));
    server = await serveDist(path.join(ROOT, "apps/mobile/dist"));
    BASE = server.base;
  }
  const views = process.argv.includes("--all")
    ? [[390, "dark"], [820, "dark"], [820, "light"], [1280, "dark"], [1280, "light"]]
    : [[Number(arg("width", 390)), arg("theme", "dark")]];
  const browser = await chromium.launch();
  let ok = true;
  for (const [w, th] of views) ok = (await walk(browser, BASE, w, th)) && ok;
  await browser.close();
  server?.close();
  process.exit(ok ? 0 : 1);
})();
