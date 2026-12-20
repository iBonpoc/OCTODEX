/**
 * e2e 4154 — the gutter's window: its kind is its title, the kind is changed on a page (#4154, #4155, founder 10.12: «я должен разворачивать
 * свойства, если я хочу заменить тип гаттерса… одного»; «сверху… должно быть написано, какой это стиль гаттера… и размер»). Every view.
 * - С1: a drawn line's window is titled «K-Style 5″»; no profile tiles and no size in sight; Этаж and Цвет on top; «Сменить вид ›»;
 * - С2: «Сменить вид ›» → the page «Вид gutter» («Только эта линия»): profile tiles and the size; Fascia picked → «‹ Назад» → the window,
 *   titled «Fascia 5″»; «Сохранить» → the line is Fascia in the store;
 * - С3: the window «Для новых gutter» (two taps on the tool) keeps the profile tiles in sight.
 * Finds things by testID / stored elements; waits on what it checks.
 */
const { skipLength, openProps, pickAttr, winSave, enableGutters, kindFor, pastDoubleTap } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const wide = h.layout.width > 390;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const title = async () => (await tid(wide ? "attr-title" : "sheet-title").first().innerText()).trim();
  const waitTitle = (re, what) => p.waitForFunction(([id, src]) => [...document.querySelectorAll(`[data-testid="${id}"]`)].some((e) => e.getClientRects().length > 0 && new RegExp(src).test((e.textContent || "").trim())), [wide ? "attr-title" : "sheet-title", re.source], { timeout: 5000 })
    .catch(async () => h.expect(false, `${what} («${await title().catch(() => "?")}»)`));

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.35;
  await p.mouse.move(b.x + b.width * 0.12, y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.12 + (0.45 * i) / 12), y);
  await p.mouse.up();
  await skipLength(p);
  if (!wide) await openProps(p);
  await tid("attr-panel").first().waitFor({ timeout: 5000 });

  // С1
  await waitTitle(/^K-Style 5″$/, "С1: the window is titled by its kind «K-Style 5″»");
  for (const id of ["attr-story", "attr-color", "attr-kind-open"]) h.expect((await tid(id).count()) === 1, `С1: ${id} in sight`);
  for (const id of ["attr-profile", "attr-size"]) h.expect((await tid(id).count()) === 0, `С1: ${id} not in sight`);
  await h.shot("window");

  // С2
  await kindFor(p, "attr-profile");
  if (!wide) await waitTitle(/^Вид gutter$/, "С2: the page is titled «Вид gutter»");
  h.expect((await tid("attr-profile-k").count()) === 1 && (await tid("attr-size-button").count()) === 1, "С2: the page has the profile tiles and the size");
  h.expect(/Только эта линия/.test(await tid("attr-kind-page").first().innerText()), "С2: «Только эта линия»");
  await h.shot("page");
  await pickAttr(p, "attr-profile", "fascia");
  await kindFor(p, "attr-story"); // «‹ Назад»
  await waitTitle(/^Fascia \S+″$/, "С2: back in the window, titled «Fascia …″»");
  await winSave(p);
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => !e.deletedAt && e.kind === "run" && e.attrs?.profile === "fascia"), KEY, { timeout: 8000 });

  // С2: closed on the page, opened again — the window, not the page (code-review №1)
  if (!wide) {
    await openProps(p);
    await kindFor(p, "attr-profile");
    await winSave(p);
    await openProps(p);
    await tid("attr-kind-open").first().waitFor({ timeout: 5000 });
    h.expect((await tid("attr-kind-page").count()) === 0, "С2: the window opened again is the window, not the page «Вид gutter»");
    await winSave(p);
  }

  // С3: «Для новых gutter» keeps the tiles
  const tool = tid("draw-tool-line").getByRole("button");
  if ((await tool.getAttribute("aria-pressed")) !== "true") { await tool.click(); await pastDoubleTap(p); } // not chosen yet: the first press picks it
  await tool.click(); // #4793: a press on the chosen tool opens «Для новых gutter»
  await tid("draw-new-defaults").waitFor({ timeout: 5000 });
  h.expect((await tid("attr-profile-k").count()) === 1 && (await tid("attr-kind-open").count()) === 0, "С3: «Для новых gutter» keeps the profile tiles in sight");
};
