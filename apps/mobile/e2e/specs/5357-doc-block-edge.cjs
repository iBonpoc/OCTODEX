/**
 * e2e 5357 — «Документ клиенту» as the approved pictures est1 / est2 (#5105): the lines at the block's edge, no second card inside the
 * block, no name cut. The director, every view; the client's page `/p/` keeps its own cards (no block around them there).
 * С1. ДАНО отправленная смета e6. КОГДА открыта. ТОГДА название строки начинается там же, где подпись блока, сумма и «⌄» — у правого
 *     края, строки идут вплотную (между ними только линия), итоги — по тому же краю; ни одно название не обрезано.
 * С2. ДАНО одобренная смета e5. ТОГДА то же; на телефоне «Install vanity, sink and faucet» — в одну строку.
 * С3. ДАНО страница клиента `/p/`. ТОГДА строки — как были, своими карточками с зазором.
 * С4. (#5146 А11) ДАНО необязательная позиция с длинным названием. ТОГДА и на смете, и на `/p/` свёрнутая строка читается целиком,
 *     без многоточия.
 * С5. ДАНО два варианта. ТОГДА в блоке это строки по краю (не карточки), выбор второго отмечен и меняет итог; на `/p/` — карточки.
 * С6. ДАНО панель списка на 1280. ТОГДА строки разложены по ширине блока: названия не режутся и не рвутся столбиком.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const sheet = () => p.getByTestId("est-sheet").locator("visible=true").first();
  const lines = () => sheet().locator('[data-testid^="est-client-line-"]:not([data-testid$="-open"])').locator("visible=true");
  // the drawn boxes of every line of the sheet: its own, the words' of the name and whether any text of it is cut («…»)
  const measure = () => lines().evaluateAll((els) => els.map((el) => {
    const r = el.getBoundingClientRect();
    const texts = [...el.querySelectorAll("*")].filter((n) => n.childElementCount === 0 && n.textContent.trim() && n.getBoundingClientRect().width > 0);
    const cut = texts.filter((n) => n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1).map((n) => n.textContent);
    const name = texts[0];
    const lh = parseFloat(getComputedStyle(name).lineHeight);
    return { id: el.getAttribute("data-testid"), x: r.x, right: r.right, y: r.y, bottom: r.bottom, nameX: name.getBoundingClientRect().x, name: name.textContent, rows: Math.round(name.getBoundingClientRect().height / lh), cut };
  }));
  const atEdge = async (id, what) => {
    await h.go(`/estimate/${id}`);
    await tid("est-sheet").waitFor({ timeout: 8000 });
    await lines().first().waitFor({ timeout: 5000 });
    const head = await tid("est-sheet-head").boundingBox();
    const got = await measure();
    h.expect(got.length >= 7, `${what}: the lines are there (${got.length})`);
    for (const l of got) {
      h.expect(Math.abs(l.nameX - head.x) <= 1, `${what}: «${l.name}» starts at the block's edge (${l.nameX} vs ${head.x})`);
      h.expect(Math.abs(l.right - (head.x + head.width)) <= 1, `${what}: «${l.name}» ends at the block's edge (${l.right} vs ${head.x + head.width})`);
      h.expect(!l.cut.length, `${what}: nothing is cut (${l.cut.join(" | ")})`);
    }
    // every two lines of one group: only the hairline between them (a group's title stands between two groups only)
    const gaps = got.slice(1).map((l, i) => l.y - got[i].bottom);
    const tight = gaps.filter((g) => g >= 0 && g <= 2).length;
    const groups = await sheet().locator('[data-testid^="est-client-line-"]').evaluateAll((els) => new Set(els.filter((e) => e.offsetParent).map((e) => e.parentElement.parentElement)).size);
    h.expect(groups >= 2 && tight === got.length - groups, `${what}: the lines of a group stand close (${tight} of ${got.length} lines, ${groups} groups; ${gaps.join(" ")})`);
    const total = await tid("est-client-total").boundingBox();
    h.expect(Math.abs(total.x + total.width - (head.x + head.width)) <= 1, `${what}: the total at the block's edge`);
    return got;
  };

  const sent = await atEdge("e6", "С1");
  // the add-on with its switch: the name in one row on a phone, no «⌄» — a press on the row still opens it
  const addon = sent.find((l) => l.name === "Deep clean after work");
  h.expect(!!addon, "С1: the add-on is there");
  if (h.layout.width === 390) h.expect(addon.rows === 1, `С1: the add-on's name in one row (${addon.rows})`);
  // #5381: the line opens in place while the client holds the phone (else it leads to the editor, e2e 5460)
  await p.getByRole("switch", { name: /E-SIGN/ }).last().click();
  const press = sheet().getByTestId(addon.id).getByRole("button").first();
  await press.click();
  await tid(`${addon.id}-open`).waitFor({ timeout: 3000 });
  h.expect((await press.getAttribute("aria-expanded")) === "true", "С1: the add-on's row opens");
  await press.click();
  await h.shot("sent");
  const approved = await atEdge("e5", "С2");
  if (h.layout.width === 390) {
    const vanity = approved.find((l) => l.name === "Install vanity, sink and faucet");
    h.expect(!!vanity && vanity.rows === 1, `С2: the name in one row (${vanity && vanity.rows})`);
  }
  await h.shot("approved");

  const token = (await h.db()).estimates.find((e) => e.id === "e6").token;
  await h.go(`/p/${token}`);
  await tid("est-client-total").waitFor({ timeout: 8000 });
  const own = p.locator('[data-testid^="est-client-line-"]').locator("visible=true");
  const a = await own.nth(2).boundingBox();
  const b = await own.nth(3).boundingBox();
  h.expect(b.y - (a.y + a.height) >= 4, `С3: the client's page keeps its cards with a gap (${b.y - (a.y + a.height)})`);
  await h.shot("portal");

  // С4: the add-on's words in full, however long — as it stands (short) and with a long name
  const whole = async (what) => {
    const row = p.locator('[data-testid^="est-client-line-"]').filter({ hasText: "Optional extras" }).locator("visible=true").first();
    await row.waitFor({ timeout: 5000 });
    const cut = await row.evaluate((el) => [...el.querySelectorAll("*")].filter((n) => n.childElementCount === 0 && n.textContent.trim() && (n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1)).map((n) => n.textContent));
    h.expect(!cut.length, `С4 ${what}: the add-on is read whole (${cut.join(" | ")})`);
  };
  await whole("/p/");
  const key = "octo.db.v5";
  const s = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  const line = s.db.estimates.find((e) => e.id === "e6").doc.options[0].lines.find((l) => l.optional);
  line.name = "Deep clean after work including windows, cabinets, stair treads and the inside of every appliance";
  await h.seed(key, s);
  await h.go(`/p/${token}`);
  await whole("/p/, a long name");
  await h.shot("portal-long");
  await h.go("/estimate/e6");
  await whole("the estimate, a long name");

  // С5: two variants — rows in the block, cards on the client's page
  const s2 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  const doc = s2.db.estimates.find((e) => e.id === "e6").doc;
  const first = doc.options[0];
  doc.options = [{ ...first, name: "Good" }, { ...first, id: "second", name: "Better", recommended: true, lines: first.lines.slice(0, 2).map((l) => ({ ...l, id: `${l.id}-2` })) }];
  await h.seed(key, s2);
  await h.go("/estimate/e6");
  const row = sheet().getByTestId("est-client-option-second");
  await row.waitFor({ timeout: 5000 });
  const head = await tid("est-sheet-head").boundingBox();
  const box = await row.boundingBox();
  h.expect(Math.abs(box.x - head.x) <= 1 && Math.abs(box.width - head.width) <= 1, `С5: a variant is a row of the block, not a card (${box.x}, ${box.width} vs ${head.x}, ${head.width})`);
  const total = () => tid("est-client-total").innerText();
  const before = await total();
  h.expect((await row.getAttribute("aria-current")) !== "true", "С5: the second is not chosen yet");
  await row.click();
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="est-client-option-second"]')].some((e) => e.offsetParent && e.getAttribute("aria-current") === "true"), null, { timeout: 5000 });
  h.expect((await total()) !== before, "С5: the total is the chosen variant's");
  h.expect((await row.getByTestId("row-check").count()) === 1 && (await sheet().getByTestId("row-check").count()) === 1, "С5: the check stands on the chosen variant only");
  await h.shot("options");
  await h.go(`/p/${token}`);
  await tid("est-client-total").waitFor({ timeout: 8000 });
  // #5146 Б1: a card of the client's page has its own «Choose …» / «Selected» button — a row of the block has none
  await tid("est-client-choose-second").waitFor({ timeout: 5000 });
  await h.shot("options-portal");

  // С6: the list panel on 1280 — the block is narrow, the rows stand as on a phone
  if (h.layout.width < 1280) return;
  await h.go("/estimates?open=e6");
  await tid("est-sheet").waitFor({ timeout: 8000 });
  await lines().first().waitFor({ timeout: 5000 });
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="est-sheet"] [data-testid^="est-client-line-"]')].every((e) => !e.offsetParent || e.getBoundingClientRect().height < 200), null, { timeout: 5000 });
  for (const l of await measure()) {
    h.expect(!l.cut.length, `С6: nothing is cut in the panel (${l.cut.join(" | ")})`);
    if (!/including/.test(l.name)) h.expect(l.rows <= 2, `С6: «${l.name}» is not torn into a column (${l.rows} rows)`);
  }
  await h.shot("panel");
};
