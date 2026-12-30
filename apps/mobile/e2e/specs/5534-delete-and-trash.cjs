/**
 * e2e 5534 — #5432 «Удалить» and «Корзина» (docs/specs/38-deletion.md §6.6, DS Б4 · Б13 п.2). Every view, the director.
 * - «Удалить» is the last of «⋯», red; it goes at once, the toast has «Вернуть»; what cannot be deleted stands pale with the reason and says
 *   it by a press, with the button that does what can be done («Закрыть лид»);
 * - «Корзина» opens from «⋯» of leads and estimates and from the settings: who, when, how many days; the arrow brings it back;
 * - an estimate whose lead is deleted: «Сначала верните лид»;
 * - a task (its sheet), an expense, a catalog item, a client with nothing on him — the same.
 */
const { objMore, objMoreText } = require("../objectScreen.cjs");
const { sheetGone, pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();
  const saved = (fn, arg) =>
    p.waitForFunction(
      ([src, a]) => {
        const db = JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db;
        return !!db && new Function("db", "a", `return (${src})(db, a)`)(db, a);
      },
      [fn.toString(), arg],
      { timeout: 6000 },
    );
  const inTrash = (id) => saved((db, x) => (db.trash ?? []).some((y) => y.objectId === x), id);
  const back = (id) => saved((db, x) => !(db.trash ?? []).some((y) => y.objectId === x), id);

  /** nothing moves and nothing is half shown: the shots are of what the person sees. A title that stays hidden fails here (К1 review: «Корзина» was
   *  missing on the shots — they were taken before the header measured it) */
  const still = async (sel) => {
    await p.waitForFunction(
      (q) => {
        const el = [...document.querySelectorAll(q)].filter((x) => x.getBoundingClientRect().width > 0 && x.getBoundingClientRect().top > 0).pop();
        if (!el) return false;
        let o = 1;
        for (let x = el; x; x = x.parentElement) o *= Number(getComputedStyle(x).opacity);
        const b = el.getBoundingClientRect();
        const at = `${Math.round(b.top)}|${Math.round(b.left)}`;
        const same = window.__at5534 === at;
        window.__at5534 = at;
        return o > 0.99 && same && b.bottom <= window.innerHeight + 1;
      },
      sel,
      { timeout: 6000, polling: 150 },
    );
  };
  const title = async () => {
    await still('[data-testid="screen-title"]');
    h.expect(/Корзина/.test(await tid("screen-title").innerText()), "the title of the screen is seen");
  };

  await h.go("/");
  const whole = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const d = whole.db;
  const lead0 = d.leads.find((l) => l.status === "new");
  const est0 = d.estimates.find((e) => e.status === "sent" && e.doc && !e.leadId);
  // the measurement of the draft has a newer estimate (С10)
  const gutters = (doc) => ({ ...doc, options: doc.options.map((o, i) => ({ ...o, lines: o.lines.map((l, k) => (i || k ? l : { ...l, source: { module: "gutters", key: "gutter", measurementId: "meas-5534" } })) })) });
  const clean = (o) => JSON.parse(JSON.stringify(o));
  const L = "lead-5534", E = "est-5534", N = "est-5534-new", K = "cust-5534-kept", C = "cust-5534", P = "prop-5534", T = "task-5534", X = "exp-5534";
  const now = new Date(Date.now() - 3_600_000).toISOString();
  await h.seed("octo.db.v5", {
    ...whole,
    db: {
      ...d,
      leads: [clean({ ...lead0, id: L, name: "Spam Lead", customerId: undefined, createdBy: d.me, createdAt: now }), ...d.leads],
      customers: [clean({ ...d.customers[0], id: C, name: "Test Twin", number: undefined, billing: undefined, people: undefined, status: "active", createdBy: d.me }),
        clean({ ...d.customers[0], id: K, name: "Kept Client", number: undefined, billing: undefined, people: undefined, status: "active", createdBy: d.me }), ...d.customers],
      properties: [clean({ ...d.properties[0], id: P, customerId: C, address: "77 Twin Ct" }), clean({ ...d.properties[0], id: `${P}-k`, customerId: K, address: "78 Twin Ct" }), ...d.properties],
      estimates: [clean({ ...est0, id: E, number: "EST-5534", title: "Wrong estimate", leadId: L, status: "draft", sentAt: undefined, viewedAt: undefined, token: undefined, approval: undefined, createdBy: d.me, doc: gutters(est0.doc) }),
        clean({ ...est0, id: N, customerId: K, propertyId: `${P}-k`, number: "EST-9999", title: "Newer estimate", status: "draft", sentAt: undefined, viewedAt: undefined, token: undefined, approval: undefined, createdBy: d.me, doc: gutters(est0.doc) }), ...d.estimates],
      tasks: [clean({ ...d.tasks[0], id: T, title: "Wrong task", subjectType: "customer", subjectId: C, doneAt: undefined, assigneeId: d.me, createdBy: d.me }), ...d.tasks],
      expenses: [clean({ ...d.expenses[0], id: X, vendor: "Wrong store", amountCents: 1234, memberId: d.me }), ...d.expenses],
    },
  });

  // С2 — 1) a lead with an estimate: pale, the reason under the word; the press explains and leads to «Закрыть лид»
  await h.go(`/lead/${L}`);
  const said = await objMoreText(p, "lead-screen", "lead-act-delete");
  h.expect(/Удалить[\s\S]*Есть смета/.test(said), `the pale item names the reason (${said})`);
  await objMore(p, "lead-screen", "lead-act-delete", { confirm: false });
  await h.sheet().waitFor({ timeout: 5000 });
  h.expect(/Удалить нельзя[\s\S]*Есть смета — лид можно только закрыть/.test(await h.sheet().innerText()), "С2 why, and what can be done");
  await still('[data-testid="sheet-panel"]');
  await h.shot("why-not");
  await tid("why-not-go").click();
  await h.sheet().filter({ hasText: "Причина" }).first().waitFor({ timeout: 5000 });
  await pressEscUntilClosed(p);
  h.expect((await h.db()).leads.some((l) => l.id === L), "nothing is deleted");

  // С1 — 2) its draft estimate: at once, last in «⋯», the screen closes, «Вернуть» brings it back; then for good
  const removeEst = async () => {
    await h.go(`/estimate/${E}`);
    await objMore(p, "estimate-screen", "est-act-delete", { confirm: false });
    await inTrash(E);
  };
  await removeEst();
  h.expect((await count("tpl-confirm-yes")) === 0, "no question before a step that has «Вернуть»");
  await h.expectText(/Смета в Корзине/, "the toast");
  await still('[data-testid="toast-undo"]');
  await h.shot("toast");
  await tid("toast-undo").click();
  await back(E);
  h.expect((await h.db()).estimates.some((e) => e.id === E), "С1 «Вернуть» of the toast");
  await removeEst();

  // 3) the lead now: nothing on it — deleted
  await h.go(`/lead/${L}`);
  await objMore(p, "lead-screen", "lead-act-delete", { confirm: false });
  await inTrash(L);

  // С3 — 4) «Корзина» from «⋯» of the leads: both; the estimate waits for its lead
  await h.go("/leads");
  h.expect((await count(`lead-row-${L}`)) === 0, "not in the list any more");
  await objMore(p, "leads", "leads-more-trash", { confirm: false });
  await tid(`trash-row-${E}`).waitFor({ timeout: 8000 });
  const row = await tid(`trash-row-${E}`).innerText();
  h.expect(/Смета · Wrong estimate/.test(row) && /сегодня · ещё 30 дн\./.test(row), `what, when, how long (${row})`);
  h.expect(/EST-5534 · .* · \$/.test(row), `the third line: the number, the client, the sum (${row})`);
  await title();
  await h.shot("trash");
  await tid(`trash-restore-${E}`).click();
  await h.expectText(/Сначала верните лид/, "С3 the lead first");
  h.expect((await h.db()).trash.length === 2, "nothing moved");
  await tid(`trash-restore-${L}`).click();
  await back(L);
  await h.expectText(/Возвращено/, "said");
  h.expect((await p.getByText("Сначала верните лид").locator("visible=true").count()) === 0, "one toast: the new one in the place of the refusal");
  await p.locator('[data-testid="toast-undo"]:not([aria-busy="true"])').locator("visible=true").first().click();
  await tid("lead-screen").waitFor({ timeout: 8000 });
  // С10: the estimate — its measurement has a newer one by now: said, with the way to it
  await h.go("/settings/trash");
  await tid(`trash-restore-${E}`).click();
  await back(E);
  await h.expectText(/Есть более новая смета EST-9999/, "С10 the newer estimate");
  await p.locator('[data-testid="toast-undo"]:not([aria-busy="true"])').locator("visible=true").first().click();
  await tid("estimate-screen").waitFor({ timeout: 8000 });
  await h.expectText(/EST-9999/, "«Открыть» leads to the newer one");
  h.expect((await h.db()).estimates.find((e) => e.id === E).leadId === L, "back whole, on its lead");

  // 5) a task — «⋯» of its sheet
  await h.go("/tasks");
  await p.getByText("Wrong task").locator("visible=true").first().click();
  await tid("task-more").waitFor({ timeout: 5000 });
  await still('[data-testid="sheet-panel"]');
  await h.shot("task-sheet");
  await objMore(p, "task", "task-act-delete", { confirm: false });
  await inTrash(T);
  await sheetGone(p);

  // 6) a client with nothing on him; one with documents says why
  await h.go(`/client/${C}`);
  await objMore(p, "client-screen", "client-act-delete", { confirm: false });
  await inTrash(C);
  // С7, К1 review №2: the press on the pale word says why and gives the way — «В архив», or the invoice of a client who owes
  const calm = { id: K };
  const debtor = d.customers.find((c) => d.invoices.some((i) => i.customerId === c.id && i.paidCents < i.totalCents));
  h.expect(!!debtor, "the demo has a client who owes");
  await h.go(`/client/${debtor.id}`);
  await objMore(p, "client-screen", "client-act-delete", { confirm: false });
  await still('[data-testid="sheet-panel"]');
  h.expect(/Открыть счёт/.test(await tid("why-not-go").innerText()), "a debt: to the invoice");
  await pressEscUntilClosed(p);
  await h.go(`/client/${calm.id}`);
  h.expect(/Удалить[\s\S]*Есть история/.test(await objMoreText(p, "client-screen", "client-act-delete")), "a client with documents — the reason");
  await objMore(p, "client-screen", "client-act-delete", { confirm: false });
  await still('[data-testid="sheet-panel"]');
  const why = await h.sheet().innerText();
  h.expect(/Удалить нельзя[\s\S]*Есть [\s\S]*сметы[\s\S]*только в архив[\s\S]*В архив/.test(why), `what he has and what can be done (${why})`);
  await h.shot("why-not-client");
  await tid("why-not-go").click();
  await tid("client-archive-yes").click();
  await saved((db, x) => db.customers.find((c) => c.id === x)?.status === "archived", calm.id);
  // …and «Корзина» is in «⋯» of the clients too
  await h.go("/clients");
  await objMore(p, "clients", "clients-more-trash", { confirm: false });
  await tid("trash").waitFor({ timeout: 8000 });

  // 7) an expense with an unsaved edit: gone without «Сохранить изменения?»
  await h.go(`/expense/${X}`);
  await tid("expense-screen").waitFor({ timeout: 8000 });
  await tid("expense-screen").locator("input").first().fill("99");
  await objMore(p, "expense-screen", "expense-act-delete", { confirm: false });
  await inTrash(X);

  // 8) a catalog item — «⋯», no button at the bottom
  const item = d.catalog.find((x) => x.kind !== "kit");
  await h.go(`/catalog/${item.id}`);
  await tid("catalog-save").waitFor({ timeout: 8000 });
  await objMore(p, "catalog-item", "catalog-act-delete", { confirm: false });
  await inTrash(item.id);

  // 9) from the settings; the chips by kind; the search
  await h.go("/settings/profile");
  await tid("settings-trash").scrollIntoViewIfNeeded();
  await tid("settings-trash").getByText("Корзина").click();
  await tid(`trash-row-${T}`).waitFor({ timeout: 8000 });
  h.expect((await count(`trash-row-${X}`)) === 1 && (await count(`trash-row-${C}`)) === 1 && (await count(`trash-row-${item.id}`)) === 1, "all kinds are here");
  h.expect(/\$12\.34 · /.test(await tid(`trash-row-${X}`).innerText()), "an expense says its sum and day");
  await title();
  await h.shot("trash-kinds");
  // the task of a deleted client waits for him too
  await tid(`trash-restore-${T}`).click();
  await h.expectText(/Сначала верните клиента/, "the client first");
  await tid(`trash-restore-${C}`).click();
  await back(C);
  await h.expectText(/Возвращено/, "said");
  h.expect((await p.getByText("Сначала верните клиента").locator("visible=true").count()) === 0, "one toast");
  for (const id of [T, X, item.id]) {
    await tid(`trash-restore-${id}`).click();
    await back(id);
  }
  await p.getByText("В Корзине ничего нет").locator("visible=true").first().waitFor({ timeout: 5000 });
  const end = await h.db();
  h.expect(end.properties.some((x) => x.id === P) && end.tasks.some((x) => x.id === T) && end.catalog.some((x) => x.id === item.id), "all of it is back, the client with his address");
  await h.shot("trash-empty");
};
