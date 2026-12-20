/**
 * e2e 384 — the estimate's screen: the client's row, the summary with its step pair and «⋯» (DS §12.13.0, #4015 PR 5; before it —
 * the icon row #2995/#2997 and DS §12.11 #2350), a sent estimate (EST-0006) as the director, every view, by testID:
 * - the client's row `est-contact` (☎ · SMS · маршрут) instead of the icon row; nothing in it sends the estimate;
 * - the summary: «Напомнить» the main step (#4019 — filled), «Подписать здесь» beside it; the days since sending in the line under
 *   the name; the summary stands ABOVE the sections strip and stays on «Подпись на месте» — the strip never moves;
 * - «⋯» of the header: Изменить · PDF · Показать клиенту · Сохранить как шаблон… · Написать на почту · Ссылка · Отозвать ссылку —
 *   the dangerous one last;
 * - «Отозвать ссылку» asks first (the template's confirm), then runs with the toast «Отменить» (rule 5).
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const visible = async (id) => (await p.getByTestId(id).locator("visible=true").count()) > 0;

  await h.go("/estimate/e6");
  await tid("estimate-screen-more").waitFor({ timeout: 8000 });
  // 390: the card's bottom bar (#4692) holds the circles; 820/1280: the client's row
  await p.locator('[data-testid="est-contact"], [data-testid="est-bar"]').locator("visible=true").first().waitFor({ timeout: 5000 });
  h.expect(!(await visible("estimate-screen-actions")) && !(await visible("est-call")) && !(await visible("est-client-sms")), "no icon row under the header");
  for (const id of ["est-contact-call", "est-contact-sms"]) h.expect(await visible(id), `«${id}» is a circle of the client's row`);
  for (const id of ["est-act-sms", "est-act-email", "est-act-copy"]) h.expect((await p.getByTestId(id).count()) === 0, `«${id}» is gone: nothing goes out by one tap`);
  for (const id of ["est-act-edit", "est-act-template", "est-act-revoke", "est-client-mail"]) h.expect(!(await visible(id)), `«${id}» is not on the page (it lives in «⋯»)`);
  // #4093 п.б (founder 11.12): the PDF is the summary's round «PDF», not in «⋯»
  h.expect(await visible("est-pdf"), "«PDF» — the round button in the summary");

  // the step pair in the summary, ABOVE the sections strip; it stays on «Подпись на месте» too, so the strip never moves; no pinned bar
  await tid("est-send").waitFor({ timeout: 3000 });
  h.expect(/Напомнить/.test((await tid("est-send").textContent()) || ""), "a sent estimate: «Напомнить», not «Отправить клиенту»");
  // 390 (#4692): the fact of what next is the bar's hint, not the line under the name
  const subLine = ((await tid("estimate-screen-subtitle").count()) ? await tid("estimate-screen-subtitle").textContent() : "") + " " + ((await tid("est-bar-hint").count()) ? await tid("est-bar-hint").textContent() : "");
  h.expect(/(сегодня|\d+ (день|дня|дней) назад) · не подписана|Без ответа · \d+ (день|дня|дней)|Клиент открыл/i.test(subLine), `the line under the name counts the days since sending (В8): ${subLine}`);
  h.expect((subLine.match(/Отправлена/g) || []).length <= 1, `the status word is said once (#4074): ${subLine}`);
  // 390 (#4692): the bar holds the step; «Подписать здесь» is the strip's tab «Подпись на месте»
  h.expect((await visible("est-sign-here")) || (await visible("estimate-screen-sections-sign")), "«Подписать здесь» is the pair's second (or the strip's tab on a phone), not «⋯»'s");
  const btn = await tid("est-send").boundingBox();
  const sum = await tid("est-summary").boundingBox();
  const secs = await tid("estimate-screen-sections").boundingBox();
  const wide = h.layout.width >= 1280;
  // 390 (#4692): the main step is the bottom bar's yellow button, under everything; 820/1280: in the summary
  const barred = h.layout.width < 820;
  h.expect(btn && sum && secs && (barred ? btn.y > secs.y : btn.y > sum.y && (wide || btn.y < secs.y)), `the main step stands ${barred ? "in the bottom bar" : "in the summary" + (wide ? "" : ", above the sections strip")} (${btn && btn.y} / ${sum && sum.y} / ${secs && secs.y})`);
  await tid("estimate-screen-sections-sign").click();
  await tid("sign-client-doc").waitFor({ timeout: 3000 });
  const secs2 = await tid("estimate-screen-sections").boundingBox();
  h.expect(secs2 && Math.abs(secs2.y - secs.y) < 1, `the sections strip stands still (${secs.y} → ${secs2 && secs2.y})`);
  await tid("estimate-screen-sections-doc").click();
  await tid("est-send").waitFor({ timeout: 3000 });
  h.expect(!(await visible("est-view-actionbar")), "no pinned bar");
  await h.shot("card");

  // «⋯»: one order on every object (#4259, DS §12.13.0 «Порядок «⋯»»): «Изменить» → sending and contact → the rare → the dangerous last
  await tid("estimate-screen-more").getByRole("button").first().click();
  await tid("menu-items").waitFor({ timeout: 3000 });
  const order = await tid("menu-items").evaluate((m) =>
    [...m.querySelectorAll('[role="menuitem"]')].filter((e) => e.getBoundingClientRect().height > 0).map((e) => ({ id: e.getAttribute("data-testid"), y: e.getBoundingClientRect().y })).sort((a, b) => a.y - b.y).map((x) => x.id),
  );
  h.expect(JSON.stringify(order) === JSON.stringify(["est-act-edit", "est-client-mail", "est-act-copy-link", "est-act-client", "est-act-template", "est-act-revoke"]), `the menu: ${order.join(", ")}`);
  await h.shot("menu");

  // «Скопировать ссылку» (#2652): a plain copy — the link is copied, nothing is sent again, the status and the date stay
  await p.context().grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  const before = (await h.db()).estimates.find((x) => x.id === "e6");
  await tid("est-act-copy-link").click();
  await p.waitForFunction(() => /Ссылка скопирована/.test(document.querySelector('[data-testid="toast-text"]')?.textContent || ""), null, { timeout: 4000 });
  const clip = await p.evaluate(() => navigator.clipboard.readText()).catch(() => null);
  if (clip !== null) h.expect(/\/p\/\S+$/.test(clip), `the clipboard holds the client link (${clip})`);
  const after = (await h.db()).estimates.find((x) => x.id === "e6");
  h.expect(after.status === before.status && (after.sentAt ?? null) === (before.sentAt ?? null), "copying the link sends nothing: the status and the date of sending are as before");
  // the menu closed with the pick: open it again for «Отозвать ссылку»
  await tid("estimate-screen-more").getByRole("button").first().click();
  await tid("menu-items").waitFor({ timeout: 3000 });

  // «Отозвать ссылку»: asks first, then runs with «Отменить»
  const revoked = async () => (await h.db()).estimates.find((x) => x.id === "e6").linkRevokedAt ?? null;
  h.expect((await revoked()) === null, "the link is live before");
  await tid("est-act-revoke").click();
  await tid("tpl-confirm-yes").waitFor({ timeout: 3000 });
  h.expect((await revoked()) === null, "nothing revoked before the confirm");
  await tid("tpl-confirm-yes").click();
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="toast-undo"]')].some((e) => e.offsetParent !== null), null, { timeout: 4000 });
  // the store writes a moment later: wait for the saved estimate itself
  await p.waitForFunction(() => !!JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.estimates?.find((x) => x.id === "e6")?.linkRevokedAt, null, { timeout: 4000 });
  await h.shot("revoked");
};
