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

  await h.go("/");
  const whole = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const d = whole.db;
  const lead0 = d.leads.find((l) => l.status === "new");
  const est0 = d.estimates.find((e) => e.status === "sent" && e.doc && !e.leadId);
  const clean = (o) => JSON.parse(JSON.stringify(o));
  const L = "lead-5534", E = "est-5534", C = "cust-5534", P = "prop-5534", T = "task-5534", X = "exp-5534";
  const now = new Date(Date.now() - 3_600_000).toISOString();
  await h.seed("octo.db.v5", {
    ...whole,
    db: {
      ...d,
      leads: [clean({ ...lead0, id: L, name: "Spam Lead", customerId: undefined, createdBy: d.me, createdAt: now }), ...d.leads],
      customers: [clean({ ...d.customers[0], id: C, name: "Test Twin", number: undefined, billing: undefined, people: undefined, status: "active", createdBy: d.me }), ...d.customers],
      properties: [clean({ ...d.properties[0], id: P, customerId: C, address: "77 Twin Ct" }), ...d.properties],
      estimates: [clean({ ...est0, id: E, number: "EST-5534", title: "Wrong estimate", leadId: L, status: "draft", sentAt: undefined, viewedAt: undefined, token: undefined, approval: undefined, createdBy: d.me }), ...d.estimates],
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
  await h.shot("trash");
  await tid(`trash-restore-${E}`).click();
  await h.expectText(/Сначала верните лид/, "С3 the lead first");
  h.expect((await h.db()).trash.length === 2, "nothing moved");
  await tid(`trash-restore-${L}`).click();
  await back(L);
  await h.expectText(/Возвращено/, "said");
  await tid(`trash-restore-${E}`).click();
  await back(E);
  await p.locator('[data-testid="toast-undo"]:not([aria-busy="true"])').locator("visible=true").first().click();
  await tid("estimate-screen").waitFor({ timeout: 8000 });
  h.expect((await h.db()).estimates.find((e) => e.id === E).leadId === L, "back whole, on its lead");

  // 5) a task — «⋯» of its sheet
  await h.go("/tasks");
  await p.getByText("Wrong task").locator("visible=true").first().click();
  await tid("task-more").waitFor({ timeout: 5000 });
  await p.waitForFunction(() => {
    const at = [...document.querySelectorAll('[data-testid="sheet-panel"]')].pop()?.getBoundingClientRect();
    return !!at && at.bottom <= window.innerHeight + 1;
  });
  await h.shot("task-sheet");
  await objMore(p, "task", "task-act-delete", { confirm: false });
  await inTrash(T);
  await sheetGone(p);

  // 6) a client with nothing on him; one with documents says why
  await h.go(`/client/${C}`);
  await objMore(p, "client-screen", "client-act-delete", { confirm: false });
  await inTrash(C);
  const busy = d.customers.find((c) => d.estimates.some((e) => e.customerId === c.id));
  await h.go(`/client/${busy.id}`);
  h.expect(/Есть заявки, сметы или деньги/.test(await objMoreText(p, "client-screen", "client-act-delete")), "a client with documents — the reason");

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
  h.expect(/\$12\.34/.test(await tid(`trash-row-${X}`).innerText()), "an expense says its sum");
  await h.shot("trash-kinds");
  // the task of a deleted client waits for him too
  await tid(`trash-restore-${T}`).click();
  await h.expectText(/Сначала верните клиента/, "the client first");
  for (const id of [C, T, X, item.id]) {
    await tid(`trash-restore-${id}`).click();
    await back(id);
  }
  await p.getByText("В Корзине ничего нет").locator("visible=true").first().waitFor({ timeout: 5000 });
  const end = await h.db();
  h.expect(end.properties.some((x) => x.id === P) && end.tasks.some((x) => x.id === T) && end.catalog.some((x) => x.id === item.id), "all of it is back, the client with his address");
  await h.shot("trash-empty");
};
