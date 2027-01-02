/**
 * e2e 5375 — «Как увидит клиент» (#5146 А2, founder 23.12: «Написано „Показ клиенту включен“, но по факту ничего не поменялось»),
 * every view, by testID:
 * - «⋯ → Как увидит клиент» in a new estimate (no link, nothing sent) opens the client's page full screen: the same page as /p/,
 *   in the client's language, with the lines and the total as typed;
 * - no cost, no profit, no hidden line, no «Только для вас»;
 * - signing and the PDF are shown and answer nothing; nothing is saved and no link is made;
 * - «×» closes, the editor is as it was (the open draft, «Только для вас»).
 */
exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const vis = (sel) => p.locator(sel).locator("visible=true");
  const stored = () => p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.estimates.map((e) => ({ id: e.id, status: e.status, token: e.token })) ?? []);

  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await require("../estimateLine.cjs").ready(h);
  await require("../estimateLine.cjs").press(h, "new");
  const a = (await vis('[data-testid^="est-collapse-"]').first().getAttribute("data-testid")).replace("est-collapse-", "");
  await vis(`[data-testid="est-name-${a}"] textarea`).first().fill("Gutter clean (тестовые)");
  await vis(`[data-testid="est-price-${a}"] input`).first().fill("100");
  await vis(`[data-testid="est-cost-${a}"] input`).first().fill("40");
  await line.fold(h);
  await require("../estimateLine.cjs").press(h, "new");
  const b = (await vis('[data-testid^="est-collapse-"]').first().getAttribute("data-testid")).replace("est-collapse-", "");
  await vis(`[data-testid="est-name-${b}"] textarea`).first().fill("Haul-away (тестовые)");
  await vis(`[data-testid="est-price-${b}"] input`).first().fill("0");
  await vis(`[data-testid="est-cost-${b}"] input`).first().fill("30");
  await line.menu(h, b);
  await tid(`est-act-hide-${b}`).click();
  await line.hidden(h, b, true, 3000);
  await line.fold(h);
  const c = await line.addFromList(h, "Trim (тестовые)", 0);
  await line.setTitle(h, "Gutter clean (тестовые)");
  const before = await stored();

  await line.editorMenu(h, "est-menu-client");
  await tid("est-client-view").waitFor({ timeout: 5000 });
  const view = tid("est-client-view");
  await view.getByTestId(`est-client-line-${a}`).waitFor({ timeout: 3000 });
  // the fade of the window is over before the picture
  await require("../settle.cjs").settle(p);
  const text = await view.innerText();
  h.expect(/Как увидит клиент/.test(text), "the header, in the app's language");
  // c2 of the demo reads English: the page is in it
  h.expect(/Total/.test(text) && /Signature/i.test(text) && !/Итого|Подпись/.test(text), "the page in the client's language");
  h.expect((await view.getByTestId(`est-client-line-${c}-noprice`).count()) === 1 && !/\$0\.00/.test(text), `a line whose price was forgotten says «No price», never $0.00 (${(await view.getByTestId(`est-client-line-${c}`).innerText()).replace(/\n/g, " | ")})`);
  // the page as the client's: nothing for the office, no button that does not answer
  h.expect((await view.getByTestId("portal-preview-note").count()) === 0 && (await view.getByTestId("sign-next").count()) === 0 && (await view.getByTestId("portal-pdf").count()) === 0, "no office note, no «turn on the consent», no dead PDF");
  h.expect(/на языке клиента — английский/.test(text), "«на языке клиента»");
  h.expect(/Gutter clean/.test(text) && /\$100\.00/.test(await view.getByTestId("est-client-total").innerText()), "the typed line and the total");
  h.expect((await view.getByTestId(`est-client-line-${b}`).count()) === 0 && !/Haul-away/.test(text), "the hidden line is not there");
  h.expect(!/Себестоимость|Выручка|Прибыль|Маржа|Только для вас|Cost|Profit|Margin|\$40|\$30/i.test(text), "nothing of ours: no cost, no profit");
  h.expect((await view.getByTestId("portal-sign").count()) === 1, "the signature as the client will see it");
  await view.getByTestId(`est-client-line-${a}`).click();
  h.expect(!/\$40|Cost|Себестоимость/.test(await view.innerText()), "the line opened: still no cost");
  await h.shot("view");
  const after = await stored();
  h.expect(before.every((x) => JSON.stringify(after.find((y) => y.id === x.id)) === JSON.stringify(x)) && after.filter((x) => !before.some((y) => y.id === x.id)).every((x) => x.status === "draft" && !x.token), `nothing sent, no link made; the estimate itself is a draft that saved itself (#5571) (${JSON.stringify(after.filter((x) => !before.some((y) => y.id === x.id)))})`);

  await tid("est-client-view").getByTestId("sheet-close").click();
  await p.getByTestId("est-client-view").waitFor({ state: "detached", timeout: 5000 });
  h.expect(/\/estimate\/new/.test(p.url()), "still in the editor");
  await p.waitForFunction((x) => [...document.querySelectorAll(`[data-testid="est-sum-${x}"]`)].some((e) => e.offsetParent && e.innerText.trim().startsWith("−$")), b, { timeout: 3000 });
  h.expect((await vis('[data-testid="est-tot-own"]').count()) >= 1 && (await p.getByTestId("est-client-off").count()) === 0, "the editor as it was, no «mode» left");

  // Esc on the web closes it the same way
  await line.editorMenu(h, "est-menu-client");
  await tid("est-client-view").waitFor({ timeout: 5000 });
  await require("../sheet.cjs").pressEscUntilClosed(p, p.getByTestId("est-client-view"));
  await p.getByTestId("est-client-view").waitFor({ state: "detached", timeout: 5000 });
  h.expect(/\/estimate\/new/.test(p.url()), "Esc: still in the editor");

  // a signed estimate: the page as it was signed
  const signed = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")).db.estimates.find((e) => e.approval && e.doc)?.id);
  if (signed) {
    await line.open(h, signed);
    await line.editorMenu(h, "est-menu-client");
    await tid("est-client-view").getByTestId("est-client-total").waitFor({ timeout: 5000 });
    h.expect((await tid("est-client-view").getByTestId("portal-sign").count()) === 0, "signed: no signature block to fill");
  } else {
    h.expect(false, "the demo has a signed estimate with a document");
  }

  // the browser's «Назад» closes the view only (inside the app: the editor was opened from the card)
  const draft = "e-5375";
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const from = raw.db.estimates.find((e) => e.id === signed);
  raw.db.estimates.push({ ...from, id: draft, number: "EST-5375", status: "draft", token: undefined, approval: undefined, countersign: undefined, sentAt: undefined, depositPaidAt: undefined });
  await h.seed("octo.db.v5", raw);
  // (#5571: a draft's screen is its editor — opened inside the app, over the list, so there is where to go back to; from 1280 a press on a row
  // of the list opens its side panel instead)
  await h.go("/estimates");
  await p.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/estimate/${draft}`);
  await p.waitForURL((u) => u.pathname === `/estimate/${draft}`, { timeout: 8000 });
  await tid("est-menu").waitFor({ timeout: 8000 });
  await line.editorMenu(h, "est-menu-client");
  await tid("est-client-view").waitFor({ timeout: 5000 });
  await p.goBack();
  await p.getByTestId("est-client-view").waitFor({ state: "detached", timeout: 5000 });
  h.expect(new URL(p.url()).pathname === `/estimate/${draft}` && (await tid("est-menu").count()) === 1, `«Назад» closed the view only (${p.url()})`);
  // and the next «Назад» leaves the editor as before
  await p.goBack();
  await p.waitForFunction((id) => location.pathname !== `/estimate/${id}`, draft, { timeout: 5000 });
};
