/**
 * e2e 3196 — «Доп. работы» of a job (#3131 В3а; spec 82 §7, spec 75 §5), every view, by testID:
 * - С1: the director on a job: «＋ → Доп. работы» opens the sheet; «Из каталога» is a page of the sheet; a catalog row adds its
 *   line; the main step reads «Добавить · +$X»; «Клиент согласился» is chosen by default and names the client (text, no field);
 *   «Добавить» approves it — the job's sum grows by the change order's amount, a toast with «Вернуть»;
 * - С6: «Подпись клиента» shows the shared signature pad inside the sheet, the footer's button gives way to the pad's own;
 * - С5: the tech on a visit of the job: the sheet without a sum (no «+$» on the step, no prices in the catalog).
 */
const { sheetGone, waited } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const openPlus = async () => {
    await tid("job-screen-create").getByRole("button").first().click();
    await tid("menu-items").waitFor({ timeout: 3000 });
  };

  // С1 — the director
  await h.go("/job/j1");
  await tid("job-screen-create").waitFor({ timeout: 8000 });
  const before = (await h.db()).jobs.find((j) => j.id === "j1").amountCents;
  await openPlus();
  h.expect((await p.getByTestId("job-create-changeOrder").locator("visible=true").count()) === 1, "«＋» → «Доп. работы»");
  await h.shot("plus");
  await tid("job-create-changeOrder").click();
  await tid("chg-sheet").waitFor({ timeout: 4000 });
  h.expect(await tid("chg-way-manual-check").isVisible(), "«Клиент согласился» is the default");
  await h.shot("sheet-empty");
  await tid("chg-from-catalog").click();
  await tid("chg-catalog").waitFor({ timeout: 4000 });
  await h.shot("catalog");
  const first = p.locator('[data-testid^="chg-cat-"]').locator("visible=true").first();
  await first.click();
  await tid("chg-lines").waitFor({ timeout: 4000 });
  const label = await tid("chg-add").innerText();
  h.expect(/Добавить · \+\$/.test(label), `the step reads «Добавить · +$X» (${label})`);
  await h.shot("sheet-line");

  // С6 — «Подпись клиента»: the pad in the sheet
  await tid("chg-way-on_site").click();
  await tid("chg-sign").waitFor({ timeout: 3000 });
  h.expect((await p.getByTestId("chg-add").locator("visible=true").count()) === 0, "with the signature the pad's own button is the step");
  await tid("chg-sign").scrollIntoViewIfNeeded();
  await h.shot("sheet-sign");
  await tid("chg-way-manual").click();
  await tid("chg-add").click();
  await sheetGone(p);
  // the store writes to the device a moment later: wait for the change order itself
  const kept = () => p.waitForFunction(() => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.changeOrders ?? []).some((c) => c.jobId === "j1" && c.status === "approved"), null, { timeout: 4000 });
  h.expect(await waited(kept()), "the change order is kept on the device, approved");
  const after = (await h.db()).jobs.find((j) => j.id === "j1").amountCents;
  const co = ((await h.db()).changeOrders ?? []).find((c) => c.jobId === "j1");
  h.expect(co && co.status === "approved" && co.approvalMethod === "manual", "the change order is approved, «Клиент согласился»");
  h.expect(after === before + co.amountCents, `the job's sum grew by the change order (${before} → ${after})`);

  // С5 — the tech: no sums
  await h.seed("octo.role.v1", "tech");
  await h.go("/job/j1");
  await tid("job-screen-create").waitFor({ timeout: 8000 });
  await openPlus();
  await tid("job-create-changeOrder").click();
  await tid("chg-from-catalog").click();
  await p.locator('[data-testid^="chg-cat-"]').locator("visible=true").first().click();
  await tid("chg-lines").waitFor({ timeout: 4000 });
  h.expect(!(await tid("chg-add").innerText()).includes("$"), "the tech: no sum on the step");
  h.expect(!(await tid("chg-lines").innerText()).includes("$"), "the tech: no price or sum on the lines");
  h.expect((await p.getByTestId("chg-new-line").locator("visible=true").count()) === 0, "the tech: no «Новая позиция» (it needs a price)");
  await h.shot("tech");
  await h.seed("octo.role.v1", "director");
};
