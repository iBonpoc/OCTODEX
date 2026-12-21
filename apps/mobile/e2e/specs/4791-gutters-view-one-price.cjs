/**
 * e2e 4791 — the measurement's review: one place about prices, «Что на доме», the empty «Сметы» (#4791, #4795, #4800). Every view.
 * С1 (#4791) ДАНО замер с gutter 6″ (его нет в прайсе) КОГДА обзор замера ТОГДА один баннер «Без цены в смете» с ОДНОЙ кнопкой «Поставить цены (N)»,
 *    в карточке суммы кнопки нет (`view-total-prices`).
 * С2 (#4791) КОГДА «Поставить цены (N)» ТОГДА позиции этого замера созданы (тост «Создано …») и сразу открыто окно цены по очереди (`qp-series`)
 *    здесь же — не общий прайс.
 * С3 (#4800, #4925) «Что на доме»: желоб — «1 участок» (не «шт»); последняя карточка — «Концы, сливы и переходники»: End Cap N видно сразу.
 * С4 (#4795) черновик без клиента и адреса: «Черновик» в шапке один раз; вкладка «Сметы» без сметы — «Сметы ещё нет» и почему, без своей кнопки.
 * By testID (rule 19). Finds things by testID; waits on what it checks.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");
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
  h.expect(labels.length === 1 && /^Поставить цены \(\d+\)$/.test(labels[0]), `С1: one button «Поставить цены (N)» (${labels.join(" | ")})`);
  h.expect((await p.getByTestId("view-total-prices").locator("visible=true").count()) === 0, "С1: no «Назначить цены» in the total's card");
  await h.shot("view-prices");

  // С2: the items of THIS drawing are made right here (a toast says how many and where); what is left at a sample price opens its price sheet
  // one by one at once (`qp-sheet`) — never the whole price list
  await btns.first().click();
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.catalog || []).some((x) => x.attributes?.size === "6"), KEY, { timeout: 8000 });
  const made = await tid("toast-text").innerText();
  h.expect(/^Создано \d+/.test(made), "С2: the items are made (the toast)");
  // #4934 п.10: the price sheet that opens next is said beforehand
  h.expect(/^Создано \d+ · ставим цены$/.test(made.trim()), `С2: the toast says the prices open next (${made})`);
  // one line (shift 67): no taller than a line of the toast's own text
  // one line (shift 67): the text's own leaf — its height against its line height (the toast's box has its padding)
  const leaf = await tid("toast-text").evaluate((e) => {
    const all = [e, ...e.querySelectorAll("*")].filter((x) => !x.children.length && x.textContent.trim());
    const t = all[0];
    const cs = getComputedStyle(t);
    return { h: t.getBoundingClientRect().height, line: parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.4 };
  });
  await h.shot("toast-made");
  h.expect(leaf.h < leaf.line * 1.5, `С2: the toast is one line (${leaf.h} px, a line ${leaf.line} px: ${made})`);
  // the labour of the drawing is made too (at a sample rate): the sheet opens at once, one by one (crm-/design-review: the press must open it)
  await tid("qp-sheet").waitFor({ timeout: 15000 }); // #4925: it opens once the toast «Создано … · Вернуть» is gone (rule 5)
  await h.shot("series-made");
  await pressEscUntilClosed(p, p.getByTestId("qp-sheet").locator("visible=true").first());
  h.expect(/\/module\/gutters\/view/.test(p.url()), `С2: still the measurement's review (${p.url()})`);
  // a made gutter item at a $0 sample price (as a part with no supplier's row is made): the same button opens ITS price sheet right here
  const st2 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const g6 = st2.db.catalog.find((x) => x.attributes?.size === "6" && x.attributes?.part === "gutter");
  h.expect(!!g6, "С2: the 6″ gutter's item is made");
  st2.db.catalog = st2.db.catalog.map((x) => (x.id === g6.id ? { ...x, placeholder: true, priceCents: 0, costCents: 0 } : x));
  await h.seed(KEY, st2);
  await h.go(`/module/gutters/view?m=${encodeURIComponent(mid)}`);
  await tid("view-noprice").waitFor({ timeout: 8000 });
  const label2 = (await tid("view-noprice").getByRole("button").first().innerText()).trim();
  h.expect(/^Поставить цены \(\d+\)$/.test(label2), `С2: «Поставить цены (N)» for the sample at $0 (${label2})`);
  await tid("view-noprice").getByRole("button").first().click();
  await tid("qp-sheet").waitFor({ timeout: 8000 });
  h.expect(/6″/.test(await tid("qp-name").innerText()), `С2: the price sheet of THIS drawing's 6″ gutter (${await tid("qp-name").innerText()})`);
  h.expect(/\/module\/gutters\/view/.test(p.url()), `С2: the sheet over the review, not the price list (${p.url()})`);
  await h.shot("series");
  await pressEscUntilClosed(p, p.getByTestId("qp-sheet").locator("visible=true").first());

  // С4: «Сметы» with no estimate — why, and no button of its own (the step is «Сейчас», rule 34). The 1280 panel has no tabs: its own page
  if (wide) await h.go(`/module/gutters/view?m=${encodeURIComponent(mid)}`);
  await showSection(p, "view-estimates-none");
  await tid("view-estimates-none").waitFor({ timeout: 8000 });
  const box = tid("view-estimates-none");
  h.expect(/Сметы ещё нет/.test(await box.innerText()), "С4: «Сметы ещё нет»");
  h.expect((await box.getByRole("button").count()) === 0, "С4: no button of its own in the empty «Сметы»");
  await h.shot("estimates-none");
};
