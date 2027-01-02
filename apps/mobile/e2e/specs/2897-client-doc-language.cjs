/**
 * #2897 (rule 7): «Язык клиента» right in the new client's form. A client added as Spanish gets a Spanish document at once —
 * the estimate made for them reads in Spanish on the sign-on-site sheet («⋯ → Подписать сейчас» of the draft, #5571), though the app is Russian and the company is English.
 */
const line = require("../estimateLine.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/client/edit");
  await tid("client-form").waitFor({ timeout: 8000 });
  await p.getByPlaceholder("Имя", { exact: true }).last().fill("Lucia");
  await p.getByPlaceholder("Фамилия", { exact: true }).last().fill("Ramos");
  await p.getByTestId("client-phones-row-0-value").locator("input").fill("(818) 555-0142");
  await p.getByTestId("client-block-address").locator("input").first().fill("12 Alameda St");
  // nothing chosen — the field shows what the client would get: the company's language
  h.expect(/English/.test(await tid("client-lang").innerText()), "the company's language is shown by default");
  await p.getByTestId("client-lang-button").click();
  await p.getByTestId("client-lang-es").click();
  await p.getByRole("menu").waitFor({ state: "detached" });
  await h.shot("form");
  await tid("client-save").click();

  const made = await (await p.waitForFunction(() => {
    const db = JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db;
    const c = db?.customers?.find((x) => x.name === "Lucia Ramos");
    if (c?.people?.[0]?.language !== "es") return null;
    return { id: c.id, propertyId: db.properties.find((x) => x.customerId === c.id)?.id, phone: c.people[0].phones[0]?.number, company: db.company?.docLanguage ?? "en" };
  }, null, { timeout: 8000 })).jsonValue();
  h.expect(made.company === "en" && made.phone === "(818) 555-0142", `the person has the language, the phone stays: ${JSON.stringify(made)}`);

  await h.go(`/estimate/new?customerId=${made.id}&propertyId=${made.propertyId}`);
  await line.addCustom(h, "Gutter cleaning", "150");
  await line.save(h);
  await p.waitForURL(/\/estimate\/(?!new)/, { timeout: 8000 });
  await line.ready(h);
  await line.signNow(h);
  await tid("sign-client-doc").waitFor({ timeout: 8000 });
  h.expect(/Документ клиенту · испанский/.test(await tid("est-sheet-head").innerText()), "the document is the client's, in Spanish");
  h.expect(/Subtotal|Total/.test(await tid("sign-client-doc").innerText()) && !/Итого/.test(await tid("sign-client-doc").innerText()), "no Russian on the client's sheet");
  h.expect((await p.getByRole("switch", { name: /Acepto firmar/ }).locator("visible=true").count()) >= 1, "the signature block speaks Spanish");
  await h.shot("client-doc");

  // the client's page /p/: the estimate gets its link (the demo makes one only when it is sent)
  const token = "demo0e2e2897000000000000000001";
  await p.waitForFunction((id) => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.estimates?.some((e) => e.customerId === id), made.id, { timeout: 8000 });
  const state = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const est = state.db.estimates.find((e) => e.customerId === made.id);
  Object.assign(est, { token, status: "sent", sentAt: new Date().toISOString() });
  await h.seed("octo.db.v5", state);
  await h.go(`/p/${token}`);
  await h.expectText(/Descargar PDF/, "the client page is in Spanish");
  h.expect(!/Скачать PDF|Итого/.test(await h.text()), "no Russian on the client page");
};
