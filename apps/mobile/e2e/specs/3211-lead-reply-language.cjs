/**
 * e2e 3211 — «Ответить» to a lead writes in the client's language, not the app's (#3211, rule 7: what goes to the client —
 * `tFor(docLanguageFor(db, { leadId }))`). Every view, the director, the app in Russian: a new lead whose language is English
 * (the company's documents in Russian, so neither the app nor the company could give English by chance) → the lead's step
 * «Ответить» → the draft in the sheet is the English one, not the Russian.
 * Finds things by testID and the store; waits on what it checks.
 */
const KEY = "octo.db.v5";
const EN = "Hi! Thanks for reaching out.";
const RU = "Здравствуйте! Спасибо за заявку.";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();

  await h.go("/");
  // the demo's own record, changed and put back for the next load through h.seed (never written from the running app, CHECKS §9 №12)
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db, KEY, { timeout: 8000 });
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const l = raw.db.leads.find((x) => x.status === "new" && !x.customerId);
  l.language = "en";
  for (const person of l.people || []) person.language = "en";
  raw.db.company.docLanguage = "ru";
  const id = l.id;
  await h.seed(KEY, raw);

  await h.go(`/lead/${id}`);
  await tid("lead-screen-more").getByRole("button").first().click();
  await tid("lead-act-reply").click();
  const field = h.sheet().locator("textarea, input").first();
  await field.waitFor({ timeout: 5000 });
  const text = await field.inputValue();
  h.expect(text.startsWith(EN), `#3211: the reply draft is in the lead's English (${text.slice(0, 40)}…)`);
  h.expect(!text.startsWith(RU), "#3211: not in the app's Russian");
  await h.shot("reply-en");
};
