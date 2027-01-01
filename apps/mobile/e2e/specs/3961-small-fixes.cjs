/**
 * e2e 3961-small — пачка 5 разбора #3780 (мелкие по экранам). Every view. Found by testID / role.
 * 1. «Настройки»: in the developer mode its own group at the bottom — a visible switch «Режим разработчика» and «Дизайн-система»
 *    (#3707); the switch off — the group and the row go, «Вернуть» brings them back.
 * 2. «Дубль клиента»: the decision is one pair — «Не дубль» on the left, «Слить» on the right (DS §7.3); «Открыть …» under it.
 * 3. «Компания»: «Продолжить настройку» — the word without a chevron before it.
 * 4. The showcase's list rows: sums in whole dollars (rule 31).
 * 5. «Ещё»: «Просрочено: N» stands in the middle of its row, not on the divider above it (when the demo has an overdue invoice).
 */
const { pressEscUntilClosed } = require("../sheet.cjs");
const TWIN = "c-e2e-3780s";
exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();

  // 1. Settings
  await h.go("/settings");
  await vis("settings-dev-mode").waitFor({ timeout: 8000 });
  const order = await p.evaluate(() => {
    const y = (id) => { const e = [...document.querySelectorAll(`[data-testid="${id}"]`)].find((x) => x.getClientRects().length); return e ? e.getBoundingClientRect().top + window.scrollY : null; };
    return { dev: y("settings-dev-mode"), ds: y("settings-design-system"), about: y("settings-about") };
  });
  h.expect(order.dev > order.about && order.ds > order.dev, `1 the developer group is at the bottom, the switch over «Дизайн-система» (${JSON.stringify(order)})`);
  await vis("settings-dev-mode").click();
  await p.getByTestId("settings-design-system").waitFor({ state: "detached", timeout: 3000 });
  h.expect((await p.getByTestId("settings-dev-mode").locator("visible=true").count()) === 0, "1 off — the group goes");
  // CHECKS §9 №64: «Вернуть» takes a tap only once the toast is armed
  await p.locator('[data-testid="toast-undo"][aria-busy="false"]').locator("visible=true").first().click();
  await vis("settings-design-system").waitFor({ timeout: 3000 });

  // 2. the duplicate's sheet
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  raw.db.customers.push({ id: TWIN, number: "CLT-3780", name: "Sarah M.", phone: "+1 626 555 0142", sourceId: "src-yelp", balanceCents: 0 });
  raw.db.properties.push({ id: "p-e2e-3780s", customerId: TWIN, address: "77 Twin Ln", city: "Pasadena, CA 91101", stories: 1 });
  await h.seed("octo.db.v5", raw);
  await h.go("/client/c1");
  await vis(`client-dup-${TWIN}`).click();
  const sheet = h.sheet();
  const merge = sheet.getByRole("button", { name: "Слить", exact: true });
  const not = sheet.getByRole("button", { name: "Не дубль", exact: true });
  await merge.waitFor({ timeout: 5000 });
  const m = await merge.boundingBox(), n = await not.boundingBox();
  h.expect(m && n && Math.abs(m.y - n.y) < 2 && n.x < m.x, `2 «Не дубль» left, «Слить» right, one row (${JSON.stringify({ m, n })})`);
  const open = await sheet.getByRole("button", { name: /^Открыть/ }).boundingBox();
  h.expect(open && open.y < m.y, "2 «Открыть …» is a row above the pair, never a third button (#5562)");
  await h.shot("dup");
  await pressEscUntilClosed(p, sheet);

  // 3. the company page (the owner)
  await h.go("/company");
  const cont = p.getByRole("button", { name: "Продолжить настройку" }).locator("visible=true").first();
  await cont.waitFor({ timeout: 8000 });
  h.expect((await cont.locator("svg").count()) === 0, "3 «Продолжить настройку» — the word, no chevron before it");

  // 4. the showcase's list rows
  await h.go("/settings/design-system/parts");
  await p.getByText("David Kim").locator("visible=true").first().waitFor({ timeout: 8000 });
  const text = await p.evaluate(() => document.body.innerText);
  h.expect(!/\$1,240\.00|\$3,860\.00/.test(text) && /\$1,240(?!\.)/.test(text), "4 the showcase's rows show whole dollars");

  // 5. «Ещё»: the overdue chip in the middle of its row
  await h.go("/more");
  await vis("more-invoices").waitFor({ timeout: 8000 });
  const mid = await p.evaluate(() => {
    const box = (sel) => { const e = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length); return e && e.getBoundingClientRect(); };
    const row = box('[data-testid="more-invoices"]'), chip = box('[data-testid="more-invoices-overdue"]');
    return row && chip ? Math.abs(row.top + row.height / 2 - (chip.top + chip.height / 2)) : null;
  });
  if (mid !== null) h.expect(mid <= 2, `5 «Просрочено» is centred in its row (off by ${mid})`);
};
