/**
 * e2e 4441 — «Выберите клиента» без тупиков (#4428, crm-reviewer of #4364 PR-В; rule 33: what is wrong + what to do + the way there). Every view.
 * С1 ДАНО черновик замера, клиент «Noa Eave» без адреса; КОГДА «Привязать…» и поиск «Noa» ТОГДА строка «Нет адреса · Добавить адрес».
 * С2 КОГДА строку нажали ТОГДА окно привязки уходит, открывается «Новый объект»; КОГДА его закрыли без сохранения ТОГДА окно
 *    привязки снова на месте, поиск «Noa» тот же, замер не привязан.
 * С3 КОГДА снова строка, улица «4428 Eave St» и «Сохранить» ТОГДА замер привязан к новому адресу, тост один, с «Вернуть»;
 *    КОГДА «Вернуть» ТОГДА замер не привязан и адреса нет (оба — одним шагом).
 * С4 КОГДА на «Клиентах» ищут имя, которое есть только в заявках ТОГДА «Найдено в заявках · 1» переключает на «Заявки», лид виден.
 * С5 ДАНО клиент с двумя адресами; КОГДА строку нажали ТОГДА шаг адресов страницей окна («‹ Назад» в шапке) и «Новый адрес»;
 *    КОГДА «‹ Назад» ТОГДА снова список клиентов с тем же поиском.
 * С7 (#4503 в) мастер (tech), окно с холста: как у офиса — «Нет адреса · Добавить адрес», «Новый клиент» есть; нажатие —
 *    форма адреса; «Сохранить» — замер привязан к новому адресу.
 * С6 (без новых пропов — как было) КОГДА адрес добавляют с карточки клиента ТОГДА тост шторки «Объект сохранён» с «Вернуть».
 * By testID (rule 19); waits on what it checks.
 */
const { skipLength, enableGutters, openView, pressWhenStill, pressUndo } = require("../gutters.cjs");
const { objCreate } = require("../objectScreen.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
const KEY = "octo.db.v5";
const NOA = "c-e2e-noa";
const TWO = "c-e2e-two";
const UMA = "c-e2e-uma";
const LEAD = "l-e2e-lia";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const shown = (id) => p.evaluate((x) => [...document.querySelectorAll(`[data-testid="${x}"]`)].some((e) => e.getClientRects().length > 0), id);
  const db = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null")?.db, KEY);
  const mOf = async (id) => ((await db()).moduleData?.gutters?.measurements || []).find((m) => m.id === id);
  const search = async (q) => {
    await tid("link-search").locator("input").fill(q);
  };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const base = st.db.customers[0];
  const clean = { people: undefined, phone: "", email: undefined, mergedInto: undefined, archivedAt: undefined };
  st.db.customers.push({ ...base, ...clean, id: NOA, number: "CLT-4428", name: "Noa Eave" });
  st.db.customers.push({ ...base, ...clean, id: UMA, number: "CLT-4430", name: "Uma Noaddr" });
  st.db.customers.push({ ...base, ...clean, id: TWO, number: "CLT-4429", name: "Tia Twohouse" });
  st.db.properties.push({ ...st.db.properties[0], id: "p-e2e-two-a", customerId: TWO, address: "1 Twin Rd" });
  st.db.properties.push({ ...st.db.properties[0], id: "p-e2e-two-b", customerId: TWO, address: "2 Twin Rd" });
  st.db.leads.push({ ...st.db.leads[0], id: LEAD, name: "Lia Onlylead", status: "new", address: "", phone: "8185554428" });
  await h.seed(KEY, st);

  // a draft: one gutter, then its review
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").locator("visible=true").first().boundingBox();
  const y = b.y + b.height * 0.4;
  await p.mouse.move(b.x + b.width * 0.2, y);
  await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(b.x + b.width * (0.2 + (0.4 * i) / 8), y);
  await p.mouse.up();
  await skipLength(p);
  await tid("draw-to-lead").waitFor({ timeout: 6000 });
  await p.waitForURL(/[?&]m=/, { timeout: 8000 });
  const m = new URL(p.url()).searchParams.get("m");
  await openView(p);
  const openLink = async () => {
    await tid("view-action-link").waitFor({ timeout: 8000 });
    await pressWhenStill(tid("view-action-link"));
    await tid("link-sheet").waitFor({ timeout: 5000 });
    await tid("link-client-new").waitFor({ timeout: 3000 }); // #4364 PR-В: opens on «Клиенты»
  };
  await openLink();

  // С1
  await search("Noa");
  const row = () => tid(`link-client-${NOA}`);
  await row().waitFor({ timeout: 3000 });
  h.expect(/Нет адреса · Добавить адрес/.test(await row().innerText()), "С1: «Нет адреса · Добавить адрес»");
  await h.shot("no-address");

  // С2: the address form instead of the sheet; closed unsaved — the sheet again, the search kept
  await row().getByRole("button").click();
  const street = () => p.getByPlaceholder("Улица и дом", { exact: true }).locator("visible=true").first();
  await street().waitFor({ timeout: 5000 });
  h.expect(!(await shown("link-sheet")), "С2: one sheet at a time — the link sheet is gone");
  await pressEscUntilClosed(p, street()); // an Esc in the sheet's first frames is lost (CHECKS §9)
  await tid("link-sheet").waitFor({ timeout: 5000 });
  h.expect((await tid("link-search").locator("input").inputValue()) === "Noa", "С2: back in the link sheet, the search kept");
  const m0 = await mOf(m);
  h.expect(m0 && !m0.propertyId && !m0.leadId, "С2: nothing linked");

  // С3: saved — linked to the new address, one toast with «Вернуть»; «Вернуть» takes both back
  await row().getByRole("button").click();
  await street().waitFor({ timeout: 5000 });
  await street().fill("4428 Eave St");
  await p.getByRole("button", { name: "Сохранить" }).locator("visible=true").last().click();
  await p.waitForFunction(([k, id, c]) => {
    const s = JSON.parse(localStorage.getItem(k) || "null")?.db;
    const mm = (s?.moduleData?.gutters?.measurements || []).find((x) => x.id === id);
    const pr = (s?.properties || []).find((x) => x.customerId === c && x.address === "4428 Eave St");
    return !!(mm && pr && mm.propertyId === pr.id);
  }, [KEY, m, NOA], { timeout: 8000 });
  h.expect(true, "С3: linked to the new address");
  await p.getByTestId("toast-undo").locator("visible=true").first().waitFor({ timeout: 5000 });
  const undos = await p.getByTestId("toast-undo").locator("visible=true").count();
  h.expect(undos === 1, `С3: one «Вернуть» (${undos})`);
  await h.shot("linked");
  await pressUndo(p);
  await p.waitForFunction(([k, id, c]) => {
    const s = JSON.parse(localStorage.getItem(k) || "null")?.db;
    const mm = (s?.moduleData?.gutters?.measurements || []).find((x) => x.id === id);
    const pr = (s?.properties || []).find((x) => x.customerId === c && x.address === "4428 Eave St" && !x.deletedAt);
    return !!mm && !mm.propertyId && !pr;
  }, [KEY, m, NOA], { timeout: 8000 });
  h.expect(true, "С3: «Вернуть» — not linked, no address");

  // С4: the name is only in the leads
  await openLink();
  await search("Lia Only");
  await tid("link-clients-none-other").waitFor({ timeout: 3000 });
  h.expect(/Найдено в заявках · 1/.test(await tid("link-clients-none-other").innerText()), "С4: «Найдено в заявках · 1»");
  await tid("link-clients-none-other").getByRole("button").click();
  await tid(`link-lead-${LEAD}`).waitFor({ timeout: 3000 });
  h.expect(true, "С4: on «Заявки», the lead in sight");

  // С5: two addresses — a page of the sheet with «‹ Назад» and «Новый адрес»
  await tid("link-tabs").getByRole("tab").nth(1).click();
  await search("Twohouse");
  await tid(`link-client-${TWO}`).getByRole("button").click();
  await tid("link-places").waitFor({ timeout: 3000 });
  h.expect((await shown("link-place-p-e2e-two-a")) && (await shown("link-place-new")), "С5: both addresses and «Новый адрес»");
  await tid("sheet-back").click();
  await tid(`link-client-${TWO}`).waitFor({ timeout: 3000 });
  h.expect((await tid("link-search").locator("input").inputValue()) === "Twohouse", "С5: «‹ Назад» — the clients, the search kept");

  // С6: the address form opened elsewhere (no onSaved) says it itself, as before
  await pressEscUntilClosed(p, tid("link-sheet"));
  await h.go(`/client/${NOA}`);
  await objCreate(p, "client-screen", "client-create-property");
  await h.sheet().getByPlaceholder("Улица и дом", { exact: true }).fill("6 Card St");
  await p.getByRole("button", { name: "Сохранить" }).locator("visible=true").last().click();
  await p.getByTestId("toast").locator("visible=true").filter({ hasText: "Объект сохранён" }).first().waitFor({ timeout: 5000 });
  h.expect((await p.getByTestId("toast").locator("visible=true").filter({ hasText: "Объект сохранён" }).first().getByTestId("toast-undo").count()) === 1, "С6: the card's form says «Объект сохранён» with «Вернуть», as before");

  // С7 (#4503 в, founder 16.12): a tech, the sheet from the canvas — he adds the address himself, the measurement is linked to it
  await h.seed("octo.role.v1", "tech");
  await h.go(`/module/gutters/draw?m=${encodeURIComponent(m)}`);
  await tid("draw-to-lead").waitFor({ timeout: 8000 });
  await tid("draw-to-lead").getByRole("button").click();
  await tid("link-sheet").waitFor({ timeout: 5000 });
  await tid("link-tabs").getByRole("tab").nth(1).click();
  await search("Uma");
  const uma = () => tid(`link-client-${UMA}`);
  await uma().waitFor({ timeout: 3000 });
  h.expect(/Добавить адрес/.test(await uma().innerText()), "С7: the tech sees «Нет адреса · Добавить адрес», as the office");
  h.expect(await shown("link-client-new"), "С7: «Новый клиент» for the tech too");
  await uma().getByRole("button").click();
  await street().waitFor({ timeout: 5000 });
  await street().fill("4503 Tech St");
  await p.getByRole("button", { name: "Сохранить" }).locator("visible=true").last().click();
  await p.waitForFunction(([k, id, c]) => {
    const s = JSON.parse(localStorage.getItem(k) || "null")?.db;
    const mm = (s?.moduleData?.gutters?.measurements || []).find((x) => x.id === id);
    const pr = (s?.properties || []).find((x) => x.customerId === c && x.address === "4503 Tech St");
    return !!(mm && pr && mm.propertyId === pr.id);
  }, [KEY, m, UMA], { timeout: 8000 });
  h.expect(true, "С7: the tech added the address — the measurement is linked to it");
  await h.shot("tech");
};
