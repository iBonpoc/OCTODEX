/**
 * e2e 5146 п.12 (founder 23.12: «Нажимаю good, меня почему-то перематывает… в самый низ экрана и открывается селектор»), every view,
 * by testID: the lines of an option come back drawn anew — nothing asked of them before runs again. A long press opened a
 * line's menu, a problem banner jumped to a line: switching to the other option and back opens no menu and moves no page.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const vis = (sel) => p.locator(sel).locator("visible=true");
  // «No price»: a service of the price list that has a price, at $0 here — forgotten (#5571)
  await h.go("/today");
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  raw.db.catalog.push({ id: "i5147", kind: "service", name: "No price", unit: "ea", priceCents: 1000 });
  await h.seed("octo.db.v5", raw);
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await require("../estimateLine.cjs").ready(h);
  for (let i = 0; i < 8; i++) await line.addCustom(h, `Line ${i}`, 10);
  await line.addCatalog(h, "No price", "No price");
  await vis('[data-testid^="est-price-"] input').first().fill("0");
  await line.fold(h);
  await line.addOption(h);
  await tid("est-variants").waitFor({ timeout: 3000 });
  const ids = await vis('[data-testid^="est-var-total-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid").replace("est-var-total-", "")));
  const pick = async (i) => {
    await tid(`est-var-total-${ids[i]}`).click();
    await p.waitForFunction((name) => (document.querySelector('[data-testid="est-items-head"]')?.textContent || "").includes(`· ${name}`), i ? "Better" : "Good", { timeout: 3000 });
  };
  const menu = vis('[data-testid="menu-items"]');
  const noMenu = async (what) => h.expect(!(await menu.first().waitFor({ timeout: 1500 }).then(() => true, () => false)), what);

  /* the menu of a long press */
  const first = vis('[data-testid^="est-line-"]').first();
  // #5495: the page goes to the options card a few moments after «Добавить вариант» (a frame and two measures; late on a loaded
  // machine). Waited for by what it brings: the card's top under the header — before it the card is above the window
  await p.waitForFunction(() => {
    const e = [...document.querySelectorAll('[data-testid="est-variants"]')].find((x) => x.offsetParent);
    const y = e?.getBoundingClientRect().top;
    return y > 0 && y < innerHeight / 2;
  }, null, { timeout: 6000 });
  await first.scrollIntoViewIfNeeded();
  const b = await first.boundingBox();
  // the long press of a mouse (#5381: nothing is lifted by a row's body; a finger's hold — 53581). One press: a page that moves
  // under it cancels it, and the wait above is what keeps the page still
  await p.mouse.move(b.x + b.width / 3, b.y + b.height / 2);
  await p.mouse.down();
  const open = await menu.first().waitFor({ timeout: 3000 }).then(() => true, () => false);
  await p.mouse.up();
  h.expect(open, "a long press opens the line's menu");
  await pressEscUntilClosed(p, menu.first());
  await pick(0);
  await noMenu("«Good»: no line menu by itself");
  await pick(1);
  await noMenu("back to «Better»: the held line opens no menu again");

  /* the jump of a banner */
  await tid("est-problems").click({ position: { x: 60, y: 22 } });
  await vis('[data-testid^="est-collapse-"]').first().waitFor({ timeout: 3000 });
  // the jump is over when the cursor is in the price (the page glides first): measured earlier, its own glide reads as a move
  await p.waitForFunction(() => !!document.activeElement?.closest('[data-testid^="est-price-"]'), null, { timeout: 4000 });
  // the other option's lines, then these again — from the top of the page, where the switch is
  await tid("est-variants").scrollIntoViewIfNeeded();
  const other = (await tid("est-items-head").innerText()).includes("· Good") ? 1 : 0;
  await pick(other);
  await tid("est-variants").scrollIntoViewIfNeeded();
  const at = async () => Math.round((await tid("est-variants").boundingBox()).y);
  // the block stands still (the page's glide to the line is over): 15 frames at one place
  await p.waitForFunction(() => new Promise((r) => {
    let last = null, same = 0;
    const tick = () => {
      const e = [...document.querySelectorAll('[data-testid="est-variants"]')].find((x) => x.offsetParent);
      const y = e && Math.round(e.getBoundingClientRect().y);
      same = y === last ? same + 1 : 0;
      last = y;
      same >= 15 ? r(true) : requestAnimationFrame(tick);
    };
    tick();
  }), null, { timeout: 6000 });
  const y = await at();
  await pick(1 - other);
  const moved = await p.waitForFunction(([sel, from]) => {
    const e = [...document.querySelectorAll(sel)].find((x) => x.offsetParent);
    return e && Math.abs(e.getBoundingClientRect().y - from) > 40;
  }, ['[data-testid="est-variants"]', y], { timeout: 1500 }).then(() => true, () => false);
  h.expect(!moved, `switching back after a banner jump moves no page (${y} → ${await at()})`);
  await noMenu("switching back after a banner jump: no menu");
};
