/**
 * e2e 4373 (#4370 б) — «Цены и прайс» по настоящим чертежам. Every view.
 * С1 ДАНО замер с gutter 6″ (его нет в образце) и пустой прайс КОГДА «Цены и прайс» ТОГДА «Нет в прайсе» больше, чем с образцом.
 * С2 КОГДА на обзоре замера плашка «Нет цены» → «Создать позиции» ТОГДА созданы позиции этого замера (тост «Создано позиций»).
 * С3 КОГДА «Цены и прайс» → «Создать позиции сразу» ТОГДА «Всё есть в прайсе» (баннер gpr-all-found) — только теперь, не раньше.
 * By testID (rule 19): `draw-surface`, `draw-done`, `view-noprice`, `gpr-missing-n`, `gpr-all-found`, `gpr-miss-*`.
 */
const { skipLength, enableGutters, openView } = require("../gutters.cjs");
const KEY = "octo.db.v5";
const setRole = (h, r) => h.page.evaluate((x) => localStorage.setItem("octo.role.v1", JSON.stringify(x)), r);

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const missingCards = () => p.locator("[data-testid^=gpr-miss-]").locator("visible=true").count();
  const toPrices = async () => {
    await h.go("/module/gutters/prices");
    await tid("gpr-screen").waitFor({ timeout: 8000 });
  };

  await h.go("/today");
  await setRole(h, "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  // a measurement with one run of the company's defaults
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").locator("visible=true").first().boundingBox();
  const y = b.y + b.height * 0.4;
  await p.mouse.move(b.x + b.width * 0.2, y);
  await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(b.x + b.width * (0.2 + (0.4 * i) / 8), y);
  await p.mouse.up();
  await skipLength(p);
  await p.waitForURL(/[?&]m=/, { timeout: 8000 });
  const mid = new URL(p.url()).searchParams.get("m");
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => !e.deletedAt), KEY, { timeout: 8000 });

  // the sample's rows only (the run is of the company's defaults)
  await toPrices();
  await tid("gpr-missing-n").waitFor({ timeout: 5000 });
  const n0 = await missingCards();

  // the run becomes a 6″ one: a size the sample has not
  await p.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    const g = s.db.moduleData.gutters;
    g.elements = g.elements.map((e) => (e.kind === "run" ? { ...e, attrs: { ...e.attrs, size: "6" } } : e));
    localStorage.setItem(k, JSON.stringify(s));
  }, KEY);
  await toPrices();
  await tid("gpr-missing-n").waitFor({ timeout: 5000 });
  const n1 = await missingCards();
  h.expect(n1 > n0, `С1: the 6″ parts are rows now, missing (${n0} → ${n1})`);
  h.expect((await p.getByTestId("gpr-all-found").locator("visible=true").count()) === 0, "С1: «Всё есть» is not said");
  await h.shot("rows");

  // С2: the measurement's own banner makes the items of THIS drawing
  await h.go(`/module/gutters/view?m=${encodeURIComponent(mid)}`);
  await tid("view-screen").waitFor({ timeout: 8000 });
  await tid("view-noprice").waitFor({ timeout: 8000 });
  await h.shot("view-noprice");
  await tid("view-noprice").getByRole("button").first().click();
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.catalog || []).some((x) => x.attributes?.size === "6"), KEY, { timeout: 8000 });
  h.expect(true, "С2: items of the 6″ parts are in the price list");

  // С3: what is left, made from the list; only then «Всё есть»
  await toPrices();
  const left = await p.getByTestId("gpr-missing-n").locator("visible=true").count();
  if (left) await tid("gpr-missing-n").getByRole("button").first().click();
  await tid("gpr-all-found").waitFor({ timeout: 8000 });
  h.expect(true, "С3: everything is in the price list — said only now");
};
