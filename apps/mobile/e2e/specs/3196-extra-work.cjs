/**
 * e2e 3196 — «Изменение заказа» of a job (#3131 В3а; spec 82 §7, spec 75 §5), every view, by testID:
 * - С1: the director on a job: «＋ → Изменить заказ» opens the sheet; «Из каталога» is a page of the sheet; a catalog row adds its
 *   line; the main step reads «Добавить · +$X»; «Клиент согласился» is chosen by default and names the client (text, no field);
 *   «Добавить» approves it — the job's sum grows by the change order's amount, a toast with «Вернуть»;
 * - DS §11 п.3: «Добавить» is never pale — pressed with no line, the error under «Из каталога» (useRequiredForm);
 * - С6: «Подпись клиента» shows the shared signature pad inside the sheet, the footer's button gives way to the pad's own;
 * - С5: the tech on a visit of the job: the sheet without a sum (no «+$» on the step, no prices in the catalog), a trash on a line;
 *   at «Подпись клиента» the client's «Итого +$X» over the pad, in the client's language (#3744, founder: «Да показывать сумму»);
 * - rule 5: «Вернуть» takes back the approval and the change order together;
 * - #3853 (spec 82 §14.2 Р3): the third way «Отправить ссылку клиенту» — the step reads «Отправить клиенту · +$X», the change
 *   order goes «Отправлено» (not into the job's sum), its card opens (its «⋯ → Скопировать ссылку» — 3197); «Вернуть» takes back the
 *   send and the change order together; the tech has no such way (the client's page shows the sums).
 * - С18 (#3868, spec 82 §14.2 Р4, Р6; решение #3860): a completed job takes change orders («＋ → Изменить заказ» is there); «Да,
 *   выполнена» on a job with a draft change order asks «Завершить, не согласовав изменения заказа?» (not agreed: 1) — «Открыть» opens the draft, «Завершить
 *   всё равно» completes the job, the draft stays a draft.
 */
const { sheetGone, waited } = require("../sheet.cjs");
const { objSection, objMore } = require("../objectScreen.cjs");
const { pressUndo } = require("../gutters.cjs");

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
  h.expect((await p.getByTestId("job-create-changeOrder").locator("visible=true").count()) === 1, "«＋» → «Изменить заказ»");
  await h.shot("plus");
  await tid("job-create-changeOrder").click();
  await tid("chg-sheet").waitFor({ timeout: 4000 });
  h.expect(await tid("chg-way-manual-check").isVisible(), "«Клиент согласился» is the default");
  await h.shot("sheet-empty");
  // DS §11 п.3: «Добавить» is always on — with no line it says so under «Из каталога», nothing is added
  await tid("chg-add").click();
  h.expect(await waited(tid("field-chg-lines-error").waitFor({ timeout: 3000 })), "no line: the error under «Из каталога»");
  h.expect(!((await h.db()).changeOrders ?? []).some((c) => c.jobId === "j1"), "nothing is added without a line");
  await h.shot("sheet-need-line");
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
  h.expect(/^Total\s*\+\$/.test(await tid("chg-sign-total").innerText()), "the signature: «Total +$X» over the pad — the CLIENT's language (en), not the app's (#3744, rule 7)");
  await tid("chg-sign").scrollIntoViewIfNeeded();
  await h.shot("sheet-sign");
  // #5161: E-SIGN consent first — before it no field and no button; the way changed and back — the consent is off again
  const noPad = async () => (await p.getByTestId("signature-pad").locator("visible=true").count()) === 0 && (await p.getByTestId("signature-confirm").locator("visible=true").count()) === 0;
  h.expect(await noPad(), "before the consent: no signature field, no button");
  h.expect(/Turn on the consent/.test(await tid("sign-next").innerText()), "before the consent: the line says to turn it on, in the CLIENT's language (en), not the app's (rule 7)");
  await tid("chg-consent").click();
  await tid("signature-pad").waitFor({ timeout: 4000 });
  await tid("signature-confirm").scrollIntoViewIfNeeded();
  await h.shot("sheet-sign-consent");
  await tid("chg-way-manual").click();
  await tid("chg-way-on_site").click();
  await tid("chg-consent").waitFor({ timeout: 4000 });
  h.expect(await noPad(), "another way and back: the consent is off, no field");
  // …and another sum: what the client agreed to is not what they would sign
  const total = await tid("chg-sign-total").innerText();
  await tid("chg-consent").click();
  await tid("signature-pad").waitFor({ timeout: 4000 });
  await tid("chg-from-catalog").click();
  await tid("chg-catalog").waitFor({ timeout: 4000 });
  await p.locator('[data-testid^="chg-cat-"]').locator("visible=true").first().click();
  await p.waitForFunction((was) => [...document.querySelectorAll('[data-testid="chg-sign-total"]')].some((e) => e.innerText !== was), total, { timeout: 4000 });
  h.expect(await noPad(), "another sum: the consent is off, no field");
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
  // «Сейчас»: «Новая цена»; «Сметы»: the row «Изменение заказа №1 · +$X · Согласовано устно» under the estimate
  h.expect(await waited(p.getByTestId("job-now").locator("visible=true").first().getByText(/^Новая цена \$/).first().waitFor({ timeout: 3000 })), "«Сейчас» says «Новая цена» (the trio's short «Новая цена»)");
  await objSection(p, "job-screen", "money");
  const row = tid(`job-co-${co.id}`);
  h.expect(await waited(row.waitFor({ timeout: 3000 })), "the row of the change order is in «Сметы»");
  h.expect(/Изменение заказа №\d/.test(await row.innerText()) && (await row.innerText()).includes("+$"), "the row reads «Изменение заказа №N … +$X»");
  h.expect((await row.innerText()).includes("Согласовано устно"), "the status: «Согласовано устно» (#5332)");
  await h.shot("row");

  // #3853 — «Отправить ссылку клиенту»: the draft is sent, the client answers by the link; the job's sum does not grow
  await h.go("/job/j1");
  await tid("job-screen-create").waitFor({ timeout: 8000 });
  const sum0 = (await h.db()).jobs.find((j) => j.id === "j1").amountCents;
  const ids0 = ((await h.db()).changeOrders ?? []).map((c) => c.id);
  await openPlus();
  await tid("job-create-changeOrder").click();
  await tid("chg-from-catalog").click();
  await p.locator('[data-testid^="chg-cat-"]').locator("visible=true").first().click();
  await tid("chg-lines").waitFor({ timeout: 4000 });
  await tid("chg-way-link").click();
  await tid("chg-way-link-check").waitFor({ timeout: 3000 });
  const sendLabel = await tid("chg-add").innerText();
  h.expect(/Отправить клиенту · \+\$/.test(sendLabel), `the link way: the step reads «Отправить клиенту · +$X» (${sendLabel})`);
  await h.shot("sheet-link");
  await tid("chg-add").click();
  await p.getByTestId("chg-sheet").locator("visible=true").first().waitFor({ state: "detached", timeout: 5000 });
  h.expect(await waited(tid("co-screen").waitFor({ timeout: 6000 })), "the link way: the card of the sent change order opens");
  const sentOne = () => p.waitForFunction(([ids]) => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.changeOrders ?? []).some((c) => c.jobId === "j1" && c.status === "sent" && !ids.includes(c.id)), [ids0], { timeout: 4000 });
  h.expect(await waited(sentOne()), "the link way: the change order is «Отправлено» (sent), not approved");
  h.expect((await h.db()).jobs.find((j) => j.id === "j1").amountCents === sum0, "the link way: the job's sum does not grow until the client says yes");
  // the toast lasts 5 s: «Вернуть» first, the card's «⋯ → Скопировать ссылку» of a sent one is 3197's
  // #5522: a link is not a letter — the ways to send it are open, nothing says «Отправлено» yet
  await tid("co-send-sheet").waitFor({ timeout: 4000 });
  h.expect(await tid("co-send-copy").isVisible(), "the link way: the ways to send are open at once");
  // once: the address does not open them again after a reload (#5522)
  await p.waitForURL((u) => /\/change-order\//.test(u.pathname) && !u.searchParams.has("send"), { timeout: 4000 });
  await tid("sheet-close").click();
  await pressUndo(p, "Ссылка готова");
  const gone = () => p.waitForFunction(([ids]) => !(JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.changeOrders ?? []).some((c) => !ids.includes(c.id)), [ids0], { timeout: 4000 });
  h.expect(await waited(gone()), "«Вернуть» after the send: no change order is left, not even a draft");

  // rule 5: «Вернуть» takes back the whole of it — the approval and the change order (no draft left behind)
  await h.go("/job/j1");
  await tid("job-screen-create").waitFor({ timeout: 8000 });
  const sum1 = (await h.db()).jobs.find((j) => j.id === "j1").amountCents;
  const n1 = ((await h.db()).changeOrders ?? []).length;
  await openPlus();
  await tid("job-create-changeOrder").click();
  await tid("chg-from-catalog").click();
  await p.locator('[data-testid^="chg-cat-"]').locator("visible=true").first().click();
  await tid("chg-add").click();
  await sheetGone(p);
  await pressUndo(p, "Изменение заказа добавлено");
  const back = () => p.waitForFunction(([n]) => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.changeOrders ?? []).length === n, [n1], { timeout: 4000 });
  h.expect(await waited(back()), "«Вернуть»: no change order is left, not even a draft");
  h.expect((await h.db()).jobs.find((j) => j.id === "j1").amountCents === sum1, "«Вернуть»: the job's sum is back");

  // the approved estimate's «⋯ → Изменить заказ» opens its job with the sheet
  const db1 = await h.db();
  const withEst = db1.jobs.find((j) => j.estimateId && db1.estimates.find((e) => e.id === j.estimateId)?.status === "approved" && j.status !== "done" && !j.cancelledAt);
  h.expect(withEst, "demo has an open job of an approved estimate");
  await h.go(`/estimate/${withEst.estimateId}`);
  await objMore(p, "estimate-screen", "est-act-change-order", { confirm: false });
  h.expect(await waited(tid("chg-sheet").waitFor({ timeout: 6000 })), "«⋯ → Изменить заказ» of the estimate opens the sheet");
  h.expect(p.url().includes(`/job/${withEst.id}`), "on the estimate's job");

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
  // #3744 (founder: «Да показывать сумму»): the tech sees the sum ONLY at the client's signature — «Итого +$X» over the pad
  h.expect(!(await tid("chg-sheet").innerText()).includes("$"), "the tech: no sum in the sheet before the signature");
  await tid("chg-way-on_site").click();
  await tid("chg-sign-total").waitFor({ timeout: 3000 });
  h.expect(/^Total\s*\+\$/.test(await tid("chg-sign-total").innerText()), "the tech: at the signature the client sees «Total +$X» (the client's language)");
  h.expect((await p.getByTestId("chg-way-link").locator("visible=true").count()) === 0, "the tech: no «Отправить ссылку клиенту» (the page shows the sums)");
  await tid("chg-way-manual").click();
  const del = p.locator('[data-testid^="chg-line-del-"]').locator("visible=true").first();
  h.expect(await del.isVisible(), "the tech: a wrong line goes by its trash");
  await h.shot("tech");
  await del.click();
  h.expect(await waited(p.getByTestId("chg-lines").locator("visible=true").first().waitFor({ state: "detached", timeout: 3000 })), "the tech: the line is gone");
  await h.seed("octo.role.v1", "director");

  // С18 (#3868) — a completed job (demo j4 is «Завершена») takes change orders
  await h.go("/job/j4");
  await tid("job-screen-create").waitFor({ timeout: 8000 });
  await openPlus();
  h.expect((await p.getByTestId("job-create-changeOrder").locator("visible=true").count()) === 1, "С18: a completed job — «＋ → Изменить заказ» is there");
  // #5522 — …and the client's «yes» passes: the final is paid — a new invoice; the final and the job's status as they were
  const raw4 = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  raw4.db.invoices = raw4.db.invoices.map((i) => (i.id === "i2" ? { ...i, paidCents: i.totalCents } : i));
  await h.seed("octo.db.v5", raw4);
  const paid = { fin: raw4.db.invoices.find((i) => i.id === "i2").totalCents, sum: raw4.db.jobs.find((j) => j.id === "j4").amountCents, ids: raw4.db.changeOrders.map((c) => c.id) };
  await h.go("/job/j4");
  await tid("job-screen-create").waitFor({ timeout: 8000 });
  await openPlus();
  await tid("job-create-changeOrder").click();
  await tid("chg-from-catalog").click();
  await p.locator('[data-testid^="chg-cat-"]').locator("visible=true").first().click();
  await tid("chg-lines").waitFor({ timeout: 4000 });
  await tid("chg-add").click();
  await sheetGone(p);
  const agreed = () => p.waitForFunction((ids) => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.changeOrders ?? []).some((c) => c.jobId === "j4" && c.status === "approved" && !ids.includes(c.id)), paid.ids, { timeout: 4000 });
  h.expect(await waited(agreed()), "#5522: a completed job — «Клиент согласился» is taken");
  const db4 = await h.db();
  const co4 = db4.changeOrders.find((c) => c.jobId === "j4" && !paid.ids.includes(c.id));
  const j4 = db4.jobs.find((j) => j.id === "j4");
  h.expect(co4 && db4.invoices.find((i) => i.id === co4.billedInvoiceId)?.totalCents === co4.amountCents, "#5522: a new invoice of its sum");
  h.expect(db4.invoices.find((i) => i.id === "i2").totalCents === paid.fin, "#5522: the paid final is not changed");
  h.expect(j4.status === "done" && j4.amountCents === paid.sum + co4?.amountCents, "#5522: the job's sum grew, it is still completed");
  await h.shot("done-job-added");

  // С18 — «Да, выполнена» with a draft change order: one warning (j2 going, its only visit paid — as spec 65)
  await p.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
    const j = raw.db.jobs.find((x) => x.id === "j2");
    raw.db.jobs = raw.db.jobs.map((x) => (x.id === "j2" ? { ...x, status: "in_progress" } : x));
    raw.db.visits = [...raw.db.visits.filter((v) => v.jobId !== "j2"), { id: "e2e3196", jobId: "j2", propertyId: j.propertyId, kind: "install", techId: "m-ivan", assigneeIds: ["m-ivan"], start: new Date(Date.now() - 5 * 3600_000).toISOString(), durationMin: 60, step: "paid", scope: [], checklist: [], photos: [], amountDueCents: 0 }];
    raw.db.changeOrders = [...(raw.db.changeOrders ?? []), { id: "co-e2e3196", jobId: "j2", seq: 1, number: "CO-0091", status: "draft", lines: [{ id: "l1", name: "Extra outlet", group: "labor", quantity: 1, unitPriceCents: 9000 }], amountCents: 9000, taxCents: 0 }];
    localStorage.setItem("octo.db.v5", JSON.stringify(raw));
  });
  await h.go("/job/j2");
  await tid("job-next-close").waitFor({ timeout: 8000 });
  await tid("job-next-close").click();
  await tid("job-done-co-ask").waitFor({ timeout: 4000 });
  h.expect(/Завершить, не согласовав изменения заказа\?[\s\S]*Не согласованы изменения заказа: 1/.test(await tid("job-done-co-ask").innerText()), "С18: «Завершить, не согласовав изменения заказа?» · «Не согласованы изменения заказа: 1»");
  await h.shot("done-unagreed");
  await tid("job-done-co-open").click();
  h.expect(await waited(p.waitForURL(/\/change-order\/co-e2e3196/, { timeout: 5000 })), "С18: «Открыть» opens the draft");
  h.expect((await h.db()).jobs.find((j) => j.id === "j2").status !== "done", "С18: «Открыть» — the job is not completed");
  await h.go("/job/j2");
  await tid("job-next-close").waitFor({ timeout: 8000 });
  await tid("job-next-close").click();
  await tid("job-done-co-ask").waitFor({ timeout: 4000 });
  await tid("job-done-co-anyway").click();
  const done = () => p.waitForFunction(() => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.jobs?.find((j) => j.id === "j2")?.status === "done", null, { timeout: 4000 });
  h.expect(await waited(done()), "С18: «Завершить всё равно» completes the job");
  h.expect((await h.db()).changeOrders.find((c) => c.id === "co-e2e3196").status === "draft", "С18: the draft stays a draft");
};
