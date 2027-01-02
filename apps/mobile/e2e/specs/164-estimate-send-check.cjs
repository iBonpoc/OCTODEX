/**
 * e2e 164 — C5 «проверка перед отправкой сметы» (docs/specs/33-gutters-estimate.md П23.9). Every view.
 * A draft whose lines a module marked: «нет цены», «тестовая цена», «нет в замере», and a «нет цены» line with quantity 0.
 * - #5571, a draft is its editor: «⋯ → Подписать сейчас» is replaced by the same check (the client signs what they would get by link);
 * - «Отправить» of the draft stands greyed (`est-bar-send`, #4134), the words over it say why; `est-problems` says «Нет цены: 1» (the
 *   quantity-0 line is not counted — 0 is how a part is left out); the send sheet asked by the address (`?send=1`) shows the check
 *   «Нельзя отправить» without «Всё равно»; the check lists every kind and names the line;
 * - the button of `est-problems` opens that line on the same screen; a price on it → saved;
 * - a SENT estimate with a «нет цены» line (its view): «Отправить клиенту» stands greyed (#4134, variant В), the banner «Нет цены в смете: 1»;
 * - again: «Проверьте перед отправкой», still off → «Всё равно отправить» → «Копировать ссылку» → sent;
 * - the client page (/p/) has neither the quantity-0 line nor any of the module's words.
 * The core reads only the source flags — the estimate is seeded, no module needed. By testID; waits on what it checks.
 */
const DB_KEY = "octo.db.v5";
const EID = "e-e2e-164";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const waitFor = async (ok, what, tries = 60) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await p.waitForTimeout(150); v = await ok(); }
    h.expect(!!v, what);
  };
  const est = async () => ((await h.db())?.estimates ?? []).find((e) => e.id === EID);
  // #3388: while the check holds the send, the ways to send are not shown at all (ActionList appears after a fix or «Всё равно»)
  const disabled = async (key) => (await tid(`send-${key}`).count()) === 0;
  const line5571 = require("../estimateLine.cjs");
  const openSend = async () => { await p.getByTestId(line5571.SEND).locator("visible=true").first().click(); await tid("send-check").waitFor({ timeout: 8000 }); };

  await h.go("/today");
  await p.evaluate(({ k, id }) => {
    const s = JSON.parse(localStorage.getItem(k));
    const base = s.db.estimates.find((e) => e.doc && e.customerId);
    const src = (x) => ({ module: "gutters", key: `k.${Math.random()}`, ...x });
    const line = (lid, name, x) => ({ id: lid, group: "material", name, quantity: "10", unit: "ft", unitPriceCents: 500, ...x });
    const doc = JSON.parse(JSON.stringify(base.doc));
    doc.options = [{ ...doc.options[0], lines: [
      line("l-own", "Own line", {}),
      line("l-np", "Downspout 3x4", { unitPriceCents: 0, source: src({ noPrice: true }) }),
      line("l-tp", "Gutter 5in K", { unitPriceCents: 700, source: src({ testPrice: true, priceCents: 700 }) }),
      line("l-g", "End cap", { quantity: "2", unit: "ea", source: src({ gone: true }) }),
      line("l-z", "Leaf guard", { quantity: "0", unitPriceCents: 0, source: src({ noPrice: true }) }),
    ] }];
    s.db.estimates.push({ ...base, id, number: "EST-0164", status: "draft", token: undefined, sentAt: undefined, viewedAt: undefined, approval: undefined, countersign: undefined, linkRevokedAt: undefined, depositPaidAt: undefined, doc });
    // the same lines in an estimate the client already has: its view
    s.db.estimates.push({ ...base, id: `${id}-sent`, number: "EST-0165", status: "sent", sentAt: new Date().toISOString(), token: "e2e164sent0000000000000000000000", viewedAt: undefined, approval: undefined, countersign: undefined, linkRevokedAt: undefined, depositPaidAt: undefined, doc: JSON.parse(JSON.stringify(doc)) });
    localStorage.setItem(k, JSON.stringify(s));
  }, { k: DB_KEY, id: EID });

  // the check: «нет цены» stops the send
  await h.go(`/estimate/${EID}`);
  // on site: the client cannot sign it either (review C5 №2) — «⋯ → Подписать сейчас»
  await line5571.ready(h);
  await line5571.signNow(h);
  await tid("sign-check-blocked").waitFor({ timeout: 8000 });
  h.expect((await tid("sign-check-noPrice").count()) === 1, "on-site signing is stopped by «нет цены»");
  // the check lists every kind (the same check as the send's) and names the line; the quantity-0 line is not listed
  for (const k of ["noPrice", "testPrice", "gone"]) h.expect((await tid(`sign-check-${k}`).count()) === 1, `the ${k} group is listed`);
  h.expect(/Downspout 3x4/.test(await tid("sign-check-noPrice").innerText()), "the «нет цены» line by name");
  h.expect(!/Leaf guard/.test(await tid("sign-check").innerText()), "the quantity-0 line is not listed");
  await h.go(`/estimate/${EID}`);
  await line5571.ready(h);
  // the draft's «Отправить» stands greyed, the words over it and the line say why
  const off = (loc) => loc.evaluate((el) => !!(el.closest('[aria-disabled="true"]') || el.querySelector('[aria-disabled="true"]')));
  h.expect(await off(tid("est-bar-send").first()), "«Отправить» of the draft is greyed while a line has no price");
  const why = "est-send-reason"; // over the buttons of the pinned bar (#5571: every width)
  h.expect(/Смету не отправить, пока у позиций нет цены/.test(await tid(why).first().innerText()), "the words over «Отправить» say why");
  await tid("est-problems").first().waitFor({ timeout: 8000 });
  h.expect(/Нет цены: 1\b/.test(await tid("est-problems").first().innerText()), `the line counts the one line without a price (${await tid("est-problems").first().innerText()})`);
  // the send sheet asked by the address stops it too (no «Всё равно», no way to send)
  await h.go(`/estimate/${EID}?send=1`);
  await tid("send-check-blocked").waitFor({ timeout: 8000 });
  h.expect(/Downspout 3x4/.test(await tid("send-check-noPrice").innerText()), "the send's check names the line");
  h.expect((await tid("send-check-force").count()) === 0 && (await disabled("copy")), "no way to send while a line has no price");
  await require("../sheet.cjs").pressEscUntilClosed(p, h.sheet());
  await h.shot("blocked");

  // the way out on the same screen: the line opens; a price on it → saved
  await tid("est-problems").first().getByRole("button").first().click();
  await tid("est-price-l-np").locator("input").waitFor({ timeout: 5000 });
  h.expect(new URL(p.url()).pathname === `/estimate/${EID}`, "the line opens on the same screen");
  await tid("est-price-l-np").locator("input").fill("12");
  await tid("est-collapse-l-np").getByRole("button").click();
  await waitFor(async () => (await tid("est-price-l-np").count()) === 0, "the row closed");
  await waitFor(async () => (await est())?.doc?.options?.[0]?.lines?.find((l) => l.id === "l-np")?.unitPriceCents === 1200, "the price is saved");

  // what the client already has: the send stands greyed, the banner says why
  await h.go(`/estimate/${EID}-sent`);
  await tid("est-noprice").first().waitFor({ timeout: 8000 });
  h.expect(/: 1\b/.test(await tid("est-noprice").first().innerText()), `the banner counts the one line without a price (${await tid("est-noprice").first().innerText()})`);
  const sendOff = await tid("est-send").first().evaluate((el) => !!(el.closest('[aria-disabled="true"]') || el.querySelector('[aria-disabled="true"]')));
  h.expect(sendOff, "«Отправить клиенту» is greyed while a line has no price");

  // again: only a test price and a line not in the measurement → can force
  await h.go(`/estimate/${EID}`);
  await openSend();
  h.expect((await tid("send-check-review").count()) === 1, "«Проверьте перед отправкой»");
  h.expect((await tid("send-check-noPrice").count()) === 0, "no «нет цены» left");
  h.expect(await disabled("copy"), "still off before «Всё равно отправить»");
  await h.shot("review");
  await tid("send-check-force").getByRole("button").click();
  await waitFor(async () => (await tid("send-check").count()) === 0, "the check is gone after «Всё равно отправить»");
  await waitFor(async () => !(await disabled("copy")), "the send buttons are on");
  await tid("send-copy").click();
  await waitFor(async () => (await est())?.status === "sent", "the estimate is sent");

  // the client page: no quantity-0 line, no module words
  const token = (await est()).token;
  h.expect(!!token, "a client link");
  await h.go(`/p/${token}`);
  await h.expectText(/Gutter 5in K/, "the client page shows the estimate");
  const body = await h.text();
  h.expect(!/Leaf guard/.test(body), "the quantity-0 line is not on the client page");
  h.expect(!/Тестовая цена|Нет в замере|Test price|Not in measurement|Из замера|From measurement/.test(body), "no module marks for the client"); // i18n-old: ok — the old words must be absent
};
