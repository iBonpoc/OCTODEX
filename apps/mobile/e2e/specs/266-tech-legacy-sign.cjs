/**
 * e2e 266 — a tech and an older quick estimate on site (#1126). The bug: on a draft the tech had the client sign on his phone;
 * the phone showed «awaiting the company's signature», the server refused (a tech may not send — the server signs only a
 * sent, locked version) and the client's signature was lost. Now a draft shows «the office sends it first» and no signature
 * pad; once sent, the client signs on his phone as before.
 * The demo's e4 of the tech's (m-alex), made here an older quick estimate (its document taken off — every demo estimate has lines
 * since #3230) and a draft, from a page without the app.
 */
async function setStatus(h, status) {
  const raw = await h.page.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const e4 = raw.db.estimates.find((x) => x.id === "e4");
  delete e4.doc;
  Object.assign(e4, { status });
  await h.seed("octo.db.v5", raw);
}

exports.run = async (h) => {
  const p = h.page;
  await h.go("/today");
  await h.seed("octo.role.v1", "tech");

  await setStatus(h, "draft");
  await h.go("/estimate/e4");
  await p.getByTestId("est-sign-after-send").first().waitFor({ state: "visible", timeout: 15000 });
  h.expect((await p.getByTestId("est-sign-on-site").count()) === 0, "the tech, a draft: no signature pad");
  await h.shot("tech-draft");

  await setStatus(h, "sent");
  await h.go("/estimate/e4");
  // #5146: the office's estimate has no prices on his card — the signature is opened by its own button
  await p.getByTestId("est-open-sign").locator("visible=true").first().click();
  await p.getByTestId("est-sign-on-site").first().waitFor({ state: "visible", timeout: 15000 });
  h.expect((await p.getByTestId("est-sign-after-send").count()) === 0, "the tech, a sent one: the client signs on his phone");
  // #5161: E-SIGN consent first — before it no field and no button
  const seen = (id) => p.getByTestId(id).locator("visible=true").count();
  await p.getByTestId("est-sign-on-site").first().scrollIntoViewIfNeeded();
  await h.shot("tech-before-consent");
  h.expect((await seen("signature-pad")) === 0 && (await seen("signature-confirm")) === 0, "before the consent: no signature field, no button");
  h.expect(/Turn on the consent/.test(await p.getByTestId("sign-next").locator("visible=true").first().innerText()), "before the consent: the line says to turn it on, in the CLIENT's language (en), not the app's (rule 7)");
  await p.getByTestId("sign-consent").locator("visible=true").first().click();
  await p.getByTestId("signature-pad").locator("visible=true").first().waitFor({ timeout: 4000 });
  await p.getByTestId("signature-confirm").locator("visible=true").first().scrollIntoViewIfNeeded();
  await h.shot("tech-after-consent");
};
