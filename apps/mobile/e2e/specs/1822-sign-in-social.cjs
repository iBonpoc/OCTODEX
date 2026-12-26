/**
 * e2e 1822 — «Продолжить с Google» on the site (docs/specs/52-sign-in.md §15, С5). Supabase's /auth/v1/authorize is put in
 * by the browser (page.route, no network: no real Google in a run). By testID (CHECKS §9 п.2).
 * - step 1 has «Продолжить с Google» over the email, «или по коду из письма» under it; no Apple button on the site
 *   (Apple's own sheet is the iPhone build only; the web secret is #3396);
 * - without the consent tick it is said at the tick and by the button (#5455), and nothing opens (as «Получить код»);
 * - with the tick the page goes to Supabase's authorize for Google with a PKCE challenge, coming back to /auth/callback;
 * - the page Google comes back to with a refusal says what to do and leads back to sign-in;
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").last();
  const authorize = [];
  await p.route("**/auth/v1/authorize*", (route) => {
    authorize.push(route.request().url());
    return route.fulfill({ status: 200, contentType: "text/html", body: "<html><body>google</body></html>" });
  });

  await h.go("/auth/sign-in");
  await tid("auth-google").waitFor({ timeout: 6000 });
  h.expect(/Продолжить с Google/.test(await tid("auth-google").innerText()), "«Продолжить с Google» on step 1");
  h.expect((await p.getByTestId("auth-apple").count()) === 0, "no Apple button on the site");
  const [g, email] = await Promise.all([tid("auth-google").boundingBox(), tid("auth-email").boundingBox()]);
  h.expect(g && email && g.y + g.height <= email.y, "Google stands over the email");
  h.expect(/или по коду из письма/.test(await tid("auth-social").innerText()), "«или по коду из письма» between them");
  await h.shot("step1-social");

  // no tick: said at the tick, nothing opens
  await tid("auth-google").click();
  await tid("auth-agree-error").waitFor({ timeout: 4000 });
  h.expect(authorize.length === 0, "nothing opens without the tick");
  // #5455: …and by the button that was pressed — on a phone the tick may be below the screen
  const said = await tid("auth-social-error").boundingBox();
  h.expect(said && said.y >= g.y + g.height && said.y - (g.y + g.height) <= 24, "said right under «Продолжить с Google»");
  await h.shot("no-tick");

  // the tick: off to Supabase → Google, with PKCE, back to /auth/callback
  await tid("legal-agree").click();
  h.expect((await p.getByTestId("auth-social-error").count()) === 0, "ticked: the words by the button are gone");
  await Promise.all([p.waitForURL(/\/auth\/v1\/authorize/, { timeout: 8000 }), tid("auth-google").click()]);
  h.expect(authorize.length === 1, `one authorize: ${authorize.length}`);
  const u = new URL(authorize[0]);
  h.expect(u.searchParams.get("provider") === "google", "provider google");
  h.expect(/\/auth\/callback$/.test(u.searchParams.get("redirect_to") || ""), `back to /auth/callback: ${u.searchParams.get("redirect_to")}`);
  h.expect(!!u.searchParams.get("code_challenge") && u.searchParams.get("code_challenge_method") === "s256", "PKCE: a code challenge, never tokens in the address");

  // back with a refusal: the words of the app and the way back
  await h.go("/auth/callback?error=server_error&error_description=Unable%20to%20exchange%20external%20code");
  await tid("auth-callback-back").waitFor({ timeout: 6000 });
  h.expect(/Вход не завершён|Этот вход здесь пока недоступен/.test(await tid("auth-callback").innerText()), "the app's words, not Google's English");
  h.expect(!/Unable to exchange/.test(await h.text()), "never the provider's text");
  await h.shot("callback-refused");
  await tid("auth-callback-back").click();
  await p.waitForURL(/\/auth\/sign-in$/, { timeout: 6000 });
  await tid("auth-google").waitFor({ timeout: 6000 });
};
