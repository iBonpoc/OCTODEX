/**
 * e2e 539 — #2760: a lead with no estimate, after the quick action «Ответил» (we answered on the marketplace), waits on OUR
 * MESSAGE, not on an estimate: no «Смета у клиента 0 дн без ответа» and no «Напомнить про смету» — the main step is
 * «Что дальше?» with its own words. Demo `/lead/l1` (Kevin Brooks, new, no estimates). Every view. By testID; waits on what it checks.
 */
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const lead = async () => ((await h.db())?.leads ?? []).find((x) => x.id === "l1");

  await h.go("/lead/l1");
  await tid("lead-next-book").waitFor();
  h.expect(((await h.db())?.estimates ?? []).every((e) => e.leadId !== "l1"), "the demo lead has no estimate");

  // #2995: «Ответил» is a mark, not a contact — it lives in «⋯» (the icon row is Позвонить · SMS · Почта · Маршрут)
  h.expect((await tid("lead-screen-actions").getByTestId("lead-answered").count()) === 0, "«Ответил» is not in the icon row");
  await tid("lead-screen-more").getByRole("button").first().click();
  await tid("lead-answered").waitFor({ timeout: 3000 });
  // #5381 (rule 34): «Закрыть лид» is not said in «⋯» — it is the last in the badge's menu (#5432: not a red one — no line before it)
  h.expect((await p.getByTestId("lead-act-close").count()) === 0, "no «Закрыть лид» in «⋯»");
  await require("../sheet.cjs").pressEscUntilClosed(p, tid("lead-answered"));
  await tid("lead-header-status").click();
  await tid("lead-header-status-close").waitFor({ timeout: 3000 });
  const close = await p.evaluate(() => {
    const list = [...document.querySelectorAll('[data-testid="menu-items"]')].find((e) => e.offsetParent !== null);
    const all = list ? [...list.querySelectorAll("[data-testid]")].filter((e) => e.offsetParent !== null) : [];
    const ids = all.map((e) => e.getAttribute("data-testid")).filter((x) => !x.endsWith("-next"));
    const at = ids.indexOf("lead-header-status-close");
    return { last: at >= 0 && at === ids.length - 1, line: at > 0 && ids[at - 1] === "menu-divider" };
  });
  h.expect(close.last && !close.line, `«Закрыть лид» is last, with no line of the red ones (${JSON.stringify(close)})`);
  await require("../sheet.cjs").pressEscUntilClosed(p, tid("lead-header-status-close"));
  await tid("lead-screen-more").getByRole("button").first().click();
  await tid("lead-answered").click();
  await p.waitForFunction(([k]) => JSON.parse(localStorage.getItem(k) ?? "{}")?.db?.leads?.find((x) => x.id === "l1")?.status === "replied", [DB_KEY], { timeout: 5000 });
  h.expect((await lead())?.status === "replied", "«Ответил» → the lead is replied");

  await tid("lead-next-next").waitFor({ timeout: 5000 });
  h.expect((await p.getByTestId("lead-next-remind").locator("visible=true").count()) === 0, "no «Напомнить про смету» without an estimate");
  const reason = await p.locator('[data-testid="lead-now"], [data-testid="lead-bar-hint"]').locator("visible=true").first().innerText();
  h.expect(/ждём клиента/i.test(reason) && !/смет/i.test(reason), `the step's words are about our reply, not an estimate: ${reason}`);
  h.expect(!/Смета у клиента/.test(await p.locator("body").innerText()), "no «Смета у клиента … без ответа» on the card");
  await h.shot("replied");
};
