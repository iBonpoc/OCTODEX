/**
 * e2e 384 — the estimate's screen (#4822 п.Б; before it — DS §12.13.0 #4015 PR 5, the icon row #2995/#2997, DS §12.11 #2350), a sent
 * estimate (EST-0006) as the director, every view, by testID:
 * - the client's row `est-contact` / the bar's Call · Text · Route; nothing in it sends the estimate;
 * - no row of actions (#5105): «Изменить» is the pencil of the top bar, «PDF» a button under the name, «Связано» behind «⌄»;
 *   no «Итого» card, no round «PDF», no tabs;
 * - «Напомнить» the main step (#4019 — filled), the days since sending said; the sum stands in its card `est-money`, not the status;
 *   the on-site signature at the end of the estimate;
 * - «⋯» of the header: Написать на почту · Ссылка · Показать клиенту · Сохранить как шаблон · Отозвать ссылку — the dangerous one last;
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
  for (const id of ["est-contact-call", "est-contact-sms"]) h.expect(await visible(id), `«${id}» is a circle of the client's row`);
  for (const id of ["est-act-sms", "est-act-email", "est-act-copy"]) h.expect((await p.getByTestId(id).count()) === 0, `«${id}» is gone: nothing goes out by one tap`);
  for (const id of ["est-act-template", "est-act-revoke", "est-client-mail"]) h.expect(!(await visible(id)), `«${id}» is not on the page (it lives in «⋯»)`);
  // #5105 (actions.md): no row of actions — the pencil over the name, «PDF» under it, «⌄» of the head
  h.expect(!(await visible("estimate-screen-actions")) && !(await visible("est-act-related")), "no row of actions");
  for (const id of ["est-act-edit", "est-act-pdf", "estimate-head-toggle"]) h.expect((await p.getByTestId(id).locator("visible=true").count()) === 1, `«${id}» is on the screen, once`);
  const title = await tid("screen-title").boundingBox();
  const edit = await tid("est-act-edit").boundingBox();
  const pdf = await tid("est-act-pdf").boundingBox();
  h.expect(edit.y < title.y && pdf.y >= title.y + title.height - 1, `the pencil over the name, «PDF» under it (${edit.y} / ${title.y} / ${pdf.y})`);
  h.expect(!(await visible("est-summary")) && !(await visible("est-pdf")), "no «Итого» card and no round «PDF» (#4822 п.7)");
  h.expect((await p.getByTestId("estimate-screen-sections").count()) === 0, "no «Смета · Подпись на месте» tabs (#4822 п.3)");

  await tid("est-send").waitFor({ timeout: 3000 });
  h.expect(/Напомнить/.test((await tid("est-send").textContent()) || ""), "a sent estimate: «Напомнить», not «Отправить клиенту»");
  // the fact of what next: the bar's hint (390) or the reason under the step (820/1280)
  const subLine = ((await tid("est-bar-hint").count()) ? await tid("est-bar-hint").textContent() : "") + " " + (await p.locator("body").innerText());
  h.expect(/(сегодня|\d+ (день|дня|дней) назад) · не\s+подписана|Без ответа · \d+ (день|дня|дней)|Клиент открыл/i.test(subLine), "the days since sending are said (В8)");
  // the sum once, in its card — not under the name, no status word beside it (#4074, #5105)
  const money = ((await tid("est-money").innerText()) || "").replace(/\s+/g, " ");
  const under = (await tid("estimate-screen-subtitle").textContent()) || "";
  h.expect(/Сумма сметы \$[\d,]+/.test(money) && !/Отправлена/.test(money + under) && !/\$/.test(under), `the sum in its card, not the status (${money} / ${under})`);
  const btn = await tid("est-send").boundingBox();
  const head = await tid("est-money").boundingBox();
  // 390 (#4692): the main step is the bottom bar's yellow button; 820: under the money card; 1280: the right column
  if (h.layout.width >= 1280) {
    const side = await tid("estimate-screen-side").boundingBox();
    h.expect(btn && side && btn.x >= side.x - 1, `1280: the main step stands in the right column (${btn && btn.x} / ${side && side.x})`);
  } else h.expect(btn && head && btn.y > head.y, `the main step stands under the money card or in the bar (${btn && btn.y} / ${head && head.y})`);
  // the on-site signature at the end of the estimate
  await tid("onsite-sign").waitFor({ timeout: 3000 });
  h.expect((await tid("onsite-sign").boundingBox()).y > (await tid("sign-client-doc").boundingBox()).y, "the signature is after the lines, at the end");
  h.expect(!(await visible("est-view-actionbar")), "no pinned bar");
  await h.shot("card");

  // «⋯»: one order on every object (#4259, DS §12.13.0 «Порядок «⋯»»): «Изменить» is the pencil (#5105) → sending and contact → the rare → the dangerous last
  await tid("estimate-screen-more").getByRole("button").first().click();
  await tid("menu-items").waitFor({ timeout: 3000 });
  const order = await tid("menu-items").evaluate((m) =>
    [...m.querySelectorAll('[role="menuitem"]')].filter((e) => e.getBoundingClientRect().height > 0).map((e) => ({ id: e.getAttribute("data-testid"), y: e.getBoundingClientRect().y })).sort((a, b) => a.y - b.y).map((x) => x.id),
  );
  h.expect(JSON.stringify(order) === JSON.stringify(["est-client-mail", "est-act-copy-link", "est-act-client", "est-act-template", "est-act-revoke", "est-act-delete"]), `the menu: ${order.join(", ")}`);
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

  // «Отозвать ссылку»: it has «Вернуть», so it runs at once — no «Это нельзя отменить» (#5432)
  const revoked = async () => (await h.db()).estimates.find((x) => x.id === "e6").linkRevokedAt ?? null;
  h.expect((await revoked()) === null, "the link is live before");
  await tid("est-act-revoke").click();
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="toast-undo"]')].some((e) => e.offsetParent !== null), null, { timeout: 4000 });
  // the store writes a moment later: wait for the saved estimate itself
  await p.waitForFunction(() => !!JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.estimates?.find((x) => x.id === "e6")?.linkRevokedAt, null, { timeout: 4000 });
  await h.shot("revoked");
  h.expect((await p.locator('[aria-modal="true"]').locator("visible=true").count()) === 0, "nothing was asked: no window is open");
};
