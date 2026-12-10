/**
 * #3228 (two outside UX audits, founder 01.12: «исправляй»): the bar lights the place you are in, «назад» goes where you came from.
 * - phone: «Ещё» (/more) lights no tab (before: «Главная»); «Расходы» opened from «Ещё» lights «Деньги» (before: none);
 * - every width: an invoice opened from the «Счета» list goes back to the list (before: the job's title); since #4015 PR 3 by history,
 *   the «‹» says the list screen's own title — «Деньги» (was «Счета» from the `?from=list` mark, gone).
 */
const path = (h) => new URL(h.page.url()).pathname;

exports.run = async (h) => {
  const p = h.page;
  const wide = h.layout.width >= 820;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const lit = () => p.locator('[data-testid="tab-bar"]:visible [role="tab"][aria-selected="true"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));

  await h.seed("octo.role.v1", "director");
  await h.go("/today");

  if (!wide) {
    await vis("home-profile").first().click();
    await p.waitForURL(/\/more/, { timeout: 5000 });
    await vis("more-screen").first().waitFor({ timeout: 5000 });
    const onMore = await lit();
    h.expect(onMore.length === 0, `«Ещё» lights no tab (${onMore.join(", ")})`);
    await vis("more-money").first().click();
    await p.waitForURL(/\/money/, { timeout: 5000 });
    await p.locator('[data-testid="tab-bar"]:visible [data-testid="tab-finance"][aria-selected="true"]').first().waitFor({ timeout: 5000 });
    const onMoney = await lit();
    h.expect(onMoney.length === 1 && onMoney[0] === "tab-finance", `«Расходы» from «Ещё» lights «Деньги» (${onMoney.join(", ")})`);
  }

  // an invoice of a job opened from the list: «‹ Деньги» (the list screen's title, history — #4015 PR 3), not the job's title
  const db = await h.db();
  const inv = db.invoices.find((i) => db.jobs.some((j) => j.id === i.jobId));
  await h.go("/invoice?f=all");
  await vis(`invoice-row-${inv.id}`).first().click();
  if (h.layout.width >= 1280) await vis("list-panel-open").first().click();
  await p.waitForURL(new RegExp(`/invoice/${inv.id}(\\?|$)`), { timeout: 5000 });
  const back = p.getByRole("button", { name: /^Назад: Деньги$/ }).locator("visible=true");
  await back.first().waitFor({ timeout: 5000 });
  const job = db.jobs.find((j) => j.id === inv.jobId);
  h.expect((await p.getByRole("button", { name: new RegExp(`^Назад: ${job.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).locator("visible=true").count()) === 0, "no «‹ <job title>»");
  await h.shot("invoice-back-to-list");
  await back.first().click();
  await p.waitForFunction(() => location.pathname === "/invoice", null, { timeout: 5000 });
  h.expect(path(h) === "/invoice", `«‹ Деньги» goes back to the list (${p.url()})`);
};
