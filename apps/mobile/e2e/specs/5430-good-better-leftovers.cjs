/**
 * e2e 5430 — Good / Better, what was left of the owner's side (#5146), every view, by testID:
 * - the send text of a one-option estimate has no «choose an option»; with two options it has;
 * - «Изменить <вариант>» of the send sheet opens THAT variant, also when an unsaved edit deleted one before it — on an estimate the
 *   client has (#5571: a draft saves its edits before the send sheet, so no unsaved one stands behind it);
 * - «Как увидит клиент» of a draft: a variant's sum never counts a line with no price as $0 — «No price», or the priced sum
 *   and «no price: N», in the variant's card and by the signature.
 */
const { sheetGone } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const vis = (sel) => p.locator(sel).locator("visible=true");
  const flat = async (id) => (await tid(id).innerText()).replace(/\s+/g, " ").trim();
  const varIds = () => vis('[data-testid^="est-var-total-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid").replace("est-var-total-", "")));
  const price = async (n, v) => {
    await vis('[data-testid^="est-line-"]').nth(n).click();
    await vis('[data-testid^="est-price-"]').first().locator("input").fill(v);
    await line.fold(h);
  };
  const closeSend = async () => {
    await h.sheet().getByTestId("sheet-close").click();
    await sheetGone(p);
  };
  const onVariant = (name) => p.waitForFunction((n) => [...document.querySelectorAll('[data-testid="est-items-head"]')].some((e) => e.offsetParent && e.textContent.includes(`· ${n}`)), name, { timeout: 5000 }).then(() => true, () => false);

  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await require("../estimateLine.cjs").ready(h);
  await line.addFromList(h, "Gutter 6 in", 100);
  await line.addFromList(h, "Downspout", 10);

  // one option: nothing to choose
  await line.saveSend(h);
  await tid("send-preview").waitFor({ timeout: 8000 });
  const one = await flat("send-preview");
  h.expect(/sign/i.test(one) && !/choose an option|выберите вариант|elija una opción/i.test(one), `one option: nothing to choose in the text (${one})`);
  await closeSend();
  const id = new URL(p.url()).pathname.split("/").pop();

  // Good, Better (dearer), Best (a copy of Better)
  await line.open(h, id);
  await require("../estimateLine.cjs").ready(h);
  await line.addOption(h);
  await tid("est-variants").waitFor({ timeout: 3000 });
  await price(0, "150");
  await line.addOption(h);
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid^="est-var-total-"]')].filter((e) => e.offsetParent).length === 3, null, { timeout: 3000 });
  await line.saveSend(h);
  await tid("send-preview").waitFor({ timeout: 8000 });
  h.expect(/choose an option|выберите вариант|elija una opción/i.test(await flat("send-preview")), "several options: the text says to choose");
  h.expect(/Better/.test(await flat("send-same")) && /Best/.test(await flat("send-same")), "Better and Best are the equal pair");
  await closeSend();

  // an unsaved edit: Better is deleted — Best is now the second, not the third. The client has the estimate (its view reads the saved one)
  {
    await h.go("/today");
    const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
    Object.assign(raw.db.estimates.find((e) => e.id === id), { status: "sent", sentAt: new Date().toISOString() });
    await h.seed("octo.db.v5", raw);
  }
  await line.open(h, id);
  await tid("est-variants").waitFor({ timeout: 8000 });
  const [, better] = await varIds();
  await tid(`est-var-more-${better}`).click();
  await tid("est-var-act-delete").click();
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid^="est-var-total-"]')].filter((e) => e.offsetParent).length === 2, null, { timeout: 3000 });
  // the unsaved edit is kept on the device a moment later
  await p.waitForFunction((gone) => Object.keys(localStorage).some((k) => /draft/i.test(k) && !localStorage.getItem(k).includes(gone)), better, { timeout: 5000 });
  await h.go(`/estimate/${id}`);
  await p.getByTestId(require("../estimateLine.cjs").SEND).locator("visible=true").first().click();
  await tid("send-same-edit").waitFor({ timeout: 8000 });
  await tid("send-same-edit").click();
  await tid("est-variants").waitFor({ timeout: 8000 });
  h.expect((await varIds()).length === 2, "the editor opens with the unsaved edit");
  h.expect(await onVariant("Best"), `«Изменить Best» opens Best (${await flat("est-items-head")})`);

  // Best loses one price: the client's view says so in the variant's card and by the signature
  const [good, best] = await varIds();
  await price(0, "");
  const view = async () => {
    await line.editorMenu(h, "est-menu-client");
    await tid("est-client-view").waitFor({ timeout: 5000 });
    await tid(`est-client-choose-${best}`).click();
    await tid("portal-chosen").waitFor({ timeout: 3000 });
  };
  const closeView = async () => {
    await tid("est-client-view").getByTestId("sheet-close").click();
    await p.getByTestId("est-client-view").waitFor({ state: "detached", timeout: 5000 });
  };
  await view();
  for (const at of [`est-client-option-${best}`, "portal-chosen"]) {
    const s = await flat(at);
    h.expect(/\$10\.00/.test(s) && /no price: 1 — not in the sum/.test(s), `${at}: the priced sum says one line is out (${s})`);
  }
  h.expect(!/no price: /i.test(await flat(`est-client-option-${good}`)), "Good has every price");
  await h.shot("part");
  await closeView();

  await price(1, "");
  await view();
  for (const at of [`est-client-option-${best}`, "portal-chosen"]) {
    const s = await flat(at);
    h.expect(/No price/.test(s) && !/\$0\.00/.test(s), `${at}: «No price», never $0.00 (${s})`);
  }
  await h.shot("none");
};
