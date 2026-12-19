/**
 * e2e 371 — the company's Terms by language and an estimate made before #1304 (DS §8.12, spec 40 §6, #1304), every view:
 * - «Компания → Документы»: one terms field (#4740: no per-language fields, founder #4691); arbitration — «согласуйте с юристом»;
 *   saved into termsByLang.en; Spanish terms kept from before — a new estimate of a Spanish-reading client takes them;
 * - no Spanish at the company: «подставлен English»; a signed estimate (a signature, another status): Terms read only;
 * - an estimate without the `terms` key: its row shows the company's default; opened, closed unchanged and saved —
 *   still no key (its client goes on reading the default, as before).
 */
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const { sheetGone, closeSheet, pressEscUntilClosed } = require("../sheet.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();

  await h.go("/today");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  raw.db.company.estimate = { ...raw.db.company.estimate, termsByLang: { en: "Net 15 (тестовые)." }, terms: "Net 15 (тестовые)." };
  raw.db.estimateTemplates = [];
  // an estimate made before #1304: no `terms` key, not signed (it can still be changed); its client reads Spanish too
  const old = raw.db.estimates.find((e) => e.doc && !e.approval && !["approved", "awaiting_countersign", "declined"].includes(e.status));
  delete old.doc.terms;
  const es = (c, id) => ({ ...c, people: c.people?.length ? c.people.map((x, i) => (i === 0 ? { ...x, language: "es" } : x)) : [{ id, name: c.name, role: "main", phones: [], emails: [], language: "es" }] });
  raw.db.customers = raw.db.customers.map((c) => (c.id === "c2" ? es(c, "pp371") : c.id === old.customerId ? es(c, "pp371b") : c));
  // signed by the client (a signature on it) though its status is another: its Terms are read only (one rule with /p/)
  const signedOne = { ...JSON.parse(JSON.stringify(old)), id: "e-371-signed", number: "EST-0371", status: "sent", approval: { signedAt: "2026-11-01T18:00:00.000Z", name: "Client (тестовые)" } };
  delete signedOne.doc.terms;
  raw.db.estimates.push(signedOne);
  await h.seed(DB_KEY, raw);
  await h.seed("octo.role.v1", "director");

  // the company has no Spanish yet: the Spanish-reading client's new estimate says the English ones came
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await tid("est-terms-row").click();
  await tid("est-terms-fallback").waitFor({ timeout: 3000 });
  if (h.layout.width < 820) await closeSheet(p);
  else await pressEscUntilClosed(p);
  // the signed one: the Terms row does not open
  await h.go(`/estimate/new?id=${signedOne.id}`);
  await tid("est-terms-row").waitFor({ timeout: 8000 });
  h.expect((await tid("est-terms-row").getByRole("button").count()) === 0, "signed (a signature, another status): Terms read only");

  // the company (#4740, founder 18.12 #4691: he keeps a template per language): one terms field, its label inside, no language over it
  // and no «Добавить: Español»; arbitration still warns; saved into termsByLang.en
  await h.go("/company/documents");
  await tid("co-terms-en").waitFor({ timeout: 8000 });
  h.expect((await count("co-terms-es")) === 0 && (await count("co-terms-add-es")) === 0 && (await count("co-terms-add-ru")) === 0, "one terms field, no «Добавить: Español / Русский»");
  const enField = tid("co-terms-en").locator("textarea, input").first();
  await enField.fill("Net 15. Binding arbitration (тестовые).");
  await tid("co-terms-arb-en").waitFor({ timeout: 3000 });
  await h.shot("company");
  await tid("co-save").getByRole("button").click();
  await p.waitForFunction((k) => /Binding arbitration/.test(JSON.parse(localStorage.getItem(k))?.db?.company?.estimate?.termsByLang?.en || ""), DB_KEY, { timeout: 5000 });
  // Spanish terms kept from before (the data stays: a company that wrote them earlier) — a Spanish-reading client still gets them
  const raw2 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  raw2.db.company.estimate.termsByLang = { ...raw2.db.company.estimate.termsByLang, es: "Neto 15. Arbitraje vinculante (pruebas)." };
  await p.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [DB_KEY, raw2]);

  // a new estimate of the Spanish-reading client takes it
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await tid("est-terms-row").waitFor({ timeout: 8000 });
  await p.waitForFunction(() => /Arbitraje/.test(document.querySelector('[data-testid="est-terms-row"]')?.textContent || ""), null, { timeout: 3000 });

  // the old estimate: the row shows the default its client reads; opened, closed unchanged, saved — still no key
  await h.go(`/estimate/new?id=${old.id}`);
  await tid("est-terms-row").waitFor({ timeout: 8000 });
  const oldRow = await tid("est-terms-row").innerText();
  h.expect(/Arbitraje vinculante/.test(oldRow) && (await tid("est-terms-lang").innerText()).trim() === "ES", `an old estimate: the company's default in its client's language (${oldRow})`);
  await tid("est-terms-row").click();
  await tid("est-terms-field").waitFor({ timeout: 3000 });
  await tid("est-nt-done").getByRole("button").click();
  await sheetGone(p);
  // optional: #2363 q72 — scrolled down, «Итого» is the capsule; a tap opens the bar with «Готово» (at the top it is the bar already)
  if (await tid("ue-save-capsule").locator("visible=true").count()) await tid("ue-save-capsule").click();
  // #2381 Р1: «Готово» with nothing changed only closes — nothing is written
  const read = () => p.evaluate(([k, id]) => JSON.parse(localStorage.getItem(k)).db.estimates.find((x) => x.id === id), [DB_KEY, old.id]);
  const before = await read();
  await tid("ue-save").click();
  await p.getByTestId("est-terms-row").waitFor({ state: "detached", timeout: 8000 });
  const closed = await read();
  h.expect(JSON.stringify(closed) === JSON.stringify(before), "«Готово» without a change: closed, nothing written (Р1)");

  // one change (the title), then «Готово»: saved — and the old estimate still gets no Terms key (as before #1304)
  await h.go(`/estimate/new?id=${old.id}`);
  await tid("ue-title").waitFor({ timeout: 8000 });
  await tid("ue-title").locator("input, textarea").first().fill("Old estimate · edited");
  await p.waitForFunction((id) => JSON.parse(localStorage.getItem("octo.drafts.v1.demo") || "[]").some((d) => d.ctx === `edit|${id}`), old.id, { timeout: 5000 });
  if (await tid("ue-save-capsule").locator("visible=true").count()) await tid("ue-save-capsule").click();
  await tid("ue-save").click();
  await p.waitForFunction(([k, id]) => {
    const e = (JSON.parse(localStorage.getItem(k))?.db?.estimates ?? []).find((x) => x.id === id);
    return !!e && e.title === "Old estimate · edited" && !!e.doc?.savedAt;
  }, [DB_KEY, old.id], { timeout: 8000 });
  const after = await read();
  h.expect(!("terms" in after.doc), "an old estimate saved without changing Terms: still no key (as before #1304)");
};
