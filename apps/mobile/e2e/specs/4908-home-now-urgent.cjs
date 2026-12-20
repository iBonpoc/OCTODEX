/**
 * e2e 4908 — «Сейчас» of the Home: the urgent thing first for the office (#4894, founder 20.12 on #4652, variant «А»), every view.
 * The demo has a lead waiting 22 min (red): the office's card is «Срочно» with its step; the tech's card stays their own visit.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/today");
  await tid("home-main-verb").waitFor({ timeout: 8000 });
  h.expect(/Ответить/.test(await tid("home-main-verb").innerText()), "the office: «Сейчас» holds the reply to the waiting lead");
  h.expect((await p.getByTestId("home-main-en-route").count()) === 0 && (await p.getByTestId("home-main-open").count()) === 0, "the office: not the next visit's step");
  await h.expectText(/Срочно/i, "the card says «Срочно»");
  await h.shot("urgent");
  // the tech: their own visit, never the office's lead
  await p.evaluate(() => localStorage.setItem("octo.role.v1", JSON.stringify("tech")));
  await h.go("/today");
  await p.waitForFunction(() => document.querySelector('[data-testid="home-main-en-route"], [data-testid="home-main-open"], [data-testid="home-main-verb"]'), null, { timeout: 8000 });
  h.expect((await p.getByTestId("home-main-verb").count()) === 0, "the tech: «Сейчас» is not the office's lead");
};
