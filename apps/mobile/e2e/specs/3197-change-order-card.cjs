/**
 * e2e 3197 — the card «Доп. работы №N» (#3131 В3б; spec 82 §7), every view, by testID:
 * - the row in the job's «Сметы» opens the card; the card says its status (icon + word), CO-number and how the client agreed,
 *   its lines and «Итого +$X»; «Связано» — the main estimate (none on a job without one);
 * - approved: the main step «PDF клиенту»; a draft: «Отправить клиенту», «⋯ → Удалить черновик» with «Вернуть» (rule 5);
 * - the tech: no sums — «Кол-во: N» on a line (#3754 brings the unit), no «Итого», no main step.
 */
const { objSection, objMore } = require("../objectScreen.cjs");
const { pressUndo } = require("../gutters.cjs");
const { waited } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const KEY = "octo.db.v5";

  // the demo's approved change order of j4 (seed): its row in «Сметы» opens the card
  await h.go("/job/j4");
  await objSection(p, "job-screen", "estimates");
  await tid("job-co-co-demo-1").click();
  await tid("co-lines").waitFor({ timeout: 6000 });
  h.expect(p.url().includes("/change-order/co-demo-1"), "the row opens the card");
  const head = await tid("co-screen-subtitle").innerText();
  h.expect(head.includes("Одобрены") && head.includes("CO-0001") && head.includes("Согласовано устно"), `the status line: icon, word, number, how (${head})`);
  h.expect((await tid("co-lines").innerText()).includes("Ceiling paint, 1 room"), "the lines");
  h.expect((await p.getByText("+$180.00", { exact: true }).locator("visible=true").count()) >= 1, "«Итого +$180.00»");
  h.expect((await tid("co-main").innerText()).includes("PDF клиенту"), "approved: the main step «PDF клиенту»");
  // j4 has no estimate: «Связано» has nothing to say and is not drawn (rule 12: an empty group is not drawn)
  h.expect((await p.getByTestId("co-related").locator("visible=true").count()) === 0, "no estimate — no «Связано»");
  await h.shot("approved");

  // a draft: «Отправить клиенту»; «⋯ → Удалить черновик» — gone, «Вернуть» brings it back
  // the store's state with one more change order — written from a page without the app (h.seed, CHECKS §9 №12)
  {
    const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    raw.db.changeOrders.push({ id: "co-e2e-draft", jobId: "j4", seq: 2, number: "CO-0002", lines: [{ id: "l", name: "Trim touch-up", quantity: "2", unitPriceCents: 4500 }], amountCents: 9000, taxCents: 0, status: "draft" });
    await h.seed(KEY, raw);
  }
  await h.go("/change-order/co-e2e-draft");
  await tid("co-lines").waitFor({ timeout: 6000 });
  h.expect((await tid("co-main").innerText()).includes("Отправить клиенту"), "a draft: «Отправить клиенту»");
  h.expect((await tid("co-screen-subtitle").innerText()).includes("Клиенту ещё не показан"), "a draft says it is not shown yet");
  await h.shot("draft");
  await objMore(p, "co-screen", "co-act-delete");
  const gone = (has) => p.waitForFunction(([k, has]) => (JSON.parse(localStorage.getItem(k)).db.changeOrders ?? []).some((c) => c.id === "co-e2e-draft") === has, [KEY, has], { timeout: 4000 });
  h.expect(await waited(gone(false)), "«Удалить черновик»: the draft is gone");
  await pressUndo(p, "Черновик удалён");
  h.expect(await waited(gone(true)), "«Вернуть»: the draft is back (rule 5)");

  // the tech (on a visit of j1, not j4: the card of j4 is not theirs) — sees j1's after the office adds one
  await h.seed("octo.role.v1", "tech");
  // the store's state with one more change order — written from a page without the app (h.seed, CHECKS §9 №12)
  {
    const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    raw.db.changeOrders.push({ id: "co-e2e-tech", jobId: "j1", seq: 1, number: "CO-0003", lines: [{ id: "l", name: "Outlet install", quantity: "3", unitPriceCents: 9000 }], amountCents: 27000, taxCents: 0, status: "approved", approvalMethod: "manual" });
    await h.seed(KEY, raw);
  }
  await h.go("/change-order/co-e2e-tech");
  await tid("co-lines").waitFor({ timeout: 6000 });
  const lines = await tid("co-lines").innerText();
  h.expect(lines.includes("Кол-во: 3") && !lines.includes("$"), `the tech: «Кол-во: 3», no price (${lines})`);
  h.expect((await p.getByTestId("co-main").locator("visible=true").count()) === 0, "the tech: no main step");
  h.expect(!(await p.locator("body").innerText()).includes("+$270"), "the tech: no total");
  await h.shot("tech");
  await h.seed("octo.role.v1", "director");
};
