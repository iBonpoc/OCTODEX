/**
 * e2e 5146 — the approved look of the estimate editor (founder 23.12; decisions in #5146), every view, by testID:
 * - one line «Нет цены: N» / «Нет себестоимости: N»: on a phone in the bottom bar, over the buttons, so
 *   nothing moves when it goes; «Далее» on the keyboard goes to the next line with no price; «Нет цены» goes with the last one;
 * - the trash stands only on the open line (a folded line keeps «⠿» and the swipe);
 * - the open line: no «Ещё», the optional switch and «Открыть в каталоге» are on the card at once;
 * - variants: a row per option with its sum and «⋯», the chosen one framed, «★ рекомендуем · на $X дороже Good», «＋ Добавить
 *   вариант» last; «?» right after the heading; one option — no block at all.
 */
exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const vis = (sel) => p.locator(sel).locator("visible=true");
  const count = (sel) => vis(sel).count();
  const box = async (loc) => loc.boundingBox();
  const idOfOpen = async () => (await vis('[data-testid^="est-collapse-"]').first().getAttribute("data-testid")).replace("est-collapse-", "");
  const phone = h.layout.width < 820;

  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await require("../estimateLine.cjs").ready(h);
  await line.addFromList(h, "Haul-away (тестовые)", 0);
  await line.addCustom(h, "Hangers (тестовые)", 25);
  await line.addFromList(h, "Second free (тестовые)", 0);

  const row = tid("est-problems");
  await row.waitFor({ timeout: 3000 });
  const said = (await row.innerText()).replace(/\s+/g, " ");
  h.expect(/Нет цены: 2\b/.test(said) && /Нет себестоимости: 3\b/.test(said), `both troubles with their counts (${said})`);
  const rb = await box(row);
  h.expect(rb.height <= 64, `the row ~56: two troubles, two lines (${Math.round(rb.height)})`);
  if (phone) {
    const send = await box(tid("est-bar-send"));
    h.expect(rb.y + rb.height <= send.y, `over «Отправить» (${Math.round(rb.y + rb.height)} ≤ ${Math.round(send.y)})`);
    const win = p.viewportSize().height;
    const bar = await box(tid("ue-save-bar"));
    const ok = rb.y >= bar.y && rb.y + rb.height <= bar.y + bar.height && rb.y > win / 2;
    h.expect(ok && send, `on a phone it stands inside the bottom bar, over the buttons (${Math.round(rb.y)} in ${Math.round(bar.y)}…${Math.round(bar.y + bar.height)})`);
  }
  await h.shot("noprice");

  /* the chip says the same word */
  const firstId = (await vis('[data-testid^="est-noprice-"]').first().getAttribute("data-testid")).replace("est-noprice-", "");
  h.expect(/Нет цены/.test(await tid(`est-noprice-${firstId}`).innerText()), "the chip says «Нет цены»");

  /* the trash: not on a folded line */
  h.expect((await count('[data-testid^="est-row-trash-"]')) === 0, "no trash on the folded lines");

  /* a wrong open row keeps the cursor: «Исправить» does not leave it */
  const all = await vis('[data-testid^="est-title-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid").replace("est-title-", "")));
  await tid(`est-line-${all[1]}`).click();
  await vis(`[data-testid="est-qty-${all[1]}"] input`).first().fill("-1");
  await tid("est-problems-action").getByRole("button").click();
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  h.expect((await idOfOpen()) === all[1], "a wrong row stays open");
  await vis(`[data-testid="est-qty-${all[1]}"] input`).first().fill("1");
  await line.fold(h);

  /* the button opens the first one at its price; «Далее» goes to the second */
  await tid("est-problems-action").getByRole("button").click();
  await vis('[data-testid^="est-collapse-"]').first().waitFor({ timeout: 3000 });
  const a = await idOfOpen();
  await p.waitForFunction((x) => !!document.activeElement?.closest(`[data-testid="est-price-${x}"]`), a, { timeout: 3000 });
  h.expect((await count(`[data-testid="est-trash-${a}"]`)) === 1, "the open line has the trash");

  /* the open line: no «Ещё», the optional switch is there at once */
  h.expect((await count(`[data-testid="est-more-${a}"]`)) === 0, "no «Ещё» in the open line");
  h.expect((await count(`[data-testid="est-optional-toggle-${a}"]`)) === 1, "the optional switch is on the card");
  await h.shot("open");

  await vis(`[data-testid="est-price-${a}"] input`).first().fill("10");
  await p.keyboard.press("Enter");
  // #5146: the cost of the same line first, then the next line with no price
  await p.waitForFunction((x) => !!document.activeElement?.closest(`[data-testid="est-cost-${x}"]`), a, { timeout: 3000 });
  await vis(`[data-testid="est-cost-${a}"] input`).first().fill("4");
  await p.keyboard.press("Enter");
  await p.waitForFunction((x) => {
    const el = document.querySelector('[data-testid^="est-collapse-"]');
    return !!el && !el.getAttribute("data-testid").endsWith(x) && !!document.activeElement?.closest('[data-testid^="est-price-"]');
  }, a, { timeout: 3000 });
  const b = await idOfOpen();
  await vis(`[data-testid="est-price-${b}"] input`).first().fill("12");
  await p.keyboard.press("Tab");
  await p.waitForFunction(() => !/Нет цены/.test(document.querySelector('[data-testid="est-problems"]')?.textContent || ""), null, { timeout: 3000 });
  await line.fold(h);

  /* variants */
  h.expect((await count('[data-testid="est-variants"]')) === 0, "one option: no variants block");
  await line.addOption(h);
  await tid("est-variants").waitFor({ timeout: 3000 });
  h.expect((await count('[data-testid^="est-var-total-"]')) === 2, "a row for each option");
  h.expect((await count('[data-testid^="est-var-more-"]')) === 2, "each row has its «⋯»");
  h.expect((await count('[data-testid="est-var-seg"]')) === 0, "no segments");
  // the page glides to the new variants: the boxes are measured once it stands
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
  const ids = await vis('[data-testid^="est-var-total-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid").replace("est-var-total-", "")));
  const rows = await Promise.all(ids.map((id) => box(tid(`est-var-row-${id}`))));
  h.expect(rows[1].y >= rows[0].y + rows[0].height, "the options stand one under another");
  const add = await box(tid("est-var-copy"));
  h.expect(add.y >= rows[1].y + rows[1].height, "«Добавить вариант» is the last");
  h.expect(add.x - rows[0].x <= 24, `«Добавить вариант» is on the left (${Math.round(add.x - rows[0].x)})`);
  const help = await box(tid("est-var-help"));
  const title = await box(vis('[data-testid="est-var-title"]').first());
  h.expect(help.x - (title.x + title.width) <= 16, `«?» right after the heading (${Math.round(help.x - (title.x + title.width))})`);

  /* the difference of the dearer one: recommend «Better» and raise a price */
  await vis('[data-testid^="est-line-"]').first().click();
  const c = await idOfOpen();
  await vis(`[data-testid="est-price-${c}"] input`).first().fill("100");
  await p.keyboard.press("Tab");
  await line.fold(h);
  await tid(`est-var-more-${ids[1]}`).click();
  await tid("est-var-act-recommend").click();
  await p.waitForFunction((id) => /Рекомендуем/.test(document.querySelector(`[data-testid="est-var-row-${id}"]`)?.textContent || ""), ids[1], { timeout: 3000 });
  const text = (await tid(`est-var-row-${ids[1]}`).innerText()).replace(/\s+/g, " ");
  h.expect(/дороже Good|дешевле Good/.test(text), `the difference from «Good» is said (${text})`);
  h.expect(!/дороже|дешевле/.test(await tid(`est-var-row-${ids[0]}`).innerText()), "«Good» has no difference with itself");
  await h.shot("variants");
};
