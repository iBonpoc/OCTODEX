/**
 * e2e 4908 — «Сейчас» of the Home: the urgent thing first for the office (#4894, founder 20.12 on #4652, variant «А»), every view.
 * The demo has a lead waiting 22 min (red): the office's card is «Срочно» with its step; the tech's card stays their own visit.
 * The spec's clock is the runner's (noon of the company's day; CHECKS §10 п.4 — also E2E_NOW 00:20 LA): at both the owner has an own
 * next visit, so the row «Следующий выезд» is there. My own LATE visit not being urgent — test/urgentFirst.test.ts.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/today");
  await tid("home-main-verb").waitFor({ timeout: 8000 });
  h.expect(/Ответить/.test(await tid("home-main-verb").innerText()), "the office: «Сейчас» holds the reply to the waiting lead");
  h.expect((await p.getByTestId("home-main-en-route").count()) === 0 && (await p.getByTestId("home-main-open").count()) === 0, "the office: not the next visit's step");
  await h.expectText(/Срочно/i, "the card says «Срочно»");
  // the person with their own next visit keeps the day's main step: a quiet row «Следующий выезд» with «В пути» under the card
  await tid("home-next-en-route").waitFor({ timeout: 5000 });
  const row = await tid("home-own-next").innerText();
  h.expect(/Следующий выезд/.test(row), "the own next visit stands in its row under the urgent card");
  // the row is the NEXT visit (the one the card shows without urgency), never one already running late: its start is not before now
  const m = row.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/);
  const nowMin = await p.evaluate(() => { const [hh, mm] = new Date().toLocaleTimeString("en-US", { timeZone: "America/Los_Angeles", hour12: false, hour: "2-digit", minute: "2-digit" }).split(":").map(Number); return (hh % 24) * 60 + mm; });
  const startMin = m ? ((Number(m[1]) % 12) + (m[3] === "PM" ? 12 : 0)) * 60 + Number(m[2]) : -1;
  h.expect(startMin >= nowMin, `the row's visit starts at/after now (row ${m?.[0]}, now ${Math.floor(nowMin / 60)}:${String(nowMin % 60).padStart(2, "0")}), not a late one`);
  await h.shot("urgent");
  // the tech: their own visit, never the office's lead
  await h.seed("octo.role.v1", "tech");
  await h.go("/today");
  await p.waitForFunction(() => document.querySelector('[data-testid="home-main-en-route"], [data-testid="home-main-open"], [data-testid="home-main-verb"]'), null, { timeout: 8000 });
  h.expect((await p.getByTestId("home-main-verb").count()) === 0, "the tech: «Сейчас» is not the office's lead");
  h.expect((await p.locator('[data-testid="home-main-en-route"], [data-testid="home-main-open"]').locator("visible=true").count()) > 0, "the tech: «Сейчас» is their own visit (its step)");
};
