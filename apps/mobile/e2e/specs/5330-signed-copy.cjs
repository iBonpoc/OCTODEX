/**
 * e2e 5330 — the client's copy of what they signed (#5330), every view, by testID:
 * - an estimate signed on site: by the signature «Отправить клиенту копию»; the sheet — the message in the client's language with
 *   the link, SMS / e-mail / copy; «⋯» has no second «Копировать ссылку» (rule 34);
 * - no phone and no e-mail: said by the signature, with «Добавить контакт» to the client; no «send», the link can be copied;
 * - a change order signed on site from the job: its card opens with the same button; one agreed by word has none;
 * - the technician has no button on either.
 */
const { waited, sheetGone } = require("../sheet.cjs");
const { objMoreHas } = require("../objectScreen.cjs");
const { settle } = require("../settle.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const seen = (id) => p.getByTestId(id).locator("visible=true").count();
  const KEY = "octo.db.v5";
  const openSheet = async () => {
    await tid("signed-copy-send").scrollIntoViewIfNeeded();
    await tid("signed-copy-send").click();
    await tid("signed-copy-preview").waitFor({ timeout: 6000 });
  };

  // the estimate: the client signs on this phone
  await h.go("/estimate/e6");
  await tid("onsite-sign").waitFor({ timeout: 8000 });
  h.expect((await seen("signed-copy-send")) === 0, "not signed: no copy to send");
  await h.sign("Linda Alvarez");
  h.expect(await waited(tid("signed-copy-send").waitFor({ timeout: 6000 })), "signed: «Отправить клиенту копию» by the signature");
  await tid("signed-copy-send").scrollIntoViewIfNeeded();
  await h.shot("estimate");
  h.expect(!(await objMoreHas(p, "estimate-screen", "est-act-copy-link")), "«⋯» has no second «Копировать ссылку»");
  await openSheet();
  const token = (await h.db()).estimates.find((e) => e.id === "e6").token;
  const text = await tid("signed-copy-preview").innerText();
  h.expect(text.includes("your signed estimate EST-0006") && text.includes(`/p/${token}`), `the message in the client's language with the link (${text})`);
  h.expect((await seen("copy-way-sms")) === 1 && (await seen("copy-way-email")) === 1 && (await seen("copy-way-copy")) === 1, "SMS, e-mail, copy");
  await settle(p); // the picture after the slide-in
  await h.shot("estimate-sheet");
  await tid("copy-way-copy").click();
  h.expect(await waited(tid("toast-text").waitFor({ timeout: 4000 })), "copy: a toast");
  await sheetGone(p);

  // no phone and no e-mail
  {
    const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    raw.db.customers = raw.db.customers.map((c) => (c.id === "c3" ? { ...c, phone: "", email: "", people: [] } : c));
    await h.seed(KEY, raw);
  }
  await h.go("/estimate/e6");
  h.expect(await waited(tid("signed-copy-nocontact").waitFor({ timeout: 8000 })), "no contacts: said by the signature");
  await tid("signed-copy-nocontact").scrollIntoViewIfNeeded();
  await h.shot("no-contact");
  h.expect((await seen("signed-copy-send")) === 0, "no contacts: no «send» that leads nowhere");
  await tid("signed-copy-link").click();
  await tid("signed-copy-preview").waitFor({ timeout: 6000 });
  h.expect((await seen("copy-way-sms")) === 0 && (await seen("copy-way-email")) === 0 && (await seen("copy-way-copy")) === 1, "only «Копировать ссылку»");
  await tid("sheet-close").click();
  await sheetGone(p);
  await tid("signed-copy-add-contact").click();
  h.expect(await waited(p.waitForURL(/\/client\/c3/, { timeout: 6000 })), "«Добавить контакт» → the client");

  // a change order agreed by word (seed co-demo-1): no signed copy
  await h.go("/change-order/co-demo-1");
  await tid("co-lines").waitFor({ timeout: 6000 });
  h.expect((await seen("signed-copy-send")) === 0, "agreed by word: no copy");

  // a change order signed on site from the job
  await h.go("/job/j1");
  await tid("job-screen-create").waitFor({ timeout: 8000 });
  await tid("job-screen-create").getByRole("button").first().click();
  await tid("job-create-changeOrder").click();
  await tid("chg-from-catalog").click();
  await tid("chg-catalog").waitFor({ timeout: 4000 });
  await p.locator('[data-testid^="chg-cat-"]').locator("visible=true").first().click();
  await tid("chg-way-on_site").click();
  await tid("chg-consent").click();
  await tid("signature-pad").waitFor({ timeout: 4000 });
  const pad = p.getByLabel(/расписывается|signs here|подпись за компанию|signature for the company/i).last();
  await pad.scrollIntoViewIfNeeded();
  const bb = await pad.boundingBox();
  await p.mouse.move(bb.x + 30, bb.y + 60);
  await p.mouse.down();
  for (let i = 0; i < 20; i++) await p.mouse.move(bb.x + 30 + i * 10, bb.y + 60 - Math.sin(i / 2) * 30);
  await p.mouse.up();
  await tid("signature-confirm").click();
  h.expect(await waited(p.waitForURL(/\/change-order\//, { timeout: 6000 })), "signed on site: the card of the change order opens");
  h.expect(await waited(tid("signed-copy-send").waitFor({ timeout: 6000 })), "the card: «Отправить клиенту копию»");
  const url = p.url();
  const id = url.split("/change-order/")[1];
  await sheetGone(p); // the form slides out over the card
  await h.shot("change-order");
  await openSheet();
  const coText = await tid("signed-copy-preview").innerText();
  h.expect(coText.includes("your signed change order #1") && coText.includes(`/p/demo-${id}`), `the message and the link (${coText})`);
  await settle(p); // the picture after the slide-in
  await h.shot("change-order-sheet");
  await tid("sheet-close").click();
  await sheetGone(p);

  // no network: «Повторить» in the sheet; the network back — it asks by itself. The test mode resets on a page load: move by history
  const inApp = async (to) => {
    await p.evaluate((path) => { history.pushState({}, "", path); dispatchEvent(new PopStateEvent("popstate")); }, to);
    await p.waitForFunction((path) => location.pathname === path, to, { timeout: 5000 });
  };
  await h.go("/settings");
  const offline = p.getByRole("switch", { name: "Проверка: режим без сети" }).locator("visible=true").first();
  await offline.click();
  await p.waitForFunction(() => [...document.querySelectorAll('[role="switch"]')].some((e) => e.getAttribute("aria-checked") === "true" && /режим без сети/.test(e.getAttribute("aria-label") || e.textContent || "")), null, { timeout: 5000 });
  await inApp(`/change-order/${id}`);
  await tid("signed-copy-send").click();
  h.expect(await waited(tid("signed-copy-retry").waitFor({ timeout: 6000 })), "no network: «Повторить» in the sheet");
  await settle(p);
  await h.shot("retry");
  await tid("signed-copy-retry").click();
  h.expect(await waited(tid("signed-copy-retry").waitFor({ timeout: 6000 })), "asked again, still no network: «Повторить» stays");
  await tid("sheet-close").click();
  await sheetGone(p);

  // the technician: no button on either
  await h.seed("octo.role.v1", "tech");
  await h.go("/estimate/e6");
  await tid("estimate-screen").waitFor({ timeout: 8000 });
  h.expect((await seen("signed-copy-send")) === 0, "the technician, the estimate: no button");
  await h.go(`/change-order/${id}`);
  await tid("co-lines").waitFor({ timeout: 6000 });
  h.expect((await seen("signed-copy-send")) === 0, "the technician, the change order: no button");
  await h.seed("octo.role.v1", "director");
};
