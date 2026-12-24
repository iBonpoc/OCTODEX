/**
 * e2e 3849 — «Изменение заказа» on the job's «Обзор» (#3849, decision #3848; spec 82 §14.4, С22), every view, by testID:
 * - none yet, the office may write: one quiet button «＋ Изменить заказ» on «Обзор» opens the same sheet as «＋ → Изменить заказ»;
 * - several: a row each, its own frame (rule 12), the declined one last and without a sum; the office sees up to 3 and
 *   «Все изменения заказа · N» → «Сметы»; by the title the sum of the APPROVED ones with its sign (+$450 + $90 = «+$540»);
 *   «Черновик: 1 · Отправлено, ждут ответа: 1» apart; a row opens the change order's card;
 * - the job's «Новая цена» is said once — in «Сейчас», never in the section;
 * - the tech: the same rows (he finds his own — «Сметы» is hidden from him), no «$» anywhere in the section;
 * - a completed job (j4, the demo's approved change order): the row is there and the button to add too (#3868, decision #3860);
 *   a closed one (the server's jobs.status 'closed', Job.closed): the row, no button to add (change_order_job_closed).
 */
const { sheetGone, waited } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();
  const KEY = "octo.db.v5";

  // none yet: the button opens the sheet of this job
  await h.go("/job/j1");
  await tid("job-section-overview").waitFor({ timeout: 8000 });
  h.expect(await waited(tid("job-ov-co-add").waitFor({ timeout: 4000 })), "no change order: «＋ Изменить заказ» on «Обзор»");
  h.expect((await count("job-ov-co")) === 0, "no change order: no section, the button only");
  await h.shot("none");
  await tid("job-ov-co-add").getByRole("button").first().click();
  h.expect(await waited(tid("chg-sheet").waitFor({ timeout: 4000 })), "the button opens the «Изменение заказа» sheet");
  await tid("sheet-close").click();
  await sheetGone(p);

  // several: seeded on the device (h.seed, CHECKS §9 №12)
  {
    const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    const one = (id, seq, status, cents) => ({ id, jobId: "j1", seq, number: `CO-00${seq}0`, lines: [{ id: `l-${id}`, name: "Trim touch-up", quantity: "1", unitPriceCents: cents }], amountCents: cents, taxCents: 0, status });
    raw.db.changeOrders = (raw.db.changeOrders ?? []).filter((c) => c.jobId !== "j1");
    raw.db.changeOrders.push(one("co-e2e-d", 1, "declined", 7000), one("co-e2e-a", 2, "approved", 45000), one("co-e2e-b", 3, "approved", 9000), one("co-e2e-s", 4, "sent", 12000), one("co-e2e-r", 5, "draft", 3000));
    await h.seed(KEY, raw);
  }
  await h.go("/job/j1");
  await tid("job-ov-co").waitFor({ timeout: 8000 });
  h.expect((await count("job-ov-co-add")) === 0, "with rows: no lonely button, the section has its own «＋ Изменить заказ» under the rows");
  h.expect((await count("job-ov-co-more")) === 1, "the office may add more from the section");
  const ids = await p.getByTestId("job-ov-co-rows").locator("visible=true").first().locator('[data-testid^="job-ov-co-co-e2e-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
  h.expect(ids.length === 3 && !ids.includes("job-ov-co-co-e2e-d"), `the office: 3 rows, the declined one (last) under «Все» (${ids.join(",")})`);
  h.expect((await tid("job-ov-co-all").innerText()).includes("Все изменения заказа · 5"), "«Все изменения заказа · 5»");
  h.expect((await tid("job-ov-co-sum").innerText()).trim() === "+$540", `the sum of the approved ones: «+$540» (${await tid("job-ov-co-sum").innerText()})`);
  const marks = await tid("job-ov-co-marks").innerText();
  h.expect(marks.includes("Черновик: 1") && marks.includes("Отправлено, ждёт ответа: 1"), `the marks apart (${marks})`);
  const row = await tid("job-ov-co-co-e2e-a").innerText();
  h.expect(/Изменение заказа №2/.test(row) && row.includes("CO-0020") && row.includes("+$450") && row.includes("Одобрено"), `the row: №, number, sum, status (${row})`);
  h.expect(!(await tid("job-ov-co").innerText()).includes("Новая цена"), "«Новая цена» is not repeated in the section");
  h.expect((await tid("job-now").innerText()).includes("Новая цена"), "«Новая цена» stays in «Сейчас»");
  await tid("job-ov-co").scrollIntoViewIfNeeded();
  await h.shot("several");
  await tid("job-ov-co-all").click();
  h.expect(await waited(tid("job-co-co-e2e-d").waitFor({ timeout: 4000 })), "«Все изменения заказа» opens «Сметы» with all of them");
  await h.go("/job/j1");
  await tid("job-ov-co").waitFor({ timeout: 8000 });
  await tid("job-ov-co-co-e2e-a").click();
  h.expect(await waited(tid("co-lines").waitFor({ timeout: 6000 })), "a row opens the change order's card");
  h.expect(p.url().includes("/change-order/co-e2e-a"), "the card of that change order");

  // the tech: the same rows, no money
  await h.seed("octo.role.v1", "tech");
  await h.go("/job/j1");
  await tid("job-ov-co").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("job-ov-co-rows").locator("visible=true").first().locator('[data-testid^="job-ov-co-co-e2e-"]').count()) === 5, "the tech sees his job's change orders on «Обзор»");
  h.expect(ids.length && (await count("job-ov-co-all")) === 0, "the tech: all of them here (no «Сметы» tab for him)");
  h.expect(!(await tid("job-ov-co").innerText()).includes("$"), "the tech: no «$» in the section");
  h.expect((await count("job-ov-co-sum")) === 0, "the tech: no sum by the title");
  await tid("job-ov-co").scrollIntoViewIfNeeded();
  await h.shot("tech");
  await h.seed("octo.role.v1", "director");

  // a completed job (#3868, decision #3860): the row and the button to add
  await h.go("/job/j4");
  await tid("job-ov-co").waitFor({ timeout: 8000 });
  h.expect((await count("job-ov-co-co-demo-1")) === 1, "completed job: its change order on «Обзор»");
  h.expect((await count("job-ov-co-more")) + (await count("job-ov-co-add")) === 1, "completed job: the button to add is there (#3868)");
  // a closed one (the server's 'closed'): the row, no button to add (change_order_job_closed)
  {
    const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    raw.db.jobs = raw.db.jobs.map((j) => (j.id === "j4" ? { ...j, closed: true } : j));
    await h.seed(KEY, raw);
  }
  await h.go("/job/j4");
  await tid("job-ov-co").waitFor({ timeout: 8000 });
  h.expect((await count("job-ov-co-co-demo-1")) === 1, "closed job: its change order on «Обзор»");
  h.expect((await count("job-ov-co-more")) + (await count("job-ov-co-add")) === 0, "closed job: no button to add");
};
