/**
 * e2e 3854 — «Доп. работы» on a minus (#3854; spec 82 §14.3 Ф1, Ф7), every view, by testID:
 * - the office: «Убрать из работ» adds a line that opens on its name; its price is typed as it is, the sum goes with a minus
 *   («−$X» on the line and in its open «Сумма», «Убрать · −$X» on the step); the step approves it — the job's sum drops by it;
 * - past the limit (the job's sum down to what is billed: demo j1 — $3,420.00 with a paid deposit $342.00) the lines get the red frame and
 *   the error under them names the limit («Убрать можно не больше $3,078.00 …»), nothing is saved, the typed lines stay;
 * - the tech (no sums) has no «Убрать из работ».
 */
const { sheetGone, waited } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const openSheet = async () => {
    await h.go("/job/j1");
    await tid("job-screen-create").waitFor({ timeout: 8000 });
    await tid("job-screen-create").getByRole("button").first().click();
    await tid("menu-items").waitFor({ timeout: 3000 });
    await tid("job-create-changeOrder").click();
    await tid("chg-sheet").waitFor({ timeout: 4000 });
  };
  // a new «Убрать из работ» line: its id from the name field that opened (est-name-<id>)
  const removeLine = async (name, price) => {
    await tid("chg-remove-line").click();
    const nameBox = p.locator('[data-testid^="est-name-"]').locator("visible=true").last();
    await nameBox.waitFor({ timeout: 3000 });
    const id = (await nameBox.getAttribute("data-testid")).slice("est-name-".length);
    await nameBox.locator("input").fill(name);
    await tid(`est-price-${id}`).locator("input").fill(price);
    return id;
  };

  // the office: a minus within the limit — approved, the job's sum drops
  await openSheet();
  const before = (await h.db()).jobs.find((j) => j.id === "j1").amountCents;
  const ids0 = ((await h.db()).changeOrders ?? []).map((c) => c.id);
  const id = await removeLine("Skip the tile border", "10");
  await tid(`est-sum-${id}`).waitFor({ timeout: 3000 });
  h.expect((await tid(`est-sum-${id}`).innerText()).includes("−$10.00"), "the line's sum goes with a minus");
  h.expect((await tid(`est-figures-${id}`).innerText()).includes("−$10.00"), "the open line: «Сумма −$10.00»");
  const label = await tid("chg-add").innerText();
  h.expect(/^Убрать · −\$/.test(label), `a minus in all: the step reads «Убрать · −$X» (${label})`);
  await h.shot("minus");
  await tid("chg-add").click();
  await sheetGone(p);
  const kept = () => p.waitForFunction(([ids]) => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.changeOrders ?? []).some((c) => c.jobId === "j1" && c.status === "approved" && c.amountCents < 0 && !ids.includes(c.id)), [ids0], { timeout: 4000 });
  h.expect(await waited(kept()), "the minus is approved: a change order with a negative sum");
  const co = ((await h.db()).changeOrders ?? []).find((c) => !ids0.includes(c.id));
  h.expect(co.lines.every((l) => l.unitPriceCents < 0 && Number(l.quantity) > 0), "its line: the price with a minus, the quantity above zero");
  const after = (await h.db()).jobs.find((j) => j.id === "j1").amountCents;
  h.expect(after === before + co.amountCents && after < before, `the job's sum dropped by it (${before} → ${after})`);

  // past the limit: said under the lines with the sum it may be; nothing saved, the lines stay
  await openSheet();
  const n1 = ((await h.db()).changeOrders ?? []).length;
  const db1 = await h.db();
  const limit = db1.jobs.find((j) => j.id === "j1").amountCents - db1.invoices.filter((i) => i.jobId === "j1" && i.kind !== "standalone" && i.kind !== "recurring").reduce((s, i) => s + (i.kind === "final" ? Math.min(i.paidCents, i.totalCents) : i.totalCents), 0);
  const big = await removeLine("Cancel the whole remodel", "99999");
  await tid("chg-add").click();
  h.expect(await waited(tid("field-chg-limit-error").waitFor({ timeout: 3000 })), "past the limit: the error under the lines");
  const err = await tid("field-chg-limit-error").innerText();
  const max = `$${(limit / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
  h.expect(err.includes("Убрать можно не больше") && err.includes(max), `the error names the limit ${max} (${err})`);
  h.expect(((await h.db()).changeOrders ?? []).length === n1, "past the limit: nothing is saved");
  h.expect(await tid(`est-line-${big}`).isVisible(), "past the limit: the typed line stays");
  await h.shot("over-limit");

  // the tech: no «Убрать из работ» (it needs a price)
  await h.seed("octo.role.v1", "tech");
  await openSheet();
  h.expect((await p.getByTestId("chg-remove-line").locator("visible=true").count()) === 0, "the tech: no «Убрать из работ»");
  await h.seed("octo.role.v1", "director");
};
