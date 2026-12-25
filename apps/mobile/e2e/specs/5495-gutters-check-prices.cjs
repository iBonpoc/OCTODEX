/**
 * e2e 5495 — «Проверьте цены» (#5428). Every view.
 * С1 ДАНО замер, позиций которого нет в прайсе КОГДА обзор ТОГДА один баннер с одной кнопкой «Проверить цены»; ничего не создано и само не открывается.
 * С2 КОГДА «Проверить цены» и «‹» без правок ТОГДА в прайсе по-прежнему ничего нового.
 * С3 КОГДА «Сохранить цены (N)» ТОГДА позиции созданы, тост «Цены сохранены · Вернуть».
 * С4 ДАНО пять цен-примеров КОГДА правка двух и «Сохранить» ТОГДА сумма замера выросла; «Вернуть» — прежняя сумма и прежний баннер разом.
 * С5 КОГДА «‹» с правкой ТОГДА «Сохранить изменения?».
 * С6 ДАНО позиция без цены КОГДА «Сохранить» с пустым полем ТОГДА ошибка у поля, поле первое и не $0.
 */
const { skipLength, enableGutters, pressUndo } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const inputs = p.locator('[data-testid="cp"] input').locator("visible=true");
  const db = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const items = async () => (await db()).db.catalog.length;

  await h.go("/today");
  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await tid("draw-surface").boundingBox();
  const y = b.y + b.height * 0.4;
  await p.mouse.move(b.x + b.width * 0.2, y);
  await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(b.x + b.width * (0.2 + (0.4 * i) / 8), y);
  await p.mouse.up();
  await skipLength(p);
  await p.waitForURL(/[?&]m=/, { timeout: 8000 });
  const mid = new URL(p.url()).searchParams.get("m");
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => !e.deletedAt), KEY, { timeout: 8000 });

  const see = async () => {
    await h.go(`/module/gutters/view?m=${encodeURIComponent(mid)}`);
    await tid("view-screen").waitFor({ timeout: 8000 });
  };
  const total = async () => (await tid("view-total").innerText()).match(/\$[\d,]+/)?.[0] ?? "";

  // С1
  await see();
  await tid("view-noprice").waitFor({ timeout: 8000 });
  h.expect((await tid("view-noprice").getByRole("button").count()) === 1, "С1: one button");
  h.expect((await tid("view-noprice").getByRole("button").innerText()).trim() === "Проверить цены", "С1: «Проверить цены»");
  const before = await items();
  await h.shot("banner-noprice");

  // С2
  await tid("view-noprice").getByRole("button").click();
  await tid("cp-save").waitFor({ timeout: 8000 });
  const n = await inputs.count();
  h.expect((await tid("cp-save").innerText()).includes(`Сохранить цены (${n})`), `С2: the button counts the fields (${n})`);
  h.expect(!/st 1/.test(await tid("cp").innerText()), "С2: «st 1» nowhere");
  await h.go(`/module/gutters/view?m=${encodeURIComponent(mid)}`);
  await tid("view-noprice").waitFor({ timeout: 8000 });
  h.expect((await items()) === before, "С2: nothing is made before «Сохранить»");

  // С3
  await tid("view-noprice").getByRole("button").click();
  await tid("cp-save").click();
  await h.expectText(/Цены сохранены/);
  // the store writes a moment later — waited by condition
  await p.waitForFunction(([k, want]) => JSON.parse(localStorage.getItem(k)).db.catalog.length === want, [KEY, before + n], { timeout: 8000 }).catch(async () => h.expect(false, `С3: ${n} items made (${(await items()) - before})`));

  // С4: the same prices as samples
  const raw = await db();
  raw.db.catalog = raw.db.catalog.map((x) => (x.attributes?.work === "install" || x.attributes?.part ? { ...x, placeholder: true } : x));
  raw.db.company.modules.gutters.settings = { ...raw.db.company.modules.gutters.settings, samplesOk: [] };
  await h.seed(KEY, raw);
  await see();
  await tid("view-samples").waitFor({ timeout: 8000 });
  h.expect(/Проверьте \d+ цен/.test(await tid("view-samples").innerText()), "С4: «Проверьте N цен»");
  const was = await total();
  await h.shot("banner-samples");
  await tid("view-samples").getByRole("button").click();
  await tid("cp-save").waitFor({ timeout: 8000 });
  await h.shot("screen");

  // С5
  await inputs.nth(0).fill("3.50");
  await inputs.nth(1).fill("1.90");
  await h.shot("edited");
  await p.getByRole("button", { name: "Назад" }).locator("visible=true").first().click();
  await h.expectText(/Сохранить изменения\?/);
  await p.getByRole("button", { name: "Продолжить правку" }).locator("visible=true").first().click();

  await tid("cp-save").click();
  await h.expectText(/Цены сохранены/);
  await h.shot("toast");
  const now = await total();
  h.expect(Number(now.replace(/\D/g, "")) > Number(was.replace(/\D/g, "")), `С4: the total grew (${was} → ${now})`);
  await pressUndo(p); // by testID: «Вернуть» by name also hits «Развернуть меню» of the tablet rail
  await tid("view-samples").waitFor({ timeout: 8000 });
  h.expect((await total()) === was, `С4: «Вернуть» gives back the total (${await total()} = ${was})`);

  // С6
  const zero = await db();
  zero.db.catalog = zero.db.catalog.map((x) => (x.attributes?.work === "install" ? { ...x, placeholder: true, priceCents: 0 } : x));
  await h.seed(KEY, zero);
  await see();
  await tid("view-noprice").getByRole("button").click();
  await tid("cp-save").waitFor({ timeout: 8000 });
  h.expect((await inputs.nth(0).inputValue()) === "", "С6: a price not written — an empty field, first");
  await tid("cp-save").click();
  await h.expectText(/Укажите цену/);
  await h.shot("error");
};
