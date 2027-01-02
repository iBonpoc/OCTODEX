/**
 * e2e 5091 (#5091, founder 30.12: «всё должно быть удобно, просто и понятно») — a new lead and «Что нужно клиенту». Every view.
 * С1 ДАНО «Новый лид»; КОГДА имя, телефон и слова клиента — по Enter из поля в поле, одна кнопка ТОГДА лид записан, слова — в
 *    `message`; карточка показывает их и «записано …» (источника нет); поиск в «Лидах» находит его по этим словам.
 * С2 город и ZIP видны сразу, Enter доводит до ZIP.
 * С3 «Ещё» свёрнуто; «Сохранить» без телефона и с неверным email раскрывает его; введённый email виден в строке.
 * С4 старый лид с услугой: окно открыли и закрыли, «Сохранить» без правок — ничего не записано; текст изменили — он в `message`,
 *    `service` и `serviceItemId` очищены; «Вернуть» возвращает все три.
 * С6 после Enter и возврата на улицу фокус никто не забирает. С7 «К дате»: сохранённый день показан как MM/DD/YYYY, «Сохранить»
 *    работает. С8 старый лид только с услугой — слова видны в «Ответить».
 * С5 выезд по работе стоит под «Выезды по работе», не под «Выезды на оценку».
 */
const { listSearch } = require("../listSearch.cjs");
const { sheetGone, pressEscUntilClosed } = require("../sheet.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const input = (id) => tid(id).locator("input, textarea").first();
  const focusIs = (id) => p.waitForFunction((id) => !!document.activeElement?.closest(`[data-testid="${id}"]`), id, { timeout: 5000 });
  const lead = async (id) => (await h.db()).leads.find((l) => l.id === id);

  // ---- С1 + С2: the keyboard alone
  await h.go("/lead/new");
  await tid("new-lead-fields").waitFor({ timeout: 8000 });
  await focusIs("field-name");
  h.expect((await p.getByTestId("new-lead-city").count()) === 1 && (await p.getByTestId("field-zip").count()) === 1, "С2: the city and the ZIP are there at once");
  h.expect((await p.getByTestId("field-email").count()) === 0, "С3: the email is folded");
  await p.keyboard.type("Nora Whitfield");
  await p.keyboard.press("Enter");
  await focusIs("field-phone");
  await p.keyboard.type("6265550147");
  await p.keyboard.press("Enter");
  await focusIs("new-lead-message");
  await p.keyboard.type("Replace the front run, the corner leaks");
  await p.keyboard.press("Enter");
  await focusIs("new-lead-street");
  h.expect((await input("new-lead-message").inputValue()) === "Replace the front run, the corner leaks", "С1: Enter leads on, no line break");
  await p.keyboard.type("418 Maple Court");
  await p.keyboard.press("Enter");
  await focusIs("new-lead-city");
  await p.keyboard.type("Glendale");
  await p.keyboard.press("Enter");
  await focusIs("field-zip");
  await p.keyboard.type("91205");
  await h.shot("form");
  await tid("lead-save").click();
  await p.waitForURL(/\/lead\/(?!new)/);
  const id = p.url().split("/lead/")[1].split("?")[0];
  await p.waitForFunction(([k, id]) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.leads?.some((l) => l.id === id), [KEY, id], { timeout: 6000 });
  const made = await lead(id);
  h.expect(made.message === "Replace the front run, the corner leaks" && !made.service && made.city === "Glendale" && made.zip === "91205", `С1: saved (${JSON.stringify(made)})`);
  await tid("lead-quote").waitFor({ timeout: 5000 });
  const card = await tid("lead-request").innerText();
  h.expect(/corner leaks/.test(card) && /записано/.test(card) && !/—/.test(card), `С1: the card says the words and when (${card})`);
  h.expect((await p.getByTestId("lead-missing-email").count()) === 0 && (await p.getByTestId("lead-missing-request").count()) === 0, "С1: the email and the words are not «missing»");
  await h.go("/leads");
  await listSearch(p, "corner leaks");
  await tid(`lead-row-${id}`).waitFor({ timeout: 5000 });

  // ---- С3: «Ещё» opens by itself
  await h.go("/lead/new");
  await tid("new-lead-fields").waitFor({ timeout: 8000 });
  await input("field-name").fill("Eve Folded");
  await tid("lead-save").click();
  await tid("field-email").waitFor({ timeout: 5000 });
  await tid("field-phone-error").waitFor({ timeout: 3000 });
  await input("field-email").fill("eve@");
  // leave the field first: its error comes on blur and the page moves to it — a click in the same press would miss the line
  await input("field-email").blur();
  await tid("field-email-error").waitFor({ timeout: 3000 });
  await tid("new-lead-more").click();
  await p.getByTestId("field-email").waitFor({ state: "detached", timeout: 5000 });
  h.expect(/eve@/.test(await tid("new-lead-more").innerText()), "С3: what is typed is seen in the folded line");
  await tid("lead-save").click();
  await tid("field-email-error").waitFor({ timeout: 5000 });
  h.expect(!/eve@/.test(await tid("new-lead-more").innerText()), "С3: unfolded, the line does not repeat the value");
  h.expect(!(await h.db()).leads.some((l) => l.name === "Eve Folded"), "С3: nothing saved");

  // ---- С4: an old lead with a service of the catalog
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const item = st.db.catalog.find((x) => x.type !== "material");
  Object.assign(st.db.leads.find((l) => l.id === id), { service: "Old own words", serviceItemId: item.id, message: "Client wrote this" });
  await h.seed(KEY, st);
  await h.go(`/lead/${id}`);
  await tid("lead-quote").waitFor({ timeout: 8000 });
  const three = async () => { const l = await lead(id); return JSON.stringify([l.message, l.service ?? null, l.serviceItemId ?? null]); };
  const before = JSON.stringify(["Client wrote this", "Old own words", item.id]);
  await tid("lead-request-row").click();
  await tid("lead-words").waitFor({ timeout: 5000 });
  h.expect((await input("lead-words").inputValue()) === `Client wrote this\nOld own words\n${item.name}`, "С4: the three in one field");
  await h.shot("sheet");
  await pressEscUntilClosed(p, tid("lead-words"));
  h.expect((await three()) === before, "С4: opened and closed — nothing written");
  await tid("lead-request-row").click();
  await tid("lead-request-save").click();
  await sheetGone(p);
  h.expect((await three()) === before, "С4: «Сохранить» with nothing changed — nothing written");
  await tid("lead-request-row").click();
  await input("lead-words").fill("New words");
  await tid("lead-request-save").click();
  await p.waitForFunction(([k, id]) => JSON.parse(localStorage.getItem(k)).db.leads.find((l) => l.id === id).message === "New words", [KEY, id], { timeout: 5000 });
  h.expect((await three()) === JSON.stringify(["New words", null, null]), `С4: the new text is in message, the old two cleared (${await three()})`);
  await p.getByTestId("toast").locator('[data-testid="toast-undo"][aria-busy="false"]').first().click();
  await p.waitForFunction(([k, id]) => JSON.parse(localStorage.getItem(k)).db.leads.find((l) => l.id === id).service === "Old own words", [KEY, id], { timeout: 5000 });
  h.expect((await three()) === before, `С4: «Вернуть» brings all three back (${await three()})`);

  // ---- С7: «К дате» — the stored day is shown as typed, «Сохранить» works
  const st3 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  Object.assign(st3.db.leads.find((l) => l.id === id), { timeframe: "date", timeframeDate: "2027-03-09", message: "", serviceItemId: undefined, service: "Old service only" });
  await h.seed(KEY, st3);
  await h.go(`/lead/${id}`);
  await tid("lead-request-row").click();
  await tid("lead-words").waitFor({ timeout: 5000 });
  h.expect((await p.locator('input[aria-label^="Дата"]').last().inputValue()) === "03/09/2027", "С7: the date as MM/DD/YYYY");
  await input("lead-words").fill("Old service only, and the back side");
  await tid("lead-request-save").click();
  await sheetGone(p);
  await p.waitForFunction(([k, id]) => JSON.parse(localStorage.getItem(k)).db.leads.find((l) => l.id === id).message === "Old service only, and the back side", [KEY, id], { timeout: 5000 });
  h.expect((await lead(id)).message === "Old service only, and the back side" && (await lead(id)).timeframeDate === "2027-03-09", "С7: saved, the date stays");

  // ---- С8: an old lead with a service only — the reply and the booked visit have the words
  const st4 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  Object.assign(st4.db.leads.find((l) => l.id === id), { message: "", service: "Old service only", status: "new", firstResponseAt: undefined });
  await h.seed(KEY, st4);
  await h.go(`/lead/${id}`);
  await tid("lead-sms").click();
  await tid("lead-reply").waitFor({ timeout: 5000 });
  h.expect(/Old service only/.test(await tid("lead-reply").innerText()), "С8: «Ответить» says what the client needs");

  // ---- С5 (п.2 задачи): a job's visit is not under «Выезды на оценку»
  const st2 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const sample = st2.db.visits[0];
  st2.db.visits.push({ ...sample, id: "v-estimate", leadId: id, jobId: undefined }, { ...sample, id: "v-job", leadId: id, jobId: st2.db.jobs[0].id });
  await h.seed(KEY, st2);
  await h.go(`/lead/${id}`);
  await tid("lead-job-visits").waitFor({ timeout: 8000 });
  const rows = (group) => tid(group).locator('[data-testid*="v-job"]').count();
  h.expect((await rows("lead-job-visits")) > 0 && (await rows("lead-visits")) === 0, "С5: the job's visit stands apart");
  // the field has just taken the focus: under load a `fill("")` can miss it — clear until it is empty
  const clear = async (id) => {
    await input(id).fill("");
    for (let i = 0; i < 3 && (await input(id).inputValue()); i++) await input(id).fill("");
  };
  // ---- С6: the chain's move is made once — back on the street, nothing takes the focus away (ZIP, then the city)
  for (const steps of [1, 2]) {
    await h.go("/lead/new");
    await tid("new-lead-fields").waitFor({ timeout: 8000 });
    await input("new-lead-street").fill("1");
    await input("new-lead-street").press("Enter");
    await focusIs("new-lead-city");
    if (steps === 2) {
      await p.keyboard.type("Ojai");
      await p.keyboard.press("Enter");
      await focusIs("field-zip");
      await clear("new-lead-city");
    }
    await clear("new-lead-street");
    await input("new-lead-street").click();
    await p.keyboard.type("45 Elm", { delay: 40 });
    const got = [await input("new-lead-street").inputValue(), await input("new-lead-city").inputValue(), await input("field-zip").inputValue()];
    h.expect(JSON.stringify(got) === JSON.stringify(["45 Elm", "", ""]), `С6: the street keeps what is typed (${JSON.stringify(got)})`);
  }
};
