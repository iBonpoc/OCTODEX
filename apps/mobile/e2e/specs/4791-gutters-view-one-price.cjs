/**
 * e2e 4791 — the measurement's review: one place about prices, «Что на доме», the empty «Сметы» (#4791, #4795, #4800). Every view.
 * С1 (#4791) ДАНО замер с gutter 6″ (его нет в прайсе) КОГДА обзор замера ТОГДА один баннер «Без цены в смете» с ОДНОЙ кнопкой «Поставить цены (N)»,
 *    в карточке суммы кнопки нет (`view-total-prices`).
 * С2 (#5428) КОГДА «Проверить цены» ТОГДА цены этого замера на одном экране; «Сохранить» создаёт позиции и возвращает на замер.
 * С3 (#4800, #4925) «Что на доме»: желоб — «1 участок» (не «шт»); последняя карточка — «Концы, сливы и переходники»: End Cap N видно сразу.
 * С4 (#4795) черновик без клиента и адреса: «Черновик» в шапке один раз; вкладка «Сметы» без сметы — «Сметы ещё нет» и почему, без своей кнопки.
 * By testID (rule 19). Finds things by testID; waits on what it checks.
 */
const { skipLength, enableGutters, showSection } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const wide = h.layout.width > 390;

  await h.go("/today");
  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  // a measurement with one run, then made a 6″ one: a size the price list has not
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
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  raw.db.moduleData.gutters.elements = raw.db.moduleData.gutters.elements.map((e) => (e.kind === "run" ? { ...e, attrs: { ...e.attrs, size: "6" } } : e));
  await h.seed(KEY, raw);

  await h.go(`/module/gutters/view?m=${encodeURIComponent(mid)}`);
  await tid("view-screen").waitFor({ timeout: 8000 });

  // С4: the draft's word once in the header (the title is «Черновик» — no «Черновик» chip beside it)
  const drafts = await tid("view").getByText("Черновик", { exact: true }).locator("visible=true").count();
  h.expect(drafts === 1, `С4: «Черновик» once on the screen (${drafts})`);

  // С3: «Что на доме» — a gutter in pieces of the wall; the ends and the outlets last
  await tid("view-house").waitFor({ timeout: 8000 });
  h.expect(/1 участок/.test(await tid("view-house-gutter-0").innerText()), "С3: the gutter card says «1 участок», not «шт»");
  const keys = await p.locator('[data-testid^="view-house-"]').locator("visible=true").evaluateAll((es) => es.map((e) => e.getAttribute("data-testid")).filter((id) => /^view-house-[a-z]+(-\d+)?$/.test(id)));
  h.expect(keys.at(-1) === "view-house-ends", `С3: «Концы, сливы и переходники» is the last card (${keys.join(", ")})`);
  // #4925 (founder 20.12): each kind under the name at once — the row does not open
  const ends = (await tid("view-house-ends").innerText()).replace(/\u00a0/g, " ");
  h.expect(/Концы, сливы и переходники/.test(ends) && /End Cap \d+/.test(ends), `С3: «Концы, сливы и переходники · End Cap N» (${ends})`);
  h.expect((await tid("view-house-ends").getByRole("button").count()) === 0 && (await p.getByTestId("view-house-ends-open").count()) === 0, "С3: the ends row does not open (#4925)");

  // С1: one banner, one button; the total's card has none
  await tid("view-noprice").waitFor({ timeout: 8000 });
  const btns = tid("view-noprice").getByRole("button");
  const labels = (await btns.allInnerTexts()).map((s) => s.trim()).filter(Boolean);
  h.expect(labels.length === 1 && labels[0] === "Вписать цены", `С1: one button «Вписать цены» (${labels.join(" | ")})`);
  h.expect((await p.getByTestId("view-total-prices").locator("visible=true").count()) === 0, "С1: no «Назначить цены» in the total's card");
  await h.shot("view-prices");

  // С2 (#5428): the prices of THIS drawing on one screen — never the whole price list, never a sheet by itself
  await btns.first().click();
  await tid("cp-save").waitFor({ timeout: 8000 });
  h.expect(/6″/.test(await tid("cp").innerText()), "С2: the 6″ gutter of this drawing is there");
  await h.shot("check");
  await p.locator('[data-testid="cp"] input').locator("visible=true").first().fill("3.50");
  await tid("cp-save").click();
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.catalog || []).some((x) => x.attributes?.size === "6"), KEY, { timeout: 8000 });
  await h.expectText(/Цены сохранены/, "С2: saved");
  h.expect((await p.getByTestId("qp-sheet").locator("visible=true").count()) === 0, "С2: no price sheet opens by itself");
  h.expect(/\/module\/gutters\/view/.test(p.url()), `С2: back on the measurement's review (${p.url()})`);

  // С4: «Сметы» with no estimate — why, and no button of its own (the step is «Сейчас», rule 34). The 1280 panel has no tabs: its own page
  if (wide) await h.go(`/module/gutters/view?m=${encodeURIComponent(mid)}`);
  await showSection(p, "view-estimates-none");
  await tid("view-estimates-none").waitFor({ timeout: 8000 });
  const box = tid("view-estimates-none");
  h.expect(/Сметы ещё нет/.test(await box.innerText()), "С4: «Сметы ещё нет»");
  h.expect((await box.getByRole("button").count()) === 0, "С4: no button of its own in the empty «Сметы»");
  await h.shot("estimates-none");
};
