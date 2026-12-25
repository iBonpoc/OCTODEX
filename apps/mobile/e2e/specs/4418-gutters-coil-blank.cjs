/**
 * e2e 4418 — #4460 (founder 16.12, #4411: «Пусть поставщик с этим разбирается. Поставщик знает, для какого гаттерса какой нужен
 * койл»): the coil's blank width is not asked for any more. Was #4406 (a banner «Нет ширины заготовки coil» and «Вписать ширину»).
 * Every view.
 * С1 ДАНО замер с gutter K-Style 4″ (ширины заготовки у движка нет), у всех позиций цены, роль «техник» КОГДА обзор замера ТОГДА
 *    баннера о ширине нет.
 * С2 роль «владелец» ТОГДА баннера о ширине нет (и кнопки «Вписать ширину» нет).
 * С3 КОГДА «Настройки модуля» ТОГДА поля ширины заготовки нет.
 * By testID (rule 19): `draw-surface`, `view-screen`, `view-noprice`, `view-blank` (gone), `gset-rule-seamless`, `gset-blank` (gone).
 */
const { openSetPage, skipLength, enableGutters } = require("../gutters.cjs");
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
  await tid("cp-save").waitFor({ timeout: 8000 });
  // a price the app has none of is asked for: a demo one (rule 9)
  for (const f of await p.locator('[data-testid="cp"] input').locator("visible=true").all()) if (!(await f.inputValue())) await f.fill("1.00");
  await tid("cp-save").click();
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.catalog || []).some((x) => x.attributes?.size === "4"), KEY, { timeout: 8000 });
  // what is left without an item — from «Цены и прайс» (as e2e 4373)
  await h.go("/module/gutters/prices");
  await tid("gpr-screen").waitFor({ timeout: 8000 });
  if (await p.getByTestId("gpr-missing-n").locator("visible=true").count()) await tid("gpr-missing-n").getByRole("button").first().click();
  await tid("gpr-samples").waitFor({ timeout: 8000 });
  // the store's own write of the new items lands first (a seed before it would be written over)
  await h.go("/today");
  const priced = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  // a material is priced by its cost (cost × tax × markup): a demo cost and price where there is none (rule 9)
  priced.db.catalog = priced.db.catalog.map((x) => ({ ...x, priceCents: x.priceCents || 100, ...(x.costCents ? {} : { costCents: 100 }), placeholder: false }));
  await h.seed(KEY, priced);
  await h.go(view);
  await tid("view-screen").waitFor({ timeout: 8000 });
  await waitFor(async () => (await p.getByTestId("view-noprice").locator("visible=true").count()) === 0, "С0: every line has a price now");

  // С1: the technician — no word of the width
  await h.seed("octo.role.v1", "tech");
  await h.go(view);
  await tid("view-screen").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("view-blank").locator("visible=true").count()) === 0, "С1: no blank-width banner for the technician");
  h.expect(!/ширин[аы] заготовки/i.test(await tid("view-screen").innerText()), "С1: the screen says nothing of a blank width"); // i18n-old: ok — checks the removed words are gone (#4460)

  // С2: the owner — no banner, no «Вписать ширину»
  await h.seed("octo.role.v1", "director");
  await h.go(view);
  await tid("view-screen").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("view-blank").locator("visible=true").count()) === 0, "С2: no blank-width banner for the owner");
  h.expect((await p.getByRole("button", { name: "Вписать ширину" }).count()) === 0, "С2: no «Вписать ширину»"); // i18n-old: ok — checks the removed button is gone (#4460)
  await h.shot("owner");

  // С3: the module's settings have no blank widths
  await openSetPage(h, "estimate");
  await tid("gset-rule-seamless").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("gset-blank").count()) === 0, "С3: no blank-width field in the settings");
  await h.shot("settings");
};
