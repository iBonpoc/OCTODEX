const { sheetGone } = require("../sheet.cjs");
const { listSearch, listSearchClear } = require("../listSearch.cjs");
const { expectOneAccent } = require("../accent.cjs");
const { objSection, objMore, objCreate, openClientInfo, closeClientInfo } = require("../objectScreen.cjs");
const { listChip } = require("../listScreen.cjs");
/**
 * Client card C1 (docs/specs/04 §7.2) in the DS Object template (#2350, features/client/ClientCard): number and contacts in the
 * header's panel («⌄»), tags, owes / paid in «Счета», the sections strip «Обзор · Работы · Сметы · Счета · История» (#5105),
 * people with several phones, tags and status sheets, search by a second phone, tech rights. Same steps at every width.
 * Found by testID (CHECKS §9 №2/№26). Files are not a section of the client in v2 (the visit and the job keep them).
 */
exports.run = async (h) => {
  const p = h.page;
  const S = "client-screen";
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  const inner = (id) => p.getByTestId(id).first().innerText();
  const section = async (k) => {
    await objSection(p, S, k);
    await p.waitForTimeout(300);
  };
  const save = async () => { await h.sheet().getByRole("button", { name: "Сохранить", exact: true }).last().click(); await p.waitForTimeout(500); };

  await h.go("/client/c1");
  await expectOneAccent(h, "client card");
  // #2626 п.2: the money card shows one job's figures («Оплачено» of that job); only the client's total is «Оплачено всего»
  const now = (await vis("client-sum").innerText()).replace(/\s+/g, " ");
  h.expect(/Bathroom remodel · осталось получить/.test(now) && /Оплачено \$/.test(now) && !/Оплачено всего/.test(now), `the money card: the job's own «Оплачено» (${now.slice(0, 160)})`);
  // the header's panel (contacts, addresses, facts) — the number, the main person's phones first, then the spouse
  await openClientInfo(p);
  h.expect(/CLT-0001/.test(await inner("client-facts")), "client number in the header's panel");
  // #5124: «CLT-0001 · Активный» over the name, one line of facts under it
  h.expect(/CLT-0001/.test(await vis("screen-head-kicker").innerText()) && /Активный/.test(await vis("client-header-status").innerText()), "the number and the status over the name");
  h.expect((await vis("client-header-status").boundingBox()).y < (await vis("client-screen-subtitle").boundingBox()).y, "the status over the line of facts");
  const facts = (await vis("client-screen-subtitle").innerText()).replace(/\s+/g, " ");
  h.expect(/^VIP \+1 2 работы · 2 адреса$/.test(facts.trim()), `under the name: the tag, then the facts (${facts})`);
  // #5124: «Изменить» is the pencil of the top bar, left of «⋯» — no row of its own
  const pen = await vis("client-act-edit").boundingBox();
  const dots = await vis(`${S}-more`).boundingBox();
  h.expect(pen.x < dots.x && Math.abs(pen.y - dots.y) < 8, `the pencil left of «⋯» (${pen.x},${pen.y} / ${dots.x},${dots.y})`);
  h.expect((await p.getByTestId(`${S}-actions`).count()) === 0 && (await p.getByTestId("client-places").locator("visible=true").count()) === 0, "no row of actions, no addresses on «Обзор»");
  const people = await inner("client-people");
  h.expect(/Контакты · 2[\s\S]*\(626\) 555-0142[\s\S]*\(626\) 555-0143[\s\S]*Tom Mitchell/.test(people), `the main person's contacts first, then Tom («Контакты · 2»): ${people.slice(0, 200)}`); // i18n-old: ok — demo data, not the removed trial look

  await closeClientInfo(p);

  // «Журнал»: the history; the address keeps the section
  await section("log");
  h.expect(/[?&]tab=log\b/.test(p.url()), `«Журнал» opens in place, the address keeps it (${p.url()})`);
  const log = await inner("client-feed");
  h.expect(/Смета подписана/.test(log) && /Оплата/.test(log), "history: estimate signed, payment (office)");
  // «Счета»: owes / paid / still to bill once each, the invoice and the receipt
  await section("money");
  const money = await inner("client-money");
  // #2626 п.2: the client's total is «Оплачено всего» (as the overview's tile), never the bare word of one job's figures
  h.expect(/\$0\.00[\s\S]*Долг[\s\S]*\$582(?![.\d])[\s\S]*Оплачено всего/.test(money), `owes / paid in total (one word each, #1417, #2626): ${money.slice(0, 120)}`);
  h.expect(/INV-0105/.test(money) && /RCT-0102/.test(money), "invoices: invoice and receipt");

  // «＋ → Новая задача» — the one task form (TaskSheet), the client is already «к чему»; open tasks live in «Журнал»
  await section("log");
  await objCreate(p, S, "client-create-task");
  await h.expectText(/К чему.*Sarah Mitchell/, "the form is tied to the client");
  await h.sheet().getByPlaceholder("Например: перезвонить и уточнить объём").fill("Call in spring about painting");
  await h.sheet().getByRole("button", { name: "Сохранить", exact: true }).last().click();
  await sheetGone(p);
  await p.waitForFunction(() => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.tasks.some((x) => x.title === "Call in spring about painting"), null, { timeout: 5000 });
  const taskId = (await h.db()).tasks.find((x) => x.title === "Call in spring about painting").id;
  await vis(`client-task-${taskId}`).waitFor({ timeout: 5000 });
  // recipe E (06 §3): the tick closes the task; «Отменить» in the toast takes it back
  const savedOpen = () => p.waitForFunction((id) => !JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.tasks.find((x) => x.id === id)?.doneAt, taskId, { timeout: 5000 }).then(() => true, () => false);
  await vis(`client-task-done-btn-${taskId}`).click();
  await p.getByTestId(`client-task-${taskId}`).locator("visible=true").first().waitFor({ state: "hidden", timeout: 5000 });
  await h.expectText(/Задача выполнена/, "the toast says done");
  h.expect(/Выполненные · 1/.test(await inner("client-tasks-done")), "the done task is counted under «Выполненные»");
  // «Отменить» works only toastArmMs after the toast showed (ui/toastArm.ts), as in e2e 90
  // «Отменить» of that toast (the toasts stack: «Задача сохранена» is under it); it counts once armed (ui/toastArm.ts)
  await p.getByTestId("toast").filter({ hasText: "Задача выполнена" }).locator('[data-testid="toast-undo"][aria-busy="false"]').first().click();
  await vis(`client-task-${taskId}`).waitFor({ timeout: 5000 });
  h.expect(await savedOpen(), "«Отменить» took the tick back");

  // People: «⋯ → Контакты» opens the sheet; «⊕ Добавить телефон» of the spouse; the new phone is saved and shown
  await h.go("/client/c1");
  await objMore(p, S, "client-act-people");
  await h.sheet().getByTestId("people-sheet").waitFor({ timeout: 5000 });
  await h.sheet().getByTestId("people-1-phones-add").click();
  await h.sheet().getByTestId("people-1-phones-row-1-value").locator("input").fill("6265550199");
  await h.sheet().getByTestId("people-save").click();
  await sheetGone(p);
  // an old address of the people section still opens the client
  await h.go("/client/c1?s=people");
  await openClientInfo(p);
  h.expect(/\(626\) 555-0199/.test(await inner("client-people")), "new phone in the people list");
  await h.go("/client/c1");

  // Tags sheet (rows with a check, «Готово · N») by the tag under the name (#5105): add Favorite
  await vis("client-tags").click();
  await h.sheet().getByText("Избранный", { exact: true }).click();
  await h.sheet().getByTestId("tags-done").click();
  await sheetGone(p);
  // the store is written to disk a moment after the tap: wait for the saved tags (VIP, Постоянный, Избранный — in order)
  h.expect(await p.waitForFunction(() => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.customers.find((c) => c.id === "c1")?.tagIds?.length === 3, null, { timeout: 5000 }).then(() => true, () => false), "three tags saved");
  h.expect(/VIP/.test(await vis("client-tags").innerText()), "the first tag still under the name");

  // the status at the header — the one StatusPicker (DS §9 А10): archive at once; "do not service" asks for a reason
  await vis("client-header-status").click();
  await h.sheet().getByRole("radio", { name: "Неактивный", exact: true }).click();
  await sheetGone(p);
  await p.waitForFunction(() => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.customers.find((c) => c.id === "c1")?.status === "archived", null, { timeout: 5000 });
  h.expect(/Неактивный/.test(await inner("client-header-status")), "archived («Неактивный», #3040) from the picker");
  await vis("client-header-status").click();
  await h.sheet().getByRole("radio", { name: "Не обслуживаем" }).click();
  await h.sheet().getByPlaceholder("Почему не обслуживаем").waitFor({ timeout: 5000 });
  h.expect(await h.sheet().getByRole("button", { name: "Сохранить", exact: true }).last().isDisabled(), "save needs a reason");
  await h.sheet().getByPlaceholder("Почему не обслуживаем").fill("Did not pay twice");
  await save();
  h.expect(/Не обслуживаем/.test(await inner("client-header-status")), "the status «Не обслуживаем» in the header");
  h.expect(/Did not pay twice/.test(await inner("client-plate")), "the reason on the card");
  await h.shot("card");

  // list: search by the spouse's new phone; tags are chips of the strip (DS)
  await h.go("/clients");
  await listSearch(p, "555-0199");
  await vis("client-row-c1").waitFor({ timeout: 5000 });
  h.expect((await p.getByTestId("client-row-c2").locator("visible=true").count()) === 0, "found by a second person's phone, only Sarah");
  await listSearchClear(p);
  await listChip(p, "clients", /^Избранный/).click();
  await vis("client-row-c3").waitFor({ timeout: 5000 });
  h.expect((await p.getByTestId("client-row-c2").locator("visible=true").count()) === 0, "filter by tag: Linda, not David");

  // tech: own clients only, no money
  await p.evaluate(() => localStorage.setItem("octo.role.v1", JSON.stringify("tech")));
  await h.go("/client/c2");
  const txt = await h.text();
  h.expect(/David Kim/.test(txt) && !/Долг/.test(txt) && !/Оплачено/.test(txt), "tech sees own client without money");
  // the client's work (an old `?s=jobs`): the rows are there, the sums are not (value only for the office)
  await h.go("/client/c2?s=jobs");
  await p.locator('[data-testid^="client-job-"], [data-testid^="client-visit-"]').locator("visible=true").first().waitFor({ timeout: 5000 });
  h.expect(!/\$\d/.test(await h.text()), "tech: no sums on the client's work");
  await h.go("/client/c7");
  await h.expectText(/Ничего не найдено/, "tech does not open other clients");
};
