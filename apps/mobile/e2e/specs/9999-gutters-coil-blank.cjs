/**
 * e2e 9999 — #4406 (rule 33, DS §13.2): a coil of a profile × size with no blank width is said on the measurement, with the way to fix it.
 * Every view.
 * С0 ДАНО замер с gutter K-Style 4″ без цен ТОГДА сначала «нет цены» (срочнее, DS §15.3), баннера ширины нет; позиции созданы, цены есть.
 * С1 ДАНО замер с gutter K-Style 4″ (ширины заготовки нет), роль «техник» КОГДА обзор замера ТОГДА баннер «Нет ширины заготовки:
 *    K-Style 4″» тона info без кнопки — «вписывает владелец» (у кого просить).
 * С2 роль «владелец» ТОГДА тот же баннер warn с «Вписать ширину» КОГДА вписал 9.5 и «Сохранить» ТОГДА ширина в настройках модуля
 *    (`rules.coilBlankIn["k.4"] = "9.5"`), баннера больше нет.
 * С3 КОГДА «Настройки модуля» ТОГДА поле K-Style 4″ показывает 9.5.
 * By testID (rule 19): `draw-surface`, `view-screen`, `view-blank`, `view-blank-k-4`, `view-blank-save`, `gset-blank-k-4-in`.
 */
const { skipLength, enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const frame = () => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
  const waitFor = async (ok, what) => {
    let v = await ok();
    for (let i = 0; i < 300 && !v; i++) { await frame(); v = await ok(); }
    h.expect(!!v, what);
  };

  await h.go("/today");
  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  // a measurement with one run, then K-Style 4″ — a pair the engine has no blank width of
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
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  raw.db.moduleData.gutters.elements = raw.db.moduleData.gutters.elements.map((e) => (e.kind === "run" ? { ...e, attrs: { ...e.attrs, profile: "k", size: "4" } } : e));
  await h.seed(KEY, raw);
  const view = `/module/gutters/view?m=${encodeURIComponent(mid)}`;
  // the banner is the less urgent one (DS §15.3: no price comes first): the drawing's parts get items, every item a demo price (rule 9)
  await h.go(view);
  await tid("view-noprice").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("view-blank").locator("visible=true").count()) === 0, "С0: no price is said first — not the width");
  await tid("view-noprice").getByRole("button").first().click();
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.catalog || []).some((x) => x.attributes?.size === "4"), KEY, { timeout: 8000 });
  // what is left without an item — from «Цены и прайс» (as e2e 4373)
  await h.go("/module/gutters/prices");
  await tid("gpr-screen").waitFor({ timeout: 8000 });
  if (await p.getByTestId("gpr-missing-n").locator("visible=true").count()) await tid("gpr-missing-n").getByRole("button").first().click();
  await tid("gpr-all-found").waitFor({ timeout: 8000 });
  // the store's own write of the new items lands first (a seed before it would be written over)
  await h.go("/today");
  const priced = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  // a material is priced by its cost (cost × tax × markup): a demo cost and price where there is none (rule 9)
  priced.db.catalog = priced.db.catalog.map((x) => ({ ...x, priceCents: x.priceCents || 100, ...(x.costCents ? {} : { costCents: 100 }), placeholder: false }));
  await h.seed(KEY, priced);
  await h.go(view);
  await tid("view-screen").waitFor({ timeout: 8000 });
  await waitFor(async () => (await p.getByTestId("view-noprice").locator("visible=true").count()) === 0, "С0: every line has a price now");

  // С1: the technician — what is wrong and whom to ask, no button
  await h.seed("octo.role.v1", "tech");
  await h.go(view);
  await tid("view-screen").waitFor({ timeout: 8000 });
  await tid("view-blank").waitFor({ timeout: 8000 });
  const techText = await tid("view-blank").innerText();
  h.expect(/Нет ширины заготовки coil: K-Style 4″/.test(techText), `С1: the pair is named (${techText.replace(/\s+/g, " ")})`);
  h.expect(/владелец/.test(techText), "С1: whom to ask");
  h.expect((await tid("view-blank").getByRole("button").count()) === 0, "С1: no button for the technician");
  await h.shot("tech");

  // С2: the owner — «Вписать ширину» opens the widths right here
  await h.seed("octo.role.v1", "director");
  await h.go(view);
  await tid("view-blank").waitFor({ timeout: 8000 });
  await h.shot("owner");
  await tid("view-blank").getByRole("button", { name: "Вписать ширину" }).click();
  await tid("view-blank-k-4").waitFor({ timeout: 8000 });
  await tid("view-blank-k-4").locator("input").fill("9.5");
  await h.shot("sheet");
  await tid("view-blank-save").getByRole("button").click();
  await waitFor(async () => ((await h.db())?.company?.modules?.gutters?.settings?.rules?.coilBlankIn ?? {})["k.4"] === "9.5", "С2: the width is in the module's settings");
  await waitFor(async () => (await p.getByTestId("view-blank").locator("visible=true").count()) === 0, "С2: the banner is gone");
  await h.shot("fixed");

  // С3: the same width in the module's settings
  await h.go("/module/gutters/settings");
  await tid("gset-blank-k-4-in").waitFor({ timeout: 8000 });
  await tid("gset-blank-k-4-in").scrollIntoViewIfNeeded();
  const v = await tid("gset-blank-k-4-in").locator("input").inputValue();
  h.expect(v === "9.5", `С3: the settings show 9.5 (${v})`);
  await h.shot("settings");
};
