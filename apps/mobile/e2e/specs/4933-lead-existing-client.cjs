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
  await p.getByPlaceholder("(555) 555-0100").last().fill(digits);
  await h.expectText(/Этот номер уже есть/, "the form warns: the number is already there");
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
};
