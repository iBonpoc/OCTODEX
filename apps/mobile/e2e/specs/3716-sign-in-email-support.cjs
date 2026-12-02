/**
 * e2e 3716 — an error under the email field that sends the person to support has its way there (#3716). Demo build; Supabase
 * Auth's answer is put in by the browser (page.route on /auth/v1/otp). By testID.
 * - С1 ДАНО the built-in mail refuses the address (`email_address_not_authorized`) КОГДА «Получить код» ТОГДА under the email
 *   field: «…напишите в поддержку» and the button «Написать в поддержку» (`auth-email-support`);
 * - С2 ДАНО a mistyped address (an email-field error that needs no person) ТОГДА no support button there.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").last();
  const none = async (id) => (await p.getByTestId(id).locator("visible=true").count()) === 0;
  await p.route("**/auth/v1/otp*", (route) =>
    route.fulfill({
      status: 400,
      contentType: "application/json",
      body: JSON.stringify({ code: 400, error_code: "email_address_not_authorized", msg: 'Email address "new.person@gmail.com" cannot be used as it is not authorized' }),
    }),
  );

  await h.go("/auth/sign-in");
  await tid("auth-email").waitFor({ timeout: 6000 });

  // С2: the field's own error (no address) — nothing to write to support about
  await tid("auth-send-code").click();
  await tid("auth-email").getByText(/Укажите почту/).waitFor({ timeout: 4000 });
  h.expect(await none("auth-email-support"), "a missing address: no support button");

  // С1: the address refused — the words and the way to support, under the field
  await tid("auth-email").locator("input").last().fill("new.person@gmail.com");
  await tid("legal-agree").click();
  await tid("auth-send-code").click();
  await tid("auth-email").getByText(/напишите в поддержку/).waitFor({ timeout: 6000 });
  await tid("auth-email-support").waitFor({ timeout: 4000 });
  h.expect(/Написать в поддержку/.test(await tid("auth-email-support").innerText()), "the button says where it goes");
  await h.shot("email-support");
};
// the refusal is a 400 from Auth (put in by the spec): its console line is expected
exports.allowConsole = [/status of 400 /];
