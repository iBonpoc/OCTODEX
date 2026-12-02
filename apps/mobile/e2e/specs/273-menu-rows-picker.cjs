/**
 * Long lists in a form row (#1164, DS А2 / А3), every view:
 * - #3571 (DS А2, #3429): a value of 2–6 is the menu, shown whole (six rows, no scroll); seven and more — a list sheet;
 * - more than twelve items are not a menu but a sheet with search: search narrows, «Ничего не нашлось», a pick fills the field.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/settings/design-system/selectors");
  await vis("showcase-selectors").waitFor({ timeout: 5000 });

  // six, nothing chosen: the whole menu — six rows, none cut in half, no scroll
  await vis("showcase-select-empty").scrollIntoViewIfNeeded();
  await vis("showcase-select-empty").getByRole("button").first().click();
  const menu = p.getByTestId("menu-items").locator("visible=true").last();
  await menu.waitFor({ timeout: 3000 });
  const box = await menu.boundingBox();
  h.expect(box.height >= 6 * 44 - 2 && box.height < 6.5 * 44 - 2, `the menu shows its six rows whole (${box.height}, 6 × 44 = ${6 * 44})`);
  const scrolls = await menu.evaluate((el) => [...el.querySelectorAll("*"), el].some((e) => e.scrollHeight > e.clientHeight + 1 && getComputedStyle(e).overflowY !== "visible"));
  h.expect(!scrolls, "…and it does not scroll");
  await pressEscUntilClosed(p, p.getByRole("menu").locator("visible=true").last());

  // seven: a list sheet, no menu; Esc closes it
  await vis("showcase-select-seven").scrollIntoViewIfNeeded();
  await vis("showcase-select-seven").getByRole("button").first().click();
  await vis("showcase-select-seven-picker").waitFor({ timeout: 3000 });
  h.expect((await p.getByRole("menu").locator("visible=true").count()) === 0, "seven: a list, not a menu");
  await pressEscUntilClosed(p, p.getByTestId("showcase-select-seven-picker").locator("visible=true").first());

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
