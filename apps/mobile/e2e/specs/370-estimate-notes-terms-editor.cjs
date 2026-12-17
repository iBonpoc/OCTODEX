/**
 * e2e 370 — «Notes — заметка» and «Terms — условия» in the estimate editor (DS §8.12, spec 40 §6, #1304), every view, by testID:
 * - a new estimate for a Spanish-reading client: Terms = the company's Spanish default, «Español» on the row;
 * - another client (English): the untouched text follows their language; an edited text stays when the client changes;
 * - a Terms text that speaks of arbitration: «согласуйте с юристом» (a warning, nothing blocked);
 * - a template picked in «С чего начать?» keeps the Terms (a template never carries them, spec 40 §7);
 * - Notes closed by «×» are saved as by «Готово»;
 * - saved: the estimate keeps its own Terms and Notes; the template editor has no Terms row.
 */
const DB_KEY = "octo.db.v5";
const EN = "Net 15. Cleanup included (тестовые).";
const ES = "Neto 15. Limpieza incluida (тестовые).";

exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const { sheetGone, closeSheet, pressEscUntilClosed } = require("../sheet.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();
  const rowSays = (id, re) => p.waitForFunction(([id, src]) => new RegExp(src).test(document.querySelector(`[data-testid="${id}"]`)?.textContent || ""), [id, re.source], { timeout: 3000 });

  await h.go("/today");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  raw.db.company.estimate = { ...raw.db.company.estimate, termsByLang: { en: EN, es: ES } };
  const TPL = "00000000-0000-4000-8000-000000000370";
  raw.db.estimateTemplates = [{ id: TPL, name: "Gutter clean (тестовые)", doc: { options: [{ id: "00000000-0000-4000-8000-0000000003c1", name: "Good", lines: [{ id: "00000000-0000-4000-8000-0000000003d1", name: "Clean (тестовые)", group: "service", quantity: "1", unit: "ea", unitPriceCents: 5000 }] }], settings: { discount: null, tax: { enabled: false, rateBps: 0, groups: { service: true, labor: true, material: true } }, deposit: { kind: "none" }, caHic: true } } }];
  // c2 reads Spanish (its main person's language); c1 — the company's language (English)
  raw.db.customers = raw.db.customers.map((c) =>
    c.id !== "c2" ? c : { ...c, people: c.people?.length ? c.people.map((x, i) => (i === 0 ? { ...x, language: "es" } : x)) : [{ id: "pp370", name: c.name, role: "main", phones: [], emails: [], language: "es" }] });
  await h.seed(DB_KEY, raw);

  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  // «С чего начать?» → the template: its lines come, the Terms stay the client's
  await tid(`est-start-${TPL}`).click();
  await sheetGone(p);
  await tid("est-terms-row").waitFor({ timeout: 8000 });
  await rowSays("est-terms-row", /Neto 15/);
  h.expect((await p.locator('[data-testid^="est-line-"]').count()) === 1, "the template's line came");
  await line.fold(h);
  h.expect((await tid("est-terms-lang").innerText()).trim() === "ES", "the language the client reads them in");
  h.expect(/Не заполнено/.test(await tid("est-notes-row").innerText()), "Notes: nothing yet");
  await h.shot("new");

  // another client: the untouched text follows their language
  // #4499 (PR #4526): a tap on the draft's client opens its card; another client — «⋯ → Сменить клиента»
  await line.editorMenu(h, "est-change-client");
  await tid("est-client-pick-p1").click();
  await sheetGone(p);
  await rowSays("est-terms-row", /Net 15/);
  h.expect((await tid("est-terms-lang").innerText()).trim() === "EN", "English for this client");

  // the text edited: it stays when the client changes; arbitration — the warning
  await tid("est-terms-row").click();
  const field = tid("est-terms-field").locator("textarea, input").first();
  await field.waitFor({ timeout: 3000 });
  await field.fill("Disputes go to binding arbitration (тестовые).");
  await tid("est-terms-sheet-arb").waitFor({ timeout: 3000 });
  await h.shot("terms-sheet");
  await tid("est-nt-done").getByRole("button").click();
  await sheetGone(p);
  await tid("est-terms-arb").waitFor({ timeout: 3000 });
  // #4499 (PR #4526): a tap on the draft's client opens its card; another client — «⋯ → Сменить клиента»
  await line.editorMenu(h, "est-change-client");
  await tid("est-client-pick-p2").click();
  await sheetGone(p);
  await rowSays("est-terms-row", /arbitration/);
  h.expect(!/Neto 15/.test(await tid("est-terms-row").innerText()), "an edited text stays when the client changes");

  // Notes — closed by «×»: saved as by «Готово» (DS §8.12: closing is saving)
  await tid("est-notes-row").click();
  await tid("est-notes-field").locator("textarea, input").first().fill("Gate code 1234");
  // (a phone: the sheet's «×»; from 820 a centred window: Esc — both close it, both save)
  if (h.layout.width < 820) await closeSheet(p);
  else await pressEscUntilClosed(p);
  await rowSays("est-notes-row", /Gate code 1234/);

  // saved: its own Terms and Notes
  await line.addCustom(h, "Gutter clean (тестовые)", 100);
  await line.wholeBar(h); // #4403: a banner over the lines makes the page longer — «Итого» may be the capsule
  await tid("ue-save").click();
  await p.waitForFunction((k) => (JSON.parse(localStorage.getItem(k))?.db?.estimates ?? []).some((e) => e.doc?.note === "Gate code 1234"), DB_KEY, { timeout: 8000 });
  const saved = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).db.estimates.find((e) => e.doc?.note === "Gate code 1234"), DB_KEY);
  h.expect(saved.doc.terms === "Disputes go to binding arbitration (тестовые).", `saved with its own Terms (${saved.doc.terms})`);
  h.expect((await count("est-terms-arb")) <= 1, "one warning at most");

  // the template editor: Notes only — a template never carries Terms
  await h.go(`/estimate/new?editTemplate=${TPL}`);
  await tid("est-notes-row").waitFor({ timeout: 8000 });
  h.expect((await count("est-terms-row")) === 0, "the template editor has no Terms row");
};
