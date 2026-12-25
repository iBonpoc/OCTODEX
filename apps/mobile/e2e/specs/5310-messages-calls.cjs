/**
 * e2e 5310 (#5230; docs/specs/87 §3, §5 п.4) — «Сообщения» and «Звонки» are one screen with a switch «Переписка · Звонки»:
 * one row in «Ещё» and in the side menu, the view stays after a reload, the old /calls address opens the calls.
 */
exports.run = async (h) => {
  const p = h.page;
  const wide = h.layout.width >= 820;
  const url = () => new URL(p.url());
  const view = (k) => p.getByTestId(`messages-view-${k}`).locator("visible=true").first();
  const calls = () => p.getByTestId("calllog-list").locator("visible=true");

  await h.go("/more");
  h.expect((await p.locator('[data-testid="more-calls"], [data-testid="side-calls"]').count()) === 0, "no row of its own for the calls");
  await p.locator(`[data-testid="${wide ? "side" : "more"}-messages"]:visible`).first().click();
  await view("calls").waitFor({ timeout: 8000 });
  h.expect((await calls().count()) === 0, "it opens on the conversations");
  h.expect((await view("threads").getAttribute("aria-selected")) === "true" && (await view("calls").getAttribute("aria-selected")) === "false", "the reader is told the chosen view");
  // rule 3: a tap 6 px above the segment still takes it (the zone is 44)
  const b = await view("calls").boundingBox();
  await p.mouse.click(b.x + b.width / 2, b.y - 6);
  await calls().first().waitFor({ timeout: 5000 });
  await view("threads").click();
  await view("calls").click();
  await calls().first().waitFor({ timeout: 5000 });
  h.expect(url().pathname === "/messages" && url().searchParams.get("view") === "calls", `the address keeps the view (${p.url()})`);
  await h.shot("calls");
  await p.reload();
  await calls().first().waitFor({ timeout: 8000 });
  if (!wide) {
    // the switch is not a step of the history: one «‹ Ещё» leaves the screen
    await p.getByTestId("back-more").locator("visible=true").click();
    await p.waitForURL((u) => u.pathname === "/more", { timeout: 5000 });
  }
  await h.go("/calls");
  await calls().first().waitFor({ timeout: 8000 });
  h.expect(url().pathname === "/messages" && url().searchParams.get("view") === "calls", `/calls opens the calls view (${p.url()})`);
  if (!wide) h.expect((await p.getByTestId("back-more").locator("visible=true").count()) === 1, "«‹ Ещё» on the old address too");
  await view("threads").click();
  await p.getByTestId("messages-empty-new").or(p.getByTestId("messages-threads")).locator("visible=true").first().waitFor({ timeout: 5000 });
  await h.shot("threads");
};
