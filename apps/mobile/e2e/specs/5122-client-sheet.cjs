/**
 * e2e 5105 (the client card after the design and CRM review, 23.12): every view.
 * A) «⌄» is a sheet over the page: nothing under it moves, the sign stays «⌄»; Контакты → Адреса → Сведения;
 * B) «＋ Добавить» → phone · email · contact person, «＋ Адрес»: the form stands instead of the sheet, the sheet comes back
 *    (after «Сохранить» and after closing); a second person has no initials circle;
 * C) the tag: the office opens «Метки» by it (no «Метки» in «⋯»; without tags — only in «⋯»);
 * D) the tech: the tag does not press, no «＋» in the sheet.
 */
const { objMore, openClientInfo, closeClientInfo } = require("../objectScreen.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");

const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const S = "client-screen";
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();
  const gone = (id) => p.waitForFunction((x) => !document.querySelector(`[data-testid="${x}"]`), id, { timeout: 8000 });
  const person = async () => (await h.db()).customers.find((c) => c.id === "c1").people;
  // the sheet is back once the form has left
  const back = () => tid("client-details").waitFor({ timeout: 8000 });
  const add = async (word) => {
    await tid("client-add-contact").click();
    await p.getByRole("menuitem", { name: word, exact: true }).click();
    await tid("people-sheet").waitFor({ timeout: 8000 });
    await gone("client-details");
  };

  await h.go("/client/c1");
  await tid("client-sum").waitFor({ timeout: 8000 });

  // A) nothing moves
  const boxes = async () => JSON.stringify(await Promise.all(["client-screen-subtitle", "client-sum", "screen-title"].map((x) => tid(x).boundingBox())));
  const before = await boxes();
  const said = await tid("client-header-toggle").getAttribute("aria-label");
  await h.shot("card");
  await openClientInfo(p);
  // past the sheet's way in: its top stands still
  await p.waitForFunction(() => {
    const y = document.querySelector('[data-testid="client-details"]').getBoundingClientRect().top;
    const still = window.__sheetY === y;
    window.__sheetY = y;
    return still;
  }, null, { polling: 100, timeout: 5000 });
  h.expect((await boxes()) === before, `the page does not move under the sheet: ${before} → ${await boxes()}`);
  h.expect((await tid("client-header-toggle").getAttribute("aria-label")) === said, "«⌄» stays «⌄»");
  h.expect((await tid("client-details").evaluate((e) => !!e.closest('[aria-modal="true"]'))), "the panel is a sheet (modal)");
  const y = async (id) => (await tid(id).boundingBox()).y;
  h.expect((await y("client-people")) < (await y("client-addresses")) && (await y("client-addresses")) < (await y("client-facts")), "Контакты → Адреса → Сведения");
  await h.shot("sheet");

  // B) the menu of «＋ Добавить»
  await tid("client-add-contact").click();
  await p.getByRole("menuitem", { name: "Телефон", exact: true }).waitFor({ timeout: 5000 });
  for (const w of ["Email", "Контактное лицо"]) h.expect((await p.getByRole("menuitem", { name: w, exact: true }).count()) === 1, `the menu: ${w}`);
  await h.shot("menu");
  await pressEscUntilClosed(p, p.getByRole("menu"));

  // phone: the new empty row has the keyboard
  const had = (await person())[0].phones.length;
  await add("Телефон");
  const phoneInput = tid(`people-0-phones-row-${had}-value`).locator("input");
  await phoneInput.waitFor({ timeout: 5000 });
  await p.waitForFunction((id) => document.activeElement?.closest(`[data-testid="${id}"]`), `people-0-phones-row-${had}-value`, { timeout: 5000 });
  await phoneInput.fill("6265550177");
  await h.shot("phone-form");
  await tid("people-save").click();
  await back();
  h.expect(/\(626\) 555-0177/.test(await tid("client-people").innerText()), "the new phone in the sheet");

  // email
  await p.waitForFunction(([k, i]) => JSON.parse(localStorage.getItem(k)).db.customers.find((c) => c.id === "c1").people[0].phones.length > i, [DB_KEY, had], { timeout: 8000 });
  const mails = (await person())[0].emails.length;
  await add("Email");
  await tid(`people-0-emails-row-${mails}-value`).locator("input").fill("second@example.com");
  await tid("people-save").click();
  await back();
  h.expect(/second@example\.com/.test(await tid("client-people").innerText()), "the new email in the sheet");

  await p.waitForFunction(([k, i]) => JSON.parse(localStorage.getItem(k)).db.customers.find((c) => c.id === "c1").people[0].emails.length > i, [DB_KEY, mails], { timeout: 8000 });

  // a contact person: at the end, the keyboard on the name
  const n = (await person()).length;
  await add("Контактное лицо");
  await p.waitForFunction((id) => document.activeElement?.closest(`[data-testid="${id}"]`), `people-${n}-name`, { timeout: 5000 });
  await tid(`people-${n}-name`).locator("input").fill("Alexandria Montgomery-Whitfield Junior");
  await tid(`people-${n}-phones-row-0-value`).locator("input").fill("6265550144");
  await tid("people-save").click();
  await back();
  // the store is written to disk a moment after the tap
  await p.waitForFunction(([k, i]) => JSON.parse(localStorage.getItem(k)).db.customers.find((c) => c.id === "c1").people.length > i, [DB_KEY, n], { timeout: 8000 });
  const added = (await person())[n];
  h.expect(added?.name === "Alexandria Montgomery-Whitfield Junior", `saved: ${JSON.stringify(added)}`);
  const row = tid(`client-person-${added.id}`);
  const text = await row.innerText();
  h.expect(/Супруг\(а\) · \(626\) 555-0144/.test(text), `under the name: ${text}`);
  h.expect(!/(^|\n)AM(\n|$)/.test(text), `no initials circle: ${text}`);
  const cut = await row.evaluate((root) => [root, ...root.querySelectorAll("*")].filter((e) => getComputedStyle(e).overflow === "hidden" && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)).map((e) => e.textContent));
  h.expect(cut.length === 0, `the long name is whole: ${cut}`);
  await h.shot("long-name");

  // address: closing the form gives the sheet back, so does «Сохранить»
  await tid("client-add-property").click();
  await h.sheet().getByPlaceholder("Улица и дом", { exact: true }).waitFor({ timeout: 8000 });
  await gone("client-details");
  await pressEscUntilClosed(p);
  await back();
  await tid("client-add-property").click();
  await h.sheet().getByPlaceholder("Улица и дом", { exact: true }).fill("5105 Sheet Ave");
  await h.sheet().getByPlaceholder("Город", { exact: true }).fill("Pasadena");
  await h.sheet().getByRole("button", { name: "Сохранить", exact: true }).last().click();
  await back();
  h.expect(/5105 Sheet Ave/.test(await tid("client-addresses").innerText()), "the new address in the sheet");
  await closeClientInfo(p);

  // C) the tag opens «Метки»
  await tid("client-tags").click();
  await tid("tags-done").waitFor({ timeout: 8000 });
  await h.shot("tags");
  await pressEscUntilClosed(p);
  await gone("tags-done");
  await tid(`${S}-more`).getByRole("button").first().click();
  await tid("menu-items").waitFor({ timeout: 5000 });
  h.expect((await count("client-act-tags")) === 0, "no «Метки» in «⋯» while the tag is there");
  await pressEscUntilClosed(p, tid("menu-items"));

  // no tags: «⋯» has «Метки»
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  raw.db.customers = raw.db.customers.map((c) => (c.id === "c1" ? { ...c, tagIds: [] } : c));
  await h.seed(DB_KEY, raw);
  await h.go("/client/c1");
  await tid("client-sum").waitFor({ timeout: 8000 });
  h.expect((await count("client-tags")) === 0, "no tag on the card");
  await h.shot("no-tags");
  await objMore(p, S, "client-act-tags");
  await tid("tags-done").waitFor({ timeout: 8000 });
  await tid("tags-rows").getByText("VIP", { exact: true }).click();
  await tid("tags-done").click();
  await gone("tags-done");
  await tid("client-tags").waitFor({ timeout: 5000 });

  // D) the tech
  await h.seed("octo.role.v1", "tech");
  await h.go("/client/c1");
  await tid("client-tags").waitFor({ timeout: 8000 });
  h.expect((await p.locator('[data-testid="client-tags"][role="button"]').count()) === 0, "the tech: the tag does not press");
  await openClientInfo(p);
  h.expect((await count("client-add-contact")) === 0 && (await count("client-add-property")) === 0, "the tech: no «＋» in the sheet");
  await h.shot("tech");
};
