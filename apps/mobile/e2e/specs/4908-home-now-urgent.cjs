/**
 * e2e 4908 — the urgent thing first for the office on the Home (#4894, founder 20.12 on #4652, variant «А»; since #5124 — the first
 * card of the queue «Требует действия»), every view. The demo has a lead waiting 22 min (red); the tech's card stays their own visit.
 * The spec's clock is the runner's (noon of the company's day; CHECKS §10 п.4 — also E2E_NOW 00:20 LA): at both the owner has an own
 * next visit. The order of the queue — test/attentionOrder.test.ts.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/today");
  await tid("home-main-verb").waitFor({ timeout: 8000 });
  h.expect(/Ответить/.test(await tid("home-main-verb").innerText()), "the office: the first card holds the reply to the waiting lead");
  h.expect((await p.getByTestId("home-main-en-route").count()) === 0 && (await p.getByTestId("home-main-open").count()) === 0, "the office: not the next visit's step");
  // my own step keeps «В пути» — once: on that visit's row of «Сегодня у бригад», or (desktop, a late one) on its queue row
  const go = p.locator('[data-testid="home-next-en-route"], [data-testid^="queue-row-verb-"]').filter({ hasText: /Выезжаю/ }).locator("visible=true");
  await go.first().waitFor({ timeout: 5000 });
  h.expect((await go.count()) === 1, "one «В пути» for my own visit");
  await h.shot("urgent");
  // the tech: their own visit, never the office's lead
  await h.seed("octo.role.v1", "tech");
  await h.go("/today");
  await p.waitForFunction(() => document.querySelector('[data-testid="home-main-en-route"], [data-testid="home-main-open"], [data-testid="home-main-verb"]'), null, { timeout: 8000 });
  h.expect((await p.getByTestId("home-main-verb").count()) === 0, "the tech: «Сейчас» is not the office's lead");
  h.expect((await p.locator('[data-testid="home-main-en-route"], [data-testid="home-main-open"]').locator("visible=true").count()) > 0, "the tech: «Сейчас» is their own visit (its step)");
};
