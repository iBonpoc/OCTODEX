/**
 * e2e 1832 — the estimate in the red warns, never forbids (founder 02.12.2026: «запрещать не надо, но нужно предупреждать. И, может
 * быть, при сохранении диалоговое окно еще показывать»; design/crm review 02.12: no dialog at the send — DS Б3; «Готово» asks only
 * for a new or deeper loss). Every view, by testID:
 * #5571: a draft saves itself, so «Готово» of a draft asks nothing — its loss is said where it is sent (С4); the window is for one the client has.
 * - С1 ДАНО a new estimate, a line $1,000 at a cost of $1,200 КОГДА «Готово» ТОГДА no window, saved: the estimate's own screen opens;
 * - С2 ДАНО that estimate sent, the cost raised КОГДА «Готово» ТОГДА the window `est-loss-ask` with the loss; «Назад» — the editor stays;
 * - С3 КОГДА «Готово» → «Сохранить» ТОГДА saved;
 * - С4 ДАНО that saved estimate КОГДА «Отправить» ТОГДА the send sheet has the `warn` line «Смета в минус…» (`send-loss`), no window;
 * - С5 ДАНО the draft opened again, its name changed (the same loss) КОГДА ушли ТОГДА no window, saved; the sent one (after С3), its
 *   name changed КОГДА «Готово» ТОГДА no window, saved at once;
 * - С6 ДАНО a line in profit ($1,000 at $600) КОГДА «Готово» ТОГДА no window, saved at once.
 * The rule itself (the discount, the tech, hidden lines, options, «deeper») — unit test/lossCheck.test.ts.
 */
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const vis = (sel) => p.locator(sel).locator("visible=true");
  const savedScreen = (u) => /\/estimate\/[^/?]+/.test(u.pathname) && !/\/estimate\/new/.test(u.pathname);

  const start = async () => {
    await h.go("/today");
    const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
    raw.db.estimateTemplates = [];
    await h.seed(DB_KEY, raw);
    await h.go("/estimate/new?customerId=c2&propertyId=p2");
    await require("../estimateLine.cjs").ready(h);
  };
  const addLine = async (price, cost) => {
    await require("../estimateLine.cjs").press(h, "new");
    const id = (await vis('[data-testid^="est-collapse-"]').first().getAttribute("data-testid")).replace("est-collapse-", "");
    await vis(`[data-testid="est-name-${id}"] textarea`).first().fill("Install gutters");
    await vis(`[data-testid="est-price-${id}"] input`).first().fill(String(price));
    await vis(`[data-testid="est-cost-${id}"] input`).first().fill(String(cost));
    await line.fold(h);
    return id;
  };

  // С1: a draft in the red saves itself: «Готово» asks nothing — the send says it (С4)
  await start();
  await addLine(1000, 1200);
  await line.save(h);
  await p.waitForURL(savedScreen, { timeout: 8000 });
  h.expect((await p.getByTestId("est-loss-ask").count()) === 0, "a draft: no window at «Готово»");
  const id = new URL(p.url()).pathname.split("/").pop();

  // С4: «Отправить» — no window; the send sheet says it in a `warn` line
  await p.getByTestId(line.SEND).locator("visible=true").first().click();
  const note = tid("send-loss");
  await note.waitFor({ timeout: 3000 });
  h.expect(/−\$200/.test(await note.innerText()), `the send sheet: the loss line (${await note.innerText()})`);
  h.expect((await p.getByTestId("est-loss-ask").count()) === 0, "the send: no window");
  await h.shot("send");

  // С5: the same loss again (only the name changed) — the draft saves itself, no window
  await line.open(h, id);
  await line.ready(h);
  await vis('[data-testid="ue-title"] input').first().fill("Gutters (renamed)");
  await line.save(h);
  await p.waitForFunction(([k, i]) => JSON.parse(localStorage.getItem(k)).db.estimates.find((e) => e.id === i)?.title === "Gutters (renamed)", [DB_KEY, id], { timeout: 8000 });
  await p.waitForURL(savedScreen, { timeout: 8000 });
  h.expect((await p.getByTestId("est-loss-ask").count()) === 0, "the same loss: no window again");

  // С6: in profit — no window, saved at once
  await start();
  await addLine(1000, 600);
  await line.save(h);
  await p.waitForURL(savedScreen, { timeout: 8000 });
  h.expect((await p.getByTestId("est-loss-ask").count()) === 0, "in profit: no window");

  // С2, С3: the client has it — «Готово» asks about a deeper loss, as before
  {
    await h.go("/today");
    const raw = await p.evaluate((x) => JSON.parse(localStorage.getItem(x)), DB_KEY);
    Object.assign(raw.db.estimates.find((e) => e.id === id), { status: "sent", sentAt: new Date().toISOString() });
    await h.seed(DB_KEY, raw);
  }
  await line.open(h, id);
  await line.ready(h);
  const a = (await vis('[data-testid^="est-line-"]').first().getAttribute("data-testid")).replace("est-line-", "");
  await tid(`est-line-${a}`).click();
  await vis(`[data-testid="est-cost-${a}"] input`).first().fill("1300");
  await line.fold(h);
  await line.save(h);
  const askBox = tid("est-loss-ask");
  await askBox.waitFor({ timeout: 3000 });
  // the text comes with the window's entering — wait for the sum itself, not the box
  const body = askBox.getByText(/\$300/).first();
  await body.waitFor({ timeout: 3000 });
  const text = await body.textContent();
  h.expect(/−\$300(\.00)?(?!\d|\.\d)/.test(text) && /1/.test(text), `the window names the loss −$300 and the line: ${text}`);
  h.expect(/\/estimate\/new/.test(p.url()), "not saved while the window is up");
  await h.shot("ask");
  await tid("est-loss-back").click();
  await p.getByTestId("est-loss-ask").waitFor({ state: "detached", timeout: 3000 });
  h.expect(/\/estimate\/new/.test(p.url()) && (await p.getByTestId(`est-line-${a}`).locator("visible=true").count()) >= 1, "«Назад»: still the editor, the line is there");
  await line.save(h);
  await tid("est-loss-go").waitFor({ timeout: 3000 });
  await tid("est-loss-go").click();
  await p.waitForURL(savedScreen, { timeout: 8000 });

  // С5 for what the client has: the same loss (only the name changed) — «Готово» saves at once
  // (saved with changes, it is a draft again — sent once more, as the client has it)
  {
    await h.go("/today");
    const raw = await p.evaluate((x) => JSON.parse(localStorage.getItem(x)), DB_KEY);
    Object.assign(raw.db.estimates.find((e) => e.id === id), { status: "sent", sentAt: new Date().toISOString() });
    await h.seed(DB_KEY, raw);
  }
  await line.open(h, id);
  await tid("ue-save").waitFor({ timeout: 8000 });
  await vis('[data-testid="ue-title"] input').first().fill("Gutters (sent, renamed)");
  await line.save(h);
  await p.waitForURL(savedScreen, { timeout: 8000 });
  h.expect((await p.getByTestId("est-loss-ask").count()) === 0, "the same loss: no window again");
};
