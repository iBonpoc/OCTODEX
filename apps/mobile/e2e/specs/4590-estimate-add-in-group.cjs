/**
 * e2e 4590 — смета: добавлять там, где работаешь (основатель 17.12.2026, #4588 п.1 «Б»; DS §8.2а). Every view; finds by testID.
 * С1 the four tiles only in the empty estimate; with a line and one group — nothing under the list, «＋ Добавить» in the bar (#5381).
 * С2 «＋ Позиция» of a section's own quiet row adds the line INTO that section (not «Без раздела»): one press, the row opens there.
 * С3 «Каталог» of that row adds the picked thing into the same section — one tap on the thing (no «Добавить»).
 * С4 «＋ Добавить» adds into the group worked in last — not to «Без раздела» at the very bottom — and the menu says where.
 * С5 an empty estimate with a section made: still only its four buttons (no «＋» row under the section — one way, one id).
 * С6 (PR-2; #5571) Enter in a line's price goes to its quantity, Enter in the quantity: a new line opens right after it, in its section; left blank, it goes by itself.
 * С7 (PR-2) «Выбрать несколько» in the catalog sheet, then several things marked; «Добавить · 2» puts both into the section, the first one's row opens.
 */
exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (sel) => p.locator(sel).locator("visible=true").count();
  // the list as its rows' keys, top to bottom («s:<id>» a section, «l:<id>» a line, «u» «Без раздела», «a:<id>» a «＋» row)
  const keys = () => p.evaluate(() => [...document.querySelectorAll('[data-testid^="sort-row-"]')].filter((e) => e.getBoundingClientRect().height > 0).map((e) => e.getAttribute("data-testid").slice(9)));
  const openId = async () => (await p.locator('[data-testid^="est-name-"]').locator("visible=true").first().getAttribute("data-testid")).replace("est-name-", "");
  /** which group a line stands in: the nearest section heading above it, «u» after «Без раздела», "" — no heading */
  const at = (label, pr) => pr.catch((e) => { throw new Error(`${label}: ${e.message.split("\n")[0]}`); });
  const groupOf = async (id) => {
    const k = await keys();
    let g = "";
    for (const x of k) {
      if (x.startsWith("s:")) g = x.slice(2);
      else if (x === "u") g = "u";
      else if (x === `l:${id}`) return g;
    }
    return null;
  };

  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  // С1: the empty estimate — the four buttons in its card
  await tid("est-add-grid").waitFor({ timeout: 8000 });
  h.expect((await count('[data-testid="est-add-row-loose"]')) === 0, "С1 the empty estimate: no row under a list");
  await at("addLoose", line.addCustom(h, "Loose one", 10));
  // #5381: a phone adds by «＋ Добавить» of the bar; from 820 (no bar) the four stand under the lines
  const phone = h.layout.width < 600;
  await require("../estimateLine.cjs").ready(h);
  h.expect((await count('[data-testid="est-add-grid"]')) === 0, "С1 with a line: the tiles of the empty card are gone");
  h.expect((await count('[data-testid^="est-add-row-"]')) === (phone ? 0 : 1) && (await count('[data-testid="est-add"]')) === (phone ? 1 : 0), "С1 one group: one way to add — the bar on a phone, the row under the lines from 820");
  await h.shot("4590-one-line");

  // a section «Крыша» (typed in its heading); the loose line stays «Без раздела»
  await require("../estimateLine.cjs").press(h, "section");
  const nameIn = p.locator('[data-testid^="est-sec-name-"]').locator("visible=true").first().locator("input");
  await nameIn.waitFor({ timeout: 5000 });
  await nameIn.pressSequentially("Крыша", { delay: 25 });
  await nameIn.press("Enter");
  await at("wait1", p.waitForFunction(() => document.querySelectorAll('[data-testid^="est-sec-name-"]').length === 0, null, { timeout: 3000 }));
  const sid = (await p.locator('[data-testid^="est-section-"]').locator("visible=true").first().getAttribute("data-testid")).replace("est-section-", "");

  // С2: the section's own «＋ Позиция» — one press, the new row opens IN the section
  await tid(`est-add-here-${sid}`).getByRole("button").click();
  const a = await openId();
  await p.locator(`[data-testid="est-name-${a}"] textarea`).fill("Ridge cap");
  await p.locator(`[data-testid^="est-price-${a}"] input`).first().fill("25");
  await at("fold", line.fold(h));
  h.expect((await groupOf(a)) === sid, `С2 «＋ Позиция» of «Крыша» adds into «Крыша»: ${(await keys()).join(" ")}`);
  await h.shot("4590-added-in-section");

  // С3: the section's own «Каталог» — the thing goes into the same section
  const before = new Set((await keys()).filter((k) => k.startsWith("l:")));
  await tid(`est-cat-here-${sid}`).getByRole("button").click();
  await h.sheet().locator("input").first().fill("railing bracket");
  await h.sheet().getByText("Railing bracket").first().click();
  await at("wait2", p.waitForFunction((n) => document.querySelectorAll('[data-testid^="sort-row-l:"]').length > n, before.size, { timeout: 5000 }));
  const c = (await keys()).find((k) => k.startsWith("l:") && !before.has(k)).slice(2);
  // the picked thing opens its row once the sheet is gone (the cursor in its quantity) — wait for it, then fold (as e2e 303)
  await p.locator('[data-testid^="est-qty-"]').locator("visible=true").first().locator("input").waitFor({ timeout: 5000 });
  await at("fold", line.fold(h));
  h.expect((await groupOf(c)) === sid, `С3 «Каталог» of «Крыша» puts the thing into «Крыша»: ${(await keys()).join(" ")}`);

  // С4: «＋ Добавить» adds into «Крыша» (worked in last), not «Без раздела» — and its menu says so
  for (let i = 1; i <= 6; i++) await at(`filler${i}`, line.addCustom(h, `Filler ${i}`, 1));
  await p.locator(`[data-testid="sort-row-l:${a}"]`).locator("visible=true").first().scrollIntoViewIfNeeded();
  await p.locator(`[data-testid="sort-row-l:${a}"]`).locator("visible=true").first().click({ position: { x: 40, y: 20 } });
  await at("fold", line.fold(h));
  if (phone) {
    await tid("est-add").click();
    // the group is named in the two items that add into it, not over «Раздел» and «Шаблон»
    const item = async (k) => (await tid(`est-add-menu-${k}`).innerText()).trim();
    await tid("est-add-menu-new").waitFor({ timeout: 3000 });
    const said = [await item("new"), await item("catalog"), await item("section"), await item("template")];
    h.expect(/«Крыша»/.test(said[0]) && /«Крыша»/.test(said[1]) && !/Крыша/.test(said[2] + said[3]), `С4 the menu says where: ${said.join(" | ")}`);
    h.expect((await p.getByText("Добавить в «Крыша»").locator("visible=true").count()) === 0, "С4 no heading over the whole menu");
    await tid("est-add-menu-new").click();
  } else await tid(`est-add-row-${sid}`).getByRole("button").first().click(); // from 820 the group's own row
  const d = await openId();
  h.expect((await groupOf(d)) === sid, `С4 «＋ Добавить» adds into the group worked in last («Крыша»): ${(await keys()).join(" ")}`);
  await h.shot("4590-add-button");
  await at("fold", line.fold(h));

  // С6: Enter in «Ridge cap»'s price — its quantity; Enter there — the next line right after it, in «Крыша»; a blank one goes on its own
  await p.locator(`[data-testid="sort-row-l:${a}"]`).locator("visible=true").first().scrollIntoViewIfNeeded();
  await p.locator(`[data-testid="sort-row-l:${a}"]`).locator("visible=true").first().click({ position: { x: 40, y: 20 } });
  const price = p.locator(`[data-testid^="est-price-${a}"] input`).first();
  await price.waitFor({ timeout: 5000 });
  await price.press("Enter");
  await at("price-to-qty", p.waitForFunction((id) => !!document.activeElement?.closest(`[data-testid="est-qty-${id}"]`), a, { timeout: 5000 }));
  h.expect((await openId()) === a, "С6 Enter in the price: the same line, the cursor in its quantity");
  await p.keyboard.type("2"); // the quantity is selected: typed over
  h.expect((await p.locator(`[data-testid="est-qty-${a}"] input`).first().inputValue()) === "2", "С6 the quantity is typed over at once");
  await p.keyboard.press("Enter");
  await at("wait-next", p.waitForFunction((id) => { const e = document.querySelector('[data-testid^="est-name-"]'); return !!e && e.getAttribute("data-testid") !== `est-name-${id}`; }, a, { timeout: 5000 }));
  const e1 = await openId();
  const k6 = await keys();
  h.expect(k6.indexOf(`l:${e1}`) === k6.indexOf(`l:${a}`) + 1 && (await groupOf(e1)) === sid, `С6 Enter in the quantity: the new line right after «Ridge cap», in «Крыша»: ${k6.join(" ")}`);
  await at("fold", line.fold(h));
  await at("wait-blank-gone", p.waitForFunction((id) => !document.querySelector(`[data-testid="sort-row-l:${id}"]`), e1, { timeout: 5000 }));

  // С7: «Каталог» of «Крыша» — two things marked, «Добавить · 2»: both into «Крыша», the first one's quantity open
  const before7 = new Set((await keys()).filter((k) => k.startsWith("l:")));
  await tid(`est-cat-here-${sid}`).getByRole("button").click();
  // one tap picks one (С3, the common way); «Выбрать несколько» turns marking on (the lead on #4616: one press stays one press)
  await line.pickMany(h);
  await h.sheet().locator("input").first().fill("carpet");
  await h.sheet().getByText("Carpet removal").first().click();
  // a mark is taken back by a second tap (code review): «Railing bracket» marked and unmarked — not added
  await h.sheet().locator("input").first().fill("railing bracket");
  await h.sheet().getByText("Railing bracket", { exact: true }).first().click();
  await h.sheet().getByText("Railing bracket", { exact: true }).first().click();
  await h.sheet().locator("input").first().fill("LED");
  await h.sheet().getByText("LED bulb A19").first().click();
  h.expect(/2/.test(await tid("est-catalog-picker-apply").innerText()), `С7 the footer counts the marked: ${await tid("est-catalog-picker-apply").innerText()}`);
  await line.pickApply(h);
  const qty7 = p.locator('[data-testid^="est-qty-"]').locator("visible=true").first();
  await qty7.locator("input").waitFor({ timeout: 5000 });
  const open7 = (await qty7.getAttribute("data-testid")).replace("est-qty-", "");
  const name7 = await p.locator(`[data-testid="est-name-${open7}"] textarea`).inputValue();
  h.expect(name7 === "Carpet removal", `С7 the first marked thing («Carpet removal») is the one open, its «Кол-во» ready: ${name7}`);
  await at("fold", line.fold(h));
  const added = (await keys()).filter((k) => k.startsWith("l:") && !before7.has(k)).map((k) => k.slice(2));
  h.expect(added.length === 2, `С7 two lines added (the unmarked one not): ${added.join(" ")}`);
  for (const id of added) h.expect((await groupOf(id)) === sid, `С7 «${id}» is in «Крыша»: ${(await keys()).join(" ")}`);
  await h.shot("4590-many-from-catalog");

  // С5 (code review of #4590): «＋ Раздел» in an empty estimate — the section shows, the four buttons stay the one way to add
  // (another client: the first estimate's draft waits on the phone for c2, #760)
  await h.go("/estimate/new?customerId=c1&propertyId=p1");
  await tid("est-add-grid").waitFor({ timeout: 8000 });
  await require("../estimateLine.cjs").press(h, "section");
  const nm = p.locator('[data-testid^="est-sec-name-"]').locator("visible=true").first().locator("input");
  await nm.waitFor({ timeout: 5000 });
  await nm.pressSequentially("Двор", { delay: 25 });
  await nm.press("Enter");
  await at("wait3", p.waitForFunction(() => document.querySelectorAll('[data-testid^="est-sec-name-"]').length === 0, null, { timeout: 3000 }));
  h.expect((await count('[data-testid^="est-add-row-"]')) === 0 && (await count('[data-testid="est-add-new"]')) === 1 && (await count('[data-testid="est-add-catalog"]')) === 1, "С5 empty estimate with a section: one «＋ Позиция», one «Каталог» — the four buttons");
};
