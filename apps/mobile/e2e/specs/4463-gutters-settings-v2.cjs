/**
 * e2e 4463 — «Настройки Gutters» v2 (#4463, founder 16.12 «да»; DS §12.3: the root — rows-summaries «›», a section — a form). Every view.
 * Scenarios of spec 33 П22.11:
 * - С1 the root: six rows by testID (Gutter, Downspout, Крепления · Замер, Смета и закупка · Дополнительно), each with what is chosen;
 *   no «Прайс» row, no colours / palette, no roof overhang, no rain, no «Защита и демонтаж»;
 * - С2 «Gutter ›» → its page; the size 5″ → 6″: saved (the store, the «Сохранено» toast); «‹» → the root's Gutter row says 6″;
 * - С3 «Крепления ›»: Rafter hanger → its sheet → «Сделать обычным»: saved for the K family, its row says «обычное», Hidden hanger's no more.
 * Finds things by testID and the store; waits on what it checks.
 */
const { enableGutters, setPick } = require("../gutters.cjs");
const { pressEscUntilClosed, sheetGone } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const settings = async () => (await h.db())?.company?.modules?.gutters?.settings ?? {};
  const frame = () => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
  const waitFor = async (ok, what) => {
    let v = await ok();
    for (let i = 0; i < 300 && !v; i++) { await frame(); v = await ok(); }
    h.expect(!!v, what);
  };
  const PARTS = ["gutter", "downspout", "hangers", "measure", "estimate", "more"];

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await h.go("/module/gutters/settings");
  await tid("gset-screen").waitFor({ timeout: 8000 });

  // the root: six rows, each says what is chosen now
  for (const part of PARTS) h.expect((await tid(`gset-row-${part}`).count()) === 1, `the row ${part}`);
  h.expect((await p.locator('[data-testid^="gset-row-"]').locator("visible=true").count()) === 6, "six rows, no more");
  h.expect(/K-Style 5″ · Aluminum/.test(await tid("gset-row-gutter").innerText()), `the Gutter row says the new gutter (${(await tid("gset-row-gutter").innerText()).replace(/\s+/g, " ")})`);
  const root = (await tid("gset-screen").innerText()).replace(/\s+/g, " ");
  h.expect(!/Палитр|Цвета|Свес|Вынос крыши|дожд|Защита|демонтаж|Прайс/i.test(root), // i18n-old: ok (the removed sections must not be there)
    `no colours, overhang, rain, guards or price list on the root (${root.slice(0, 200)})`);
  await h.shot("root");

  // «Gutter ›»: the size 5″ → 6″, saved; back — the root says it
  await tid("gset-row-gutter").click();
  await p.waitForURL(/\/module\/gutters\/settings-gutter$/, { timeout: 8000 });
  await tid("gset-page-gutter").waitFor({ timeout: 8000 });
  await setPick(p, "gset-run-size", "6");
  await waitFor(async () => (await settings()).run?.size === "6", "the size 6″ is saved");
  await tid("toast").filter({ hasText: "Сохранено" }).first().waitFor({ timeout: 5000 });
  await h.shot("gutter");
  await p.getByRole("button", { name: /^Назад/ }).locator("visible=true").first().click();
  await tid("gset-screen").waitFor({ timeout: 8000 });
  await waitFor(async () => /K-Style 6″/.test(await tid("gset-row-gutter").innerText()), "the root's Gutter row says 6″");

  // «Крепления ›»: Rafter hanger is made the usual one
  await tid("gset-row-hangers").click();
  await tid("gset-page-hangers").waitFor({ timeout: 8000 });
  h.expect(/обычное/.test(await tid("gset-hanger-hidden").innerText()) && !/обычное/.test(await tid("gset-hanger-rafter").innerText()), "Hidden hanger is the usual one by default");
  await tid("gset-hanger-rafter").click();
  await tid("gset-hanger-sheet").waitFor({ timeout: 5000 });
  await tid("gset-hanger-default").click();
  await waitFor(async () => {
    // #4463 PR-Б С6: the family's usual hanger — one key for K-Style, Fascia and Box
    return (await settings()).hangerUsual?.k === "rafter";
  }, "Rafter hanger saved as the usual one of the K family");
  // #4463 PR-Б С2: the step is this hanger's own — Spike's step stays 24″
  await tid("gset-rule-hangerStepIn").getByRole("button", { name: /\+2$/ }).click();
  await waitFor(async () => (await settings()).rules?.hangerStepIn?.rafter === 26, "Rafter hanger's own step 26″ saved");
  h.expect((await settings()).rules?.hangerStepIn?.spike === 24, "the other hangers keep their step (Spike 24″)");
  await tid("gset-hanger-is-default").waitFor({ timeout: 5000 });
  await h.shot("hanger-sheet");
  await pressEscUntilClosed(p); // a centred window on 820/1280: its scrim is a «Закрыть» too
  await sheetGone(p);
  await waitFor(async () => /обычное/.test(await tid("gset-hanger-rafter").innerText()) && !/обычное/.test(await tid("gset-hanger-hidden").innerText()), "the rows: Rafter hanger «обычное», Hidden hanger not");
  h.expect((await p.getByTestId("gset-mount-fascia").count()) === 0, "no «край × крепление» table");
  await h.shot("hangers");
};
