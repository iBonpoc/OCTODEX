/**
 * e2e 4266 — the client's link is the office's (crm review of #4265): the technician's view of the sent estimate EST-0006 has no
 * «Отозвать ссылку» in «⋯», the director's has it (red, last). Every view. Finds things by testID; waits on what it checks.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const menu = async () => {
    await tid("estimate-screen-more").getByRole("button").first().click();
    await tid("menu-items").waitFor({ timeout: 3000 });
    const ids = await tid("menu-items").evaluate((m) => [...m.querySelectorAll('[role="menuitem"]')].map((e) => e.getAttribute("data-testid")));
    await pressEscUntilClosed(p, tid("menu-items"));
    return ids;
  };

  await h.go("/estimate/e6");
  await tid("est-summary").waitFor({ timeout: 8000 });
  const dir = await menu();
  h.expect(dir[dir.length - 1] === "est-act-revoke", `the director: «Отозвать ссылку» last (${dir.join(", ")})`);

  await h.seed("octo.role.v1", "tech");
  await h.go("/estimate/e6");
  await tid("est-summary").waitFor({ timeout: 8000 });
  if (await p.getByTestId("estimate-screen-more").locator("visible=true").count()) {
    const tech = await menu();
    h.expect(!tech.includes("est-act-revoke"), `the technician: no «Отозвать ссылку» (${tech.join(", ")})`);
  }
  await h.shot("tech");
};
