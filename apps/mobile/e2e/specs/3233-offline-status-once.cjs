/**
 * #3233 (found by the leader checking the outside UX audits, founder 01.12: «исправляй»): the test mode «без сети».
 * - #5362: the one sync line says it on every screen — over the tabs on a phone, in the side menu on 820/1280; no cloud icon in
 *   «Главная»'s header and no chips; a tap opens the sheet.
 * - #5362: also on a card with no pinned bar (a receipt, an invoice).
 * The switch resets on a page load: the spec moves inside the app (history), never by address.
 */
exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const inApp = async (path) => {
    await p.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, path);
    await p.waitForFunction((to) => location.pathname === to, path, { timeout: 5000 });
  };
  await h.seed("octo.role.v1", "director");
  await h.go("/settings");
  const sw = p.getByRole("switch", { name: "Проверка: режим без сети" }).locator("visible=true").first();
  await sw.click();
  await p.waitForFunction(() => [...document.querySelectorAll('[role="switch"]')].some((e) => e.getAttribute("aria-checked") === "true" && /режим без сети/.test(e.getAttribute("aria-label") || e.textContent || "")), null, { timeout: 5000 });

  // #5362: cards with no pinned bar (a receipt, an invoice) say it too — at the bottom of the screen, once
  const db = await h.db();
  const pay = db.payments.find((x) => x.invoiceId);
  h.expect(pay, "demo has a payment of an invoice");
  for (const path of ["/today", `/receipt/${pay.id}`, `/invoice/${pay.invoiceId}`, "/more"]) {
    await inApp(path);
    await vis("queue-line").first().waitFor({ timeout: 5000 });
    h.expect((await vis("queue-line").count()) === 1, `${path}: the network is said once (${await vis("queue-line").count()})`);
    h.expect(/Нет сети/.test((await vis("queue-line").getAttribute("aria-label")) || ""), `${path}: the line says it in words`);
    h.expect((await vis("home-sync").count()) === 0 && (await vis("sync-badge").count()) === 0, `${path}: no cloud icon, no chip`);
    const r = await vis("queue-line").first().boundingBox();
    h.expect(!!r && r.x >= 0 && r.x + r.width <= w + 1, `${path}: the line stays on the screen of ${w}`);
    if (path.startsWith("/receipt/")) await h.shot("receipt-offline");
  }
  // the finger's zone of the thin line under the tabs is 44 (#5362)
  if (w < 500) h.expect((await vis("queue-line").first().boundingBox()).height >= 44, "the line's zone is 44");
  await h.shot("more-offline");
  await vis("queue-line").first().click();
  await h.sheet().getByText("Нет сети", { exact: true }).first().waitFor({ timeout: 5000 });
  await h.shot("sheet-offline");
};
