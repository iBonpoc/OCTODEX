/**
 * e2e 5357 — «Документ клиенту» as the approved pictures est1 / est2 (#5105): the lines at the block's edge, no second card inside the
 * block, no name cut. The director, every view; the client's page `/p/` keeps its own cards (no block around them there).
 * С1. ДАНО отправленная смета e6. КОГДА открыта. ТОГДА название строки начинается там же, где подпись блока, сумма и «⌄» — у правого
 *     края, строки идут вплотную (между ними только линия), итоги — по тому же краю; ни одно название не обрезано.
 * С2. ДАНО одобренная смета e5. ТОГДА то же; на телефоне «Install vanity, sink and faucet» — в одну строку.
 * С3. ДАНО страница клиента `/p/`. ТОГДА строки — как были, своими карточками с зазором.
 * С4. (#5146 А11) ДАНО необязательная позиция с длинным названием. ТОГДА и на смете, и на `/p/` свёрнутая строка читается целиком,
 *     без многоточия.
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
    // two lines of one group: only the hairline between them
    const gap = got[got.length - 1].y - got[got.length - 2].bottom;
    h.expect(gap >= 0 && gap <= 2, `${what}: the lines stand close, a hairline between (${gap})`);
    const total = await tid("est-client-total").boundingBox();
    h.expect(Math.abs(total.x + total.width - (head.x + head.width)) <= 1, `${what}: the total at the block's edge`);
    return got;
  };

  await atEdge("e6", "С1");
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
};
