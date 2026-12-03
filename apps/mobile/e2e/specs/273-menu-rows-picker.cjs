/**
 * Long lists in a form row (#1164, DS А2 / А3), every view:
 * - #3635 (DS А2, Б0; founder «да» 02.12.2026, #3429): a value of 2–6 is the menu, shown whole (six rows, no scroll);
 *   7–12 — the sheet-list, no menu; it opens at the chosen item (the tenth of twelve is in the sheet's window, on a 390-high screen);
 * - from thirteen items not a menu but a sheet with search: search narrows, «Ничего не нашлось», a pick fills the field.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/settings/design-system/selectors");
  await vis("showcase-selectors").waitFor({ timeout: 5000 });

  // six, nothing chosen (DS А2, Б0, #3635): the whole menu — six rows, none cut in half, no scroll
  await vis("showcase-select-empty").scrollIntoViewIfNeeded();
  await vis("showcase-select-empty").getByRole("button").first().click();
  const menu = p.getByTestId("menu-items").locator("visible=true").last();
  await menu.waitFor({ timeout: 3000 });
  const box = await menu.boundingBox();
  h.expect(box.height >= 6 * 44 - 2 && box.height < 6.5 * 44 - 2, `the menu shows its six rows whole (${box.height}, 6 × 44 = ${6 * 44})`);
  const scrolls = await menu.evaluate((el) => [...el.querySelectorAll("*"), el].some((e) => e.scrollHeight > e.clientHeight + 1 && getComputedStyle(e).overflowY !== "visible"));
  h.expect(!scrolls, "…and it does not scroll");
  await pressEscUntilClosed(p, p.getByRole("menu").locator("visible=true").last());

  // twelve: not a menu — the sheet-list (the check on the right, no search); Esc closes it
  await vis("showcase-select-long").scrollIntoViewIfNeeded();
  await vis("showcase-select-long").getByRole("button").first().click();
  await vis("showcase-select-long-picker").waitFor({ timeout: 3000 });
  h.expect((await p.getByRole("menu").locator("visible=true").count()) === 0, "twelve: a list, not a menu");
  await pressEscUntilClosed(p, p.getByTestId("showcase-select-long-picker").locator("visible=true").first());

  // the tenth of twelve is chosen, on a screen 390 high (a phone on its side): the sheet-list opens at it — the tenth is in the
  // sheet's window, not scrolled out, and it is the one checked
  const vp = p.viewportSize();
  await p.setViewportSize({ width: vp.width, height: 390 });
  await vis("showcase-select-tenth").scrollIntoViewIfNeeded();
  await vis("showcase-select-tenth").getByRole("button").first().click();
  await vis("showcase-select-tenth-picker").waitFor({ timeout: 3000 });
  const opened = await p.waitForFunction(() => {
    const last = (s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length).pop()?.getBoundingClientRect();
    const win = last('[data-testid="sheet-scroll"]');
    const it = last('[data-testid="showcase-select-tenth-picker-a10"]');
    return !!win && !!it && it.top >= win.top - 1 && it.bottom <= win.bottom + 1;
  }, null, { timeout: 3000 }).then(() => true, () => false);
  const where = await p.evaluate(() => {
    const r = (s) => { const e = [...document.querySelectorAll(s)].filter((x) => x.getClientRects().length).pop(); return e ? [Math.round(e.getBoundingClientRect().top), Math.round(e.getBoundingClientRect().bottom)] : null; };
    return { row: r('[data-testid="showcase-select-tenth-picker-a10"]'), win: r('[data-testid="sheet-scroll"]') };
  });
  h.expect(opened, `the chosen row is inside the sheet's window (${JSON.stringify(where)})`);
  h.expect((await p.getByTestId("showcase-select-tenth-picker-a10-check").locator("visible=true").count()) === 1, "…and it is the one with the check");
  await pressEscUntilClosed(p, p.getByTestId("showcase-select-tenth-picker").locator("visible=true").first());
  await p.setViewportSize(vp);

  // twenty: a sheet with search
  await vis("showcase-select-search").scrollIntoViewIfNeeded();
  await vis("showcase-select-search").getByRole("button").first().click();
  await vis("showcase-select-search-picker").waitFor({ timeout: 3000 });
  h.expect((await p.getByRole("menu").locator("visible=true").count()) === 0, "more than twelve: no menu");
  const search = vis("showcase-select-search-picker-search").locator("input");
  await search.fill("n1");
  await p.getByTestId("showcase-select-search-picker-n20").waitFor({ state: "detached", timeout: 3000 });
  h.expect((await p.getByTestId("showcase-select-search-picker-n10").count()) === 1, "search «n1» keeps n10…");
  h.expect((await p.getByTestId("showcase-select-search-picker-n2").count()) === 0, "…and drops n2");
  await search.fill("zzz");
  await vis("showcase-select-search-picker-empty").waitFor({ timeout: 3000 });
  await search.fill("n17");
  await vis("showcase-select-search-picker-n17").getByRole("button").first().click();
  await p.waitForFunction(() => /n17/.test(document.querySelector('[data-testid="showcase-select-search"]')?.textContent ?? ""), null, { timeout: 3000 });
  // after a pick the focus is back on the field (web)
  await p.waitForFunction(() => document.activeElement?.closest('[data-testid="showcase-select-search-button"]') !== null && document.activeElement?.closest('[data-testid="showcase-select-search-button"]') !== undefined, null, { timeout: 3000 });

  // reopened: the chosen row is read out as selected, shows no «›»; Esc clears the search first, then closes; focus returns
  await vis("showcase-select-search").getByRole("button").first().click();
  await vis("showcase-select-search-picker").waitFor({ timeout: 3000 });
  const row = vis("showcase-select-search-picker-n17").getByRole("button").first();
  const rowHtml = await vis("showcase-select-search-picker-n17").evaluate((e) => e.innerHTML.slice(0, 400));
  h.expect((await row.getAttribute("aria-selected")) === "true", `the chosen row is selected for a screen reader (${rowHtml})`);
  h.expect((await p.getByTestId("showcase-select-search-picker-n3").getByRole("button").first().getAttribute("aria-selected")) !== "true", "…and the others are not");
  await vis("showcase-select-search-picker-search").locator("input").fill("n1");
  await p.evaluate(() => {
    window.__esc = [];
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") window.__esc.push(document.querySelector('[data-testid="showcase-select-search-picker-search"] input')?.value ?? "gone"); }, true);
  });
  await pressEscUntilClosed(p, p.getByTestId("showcase-select-search-picker").locator("visible=true").first());
  const esc = await p.evaluate(() => window.__esc);
  h.expect(esc.length >= 2 && esc[0] === "n1" && esc[1] === "", `Esc: the first press clears the search, the second closes (${esc.join("|")})`);
  await p.waitForFunction(() => !!document.activeElement?.closest('[data-testid="showcase-select-search-button"]'), null, { timeout: 3000 });
};
