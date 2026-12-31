/**
 * e2e 3197 — the card «Изменение заказа №N» (#3131 В3б; spec 82 §7), every view, by testID:
 * - the row in the job's «Сметы» opens the card; the card says its status (icon + word), CO-number and how the client agreed,
 *   its lines and «Итого +$X»; «Связано» — the main estimate (none on a job without one);
 * - approved: the main step «PDF клиенту»; a draft: «Подпись клиента» (the whole sheet in the client's language: what, the lines,
 *   «Total +$X», #3744) → approved; another draft: «⋯ → Удалить черновик» with «Вернуть» (rule 5);
 * - sent, the office: «Клиент согласился» (by phone) → approved, «Вернуть»; «Клиент отказался» beside it (#5522) with one line of why;
 * - spec 82 §4.3: a sent one, «Клиент отказался» (the office) with one line of why → declined; «Вернуть» → sent again;
 * - the tech: no sums — «Кол-во: N» on a line (#3754 brings the unit), no «Итого», no main step.
 */
const { objSection, objMore, objMoreHas, objHead } = require("../objectScreen.cjs");
const { pressUndo } = require("../gutters.cjs");
const { waited } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const KEY = "octo.db.v5";

  // the demo's approved change order of j4 (seed): its row in «Сметы» opens the card
  await h.go("/job/j4");
  await objSection(p, "job-screen", "money");
  await tid("job-co-co-demo-1").click();
  await tid("co-lines").waitFor({ timeout: 6000 });
  h.expect(p.url().includes("/change-order/co-demo-1"), "the row opens the card");
  // #4822 (DS §12.13.0 п.2): «Изменение заказа · CO-0001 · ✓ Согласовано устно» over the name; under it the facts — the sum first, how
  const head = await objHead(p, "co-screen", "co-head");
  h.expect(/Согласовано устно/.test(head.status) && head.row && head.sep && head.above && !head.statusUnder, `the status in the kind line over the name (${JSON.stringify(head)})`);
  h.expect(head.kicker.includes("CO-0001"), `the number over the name (${head.kicker})`);
  // #3975: the number is in the line over the name, not twice; the status not repeated under the name
  h.expect(/^\+\$180\.00/.test(head.fact) && !head.fact.includes("CO-0001") && !/Одобрено/.test(head.fact) && !/Согласовано устно/i.test(head.fact) && /Robert Chen/.test(head.fact) && head.factUnder, `the line under the name: the sum first, how (${head.fact})`);
  h.expect((await tid("co-lines").innerText()).includes("Ceiling paint, 1 room"), "the lines");
  h.expect((await p.getByText("+$180.00", { exact: true }).locator("visible=true").count()) >= 1, "«Итого +$180.00»");
  h.expect((await tid("co-main").innerText()).includes("PDF клиенту"), "approved: the main step «PDF клиенту»");
  // j4 has no estimate: «Связано» has nothing to say and is not drawn (rule 12: an empty group is not drawn)
  h.expect((await p.getByTestId("co-related").locator("visible=true").count()) === 0, "no estimate — no «Связано»");
  await h.shot("approved");

  // a draft: the main step «Подпись клиента» (no «Отправить» until a link can be handed over, #3765); signed — approved
  // the store's state with one more change order — written from a page without the app (h.seed, CHECKS §9 №12)
  {
    const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    raw.db.changeOrders.push({ id: "co-e2e-draft", jobId: "j1", seq: 2, number: "CO-0002", lines: [{ id: "l", name: "Trim touch-up", quantity: "2", unitPriceCents: 4500 }], amountCents: 9000, taxCents: 0, status: "draft" });
    await h.seed(KEY, raw);
  }
  await h.go("/change-order/co-e2e-draft");
  await tid("co-lines").waitFor({ timeout: 6000 });
  h.expect((await tid("co-main").innerText()).includes("Подпись клиента"), "a draft: the main step «Подпись клиента»");
  h.expect(/Клиенту ещё не показан/i.test(await tid("co-screen-subtitle-text").innerText()), "a draft says it is not shown yet");
  await h.shot("draft");
  // «Подпись клиента»: the whole sheet in the client's language (en) — the lines and «Total +$X» (#3744, rule 7)
  await tid("co-main").click();
  await tid("co-sign").waitFor({ timeout: 4000 });
  await tid("co-sign").click({ trial: true }); // the sheet has come up and stands still (nothing is pressed)
  const signText = await tid("co-sign").innerText();
  h.expect(signText.includes("Change order #2") && signText.includes("Trim touch-up") && /Total\s*\+\$90\.00/.test(signText), `the signature sheet: what, the lines, «Total +$90.00» in the client's language (${signText})`);
  h.expect(!/Подписать|Клиент расписывается/.test(signText), "nothing of the app's language on the client's sheet (rule 7)");
  await h.shot("sign");
  // #5161: E-SIGN consent first here too — before it no field and no button; closed and opened again, it is off again
  const seen = (id) => p.getByTestId(id).locator("visible=true").count();
  h.expect((await seen("signature-pad")) === 0 && (await seen("signature-confirm")) === 0, "before the consent: no signature field, no button");
  h.expect(/Turn on the consent/.test(signText), "before the consent: the line says to turn it on, in the client's language (en)");
  await tid("co-consent").click();
  await tid("signature-pad").waitFor({ timeout: 4000 });
  await tid("signature-confirm").scrollIntoViewIfNeeded();
  await h.shot("sign-consent");
  await tid("sheet-close").click();
  await p.getByTestId("co-sign").locator("visible=true").first().waitFor({ state: "detached", timeout: 4000 });
  await tid("co-main").click();
  await tid("co-consent").waitFor({ timeout: 4000 });
  h.expect((await seen("signature-pad")) === 0, "opened again: the consent is off, no field");
  await tid("co-consent").click();
  await tid("signature-pad").waitFor({ timeout: 4000 });
  const pad = p.getByLabel(/расписывается|signs here|подпись за компанию|signature for the company/i).last();
  await pad.scrollIntoViewIfNeeded();
  const bb = await pad.boundingBox();
  await p.mouse.move(bb.x + 30, bb.y + 60);
  await p.mouse.down();
  for (let i = 0; i < 20; i++) await p.mouse.move(bb.x + 30 + i * 10, bb.y + 60 - Math.sin(i / 2) * 30);
  await p.mouse.up();
  await tid("signature-confirm").click();
  h.expect(await waited(p.waitForFunction(([k]) => JSON.parse(localStorage.getItem(k)).db.changeOrders.find((c) => c.id === "co-e2e-draft")?.status === "approved", [KEY], { timeout: 4000 })), "signed on site: approved");
  h.expect(await waited(tid("co-screen-subtitle-text").filter({ hasText: /Подпись клиента на месте/i }).waitFor({ timeout: 4000 })), "the card says «Подпись клиента на месте»");

  // another draft: «⋯ → Удалить черновик» — gone, «Вернуть» brings it back
  {
    const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    raw.db.changeOrders.push({ id: "co-e2e-draft2", jobId: "j1", seq: 3, number: "CO-0004", lines: [{ id: "l", name: "Caulk", quantity: "1", unitPriceCents: 1500 }], amountCents: 1500, taxCents: 0, status: "draft" });
    await h.seed(KEY, raw);
  }
  await h.go("/change-order/co-e2e-draft2");
  await tid("co-lines").waitFor({ timeout: 6000 });
  await objMore(p, "co-screen", "co-act-delete");
  const gone = (has) => p.waitForFunction(([k, has]) => (JSON.parse(localStorage.getItem(k)).db.changeOrders ?? []).some((c) => c.id === "co-e2e-draft2") === has, [KEY, has], { timeout: 4000 });
  h.expect(await waited(gone(false)), "«Удалить черновик»: the draft is gone");
  await pressUndo(p, "Черновик удалён");
  h.expect(await waited(gone(true)), "«Вернуть»: the draft is back (rule 5)");

  // spec 82 §4.3: «⋯ → Клиент отказался» (the office) on a sent one — one line of why; «Вернуть» brings it back as sent (rule 5)
  {
    const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    raw.db.changeOrders.push({ id: "co-e2e-sent", jobId: "j1", seq: 4, number: "CO-0005", lines: [{ id: "l", name: "Door trim", quantity: "1", unitPriceCents: 6000 }], amountCents: 6000, taxCents: 0, status: "sent" });
    await h.seed(KEY, raw);
  }
  await h.go("/change-order/co-e2e-sent");
  await tid("co-lines").waitFor({ timeout: 6000 });
  h.expect((await tid("co-main").innerText()).includes("Клиент согласился"), "sent, the office: the main step «Клиент согласился» (by phone)");
  // #5522: the client's «no» stands beside his «yes», in one row, not in «⋯»
  const yes = await tid("co-main").boundingBox(), no = await tid("co-no").boundingBox();
  h.expect(!!yes && !!no && Math.abs(yes.y - no.y) < 2 && no.x < yes.x, `«Клиент отказался» in one row with «Клиент согласился» (${JSON.stringify([yes, no])})`);
  h.expect(!(await objMoreHas(p, "co-screen", "co-act-decline")), "…and not twice: not in «⋯»");
  await h.shot("answers");
  await tid("co-no").click();
  await tid("co-decline").waitFor({ timeout: 4000 });
  await tid("co-decline").getByRole("textbox").fill("Too expensive");
  await h.shot("decline");
  await tid("co-decline-save").click();
  const st = (want) => p.waitForFunction(([k, want]) => JSON.parse(localStorage.getItem(k)).db.changeOrders.find((c) => c.id === "co-e2e-sent")?.status === want, [KEY, want], { timeout: 4000 });
  h.expect(await waited(st("declined")), "«Клиент отказался»: declined");
  await pressUndo(p, "Отказ клиента записан");
  h.expect(await waited(st("sent")), "«Вернуть»: sent again (rule 5)");
  // the client said «yes» by phone: «Клиент согласился» — approved, «Вернуть» — sent again
  await h.go("/change-order/co-e2e-sent");
  await tid("co-main").waitFor({ timeout: 6000 });
  await tid("co-main").click();
  h.expect(await waited(st("approved")), "«Клиент согласился»: approved");
  await pressUndo(p, "Согласие клиента записано");
  h.expect(await waited(st("sent")), "«Вернуть»: sent again (rule 5)");

  // a closed job (j4, closed on the server — Job.closed; a completed one takes change orders since #3868): the server refuses
  // writing (job_closed) — no step that writes, only the PDF (code review К1 п.1)
  {
    const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    raw.db.jobs = raw.db.jobs.map((j) => (j.id === "j4" ? { ...j, closed: true } : j));
    raw.db.changeOrders.push({ id: "co-e2e-closed", jobId: "j4", seq: 5, number: "CO-0006", lines: [{ id: "l", name: "Shelf", quantity: "1", unitPriceCents: 3000 }], amountCents: 3000, taxCents: 0, status: "draft" });
    await h.seed(KEY, raw);
  }
  await h.go("/change-order/co-e2e-closed");
  await tid("co-lines").waitFor({ timeout: 6000 });
  h.expect((await p.getByTestId("co-main").locator("visible=true").count()) === 0, "a closed job: no main step");
  h.expect(!(await objMoreHas(p, "co-screen", "co-act-delete")) && !(await objMoreHas(p, "co-screen", "co-act-agree")), "a closed job: no «Клиент согласился», no «Удалить»");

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
  h.expect((await tid("co-main").innerText()).includes("Подпись клиента"), "the tech, a spoken «yes»: the client's signature can still be added (spec 82 §4.3)");
  h.expect((await p.getByTestId("co-related").locator("visible=true").count()) === 0, "the tech: no «Связано» to the estimate (the office's)");
  h.expect(!(await p.locator("body").innerText()).includes("$270"), "the tech: no total, no sum in the status line");
  await h.shot("tech");
  await h.seed("octo.role.v1", "director");
};
