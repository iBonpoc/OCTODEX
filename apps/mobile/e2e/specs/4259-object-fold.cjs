/**
 * e2e 4259 — the one top of an object screen, PR1: the estimate (DS §12.13.0 «Что в «⌄»», «Порядок «⋯»»; #4259). Every view.
 * - «Связано» of the row of actions (#4822 п.Б; was «⌄» after the name) opens the one panel `est-fold`: the related things only (the
 *   address in full, the lead) — no Контакты, no Адреса; no title repeated in it, no «Свернуть»; a second press folds it;
 * - the contact row is the name with the circles call · SMS · route; the address is not in the row;
 * - «Направление» is a row of the estimate's facts group (`est-facts`, #4822 п.2), not in «⌄»;
 * - «Маржа не посчитана ›» — a row of the same group for the director; it opens the editor on the first line with
 *   no cost — its «Себестоимость» field open (crm review); the technician sees no margin at all.
 * - PR2, the job JOB-0001: «⌄» opens `job-fold` — Контакты, Адреса, «Сведения» with the team and «Тип работы · Метки · Направление»
 *   (they left the overview); the street stays under the name in the contact row (the crew checks the house); «⋯» has no number;
 *   the technician sees no profit.
 * - PR3, the visit V1: «⌄» opens `visit-fold` — Контакты, Адреса, «Сведения» (when, crew); the street stays in the contact row and the
 *   access note stays on the screen.
 * - PR4, the invoice INV-0102: the contact row says «Клиент» (no phone, no address); «⌄» opens `invoice-fold` — Контакты, Адреса,
 *   Связано (the job; the client is the row), Сведения (sent, due, reminded) — the quiet line at the end left the body.
 * - PR5, the client CLT-0001: the contact row (phone, ☎ · SMS · route) instead of the row of five icons; the status in the kind
 *   line over the name (#4822); «⌄» — the client's panel (contacts, addresses, facts), no «Свернуть»; «Замер» is not on the screen (it is in «＋»).
 * - PR6, the lead l1: the contact row `lead` is the phone with the circles call · SMS · route (no row of four words); «⌄» opens
 *   `lead-fold` — Контакты (phone, mail), Адреса (the lead's address with its route), «Сведения» — «Кто ведёт» (moved from «Обзор»,
 *   once on the screen); «⋯»: «Статус» first group, «Закрыть лид» last, red.
 * Finds things by testID; waits on what it checks.
 */
const { objHead } = require("../objectScreen.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();
  // where a row is: inside the «⌄» panel `fold` or on the page (a shut «⌄» clips its panel to 0 but keeps it in the DOM — so «in the
  // panel» is checked by the tree, not by a hit test, which the CI's fonts moved: #4271 red on all six views)
  const inFold = (id, fold) =>
    p.evaluate(([id, fold]) => { const all = [...document.querySelectorAll(`[data-testid="${id}"]`)]; return { all: all.length, fold: all.filter((el) => el.closest(`[data-testid="${fold}"]`)).length }; }, [id, fold]);

  await h.go("/estimate/e6");
  await p.locator('[data-testid="est-contact"], [data-testid="est-bar"]').locator("visible=true").first().waitFor({ timeout: 8000 });
  for (const c of ["call", "sms", "map"]) h.expect((await count(`est-contact-${c}`)) === 1, `the contact row: the ${c} circle`);
  if ((await count("est-contact")) > 0) h.expect(!/Ocean Park/.test(await tid("est-contact").innerText()), "the address is not in the contact row");
  // #4822 п.2: «Направление» — a row of the estimate's facts group (one frame with «Маржа не посчитана»)
  h.expect((await p.locator('[data-testid="est-facts"] [data-testid="dir-row"]').locator("visible=true").count()) === 1, "«Направление» — a row of the estimate's facts");
  await p.locator('[data-testid="est-facts"] [data-testid="est-margin-missing"]').locator("visible=true").first().waitFor({ timeout: 5000 });

  // «⌄» → the one panel
  await tid("est-act-related").click();
  await tid("est-fold").waitFor({ timeout: 5000 });
  // #4822 п.Б (design review): «Связано» is the related things only — no phones, no places with a route (the contact row / the bar has them)
  h.expect((await count("est-fold-people")) === 0 && (await count("est-fold-places")) === 0, "no Контакты, no Адреса in «Связано»");
  h.expect(/Ocean Park/.test(await tid("related-property").innerText()), "the address — a related row, in full");
  h.expect((await count("related-lead")) === 1, "the lead — a related row");
  const panel = await tid("est-fold").innerText();
  h.expect(!/Carpet, railing, bulb, haul-away/.test(panel), "the title is not repeated in «⌄»");
  h.expect(!/Направление|Маржа/.test(panel), "no direction, no margin in «⌄»");
  h.expect((await count("estimate-head-collapse")) === 0, "no «Свернуть» in «⌄»");
  await h.shot("fold");
  await tid("est-act-related").click();
  // folded: the panel's frame is 0 high (as e2e 4198)
  await p.waitForFunction(() => { const el = document.querySelector('[data-testid="estimate-head-panel"]'); return !el || el.getBoundingClientRect().height === 0 || getComputedStyle(el.parentElement).height === "0px"; }, null, { timeout: 5000 });

  // «Маржа не посчитана ›» → the editor, the first line without a cost open (its cost field in view)
  {
    // the demo's EST-0006 has lines without a cost (the director sees «Маржа не посчитана»)
    await tid("est-margin-missing").click();
    await p.locator('[data-testid^="est-cost-"]').locator("visible=true").first().waitFor({ timeout: 8000 });
    h.expect(/\/estimate\/new\?id=e6&noCost=1/.test(p.url()), `the editor of the estimate (${p.url()})`);
    await h.shot("no-cost");
  }

  // the technician: no margin at all
  await h.seed("octo.role.v1", "tech");
  await h.go("/estimate/e6");
  await tid("est-act-related").waitFor({ timeout: 8000 });
  h.expect((await p.locator('[data-testid^="est-margin"]').count()) === 0 && !/маржа/i.test(await tid("estimate-screen-subtitle").innerText()), "the technician sees no margin");

  // PR2 — the job (director)
  await h.seed("octo.role.v1", "director");
  await h.go("/job/j1");
  await p.locator('[data-testid="job-contact"], [data-testid="job-bar"]').locator("visible=true").first().waitFor({ timeout: 8000 }); // 390: the bottom bar (#4692)
  if ((await count("job-contact")) > 0) h.expect(/Oak Grove/.test(await tid("job-contact").innerText()), "the job: the street stays under the name");
  for (const c of ["call", "sms", "map"]) h.expect((await count(`job-contact-${c}`)) === 1, `the job's row: the ${c} circle`);
  for (const id of ["job-team", "job-kind"]) {
    const w = await inFold(id, "job-fold");
    h.expect(w.all === w.fold, `${id}: left the overview — only in «⌄» (${JSON.stringify(w)})`);
  }
  await tid("job-head-toggle").click();
  await tid("job-fold").waitFor({ timeout: 5000 });
  for (const g of ["people", "places", "facts"]) h.expect((await count(`job-fold-${g}`)) === 1, `the job's «⌄»: ${g}`);
  h.expect((await inFold("job-team", "job-fold")).fold === 1 && (await inFold("job-kind", "job-fold")).fold === 1, "the team and «Тип работы · Метки · Направление» in «⌄»");
  h.expect(!/Bathroom remodel/.test(await tid("job-fold").innerText()), "the job's title is not repeated in «⌄»");
  await h.shot("job-fold");
  await require("../sheet.cjs").pressEscUntilClosed(p, tid("job-head-details")); // the job's «⌄» is a sheet (#5105)
  await tid("job-screen-more").getByRole("button").first().click();
  await tid("menu-items").waitFor({ timeout: 3000 });
  h.expect(!/JOB-0001|Номер/.test(await tid("menu-items").innerText()), "the job's «⋯» has no number (#4259)");
  await require("../sheet.cjs").pressEscUntilClosed(p, tid("menu-items"));

  // the technician: no profit on the job
  await h.seed("octo.role.v1", "tech");
  await h.go("/job/j1");
  await p.locator('[data-testid="job-contact"], [data-testid="job-bar"]').locator("visible=true").first().waitFor({ timeout: 8000 }); // 390: the bottom bar (#4692)
  h.expect((await p.getByTestId("job-profit").count()) === 0, "the technician sees no profit on the job");

  // PR3 — the visit (director)
  await h.seed("octo.role.v1", "director");
  await h.go("/visit/v1");
  // #5105: the street is in the bar's hint on a phone, in the client's row on a wide screen
  const at = h.layout.width === 390 ? "visit-bar-hint" : "visit-contact";
  await tid(at).waitFor({ timeout: 8000 });
  h.expect(/Oak Grove/.test(await tid(at).innerText()), "the visit: the street stays on the screen");
  await tid("visit-head-toggle").click();
  await tid("visit-fold").waitFor({ timeout: 5000 });
  for (const g of ["people", "places", "facts"]) h.expect((await count(`visit-fold-${g}`)) === 1, `the visit's «⌄»: ${g}`);
  // the office: «Когда и кто» (its sheets) is the panel's «Сведения» — moved, not repeated in the body (design review PR3)
  h.expect(/Когда и кто/.test(await tid("visit-fold-facts").innerText()), "the office's «Когда и кто» in «⌄»");
  const body = await tid("visit-screen").evaluate((el) => (el.innerText.match(/Когда и кто/g) || []).length);
  h.expect(body === 0, `«Когда и кто» not repeated in the body — the «⌄» is a sheet over it (${body})`);
  // «Связано»: the job and the job's estimate (design- and crm-review PR3)
  h.expect((await count("related-job")) === 1 && (await count("related-estimate")) === 1, "the visit's «Связано»: the job and its estimate");
  await h.shot("visit-fold");
  await require("../sheet.cjs").pressEscUntilClosed(p, p.getByTestId("visit-head-details").locator("visible=true").first()); // the «⌄» sheet shut before «⋯»
  // main red after #4275 (CHECKS §9 №167): «Перенести» is never only in the folded «⌄» — the office has it as the step or in «⋯»
  {
    const { visitHas } = require("../visitScreen.cjs");
    const step = await count("visit-main-reschedule");
    h.expect(step === 1 || (await visitHas(p, "visit-act-reschedule")), "the office: «Перенести» as the step or in «⋯»");
  }
  // the technician: the window and the crew as rows, no estimate (money)
  await h.seed("octo.role.v1", "tech");
  await h.go("/visit/v1");
  await tid("visit-head-toggle").click();
  await tid("visit-fold").waitFor({ timeout: 5000 });
  h.expect((await inFold("visit-fold-when", "visit-fold")).fold === 1 && (await inFold("visit-fold-crew", "visit-fold")).fold === 1, "the technician: the window and the crew in «⌄»");
  h.expect((await count("related-estimate")) === 0, "the technician: no estimate in «Связано»");

  // PR4 — the invoice (director)
  await h.seed("octo.role.v1", "director");
  await h.go("/invoice/i2");
  await p.locator('[data-testid="invoice-contact"], [data-testid="invoice-bar"]').locator("visible=true").first().waitFor({ timeout: 8000 }); // 390: the bottom bar (#4692)
  if ((await count("invoice-contact")) > 0) h.expect((await tid("invoice-contact").innerText()).trim().split("\n").pop() === "Клиент", "the invoice's row says «Клиент»");
  for (const c of ["call", "sms", "map"]) h.expect((await count(`invoice-contact-${c}`)) === 1, `the invoice's row: the ${c} circle`);
  // #5105: «⌄» of the invoice is a sheet — shut, nothing of it stands on the page
  const shut = await inFold("invoice-next", "invoice-fold");
  h.expect(shut.all === 0, `the dates are in «⌄» only (${JSON.stringify(shut)})`);
  await tid("invoice-head-toggle").click();
  await tid("invoice-fold").waitFor({ timeout: 5000 });
  const nx = await inFold("invoice-next", "invoice-fold");
  h.expect(nx.all === 1 && nx.fold === 1, `the dates are in the sheet (${JSON.stringify(nx)})`);
  for (const g of ["people", "places", "facts"]) h.expect((await count(`invoice-fold-${g}`)) === 1, `the invoice's «⌄»: ${g}`);
  h.expect((await inFold("invoice-fold-due", "invoice-fold")).fold === 1, "«Срок …» in «⌄»");
  // 390 (#4692): no client row on the card (its bottom bar holds the circles) — the client is a «Связано» row there
  if ((await count("invoice-contact")) > 0) h.expect((await inFold("related-customer", "invoice-fold")).all === 0, "the client is not repeated in «Связано»");
  await h.shot("invoice-fold");

  // PR5 — the client (director)
  await h.go("/client/c1");
  // 390: the card's bottom bar (#4692) holds the circles; 820/1280: the client's row
  await p.locator('[data-testid="client-contact"], [data-testid="client-bar"]').locator("visible=true").first().waitFor({ timeout: 8000 });
  for (const c of ["call", "sms", "map"]) h.expect((await count(`client-contact-${c}`)) === 1, `the client's row: the ${c} circle`);
  h.expect((await count("client-screen-actions")) === 0 && (await count("client-measure")) === 0, "no row of five icons, no «Замер» on the screen");
  {
    // #4822 (DS §12.13.0 п.2): the status in the kind line over the name «Клиент · CLT-0001 · ◷ Активный», not a line under it
    const hd = await objHead(p, "client-screen", "client-header");
    h.expect(/Активный/.test(hd.status) && hd.row && hd.above && !hd.statusUnder, `the client's status in the kind line over the name (${JSON.stringify(hd)})`);
  }
  await tid("client-header-toggle").click();
  await tid("client-details").waitFor({ timeout: 5000 });
  h.expect((await count("client-header-collapse")) === 0, "the client's «⌄» — no «Свернуть»");
  await h.shot("client-fold");
  // PR6 — the lead (director)
  await h.seed("octo.role.v1", "director");
  await h.go("/lead/l1");
  // #4692 (SPEC 18.12): on a phone the lead's Call · Text · Route are the card's bottom bar (no phone on the card); 820/1280 keep the row
  const phone = h.layout.width < 820;
  await tid(phone ? "lead-bar" : "lead").waitFor({ timeout: 8000 });
  if (phone) h.expect((await count("lead")) === 0, "390: no contact row on the card — the bar holds Call · Text · Route");
  else h.expect(/555-0170/.test(await tid("lead").innerText()), "the lead's contact row: the phone (the name is the big title)");
  for (const c of ["call", "sms", "map"]) h.expect((await count(`lead-${c}`)) === 1, `the lead's ${phone ? "bar" : "row"}: ${c}`);
  h.expect((await count("lead-mail")) === 0, "no row of four words: the mail is in «⌄»");
  {
    // #4822: the lead's status in the kind line over the name, not a line under it (design review PR6: the status is seen)
    const hd = await objHead(p, "lead-screen", "lead-header");
    h.expect(/Новый/.test(hd.status) && hd.row && hd.above && !hd.statusUnder, `the lead's status in the kind line over the name (${JSON.stringify(hd)})`);
  }
  h.expect((await count("lead-work")) === 0, "«Кто ведёт» is not in «Обзор»");
  await tid("lead-header-toggle").click();
  await tid("lead-fold").waitFor({ timeout: 5000 });
  for (const g of ["people", "places", "facts"]) h.expect((await count(`lead-fold-${g}`)) === 1, `the lead's «⌄»: ${g}`);
  {
    const w = await inFold("lead-work", "lead-fold");
    h.expect(w.all === 1 && w.fold === 1, `«Кто ведёт» — once, in «⌄» (${JSON.stringify(w)})`);
  }
  h.expect((await count("lead-fold-mail")) === 1 && (await count("lead-fold-phone-0-call")) === 1, "the lead's phone and mail in «⌄»");
  h.expect(/Ventura/.test(await tid("lead-fold-places").innerText()), "the lead's address in «⌄»");
  h.expect(/Thumbtack/.test(await tid("lead-fold-facts").innerText()), "«Сведения»: the source");
  h.expect(!/Water heater is leaking/.test(await tid("lead-fold").innerText()), "the request is not in «⌄»");
  await h.shot("lead-fold");
  await require("../sheet.cjs").pressEscUntilClosed(p, tid("lead-fold"));
  // #4283: 1280 — no summary, so the right 360 is kept empty: the lead's contact row ends where the other screens' left column ends
  if (h.layout.width >= 1280) {
    const room = await tid("lead-screen-room").boundingBox();
    const card = await tid("lead-request").boundingBox();
    const row = await tid("lead").boundingBox(); // 1280: the contact row (the bar is a phone's)
    h.expect(room && room.width >= 359 && card.x + card.width <= room.x + 0.5 && row.x + row.width <= room.x + 0.5, `the lead at 1280: the request and the row left of the empty 360 (${JSON.stringify({ room, card: card.x + card.width, row: row.x + row.width })})`);
  } else h.expect((await p.getByTestId("lead-screen-room").count()) === 0, "390 / 820: no empty room on the right");
  await tid("lead-screen-more").getByRole("button").first().click();
  await tid("menu-items").waitFor({ timeout: 3000 });
  const items = await p.locator('[data-testid="menu-items"] [data-testid^="lead-"]').evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height > 0).map((e) => e.dataset.testid));
  h.expect(items[items.length - 1] === "lead-act-close", `«Закрыть лид» last (${items.join(", ")})`);
  await require("../sheet.cjs").pressEscUntilClosed(p, tid("menu-items"));
};
