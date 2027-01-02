/** Lead → estimate from lead → sent → signed → client; lost with reason; manual conversion; notes. */
/** S8b (docs/specs/07 §2.2 А, founder 05.11): an employee signs the contract for the company on the estimate screen. */
async function countersign(h, estimateId) {
  await h.go(`/estimate/${estimateId}`);
  const pad = await require("../estimateMenu.cjs").countersignPad(h.page);
  await pad.scrollIntoViewIfNeeded(); await h.page.waitForTimeout(250);
  const bb = await pad.boundingBox();
  await h.page.mouse.move(bb.x + 30, bb.y + 90); await h.page.mouse.down();
  for (let i = 0; i < 20; i++) await h.page.mouse.move(bb.x + 30 + i * 12, bb.y + 90 - Math.sin(i / 2) * 40);
  await h.page.mouse.up();
  await h.page.getByRole("button", { name: "Подписать договор" }).last().click(); await h.page.waitForTimeout(700);
}

exports.run = async (h) => {
  await h.go("/inbox");
  await h.page.getByText("Kevin Brooks", { exact: true }).first().click(); await h.page.waitForTimeout(700);
  await h.clickText("Сметы");
  await h.click("Смета");
  await require("../estimateLine.cjs").addCustom(h, "Replace water heater", "1850");
  await require("../estimateLine.cjs").saveSend(h); await h.page.waitForTimeout(700);
  await h.page.getByTestId("send-copy").click(); await h.page.waitForTimeout(400);
  let db = await h.db();
  const kevin = db.leads.find((l) => l.name === "Kevin Brooks");
  h.expect(kevin.status === "estimate_sent", "lead → estimate sent");
  h.expect(db.customers.find((c) => c.id === kevin.customerId).status === "prospect", "prospect customer");
  const est = db.estimates.find((e) => e.leadId === kevin.id);
  await h.go(`/p/${est.token}`);
  await h.sign("Kevin Brooks");
  db = await h.db();
  h.expect(db.leads.find((l) => l.id === kevin.id).status === "estimate_sent", "client signed: not won until the company signs");
  await countersign(h, est.id);
  db = await h.db();
  h.expect(db.leads.find((l) => l.id === kevin.id).status === "won", "signed → client");
  h.expect(db.customers.find((c) => c.id === kevin.customerId).status === "active", "prospect → active");
  const tom = db.leads.find((l) => l.name === "Tom Becker");
  await h.go(`/lead/${tom.id}`);
  await h.page.getByTestId("lead-header-status").locator("visible=true").first().click(); await h.page.waitForTimeout(300);
  await h.page.getByTestId("lead-header-status-close").locator("visible=true").first().click(); await h.page.waitForTimeout(300);
  // #3603 (DS §9в, §11 п.3): the reasons are a ChoiceList «Причина», none chosen; the button stays pressable and says what is missing
  h.expect((await h.sheet().getByRole("radiogroup", { name: "Причина" }).count()) === 1, "close-lead reasons: one radiogroup «Причина»");
  h.expect((await h.sheet().locator('[role="radio"][aria-checked="true"]').count()) === 0, "close-lead: no reason chosen at first");
  await h.sheet().getByTestId("lead-close-confirm").click();
  await h.sheet().getByTestId("field-closeReason-error").waitFor({ timeout: 3000 });
  h.expect((await h.db()).leads.find((l) => l.id === tom.id).status !== "lost", "close-lead: no reason — not closed");
  await h.sheet().getByRole("radio", { name: "Дорого" }).click();
  await h.sheet().getByTestId("field-closeReason-error").waitFor({ state: "detached", timeout: 3000 });
  h.expect(await h.sheet().getByTestId("lead-close-confirm").isVisible(), "close-lead: a pick keeps the sheet open");
  await h.sheet().getByRole("button", { name: "Закрыть как потерянный" }).click(); await h.page.waitForTimeout(400);
  const nina = db.leads.find((l) => l.name === "Nina Patel");
  await h.go(`/lead/${nina.id}`);
  await h.page.getByTestId("lead-header-status").locator("visible=true").first().click(); await h.page.waitForTimeout(300);
  await h.page.getByTestId("lead-header-status-won").locator("visible=true").first().click(); await h.page.waitForTimeout(300);
  await h.sheet().getByRole("button", { name: "Сделать клиентом" }).click(); await h.page.waitForTimeout(400);
  db = await h.db();
  h.expect(db.leads.find((l) => l.id === tom.id).lostReason === "price_too_high" && db.leads.find((l) => l.id === tom.id).status === "lost", "lost with reason");
  h.expect(db.leads.find((l) => l.id === nina.id).wonVia === "manual", "manual conversion");
  await h.go("/client/c1?s=notes");
  // #5639: the old address of «Заметки» opens «История», the note's field stands there
  await h.page.getByTestId("client-log").waitFor({ timeout: 5000 });
  // client notes: codes go to the property's "Access" field (shown to the tech only on the visit day)
  await h.expectText(/Код ворот и пароли пишите в поле «Доступ»/, "notes: access hint on a client");
  await h.page.getByPlaceholder("Заметка: собака во дворе, где парковаться…", { exact: true }).fill("Call before arrival");
  await h.click("Добавить заметку");
  db = await h.db();
  h.expect(db.notes.some((n) => n.body === "Call before arrival"), "note saved");
};
