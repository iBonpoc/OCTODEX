/**
 * e2e 3199 — the client's page of a change order (#3131 В3б-2b; spec 82 §4.3), every view, by testID:
 * - the card: «⋯ → Отправить клиенту» sends a draft; «⋯ → Скопировать ссылку» of a sent one says the link is copied (#3768);
 * - /p/<link>: in the CLIENT's language (rule 7; the client speaks es) — the lines, «+$X» total, the E-SIGN consent and the pad;
 *   signed → approved «by the link» (approvalMethod portal), the page says it is signed;
 * - another one: «Rechazar» with a line of why → declined with that reason, the page says so;
 * - agreed by the client's word (the office's «Клиент согласился»): «Acordada», not «signed», and the client may still sign
 *   (spec 82 §4.3, signature_added) → signed (the method stays «manual», `signed` + `signedVia: "portal"`, #3828);
 * - a draft's link (not sent) leads nowhere: «no longer valid» in the client's language;
 * - the tech (sees no sums) has no «Скопировать ссылку»: the page shows the sums (#3793 M6);
 * - #5330, the server's page (page.route: rpc portal_change_order, portal_estimate; no network): signed with `signature` — the day of
 *   the signature on the company's clock (New York) and «Скачать подписанный PDF»; it opens the document (the drawing, the name, the
 *   job's address) in the client's language (es); no `signature` (agreed by word, or an older server) — no button.
 * - #5330: the server kept what was signed (`signed_copy`) — the document prints it, the page stays of today; signing on the server's
 *   page sends the consent that was on the screen: its version and the block's language (es, the app is in another one).
 */
const { objMore, objMoreHas } = require("../objectScreen.cjs");
const { waited } = require("../sheet.cjs");
const { watchPrint, printCount, openedDoc, closeDoc } = require("../docView.cjs");

// #5330: the server's answer for a signed change order; 04:30 UTC of the 10th is still the 9th in New York
const signature = { signer_name: "Ann Client", signed_at: "2026-12-10T04:30:00Z", signature_svg: "M10 20 L60 90 L120 40", esign_consent: true };
const signedAnswer = {
  status: "approved", number: "CO-0002", reason: "Rotten fascia", signed: true, approval_method: "portal",
  lines: [{ id: "l", name: "Fascia board", description: "Primed pine", quantity: "3", unit: "ea", unitPriceCents: 4500 }],
  amount_cents: 14850, tax_cents: 1350, estimate_number: "EST-0012", job_title: "Gutters", doc_language: "es", approved_at: "2026-12-05T20:00:00Z",
  company: { name: "Acme Gutters", phone: "5550100000", timezone: "America/New_York" },
  property: { address: "12 Oak St", city: "Troy", state: "NY", zip: "12180" },
  signature,
};

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const KEY = "octo.db.v5";
  const co = (id) => p.evaluate(([k, id]) => (JSON.parse(localStorage.getItem(k)).db.changeOrders ?? []).find((c) => c.id === id), [KEY, id]);
  const until = (id, fn) => p.waitForFunction(([k, id, src]) => {
    const c = (JSON.parse(localStorage.getItem(k)).db.changeOrders ?? []).find((x) => x.id === id);
    return !!c && new Function("c", `return (${src})(c)`)(c);
  }, [KEY, id, fn.toString()], { timeout: 6000 });

  // the demo, written from a page without the app (h.seed, CHECKS §9 №12): three change orders of j1, its client speaks Spanish
  await h.go("/today");
  {
    const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    const c1 = raw.db.customers.find((c) => c.id === "c1");
    const people = c1.people?.length ? c1.people : [{ id: "c1-main", name: c1.name, role: "main", phones: [], emails: [] }];
    people[0] = { ...people[0], language: "es" };
    c1.people = people;
    const mk = (id, seq, name, cents, status) => ({ id, jobId: "j1", seq, number: `CO-00${seq}0`, lines: [{ id: `l-${id}`, name, quantity: "2", unitPriceCents: cents / 2 }], amountCents: cents, taxCents: 0, status });
    raw.db.changeOrders = [...(raw.db.changeOrders ?? []), mk("cop-a", 7, "Fascia board", 9000, "draft"), mk("cop-b", 8, "Drip edge", 6000, "sent"), mk("cop-c", 9, "Splash block", 3000, "draft"), mk("cop-d", 6, "Gutter guard", 4000, "sent"), { ...mk("cop-e", 5, "Downspout", 5000, "approved"), approvalMethod: "manual", approvedAt: "2026-12-01T18:00:00Z" }];
    await h.seed(KEY, raw);
  }

  // the card: «Отправить клиенту» — sent; «Скопировать ссылку» — copied
  await h.go("/change-order/cop-a");
  await tid("co-lines").waitFor({ timeout: 6000 });
  await objMore(p, "co-screen", "co-act-send");
  h.expect(await waited(until("cop-a", (c) => c.status === "sent")), "«Отправить клиенту»: sent");
  // #5522: the ways to send open at once; closed without sending — the card says so, with the way back to them; copied — it waits for the client
  await tid("co-send-sheet").waitFor({ timeout: 4000 });
  await tid("co-send-preview").waitFor({ timeout: 4000 });
  h.expect(/CO-0070/.test(await tid("co-send-preview").innerText()) && !/\$/.test(await tid("co-send-preview").innerText()), "the message: the number, no sum");
  await h.shot("send");
  await tid("sheet-close").click();
  await tid("co-link-idle").waitFor({ timeout: 4000 });
  h.expect(/ещё не отправлена/.test(await tid("co-link-idle").innerText()) && !/Отправлен[оы]/.test(await tid("co-head").innerText()), "closed: «Ссылка готова, клиенту ещё не отправлена», never «Отправлено»");
  await h.shot("idle");
  await tid("co-link-send").click();
  await tid("co-send-copy").click();
  h.expect(await waited(p.getByTestId("co-link-idle").locator("visible=true").first().waitFor({ state: "detached", timeout: 4000 })), "copied: the card waits for the client");
  await objMore(p, "co-screen", "co-act-link");
  h.expect(await waited(tid("toast-text").waitFor({ timeout: 4000 })), "«Скопировать ссылку»: a toast");
  h.expect(!/Ссылки (пока )?нет/.test(await tid("toast-text").innerText()), "«Скопировать ссылку»: a link, not «no link»");

  // the client's page by the demo's link: Spanish, the lines and the total
  await h.go("/p/demo-cop-a");
  await tid("cop-lines").waitFor({ timeout: 6000 });
  const lines = await tid("cop-lines").innerText();
  h.expect(/Fascia board/.test(lines) && /\+\$90\.00/.test(lines), `the lines and «+$90.00» (${lines})`);
  h.expect(/Orden de cambio/.test(await p.locator("body").innerText()) && !/Изменение заказа/.test(await tid("cop-sign").innerText()), "the page is in the client's language (es)");
  await h.shot("page");
  // #5161: E-SIGN consent first — before it no field and no button, only what to do (as the estimate's page, #5146); «Rechazar» needs none
  const seen = (id) => p.getByTestId(id).locator("visible=true").count();
  await tid("cop-decline").scrollIntoViewIfNeeded();
  await h.shot("before-consent");
  h.expect((await seen("signature-pad")) === 0 && (await seen("signature-confirm")) === 0, "before the consent: no signature field, no button");
  h.expect((await seen("sign-next")) === 1 && /Active el consentimiento/.test(await tid("sign-next").innerText()), "before the consent: the line says to turn it on, in the client's language (es)");
  h.expect((await seen("cop-decline")) === 1, "before the consent: «Rechazar» is there");
  // #5330: the copy is promised electronically, not by a letter; the small line — this document only, a paper copy on request
  h.expect(/en formato electrónico/.test(await tid("cop-consent").innerText()) && /una copia en papel/.test(await tid("cop-consent").innerText()) && !/email/i.test(await tid("cop-consent").innerText()), "the consent: an electronic copy, a paper one on request, no letter promised");
  await tid("cop-consent").click();
  await tid("signature-pad").waitFor({ timeout: 4000 });
  await tid("signature-confirm").scrollIntoViewIfNeeded();
  await h.shot("after-consent");
  // the consent taken back: nothing to sign with
  await tid("cop-consent").click();
  await p.getByTestId("signature-pad").locator("visible=true").first().waitFor({ state: "detached", timeout: 4000 });
  h.expect((await seen("signature-confirm")) === 0, "the consent off: no field, no button");
  await tid("cop-consent").click();
  const pad = p.getByLabel(/firma aquí|signs here|расписывается|подпись за компанию|signature for the company/i).last();
  await pad.scrollIntoViewIfNeeded();
  const bb = await pad.boundingBox();
  await p.mouse.move(bb.x + 30, bb.y + 60);
  await p.mouse.down();
  for (let i = 0; i < 20; i++) await p.mouse.move(bb.x + 30 + i * 10, bb.y + 60 - Math.sin(i / 2) * 30);
  await p.mouse.up();
  await tid("signature-confirm").click();
  h.expect(await waited(until("cop-a", (c) => c.status === "approved" && c.approvalMethod === "portal")), "signed on the page: approved by the link");
  h.expect(await waited(tid("cop-signed").waitFor({ timeout: 4000 })), "the page says it is signed");
  await h.shot("signed");

  // another one: the client declines with a line of why
  await h.go("/p/demo-cop-b");
  await tid("cop-decline").waitFor({ timeout: 6000 });
  await tid("cop-decline").getByRole("button").click();
  await tid("co-decline").waitFor({ timeout: 4000 });
  await tid("co-decline").getByRole("textbox").fill("Too pricey");
  await tid("co-decline-save").click();
  h.expect(await waited(until("cop-b", (c) => c.status === "declined" && c.declinedReason === "Too pricey")), "declined with the reason");
  h.expect(await waited(tid("cop-declined").waitFor({ timeout: 4000 })), "the page says it is declined");

  // agreed by the client's word: «Acordada», not «Firmada»; the client may still sign → signed (the pad and consent as above)
  await h.go("/p/demo-cop-e");
  await tid("cop-agreed").waitFor({ timeout: 6000 });
  h.expect((await p.getByTestId("cop-signed").locator("visible=true").count()) === 0, "agreed by word: not «signed»");
  h.expect((await p.getByTestId("cop-decline").locator("visible=true").count()) === 0, "agreed: no «Rechazar»");
  await tid("cop-consent").click();
  {
    const pad2 = p.getByLabel(/firma aquí|signs here|расписывается|подпись за компанию|signature for the company/i).last();
    await pad2.scrollIntoViewIfNeeded();
    const b2 = await pad2.boundingBox();
    await p.mouse.move(b2.x + 30, b2.y + 60);
    await p.mouse.down();
    for (let i = 0; i < 20; i++) await p.mouse.move(b2.x + 30 + i * 10, b2.y + 60 - Math.sin(i / 2) * 30);
    await p.mouse.up();
  }
  await tid("signature-confirm").click();
  h.expect(await waited(tid("cop-signed").waitFor({ timeout: 4000 })), "agreed, then signed: «Firmada»");
  h.expect(await waited(until("cop-e", (c) => c.status === "approved" && c.approvalMethod === "manual" && c.signed === true && c.signedVia === "portal")), "the signature is kept on it (still approved, the method stays «manual» as on the server — #3828), signed by the link (#3820)");

  // a draft's link (never sent): leads nowhere, in the client's language
  await h.go("/p/demo-cop-c");
  h.expect(await waited(tid("cop-gone").waitFor({ timeout: 6000 })), "a draft's link: the ended-link card");
  h.expect(/ya no es válido/.test(await tid("cop-gone").innerText()), "…in the client's language (es)");
  h.expect((await p.getByTestId("cop-lines").locator("visible=true").count()) === 0, "a draft's link shows no lines");

  // the tech (on a visit of j1, sees no sums): a sent one has no «Скопировать ссылку» — the client's page shows the sums
  await h.seed("octo.role.v1", "tech");
  await h.go("/change-order/cop-d");
  await tid("co-lines").waitFor({ timeout: 6000 });
  // the menu is there (not a vacuous «no»): «Клиент согласился» is in it
  h.expect(await objMoreHas(p, "co-screen", "co-act-agree"), "the tech: «⋯» has «Клиент согласился»");
  h.expect(!(await objMoreHas(p, "co-screen", "co-act-link")), "the tech: no «Скопировать ссылку»");
  await h.seed("octo.role.v1", "director");

  // #5330: the server's page — the signed copy. No network: the browser puts in the server's answers
  let answer = signedAnswer;
  const rpc = { "**/rest/v1/rpc/portal_change_order*": () => answer, "**/rest/v1/rpc/portal_estimate*": () => null };
  for (const [url, body] of Object.entries(rpc)) await p.route(url, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body()) }));
  const pdfButtons = () => p.getByTestId("cop-pdf").locator("visible=true").count();

  await h.go("/p/tok_e2e3199_signed_0123456789");
  await tid("cop-pdf").waitFor({ timeout: 10000 });
  const card = await tid("cop-signed").innerText();
  h.expect(/12\/09\/2026/.test(card) && !/12\/10\/2026|12\/05\/2026/.test(card), `the card: the day of the signature in New York (${card})`);
  await tid("cop-pdf").scrollIntoViewIfNeeded();
  await h.shot("signed-copy");
  await watchPrint(p);
  await tid("cop-pdf").getByRole("button").click();
  const doc = await openedDoc(p, "<svg");
  h.expect(/<html[^>]* lang="es"/.test(doc), "the document is in the client's language (es)");
  h.expect(/<svg viewBox="0 0 400 160"/.test(doc), "the document has the client's drawing");
  h.expect(doc.includes("Ann Client"), "the document has the signer's name");
  h.expect(doc.includes("12 Oak St") && doc.includes("Troy"), "the document has the job's address");
  h.expect(doc.includes("12/09/2026") && !doc.includes("12/10/2026"), "the document: the same day of the signature");
  h.expect((await printCount(p)) === 0, "nothing prints by itself");
  // #5378: the window's own buttons — in the client's language too (the app here is in Russian)
  h.expect((await tid("doc-view-print").innerText()).trim() === "Imprimir / PDF" && (await tid("doc-view-close").getAttribute("aria-label")) === "Cerrar", "the view's buttons are in the client's language (es)");
  await h.shot("signed-copy-doc");
  await closeDoc(p);

  // С1: the company, the job and its place are called otherwise today — the document says what was signed, the page is of today
  const { status: _s, signed: _d, approval_method: _m, approved_at: _a, signature: _g, ...signedThen } = signedAnswer;
  answer = { ...signedAnswer, company: { ...signedAnswer.company, name: "Renamed Gutters" }, job_title: "Other title", property: { ...signedAnswer.property, address: "99 New Rd" }, signed_copy: signedThen };
  await h.go("/p/tok_e2e3199_kept_0123456789012");
  await tid("cop-pdf").waitFor({ timeout: 10000 });
  h.expect(await waited(p.getByText("Renamed Gutters").locator("visible=true").first().waitFor({ timeout: 4000 })), "the page: the company as it is called today");
  await watchPrint(p);
  await tid("cop-pdf").getByRole("button").click();
  const keptDoc = await openedDoc(p, "<svg");
  h.expect(keptDoc.includes("Acme Gutters") && keptDoc.includes("12 Oak St"), "the document: the company and the place as they were signed");
  h.expect(!/Renamed Gutters|Other title|99 New Rd/.test(keptDoc), "the document: nothing of today's cards");
  await closeDoc(p);

  // the client signs on the server's page: the consent that was on the screen goes with the signature
  const ACCEPT = "**/rest/v1/rpc/portal_accept_change_order*";
  const { signature: _none, approved_at: _when, ...waiting } = signedAnswer;
  answer = { ...waiting, status: "sent", signed: false, approval_method: null };
  const sent = [];
  await p.route(ACCEPT, (route) => {
    sent.push(route.request().postDataJSON());
    answer = signedAnswer;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "approved" }) });
  });
  await h.go("/p/tok_e2e3199_signs_012345678901");
  await tid("cop-consent").click();
  await tid("signature-pad").scrollIntoViewIfNeeded();
  const box = await tid("signature-pad").boundingBox();
  await p.mouse.move(box.x + 30, box.y + 60);
  await p.mouse.down();
  for (let i = 0; i < 20; i++) await p.mouse.move(box.x + 30 + i * 10, box.y + 60 - Math.sin(i / 2) * 30);
  await p.mouse.up();
  await tid("signature-confirm").click();
  await tid("cop-signed").waitFor({ timeout: 10000 });
  h.expect(sent.length === 1 && /^\d{4}-\d{2}-\d{2}$/.test(sent[0].p_consent_version) && sent[0].p_consent_lang === "es" && sent[0].p_consent === true, `one signature, with the consent's version and language (${JSON.stringify(sent.map(({ p_svg, ...x }) => x))})`);
  await p.unroute(ACCEPT);

  // an older server: signed, but no `signature` — the card stands, no button
  answer = { ...signedAnswer, signature: undefined };
  await h.go("/p/tok_e2e3199_nosignature_0123456");
  await tid("cop-signed").waitFor({ timeout: 10000 });
  h.expect((await pdfButtons()) === 0, "no `signature`: no button");

  // agreed by the client's word: nothing was signed, no button
  answer = { ...signedAnswer, signature: undefined, signed: false, approval_method: "manual" };
  await h.go("/p/tok_e2e3199_byword_01234567890");
  await tid("cop-agreed").waitFor({ timeout: 10000 });
  h.expect((await pdfButtons()) === 0, "agreed by word: no button");

  for (const url of Object.keys(rpc)) await p.unroute(url);
};
