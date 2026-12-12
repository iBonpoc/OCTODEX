/**
 * e2e 4100 — «Gutter end · L/R» are rows of the gutter's window, not of «⋯» (founder 10.12: «в троеточии не всё нужно»). Every view.
 * - one drawn gutter: its window has two rows «Gutter end · L/R» (both ends free);
 * - 390: a row closes the window first and opens the end's window when it is gone (one sheet at a time); with an edit the window asks
 *   its own «Сохранить изменения?» — «Продолжить правку» stays in the window (no end's window), «Не сохранять» puts the edit back and
 *   the end's window opens;
 * - 820/1280: the column stays, the end's window opens over it.
 * Finds things by testID; waits on what it checks.
 */
const { openProps, skipLength, pickAttr, enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const wide = h.layout.width > 390;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const waitFor = async (ok, what, tries = 40) => {
    let v = await ok();
    for (let i = 0; i < tries * 9 && !v; i++) { await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r()))); v = await ok(); }
    h.expect(!!v, what);
  };
  const storyStored = () =>
    p.evaluate((k) => {
      const g = (JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters;
      const run = (g?.elements || []).find((e) => e.kind === "run" && !e.deletedAt);
      return run ? Number(run.attrs?.story ?? 1) : null;
    }, KEY);
  const panelShown = async () => (await tid("attr-panel").count()) > 0;
  const endShown = async () => (await tid("end-sheet").count()) > 0;
  const openWin = async () => {
    if (!wide) await openProps(p);
    else if (!(await panelShown())) {
      const b = await p.getByTestId("draw-surface").boundingBox();
      await p.mouse.click(b.x + b.width * 0.3, b.y + b.height * 0.42);
    }
    await tid("attr-panel").first().waitFor({ timeout: 5000 });
  };
  const endRow = () => tid("attr-end-0").getByRole("button").first();

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await waitFor(async () => /^Без срока/.test((await tid("module-gutters-status").innerText()).trim()), "trial on");
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.42;
  const a = [b.x + b.width * 0.08, y];
  const z = [b.x + b.width * 0.45, y];
  await p.mouse.move(a[0], a[1]);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((z[0] - a[0]) * i) / 12, y);
  await p.mouse.up();
  await skipLength(p);
  await waitFor(async () => (await storyStored()) === 1, "the gutter is in the store, story 1");

  // the window: two end rows, «Gutter end · L» and «· R»
  await openWin();
  await tid("attr-ends").first().waitFor({ timeout: 5000 });
  const rows = [];
  for (const e of [0, 1]) rows.push((await tid(`attr-end-${e}`).first().innerText()).trim());
  h.expect(rows.every((r) => /^Gutter end · [LR]$/.test(r)) && rows[0] !== rows[1], `two end rows, L and R (${rows.join(" / ")})`);
  await h.shot("rows");

  if (wide) {
    // the column stays, the end's window opens over it
    await endRow().click();
    await waitFor(endShown, "the end's window opens");
    h.expect(await panelShown(), "the gutter's column stays");
    return;
  }

  // 390, an edit: the row asks the window's own question first
  await pickAttr(p, "attr-story", "2");
  await waitFor(async () => (await storyStored()) === 2, "the edit shows at once");
  await endRow().click();
  await p.getByText("Сохранить изменения?").locator("visible=true").first().waitFor({ timeout: 3000 });
  await p.getByRole("button", { name: "Продолжить правку" }).locator("visible=true").click();
  await waitFor(async () => (await p.getByText("Сохранить изменения?").locator("visible=true").count()) === 0, "«Продолжить правку» — the question goes");
  // nothing opens later behind the person's back: the window stays, no end's window
  // (a sheet leaves in under 40 frames — nothing may open in them)
  for (let i = 0; i < 40; i++) await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
  h.expect((await panelShown()) && !(await endShown()), "«Продолжить правку»: still in the gutter's window, no end's window");

  // again — «Не сохранять»: the edit goes back, the end's window opens once the gutter's is gone
  await endRow().click();
  await p.getByText("Сохранить изменения?").locator("visible=true").first().waitFor({ timeout: 3000 });
  await p.getByRole("button", { name: "Не сохранять" }).locator("visible=true").click();
  await waitFor(endShown, "the end's window opens");
  await waitFor(async () => !(await panelShown()), "the gutter's window is gone (one sheet at a time)");
  await waitFor(async () => (await storyStored()) === 1, "«Не сохранять» puts the story back");
};
