/**
 * E2b-1 (docs/specs/07 «E2b — экраны подписи»): after the client signs, the company signs, declines or changes it;
 * the client page shows each state in the client's language (English here, the app is Russian); revoke; expired link.
 * E2b-2: «Команда» → «Сотрудник» (title, HIS), «Моя подпись», «Требует действия» → sign with the saved signature.
 */
const { estMore, estAct, estHas } = require("../estimateMenu.cjs");
const TOKEN = "demo0handyman0estimate0000000001";

/** copies of the demo estimate e6 with their own id, token and state (the app has one demo estimate with a link) */
async function cloneEstimate(h, id, patch) {
  await h.page.evaluate(
    ({ id, patch }) => {
      const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
      const e6 = raw.db.estimates.find((e) => e.id === "e6");
      raw.db.estimates.push({ ...e6, id, number: `EST-${id}`, token: `demo0${id}0000000000000000000000`.slice(0, 32), status: "sent", ...patch });
      localStorage.setItem("octo.db.v5", JSON.stringify(raw));
    },
    { id, patch },
  );
}
const tokenOf = (id) => `demo0${id}0000000000000000000000`.slice(0, 32);

async function draw(h) {
  const pad = await require("../estimateMenu.cjs").countersignPad(h.page);
  await pad.scrollIntoViewIfNeeded(); await h.page.waitForTimeout(250);
  const bb = await pad.boundingBox();
  await h.page.mouse.move(bb.x + 30, bb.y + 90); await h.page.mouse.down();
  for (let i = 0; i < 20; i++) await h.page.mouse.move(bb.x + 30 + i * 12, bb.y + 90 - Math.sin(i / 2) * 40);
  await h.page.mouse.up();
}

async function countersign(h, estimateId) {
  await h.go(`/estimate/${estimateId}`);
  await draw(h);
  await h.page.getByRole("button", { name: "Подписать договор" }).last().click(); await h.page.waitForTimeout(700);
}

exports.run = async (h) => {
  await h.go("/today");
  await cloneEstimate(h, "e35d", {});
  await cloneEstimate(h, "e35o", {});
  await cloneEstimate(h, "e35r", {});
  await cloneEstimate(h, "e35x", { validUntil: "2020-01-01" });
  await cloneEstimate(h, "e35s", {});

  // 1. client signs → the company sees the summary, signs → the client page: signed by both + the signed PDF
  await h.go(`/p/${TOKEN}`);
  await h.sign("Linda Alvarez");
  await h.expectText(/will sign the contract; your copy will appear here/, "client page: awaiting the company (client's language)");
  await h.go("/estimate/e6");
  await h.expectText(/Ждёт вашей подписи/, "the app: awaiting your signature");
  // DS (#2350): the summary is in the section «Подпись компании» (the main step «Подписать договор» opens it); «change it» is in «⋯»
  await require("../estimateMenu.cjs").countersignPad(h.page);
  await h.expectText(/итог \$772\.36/, "summary: the total the client signed");
  // the pad says who signs here: the company, not «the client» (the founder, 26.12.2026)
  await h.page.getByRole("button", { name: "Подписать договор" }).last().click();
  const need = h.page.getByTestId("signature-need").locator("visible=true").last();
  await need.waitFor();
  h.expect(/за компанию/.test(await need.innerText()), `the empty pad asks for the company's signature: ${await need.innerText()}`);
  await h.shot("35-company-pad");
  h.expect(await estHas(h.page, "reopen"), "director sees «change it»");
  await countersign(h, "e6");
  await h.go(`/p/${TOKEN}`);
  await h.expectText(/Contract signed by both sides/, "client page: signed by both");
  await h.expectText(/Download the signed PDF/, "client page: download the signed PDF");

  // 2. client signs → the company declines with a reason → the client page says declined; the lead is untouched
  await h.go(`/p/${tokenOf("e35d")}`);
  await h.sign("Linda Alvarez");
  await h.go("/estimate/e35d");
  await estAct(h.page, "decline"); await h.page.waitForTimeout(350);
  await h.sheet().getByPlaceholder(/Причина/).fill("Мы не успеем в этом месяце");
  await h.sheet().getByRole("button", { name: "Отказать" }).click(); await h.page.waitForTimeout(600);
  await h.expectText(/Отклонена компанией/, "declined by the company");
  await h.expectText(/Причина: Мы не успеем в этом месяце/, "the reason, for the team");
  let db = await h.db();
  h.expect(db.estimates.find((e) => e.id === "e35d").status === "declined", "status declined");
  h.expect(!db.jobs.some((j) => j.estimateId === "e35d"), "no job after a decline");
  await h.go(`/p/${tokenOf("e35d")}`);
  await h.expectText(/declined this estimate/, "client page: declined (client's language)");
  const page = await h.text();
  h.expect(!/Мы не успеем/.test(page), "the client never sees the reason");

  // 3. client signs → «don't sign — change it» → a draft again, the editor opens
  await h.go(`/p/${tokenOf("e35o")}`);
  await h.sign("Linda Alvarez");
  await h.go("/estimate/e35o");
  await estAct(h.page, "reopen"); await h.page.waitForTimeout(350);
  await h.sheet().getByRole("button", { name: "Не подписывать — изменить" }).click(); await h.page.waitForTimeout(800);
  db = await h.db();
  h.expect(db.estimates.find((e) => e.id === "e35o").status === "draft", "change it: back to draft");
  h.expect(!db.estimates.find((e) => e.id === "e35o").approval, "the client signs the new version again");

  // 4. revoke an unsigned link → the old link does not open
  await h.go("/estimate/e35r");
  await estAct(h.page, "revoke"); await h.page.waitForTimeout(600);
  await h.go(`/p/${tokenOf("e35r")}`);
  await h.expectText(/This link is no longer valid/, "revoked link: not valid (client's language)");
  await h.go("/estimate/e6");
  h.expect(!(await estHas(h.page, "revoke")), "a signed estimate has no «revoke»");

  // 5. past valid until → only who to call
  await h.go(`/p/${tokenOf("e35x")}`);
  await h.expectText(/This estimate has expired — contact/, "expired: who to call (client's language)");
  h.expect(!/Linda Alvarez/.test(await h.text()), "expired: nothing of the client");
  // ...and the team sees «expired» in «Требует действия» instead of «no reply»
  await h.go("/triage");
  await h.expectText(/срок сметы истёк/, "attention: expired");

  // 6. «Команда» → «Сотрудник»: title and HIS under my signature
  await h.go("/team");
  await h.page.getByText("Alex Petrov", { exact: true }).last().click(); await h.page.waitForTimeout(400);
  await h.sheet().getByPlaceholder(/Должность/).fill("Project manager");
  await h.sheet().getByPlaceholder(/Номер HIS/).fill("HIS-77");
  h.expect(await h.sheet().getByRole("switch", { name: /Может подписывать/ }).count() === 1, "the owner sees the right to sign");
  await h.sheet().getByRole("button", { name: "Сохранить", exact: true }).last().click(); await h.page.waitForTimeout(500);
  db = await h.db();
  h.expect(db.members.find((m) => m.id === db.me).title === "Project manager", "title saved");
  h.expect(db.members.find((m) => m.id === db.me).hisNumber === "HIS-77", "HIS saved");

  // 7. «Моя подпись» from the settings: a new saved signature
  await h.go("/settings/profile");
  await h.page.getByRole("button", { name: "Моя подпись для договоров" }).last().click(); await h.page.waitForTimeout(800);
  await h.expectText(/Моя подпись/, "the signature screen");
  // security-check #98: the title comes from the profile, the employee cannot type another one here
  await h.expectText(/Должность задаёт владелец/, "title is read-only when the profile has one");
  h.expect(await h.page.getByPlaceholder(/^Должность$/).count() === 0, "no title field");
  await h.page.getByPlaceholder(/Имя под подписью/).fill("Alex Petrov");
  await draw(h);
  await h.page.getByRole("button", { name: "Сохранить подпись" }).last().click(); await h.page.waitForTimeout(600);
  await h.expectText(/Сохранена/, "saved");
  db = await h.db();
  const mine = db.memberSignatures.filter((x) => x.userId === db.me && !x.revokedAt);
  h.expect(mine.length === 1, "one current saved signature");

  // 8. the client signs → «sign the contract» in «Требует действия» → one tap with the saved signature
  await h.go(`/p/${tokenOf("e35s")}`);
  await h.sign("Linda Alvarez");
  await h.go("/triage");
  await h.expectText(/клиент подписал — подпишите договор/, "attention: sign the contract");
  await h.go("/estimate/e35s");
  // DS (#2350): with a saved signature the main step «Подписать договор» signs with it at once
  await h.page.getByTestId("est-countersign-main").locator("visible=true").first().click(); await h.page.waitForTimeout(800);
  db = await h.db();
  const signed = db.estimates.find((e) => e.id === "e35s");
  h.expect(signed.status === "approved", "approved with the saved signature");
  h.expect(signed.countersign.method === "saved" && signed.countersign.signature === mine[0].svg, "the saved drawing, method saved");
  h.expect(signed.countersign.signerTitle === "Project manager" && signed.countersign.his === "HIS-77", "title and HIS go to the contract");
  await h.go(`/p/${tokenOf("e35s")}`);
  await h.expectText(/Contract signed by both sides/, "client page: signed by both");
  await h.go("/triage");
  h.expect(!/клиент подписал — подпишите договор/.test(await h.text()), "the item is gone once signed");
};
