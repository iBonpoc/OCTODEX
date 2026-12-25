/**
 * e2e 4134 — an estimate whose lines have no price (an estimate from a measurement with an empty price list; DS §8 «Строки без
 * цены», §12 #3072, §12.13.0 ч.4; design- and crm-reviewer, variant В). Every view.
 * - С1 no line has a price: the sum's card says «Нет цены» (not $0.00, #5105); one banner under the head «Нет цены в смете: 3» with
 *   «Поставить цены» → the editor; «Отправить клиенту» stands greyed in place; each line says «Нет цены»
 *   and its quantity, without «× $0.00»; the document's total «Нет цены»;
 * - С2 some lines without a price: the engine's total and «нет цены: 1 — не в сумме» under it (the sum's card and the document);
 * - С3 the technician: the banner is info «Цены ставит офис», no action;
 * - in a narrow column (≤ 360, the right column on 1280) the banner's action stands under its words (DS Б9).
 * - С4 (#5428): the editor's banner «Проверить цены» → the screen of the prices → the line is priced on the way back;
 * The core reads only the source flags — the estimates are seeded, no module needed. By testID; waits on what it checks.
 */
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const off = (id) => tid(id).first().evaluate((el) => !!(el.closest('[aria-disabled="true"]') || el.querySelector('[aria-disabled="true"]')));

  await h.go("/today");
  await p.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    const base = s.db.estimates.find((e) => e.doc && e.customerId);
    const src = (x) => ({ module: "gutters", key: `k.${Math.random()}`, ...x });
    const line = (lid, name, x) => ({ id: lid, group: "material", name, quantity: "10", unit: "ft", unitPriceCents: 500, ...x });
    const np = (lid, name, x) => line(lid, name, { unitPriceCents: 0, source: src({ noPrice: true }), ...x });
    const mk = (id, number, lines, total) => {
      const doc = JSON.parse(JSON.stringify(base.doc));
      doc.options = [{ ...doc.options[0], lines }];
      s.db.estimates.push({ ...base, id, number, status: "draft", token: undefined, sentAt: undefined, viewedAt: undefined, approval: undefined, countersign: undefined, linkRevokedAt: undefined, depositPaidAt: undefined, depositCents: 0, totalCents: total, doc });
    };
    mk("e-4134-all", "EST-4134", [np("a1", "Gutter 5in K"), np("a2", "Downspout 3x4"), np("a3", "End cap", { quantity: "4", unit: "ea" })], 0);
    mk("e-4134-part", "EST-4135", [line("b1", "Gutter 5in K", { unitPriceCents: 900 }), np("b2", "Downspout 3x4"), line("b3", "End cap", { quantity: "4", unit: "ea", unitPriceCents: 1200 })], 13800);
    // С4 (#5428): a line of a price-list item that has no price yet
    s.db.catalog.push({ ...s.db.catalog.find((x) => x.kind === "service"), id: "cat-5428", name: "Haul 5428", unit: "ft", priceCents: 0, costCents: undefined, placeholder: false });
    mk("e-4134-cat", "EST-4136", [np("c1", "Haul 5428", { catalogItemId: "cat-5428" })], 0);
    localStorage.setItem(k, JSON.stringify(s));
  }, DB_KEY);

  // С1: nothing priced
  await h.go("/estimate/e-4134-all");
  await tid("est-noprice").first().waitFor({ timeout: 8000 });
  const banner = await tid("est-noprice").first().innerText();
  h.expect(/Нет цены в смете: 3/.test(banner), `С1 the banner counts 3 lines (${banner})`);
  h.expect((await tid("est-noprice").count()) === 1, "С1 one banner on the screen");
  // #5105: the sum's card says «Нет цены», not $0 — nor does anything under the name
  const sum = await tid("est-money").first().innerText();
  const under = await tid("estimate-screen-subtitle").first().innerText();
  h.expect(/Нет цены/.test(sum) && !/\$0(?![\d,])/.test(sum + under), `С1 the sum's card: «Нет цены», not $0 (${sum} / ${under})`);
  // the banner stands under the head (the line under the name)
  const sb = await tid("estimate-screen-subtitle").first().boundingBox();
  const bb = await tid("est-noprice").first().boundingBox();
  h.expect(sb && bb && bb.y >= sb.y + sb.height - 1, "С1 the banner is under the head");
  // a narrow column (the right column 360 on 1280): the action under the words, the words the whole width (DS Б9, #4134)
  const act = await tid("est-noprice").first().getByRole("button").boundingBox();
  if (bb && bb.width <= 360) h.expect(act && act.y >= bb.y + 40, `С1 in a narrow column the action is under the words (${bb.width}px)`);
  h.expect(await off("est-send"), "С1 «Отправить клиенту» is greyed");
  for (const id of ["a1", "a2", "a3"]) {
    h.expect((await tid(`est-client-line-${id}-noprice`).count()) === 1, `С1 the line ${id} says «Нет цены»`);
    const txt = await tid(`est-client-line-${id}`).first().innerText();
    h.expect(!/\$0\.00/.test(txt), `С1 no $0.00 in the line ${id} (${txt})`);
  }
  // #4822 п.Б: the document is the one the client signs on site — in the client's language (rule 7)
  h.expect(/Нет цены|No price|Sin precio/.test(await tid("est-client-total").first().innerText()), "С1 the document's total says «Нет цены» (in the client's language)");
  await h.shot("all");
  // the way out: the editor
  await tid("est-noprice").first().getByRole("button").click();
  await p.waitForURL(/\/estimate\/new\?id=e-4134-all/, { timeout: 8000 });

  // С2: one line of three without a price
  await h.go("/estimate/e-4134-part");
  await tid("est-noprice").first().waitFor({ timeout: 8000 });
  h.expect(/Нет цены в смете: 1/.test(await tid("est-noprice").first().innerText()), "С2 the banner counts 1 line");
  const sum2 = await tid("est-money").first().innerText();
  h.expect(/\$138(?![\d,])/.test(sum2) && /нет цены: 1 — не в сумме/.test(sum2), `С2 the sum's card: the sum and «нет цены: 1 — не в сумме» (${sum2})`);
  h.expect((await tid("est-client-total-noprice").count()) === 1, "С2 the document's total says what is not in it");
  h.expect((await tid("est-client-line-b2-noprice").count()) === 1 && (await tid("est-client-line-b1-noprice").count()) === 0, "С2 only the line without a price says so");
  h.expect(await off("est-send"), "С2 «Отправить клиенту» is greyed");
  await h.shot("part");

  // С4 (#5428): the editor's «Нет цены» opens the screen of the prices; the price written there is in the line on the way back
  await h.go("/estimate/new?id=e-4134-cat");
  await tid("est-problems").first().waitFor({ timeout: 8000 });
  await tid("est-problems").first().click({ position: { x: 60, y: 22 } }); // the compact line: a press on it is its action (#4403)
  await p.waitForURL(/\/catalog\/edit\?ids=cat-5428/, { timeout: 8000 });
  await tid("cp-field-cat-5428").first().locator("input").fill("4.00");
  await tid("cp-save").first().click();
  await p.waitForURL(/\/estimate\/new/, { timeout: 8000 });
  await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="est-problems"]')].some((e) => e.getClientRects().length && /Нет цены/.test(e.textContent)), null, { timeout: 8000 });
  await h.expectText(/\$40/, "С4: 10 ft × $4.00 in the estimate");
  await h.shot("editor-priced");

  // С3: the technician — info, no action
  await h.seed("octo.role.v1", "tech");
  await h.go("/estimate/e-4134-all");
  await tid("est-noprice").first().waitFor({ timeout: 8000 });
  const tech = await tid("est-noprice").first().innerText();
  h.expect(/Цены ставит офис/.test(tech), `С3 the technician: «Цены ставит офис» (${tech})`);
  h.expect((await tid("est-noprice").first().getByRole("button").count()) === 0, "С3 no action for the technician");
  await h.seed("octo.role.v1", "director");
};
