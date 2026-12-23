/**
 * Step 16, PR 2 (docs/specs/34-lead-intake.md §3, story map S1): the request page of a company /f/<token>, opened by a
 * homeowner without the app. The edge function is put in by the browser (page.route, no network):
 * GET → the company's form; POST → always {ok: true}. The page speaks the client's language (the browser's, ?lang=, the
 * chips), sends only what the form has (the hidden field empty, the opening time, a nonce kept for a retry), shows the
 * SMS box only when the company turned it on, and says «Request sent». An unknown token: «not available». A form that asks
 * for a captcha (#3313): on a host without the Turnstile key (here, a PR preview) no widget — it opens and sends, the server
 * holds the request for a person (#2012); with the widget (Cloudflare's script put in by the browser, ?e2eTurnstile) the
 * answer goes with the request, «Send» waits for a widget still solving, a widget that fails never blocks the send.
 */
const { waited } = require("../sheet.cjs");
const TOKEN = "f0123456789abcdef0123456789abcdef";
exports.run = async (h) => {
  const p = h.page;
  const posts = [];
  let failNext = false;
  let smsConsent = true;
  let captcha = false;
  await p.route("**/functions/v1/lead-intake*", async (route) => {
    const r = route.request();
    if (r.method() === "GET") {
      const t = new URL(r.url()).searchParams.get("t");
      const form = t === TOKEN ? { company: "Sunset Gutters", language: "en", captcha, sms_consent: smsConsent, categories: [
        { id: "0b000000-0000-4000-8000-000000000001", key: "gutters" }, { id: "0b000000-0000-4000-8000-000000000002", name: "Window cleaning" }] } : null;
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, form }) });
    }
    if (r.method() === "POST") {
      posts.push(JSON.parse(r.postData() || "{}"));
      // a busy answer (200 + ok:false here: a 5xx would be a console error of the run; the page treats both the same)
      if (failNext) { failNext = false; return route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":false,"code":"busy"}' }); }
      return route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' });
    }
    return route.fulfill({ status: 204, body: "" });
  });
  // #3313: Cloudflare's script, put in by the browser (no network): a widget that answers after a moment, or fails
  let widgetFails = false;
  let answerMs = 600;
  await p.addInitScript(() => { if (location.search.includes("e2eTurnstile")) window.__e2eTurnstile = true; });
  await p.route("**/turnstile/v0/api.js*", (route) => route.fulfill({ status: 200, contentType: "text/javascript", body: `
    window.turnstile = { n: 0, w: null,
      render(el, o) {
        const d = document.createElement("div");
        d.setAttribute("data-testid", "fake-turnstile");
        d.dataset.sitekey = o.sitekey; d.dataset.action = o.action; d.dataset.theme = o.theme; d.dataset.lang = o.language; d.dataset.size = o.size;
        d.textContent = "Success";
        el.appendChild(d);
        this.w = { d, o };
        setTimeout(() => ${widgetFails ? '{ d.dataset.state = "error"; o["error-callback"](); }' : 'o.callback("e2e-token-" + (++this.n))'}, ${answerMs});
        return "w1";
      },
      reset() { if (!this.w) return; const o = this.w.o; setTimeout(() => o.callback("e2e-token-" + (++this.n)), 100); },
      remove() { if (this.w) this.w.d.remove(); },
    };` }));
  const input = (id) => p.locator(`[data-testid="${id}"] input, [data-testid="${id}"] textarea`).first();
  const send = () => p.locator('[data-testid="intake-send"] [role="button"], [data-testid="intake-send"] button').first();

  // an unknown token: the same «not available» whatever the reason
  await h.go("/f/f00000000000000000000000000000000");
  await h.expectText(/This request form is not available/, "an unknown form, in the browser's language (en-US), not the app's Russian");

  // the company's form, in English (the browser), with its kinds of work and the SMS box
  await h.go(`/f/${TOKEN}?utm_source=gbp&utm_campaign=fall`);
  await h.expectText(/Sunset Gutters/, "the company's name");
  await h.expectText(/Tell Sunset Gutters what you need/, "in English");
  // #3691: the SMS box is always on the form, never ticked beforehand (CTIA, decision 11.11), the privacy policy right under it
  h.expect(await p.locator('[data-testid="intake-consent"]').count() === 1, "the SMS box is there");
  h.expect((await p.getByRole("switch", { name: /I agree to receive text messages/ }).first().getAttribute("aria-checked")) !== "true", "the SMS box is not ticked beforehand");
  h.expect(await p.getByTestId("intake-consent-privacy").count() === 1, "the privacy policy is one tap away");
  await h.expectText(/Msg frequency varies.*HELP for help/, "the CTIA words: frequency, rates, STOP, HELP");
  await h.expectText(/Gutters/, "a preset kind of work in the client's language");
  // the kinds of work are a «Type of work ⌄» row now (spec 56 §3 row 4): the company's own kind is in its menu (picked below)
  h.expect(await p.getByTestId("intake-category-button").locator("visible=true").count() === 1, "«Type of work» is a row with a menu");
  // #3717 (DS §11 п.3): the button is never off — a tap with no phone and no email says so under the phone field, nothing goes
  h.expect(await send().getAttribute("aria-disabled") !== "true", "no phone and no email: «Send request» is still on");
  const before = posts.length;
  await send().click();
  const phoneErr = p.getByTestId("field-phone-error").locator("visible=true").first();
  await phoneErr.waitFor({ timeout: 4000 });
  h.expect(/Leave a phone or an email/.test(await phoneErr.innerText()), "the words under the phone field");
  // scrolled below the header, the phone field in view and focused (DS §11 п.3)
  await p.waitForFunction(() => { const i = document.querySelector('[data-testid="intake-phone"] input'); return i && document.activeElement === i; }, null, { timeout: 4000 });
  // the focus comes `durBase` after the smooth scroll starts (requiredForm) — the page may still be on its way up from «Send»
  // at the bottom: wait for the scroll to land (CHECKS §9 №3), then check where the field stands
  const phoneY = () => { const e = [...document.querySelectorAll('[data-testid="intake-phone"]')].find((x) => x.offsetParent !== null); return e ? e.getBoundingClientRect().y : null; };
  const landed = await waited(p.waitForFunction(`(${phoneY.toString()})() > 40`, null, { timeout: 3000 }));
  const y = await p.evaluate(`(${phoneY.toString()})()`);
  h.expect(landed && y !== null && y > 40, `the phone field is below the header, not under it (y ${y === null ? "none" : Math.round(y)})`);
  h.expect(posts.length === before, "nothing sent without a contact");
  await h.shot("form-en");

  // Spanish from the «Language ⌄» row's menu (spec 56 §3 row 4): the whole page follows
  await p.getByTestId("intake-lang-button").locator("visible=true").first().click();
  await p.getByTestId("intake-lang-es").locator("visible=true").first().click();
  await h.expectText(/Cuéntele a Sunset Gutters lo que necesita/, "the language menu changes the page's language");
  h.expect(await p.getByRole("switch", { name: /Acepto recibir mensajes de texto de Sunset Gutters/ }).count() === 1, "the SMS consent text in Spanish");

  await input("intake-name").fill("Ana López");
  await input("intake-phone").fill("6265550113");
  await input("intake-message").fill("Limpiar canaletas, 2 pisos");
  await p.getByTestId("intake-category-button").locator("visible=true").first().click();
  await h.clickText("Window cleaning"); // the company's own kind of work, in the menu
  await p.getByRole("switch", { name: /Acepto recibir/ }).click();
  failNext = true; // the first send meets a busy server
  await send().click();
  await h.expectText(/Revise la conexión y envíe de nuevo/, "a busy server: the page says what to do and keeps the form");
  // #5151: the way out stands next to the trouble (StatusNote's button)
  await p.getByTestId("intake-error-retry").click();
  await h.expectText(/Solicitud enviada/, "sent");
  await h.expectText(/Sunset Gutters recibió su solicitud/, "who got it");
  h.expect(await p.locator('[data-testid="intake-sent"]').count() === 1, "the sent state");
  h.expect(await p.getByText("Лиды", { exact: true }).count() === 0, "no app menu on a homeowner's page (no side nav, no tab bar)");
  await h.shot("sent-es");

  h.expect(posts.length === 2, `two sends (one failed): ${posts.length}`);
  const [a, b] = posts;
  h.expect(a.nonce && a.nonce === b.nonce, "a retry keeps the same nonce: the server takes it as one request");
  h.expect(b.t === TOKEN && b.name === "Ana López" && b.phone.replace(/\D/g, "") === "6265550113" && b.message === "Limpiar canaletas, 2 pisos", "the fields");
  h.expect(b.language === "es", "the client's language goes with the request");
  h.expect(b.consent === true, "the consent the person ticked");
  h.expect(b.website === "", "the hidden field is empty");
  h.expect(b.category_id === "0b000000-0000-4000-8000-000000000002", "the kind of work chosen");
  h.expect(typeof b.filled_ms === "number" && b.filled_ms > 0, "how long the page was open, by the page's own clock (the server checks it)");
  h.expect(!("opened_at" in b), "no device time is sent");
  h.expect(b.utm && b.utm.utm_source === "gbp" && b.utm.utm_campaign === "fall", "where the visitor came from");
  h.expect(!("cost_cents" in b) && !("provider" in b) && !("event_key" in b), "a page sends no price, provider or event key");

  // a double tap sends once
  posts.length = 0;
  await h.go(`/f/${TOKEN}`);
  await input("intake-email").fill("ann@example.com");
  await send().dblclick();
  await h.expectText(/Request sent/, "sent after a double tap");
  h.expect(posts.length === 1, `a double tap sends once: ${posts.length}`);

  // a form that asks for a captcha on a host without the key (a PR preview, this run): no widget — the form opens and sends;
  // the server holds the request for a person (held / no_captcha, #2012), never «not available», never a lost request
  captcha = true;
  posts.length = 0;
  await h.go(`/f/${TOKEN}`);
  await input("intake-email").waitFor({ timeout: 6000 });
  h.expect(await p.getByText(/This request form is not available/).count() === 0, "a captcha form is not «not available»");
  await input("intake-email").fill("cap@example.com");
  await send().click();
  await h.expectText(/Request sent/, "a captcha form sends");
  h.expect(posts.length === 1 && posts[0].email === "cap@example.com" && !("captcha" in posts[0]), "sent once, with no captcha answer (the server holds it)");
  h.expect(await p.getByTestId("intake-captcha").count() === 0, "no widget where the key does not work");

  // С1 #3313: the widget on a captcha form — in a card right above «Send», the form's language and theme, action «lead»;
  // «Send» tapped while it is still solving waits for its answer, and the answer goes with the request
  posts.length = 0;
  answerMs = 2500; // the widget answers late: «Send» is tapped before it does
  await h.go(`/f/${TOKEN}?e2eTurnstile=1&lang=es`);
  await p.getByTestId("fake-turnstile").waitFor({ timeout: 6000 });
  const w = p.getByTestId("fake-turnstile");
  h.expect(await w.getAttribute("data-sitekey") === "1x00000000000000000000AA", "the browser runs use Cloudflare's test key, never the real one");
  h.expect(await w.getAttribute("data-action") === "lead" && await w.getAttribute("data-lang") === "es" && await w.getAttribute("data-size") === "flexible", "action «lead» (the server checks it), the form's language, the card's width");
  h.expect(await w.getAttribute("data-theme") === h.layout.theme, `the widget follows the theme: ${await w.getAttribute("data-theme")}`);
  const above = await p.evaluate(() => {
    const c = document.querySelector('[data-testid="intake-captcha"]').getBoundingClientRect();
    const b = document.querySelector('[data-testid="intake-send"]').getBoundingClientRect();
    return c.bottom <= b.top + 1;
  });
  h.expect(above, "the widget stands above «Send»");
  await input("intake-email").fill("widget@example.com");
  await send().click();
  await p.getByTestId("intake-captcha-wait").waitFor({ timeout: 2000 }); // the page says why «Send» waits, in the form's language
  await h.expectText(/Terminando la verificación antispam/, "the wait line in Spanish");
  h.expect(posts.length === 0, "nothing sent before the widget answers");
  await p.getByTestId("intake-sent").waitFor({ timeout: 6000 });
  await h.expectText(/Solicitud enviada/, "sent with the widget");
  answerMs = 600;
  h.expect(posts.length === 1 && /^e2e-token-\d+$/.test(posts[0].captcha || ""), `the widget's answer goes with the request: ${posts[0] && posts[0].captcha}`);
  await h.shot("captcha-sent-es");

  // С2 #3313: a busy server — the retry carries a fresh answer (one answer is good once) and the same nonce
  posts.length = 0;
  await h.go(`/f/${TOKEN}?e2eTurnstile=1`);
  await p.getByTestId("fake-turnstile").waitFor({ timeout: 6000 });
  await h.shot("captcha-form-en");
  await input("intake-phone").fill("6265550199");
  failNext = true;
  await send().click();
  await h.expectText(/Check the connection and send again/, "a busy server keeps the form");
  await send().click();
  await h.expectText(/Request sent/, "sent on the retry");
  h.expect(posts.length === 2 && posts[0].nonce === posts[1].nonce, "the same nonce on the retry");
  h.expect(posts[1].captcha && posts[1].captcha !== posts[0].captcha, `a fresh answer on the retry: ${posts[0].captcha} → ${posts[1].captcha}`);

  // С3 #3313: a widget that fails (blocked, Cloudflare down) never blocks the send: it goes without an answer, held for a person
  posts.length = 0;
  widgetFails = true;
  await h.go(`/f/${TOKEN}?e2eTurnstile=1`);
  await p.locator('[data-testid="fake-turnstile"][data-state="error"]').waitFor({ timeout: 6000 }); // the widget has failed
  await input("intake-email").fill("nowidget@example.com");
  await send().click();
  await h.expectText(/Request sent/, "a failed widget still sends");
  h.expect(posts.length === 1 && !("captcha" in posts[0]), "sent without an answer");
  h.expect(posts[0].consent !== true, "the box not ticked: no consent goes with the request");
  widgetFails = false;
  captcha = false;

  // a company whose old setting had the SMS box off; ?lang=ru — #3691: the box is there all the same
  smsConsent = false;
  await h.go(`/f/${TOKEN}?lang=ru`);
  await h.expectText(/Напишите Sunset Gutters, что нужно сделать/, "?lang= sets the language");
  h.expect(await p.locator('[data-testid="intake-consent"]').count() === 1, "the SMS box whatever the company's old setting");
  await h.shot("form-ru");

  // #5062: a browser in a language the documents do not have — the page is in the company's language, and that is not the
  // visitor's choice: the request goes without a language
  posts.length = 0;
  await p.addInitScript(() => { if (location.search.includes("e2eFrench")) Object.defineProperty(navigator, "language", { get: () => "fr-FR" }); });
  await h.go(`/f/${TOKEN}?e2eFrench=1`);
  await h.expectText(/Tell Sunset Gutters what you need/, "in the company's language");
  await input("intake-email").fill("french@example.com");
  await send().click();
  await h.expectText(/Request sent/, "sent");
  h.expect(posts.length === 1 && !("language" in posts[0]), `#5062: no language is made up (${posts[0]?.language})`);
};
