/**
 * Мерка «как сейчас»: семь дел из docs/foundation/02-plan.md §3.4 на веб-сборке демо (390×844, русский, владелец, полдень).
 *   cd apps/mobile && npx expo export -p web && cd ../.. && node docs/foundation/tools/measure.cjs
 * Каждое дело идёт дважды с чистого начала; числа нажатий, полей, возвратов и прокруток обязаны совпасть, иначе код выхода 1.
 * Прокрутка засчитывается, если перед нажатием цель не видна или перекрыта. Время — демо на малых данных, только для ориентира.
 */
const path = require("node:path");
const ROOT = path.resolve(__dirname, "../../..");
const E2E = path.join(ROOT, "apps/mobile/e2e");
let chromium;
try { ({ chromium } = require("playwright")); } catch { ({ chromium } = require("/opt/node22/lib/node_modules/playwright")); }
const { serveDist } = require(path.join(E2E, "serve.cjs"));
const { settle, appReady } = require(path.join(E2E, "settle.cjs"));
const { atMinute, dayKey } = require(path.join(E2E, "companyTime.cjs"));

const id = (t) => (p) => p.getByTestId(t).last();
const button = (n) => (p) => p.getByRole("button", { name: n, exact: true }).last();
const tab = (n) => (p) => p.getByRole("tab", { name: n }).last();
const text = (n) => (p) => p.getByText(n, { exact: true }).last();
const tap = (label, loc) => ({ label, loc });
const field = (label, loc, value) => ({ label, loc, value });

const TASKS = [
  { key: "call", title: "Найти клиента и позвонить (Robert Chen, виден в списке)", steps: [
    tap("вкладка «Клиенты»", id("tab-clients")),
    tap("трубка в строке клиента", id("client-row-call-c4"))],
    end: { opened: /^tel:/ } },
  { key: "call-search", title: "То же через поиск (когда клиентов много)", steps: [
    tap("вкладка «Клиенты»", id("tab-clients")),
    tap("лупа в шапке", id("clients-search")),
    field("имя клиента", (p) => p.locator("input:visible").first(), "Chen"),
    tap("трубка в строке клиента", id("client-row-call-c4"))],
    end: { opened: /^tel:/ } },
  { key: "route", title: "Маршрут к сегодняшнему выезду", steps: [
    tap("выезд Sarah Mitchell на «Главной»", (p) => p.getByRole("button", { name: /Sarah Mitchell, Bathroom/ }).first()),
    tap("значок маршрута внизу", id("visit-contact-map"))],
    end: { opened: /maps|geo:/ } },
  { key: "lead", title: "Записать новую заявку", steps: [
    tap("«＋» на «Главной»", button("Создать")),
    tap("«Создать лид»", id("fab-lead")),
    field("Имя", (p) => p.getByLabel(/^Имя/).last(), "Test Person"),
    field("Телефон", (p) => p.getByPlaceholder(/555/).last(), "(213) 555-0199"),
    tap("«Сохранить лид»", id("lead-save"))],
    end: { url: /^\/lead\/(?!new)/ } },
  { key: "estimate", title: "Смета от адреса до отправки (клиент с адресом уже есть)", steps: [
    tap("«＋» на «Главной»", button("Создать")),
    tap("«Создать смету»", id("fab-estimate")),
    tap("клиент Emily Park (с адресом)", button("Emily Park")),
    tap("«Из каталога»", button("Из каталога")),
    tap("позиция «Carpet removal»", text("Carpet removal")),
    tap("«Сохранить и отправить»", id("est-bar-send")),
    tap("«SMS» в окне отправки", id("send-sms"))],
    end: { opened: /^sms:/, url: /^\/estimate\// } },
  { key: "payment", title: "Принять оплату (наличные, весь долг)", steps: [
    tap("вкладка «Деньги»", id("tab-finance")),
    tap("просроченный счёт David Kim", id("invoice-row-i1")),
    tap("«Принять $680.00»", id("invoice-take-payment")),
    tap("поле «Способ»", id("pay-method-button")),
    tap("«Наличные»", id("pay-method-cash")),
    tap("«Записать оплату»", (p) => p.getByRole("button", { name: /^Записать оплату/ }).last())],
    end: { see: (p) => p.getByTestId("pay-receipt-done") } },
  { key: "owes", title: "Кто мне должен", steps: [
    tap("вкладка «Деньги»", id("tab-finance"))],
    end: { see: (p) => p.getByTestId("money-tile-waiting") } },
  { key: "silent", title: "Кто не ответил на смету", steps: [
    tap("вкладка «Деньги»", id("tab-finance")),
    tap("вкладка «Сметы»", tab("Сметы"))],
    end: { see: (p) => p.getByText(/Без ответа/).first() } },
];

// виден ли центр цели на экране и не перекрыт ли он
const inView = (el) => el.evaluate((e) => {
  const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
  if (y < 0 || y > innerHeight) return false;
  const top = document.elementFromPoint(x, y);
  return !!top && (e.contains(top) || top.contains(e));
});

async function run(browser, base, task) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "en-US", reducedMotion: "reduce" });
  await ctx.clock.install({ time: Date.parse(atMinute(dayKey(Date.now()), 12 * 60)) });
  await ctx.addInitScript(() => {
    window.__opened = [];
    window.open = (u) => { window.__opened.push(String(u)); return null; }; // tel:, sms:, карты — только записываем
    localStorage.setItem("octo.e2e.moduleDemo.v1", "off");
    if (localStorage.getItem("octo.lang.v1")) return;
    for (const [k, v] of [["lang", "ru"], ["role", "director"], ["theme", "dark"]]) localStorage.setItem(`octo.${k}.v1`, JSON.stringify(v));
    localStorage.setItem("octo.hints.v1", JSON.stringify(["today", "company", "clients", "estimate-builder", "inbox", "triage", "money", "jobs", "team", "catalog", "plan", "visits"]));
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const nav = []; // tel: уходит через window.location, а не window.open
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Page.enable");
  cdp.on("Page.frameRequestedNavigation", (e) => nav.push(e.url));
  await page.goto(base + "/");
  await appReady(page);
  await settle(page);
  const n = { taps: 0, fields: 0, back: 0, scrolls: 0 };
  const ms = [];
  for (const [i, s] of task.steps.entries()) {
    const el = s.loc(page);
    await el.waitFor({ state: "visible" });
    if (!(await inView(el))) n.scrolls++;
    const t0 = Date.now();
    if (s.value !== undefined) { await el.fill(s.value); n.fields++; } else { await el.click(); n.taps++; }
    const next = task.steps[i + 1]?.loc(page) ?? task.end.see?.(page);
    if (next && s.value === undefined) { await next.waitFor({ state: "visible" }); ms.push(Date.now() - t0); }
    await settle(page, { quietMs: 150, maxMs: 2500 });
  }
  const opened = await page.evaluate(() => window.__opened.concat(location.href));
  opened.push(...nav);
  if (task.end.opened && !opened.some((u) => task.end.opened.test(u))) throw new Error(`${task.key}: не открылось ${task.end.opened}: ${opened}`);
  const url = page.url().slice(base.length);
  if (task.end.url && !task.end.url.test(url)) throw new Error(`${task.key}: адрес ${url}`);
  await ctx.close();
  return { ...n, maxMs: Math.max(0, ...ms) };
}

async function main() {
  const srv = await serveDist(path.join(ROOT, "apps/mobile/dist"));
  const browser = await chromium.launch();
  let bad = false;
  for (const task of TASKS) {
    try {
      const a = await run(browser, srv.base, task), b = await run(browser, srv.base, task);
      const same = ["taps", "fields", "back", "scrolls"].every((k) => a[k] === b[k]);
      if (!same) bad = true;
      console.log(`${task.key}\tнажатий ${a.taps}\tполей ${a.fields}\tвозвратов ${a.back}\tпрокруток ${a.scrolls}\tмс ${a.maxMs}/${b.maxMs}\t${same ? "совпало" : "РАСХОДИТСЯ " + JSON.stringify(b)}\t${task.title}`);
    } catch (e) { bad = true; console.log(`${task.key}\tОШИБКА ${e.message.split("\n").slice(0, 2).join(" ")}`); }
  }
  await browser.close();
  srv.close();
  process.exit(bad ? 1 : 0);
}
main();
