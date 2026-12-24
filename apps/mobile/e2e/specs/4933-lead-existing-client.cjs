/**
 * e2e 4933 — #4841 (spec 04 S3): a lead of a person who is a client already is linked to that client, never made a second one; the card says it
 * and «Тот же клиент» does it by hand, with «Вернуть». Every view, by testID.
 */
const { pressUndo } = require("../gutters.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/leads");
  const db0 = await h.db();
  // a client with a phone that no lead has yet, not archived / «do not service»
  const used = new Set(db0.leads.map((l) => String(l.phone).replace(/\D/g, "").slice(-10)));
  const client = db0.customers.find((c) => c.phone && !c.mergedIntoId && (c.status ?? "active") !== "archived" && (c.status ?? "active") !== "do_not_service" && !used.has(c.phone.replace(/\D/g, "").slice(-10)));
  h.expect(!!client, "the demo has a client whose phone is no lead's");
  const digits = client.phone.replace(/\D/g, "").slice(-10);

  // the new lead form: the phone of a client → the warning names the client
  await h.go("/lead/new");
  const row = tid(`new-lead-dup-client-${client.id}`);
  const box = (id) => tid(id).locator("input, textarea").first();
  const typedIn = (placeholder) => p.getByPlaceholder(placeholder).locator("visible=true").last();
  // …by every sign (#4841, PR 3). The whole name alone is a hint
  await box("field-name").fill(client.name);
  await row.waitFor({ timeout: 5000 });
  await h.expectText(/То же имя/, "the name alone: the row says why");
  await box("field-name").fill("");
  await row.waitFor({ state: "hidden", timeout: 5000 });
  // the address alone, too
  const home = db0.properties.find((x) => x.customerId === client.id && /^\d/.test(x.address) && x.city);
  h.expect(!!home, "the client has an address");
  await typedIn("Улица, дом, офис").fill(home.address);
  await typedIn("Pasadena").fill(home.place?.city ?? home.city.split(",")[0]);
  await row.waitFor({ timeout: 5000 });
  await h.expectText(/Тот же адрес/, "the address alone: the row says why");
  // found by the address — shown under the address; the ZIP typed key by key moves nothing
  const zipField = typedIn("91103");
  await zipField.click();
  // painted: the search is deferred, two frames after a key it has answered
  const painted = () => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0)))));
  // the screen has brought the field into view: it stands
  let y0 = NaN;
  for (let i = 0; i < 40; i++) { await painted(); const y = (await zipField.boundingBox()).y; if (y === y0) break; y0 = y; }
  for (const d of (home.place?.zip ?? home.city.match(/\d{5}/)?.[0] ?? "")) {
    await p.keyboard.type(d);
    await painted();
    h.expect(await row.isVisible(), "the block stays while the ZIP is typed");
  }
  h.expect(Math.abs((await zipField.boundingBox()).y - y0) <= 1, "the field in hand does not move");
  h.expect((await tid("new-lead-dups").boundingBox()).y >= (await tid("new-lead-address").boundingBox()).y, "found by the address: under the address");
  await zipField.fill("");
  await typedIn("Улица, дом, офис").fill("");
  await typedIn("Pasadena").fill("");
  await row.waitFor({ state: "hidden", timeout: 5000 });
  // the phone, no name yet: why, and what to do; «другое имя» is not said of a name nobody has typed
  await p.getByPlaceholder("(555) 555-0100").last().fill(digits);
  await h.expectText(/Такой телефон уже есть у клиента ниже/, "the form warns: the number is already there");
  await h.expectText(/вы ответите на карточке лида/, "and says where it is answered");
  h.expect(!/другое имя/i.test(await row.innerText()), "no name typed: not «another name»");
  await h.shot("form-ask");
  // with his name it is sure: the lead will go to him by itself
  await box("field-name").fill(client.name);
  await tid("new-lead-dups").getByText("Лид привяжется к этому клиенту").waitFor({ timeout: 5000 });
  await h.shot("form-link");
  // it stands right under «Кто» and is seen whole over the pinned button without scrolling (the founder 23.12: «отображалось понятно»)
  const dups = await tid("new-lead-dups").boundingBox();
  const who = await tid("new-lead-fields").boundingBox();
  const address = await tid("new-lead-address").boundingBox();
  const bar = await tid("lead-save-bar").boundingBox();
  h.expect(dups.y >= who.y + who.height && dups.y + dups.height <= address.y, "the block is between «Кто» and the address");
  h.expect(dups.y > 0 && dups.y + dups.height <= bar.y, `the block is over the pinned button (${Math.round(dups.y + dups.height)} ≤ ${Math.round(bar.y)})`);
  // his card and back: EVERY field typed is there, and so is the block («можно было вернуться к этому всему»)
  await typedIn("Улица, дом, офис").fill("77 Return Way");
  await typedIn("Pasadena").fill("Glendale");
  await typedIn("91103").fill("91201");
  await tid("new-lead-request").locator("textarea, input").last().fill("leaks at the corner");
  const formNow = () => p.evaluate(() => ["new-lead-fields", "new-lead-address", "new-lead-request"].flatMap((id) => {
    const el = [...document.querySelectorAll(`[data-testid="${id}"]`)].find((e) => e.offsetParent !== null);
    return el ? [...el.querySelectorAll("input, textarea")].map((i) => i.value) : ["no " + id];
  }));
  const typedAll = await formNow();
  h.expect(["77 Return Way", "Glendale", "91201", "leaks at the corner", client.name].every((v) => typedAll.includes(v)), `the form is filled (${typedAll})`);
  await row.click();
  await p.waitForURL(new RegExp(`/client/${client.id}`), { timeout: 8000 });
  await p.goBack();
  await tid("new-lead-dups").waitFor({ timeout: 8000 });
  h.expect(JSON.stringify(await formNow()) === JSON.stringify(typedAll), `back from his card: every field is as it was (${await formNow()})`);
  await typedIn("Улица, дом, офис").fill("");
  await typedIn("Pasadena").fill("");
  await typedIn("91103").fill("");
  await p.getByPlaceholder("Имя", { exact: true }).last().fill("Repeat Caller"); // i18n-old: ok — a typed name
  await tid("new-lead-source").getByRole("button").first().click();
  const pick = h.sheet().getByRole("button").nth(1);
  await pick.waitFor({ timeout: 4000 });
  await pick.click();
  await h.sheet().waitFor({ state: "hidden", timeout: 4000 });
  await h.click("Сохранить лид");
  await tid("lead-dups").waitFor({ timeout: 8000 });
  const id = p.url().split("/lead/")[1];

  // the card names the client and offers «Тот же клиент»; nothing is linked by itself
  await tid(`lead-dup-client-${client.id}`).waitFor({ timeout: 5000 });
  let db = await h.db();
  const n = db.customers.length;
  h.expect(!db.leads.find((l) => l.id === id).customerId, "the lead has no client of its own yet");
  await tid(`lead-link-${client.id}`).click();
  await tid("toast-undo").waitFor({ timeout: 5000 });
  // the saved copy follows the screen a moment later: wait for what is checked
  const saved = async (leadId, want) => {
    await p.waitForFunction(([id, w]) => {
      const l = JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.leads?.find((x) => x.id === id);
      return w === null ? !l?.customerId : l?.customerId === w;
    }, [leadId, want], { timeout: 5000 });
    return h.db();
  };
  db = await saved(id, client.id);
  const linked = db.leads.find((l) => l.id === id);
  h.expect(linked.customerId === client.id, `«Тот же клиент»: the lead is linked to the existing client (${linked.customerId})`);
  h.expect(db.customers.length === n, "no second client is made");
  h.expect(db.properties.some((x) => x.id === linked.propertyId && x.customerId === client.id), "its property is the client's");
  await h.shot("linked");

  // «Вернуть» takes the link back
  await pressUndo(p);
  db = await saved(id, null);
  h.expect(!db.leads.find((l) => l.id === id).customerId && db.customers.length === n, "«Вернуть»: the lead is free again, still no new client");

  // the form again: «не обслуживаем» is said in red, with no button here; out of the archive — no promise of a button that is not here
  for (const status of ["do_not_service", "archived"]) {
    const kept = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
    kept.db.customers = kept.db.customers.map((x) => (x.id === client.id ? { ...x, status } : x));
    await h.seed("octo.db.v5", kept);
    await h.go("/lead/new");
    await p.getByPlaceholder("(555) 555-0100").last().fill(digits);
    const found = tid(status === "archived" ? `new-lead-dup-client-${client.id}` : `new-lead-noservice-${client.id}`);
    await found.waitFor({ timeout: 5000 });
    const said = await found.innerText();
    h.expect((status === "archived" ? /В архиве|Неактивный/ : /Не обслуживаем/).test(said) && !/Тот же клиент/.test(said), `${status}: the status, no button's words (${said})`);
    await h.shot(`form-${status}`);
  }
};
