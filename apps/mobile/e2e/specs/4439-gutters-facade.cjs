/**
 * e2e 4439 — «Сторона дома» of a gutter (#4419, founder 13.12 on #4327: the drawing's parts are the house's sides). Every view.
 * С1 ДАНО a drawn gutter, its window open; КОГДА the person looks; ТОГДА «Этаж · Сторона дома» stand in one row, the side is
 *    «Не указана», the hint «Левая и правая…» is under them.
 * С2 КОГДА «Передняя» is picked and the window saved; ТОГДА the gutter keeps `facade: "front"` and the line under the title says it.
 * С3 КОГДА the drawing is done; ТОГДА «Просмотр замера» names the part «Передняя · gutter 1» (a single part gets its title once named).
 * Finds things by testID; waits on what it checks.
 */
const { skipLength, openProps, pickAttr, pairFits, winSave, enableGutters, openView, openDrawing } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const wide = h.layout.width > 390;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const facadeStored = () =>
    p.evaluate((k) => {
      const run = ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).find((e) => e.kind === "run" && !e.deletedAt);
      return run ? run.attrs?.facade ?? null : undefined;
    }, KEY);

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
  await p.waitForFunction(
    (k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => e.kind === "run" && !e.deletedAt),
    KEY,
    { timeout: 8000 },
  );
  if (!wide) await openProps(p);
  await tid("attr-panel").first().waitFor({ timeout: 5000 });

  // С1
  await tid("attr-facade-button").first().waitFor({ timeout: 5000 });
  const fits = await pairFits(p, "attr-story", "attr-facade");
  h.expect(fits === "", `С1: «Этаж · Сторона дома» one row, nothing cut (${fits})`);
  h.expect(/Не указана/.test(await tid("attr-facade-button").first().innerText()), "С1: the side is «Не указана»");
  h.expect(/Левая и правая/.test(await tid("attr-facade-hint").first().innerText()), "С1: the hint under the row");
  await h.shot("window");

  // С2
  await pickAttr(p, "attr-facade", "front");
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="attr-facade-button"]')].some((e) => e.getClientRects().length > 0 && /Передняя/.test(e.textContent || "")), null, { timeout: 5000 });
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="attr-line-len"]')].some((e) => e.getClientRects().length > 0 && /· Передняя ·/.test(e.textContent || "")), null, { timeout: 5000 });
  await h.shot("picked");
  await winSave(p);
  await p.waitForFunction(
    (k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => e.kind === "run" && !e.deletedAt && e.attrs?.facade === "front"),
    KEY,
    { timeout: 8000 },
  );
  h.expect((await facadeStored()) === "front", "С2: the gutter keeps facade «front»");

  // С3
  await openView(p);
  await openDrawing(p);
  await p.waitForFunction(() => /Передняя · gutter 1/.test(document.querySelector('[data-testid="view-svg"]')?.textContent ?? ""), null, { timeout: 8000 });
  h.expect(!/Участок 1/.test((await tid("view-svg").first().textContent()) || ""), "С3: no «Участок 1» — the part is named by its side");
  await h.shot("sheet");
};
