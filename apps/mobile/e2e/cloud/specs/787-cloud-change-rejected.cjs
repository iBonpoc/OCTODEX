/**
 * e2e 787 — a change without money the server refused does not vanish silently either (#787, A-04; rule 6), against a
 * real Supabase. The server's answer is replaced in the browser (page.route), the rest is the real stack: a client's
 * name change queued with four refusals already gets its fifth (403 / 42501) → it leaves the outbox, and
 * - «Профиль и настройки» shows the card «Изменение не сохранено на сервере» (our own words, not the server's text);
 * - «Открыть» opens the client it was about (rule 33: the button goes where it is fixed).
 */
const { waited } = require("../../sheet.cjs");
const { signIn, seedOutbox } = require("../signIn.cjs");
const openSync = require("../openSync.cjs");

const uuid = () => "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

// the browser logs the replaced 403 as a console error: here it is the test's own
exports.allowConsole = [/status of 403/, /Failed to load resource/];

exports.run = async (h, { seed }) => {
  const p = h.page;
  const a1 = seed.users.a1;
  await signIn(h, a1);

  const owner = { userId: a1.userId, companyId: a1.companyId };
  const at = new Date(Date.now() - 60_000).toISOString();
  const clientId = uuid();
  // one card per record and person (#787 review №1): its id is the person's and the client's
  const cardId = `chg-${a1.userId}-${`/client/${clientId}`.replace(/[^A-Za-z0-9]+/g, "-")}`;
  await seedOutbox(h, [{ id: "q-rej787", op: { k: "customer.update", id: clientId, name: "Nightly 787" }, at, tries: 4, owner }]);
  const refuse = async (route) => {
    if (route.request().method() === "GET" || !/\/customers/.test(route.request().url())) return route.continue();
    return route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ code: "42501", message: "new row violates row-level security policy for table \"customers\"" }) });
  };
  await p.route("**/rest/v1/**", refuse);
  await h.go("/settings/profile");
  await openSync(h);
  await p.evaluate(() => window.dispatchEvent(new Event("online")));

  // the card itself, not the section title (CHECKS §9 №3): wait for it, no fixed sleeps
  const cardOk = await waited(p.getByTestId(`rejected-${cardId}`).last().waitFor({ timeout: 20_000 }));
  h.expect(cardOk, "the refused client change is a card in «Профиль и настройки»");
  const card = await p.getByTestId(`rejected-${cardId}`).last().innerText();
  h.expect(/Изменение не сохранено на сервере/.test(card), `what it was (${card})`);
  h.expect(!/row-level|violates/.test(card), "our own words, not the server's English text");
  // the outbox is written to the phone 250 ms after the change (persist): wait for it (CHECKS §9 №3)
  const gone = await waited(p.waitForFunction(() => !JSON.parse(localStorage.getItem("octo.outbox.v1") || "[]").some((x) => x.id === "q-rej787"), null, { timeout: 5_000 }));
  h.expect(gone, "the refused op left the outbox");
  await h.shot("profile");

  // «Открыть»: the client it was about
  await p.getByTestId(`rejected-open-${cardId}`).last().click();
  h.expect(await waited(p.waitForURL(new RegExp(`/client/${clientId}`), { timeout: 10_000 })), `«Открыть»: the client (${p.url()})`);
  await p.unroute("**/rest/v1/**", refuse);
};
