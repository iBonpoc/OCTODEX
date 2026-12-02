/**
 * e2e 1832 — the estimate in the red warns, never forbids (founder 02.12.2026: «запрещать не надо, но нужно предупреждать. И, может
 * быть, при сохранении диалоговое окно еще показывать»; design/crm review 02.12: no dialog at the send — DS Б3; «Готово» asks only
 * for a new or deeper loss). Every view, by testID:
 * - С1 ДАНО a new estimate, a line $1,000 at a cost of $1,200 КОГДА «Готово» ТОГДА the window `est-loss-ask`: the profit −$200 and
 *   one line below the cost; the estimate is not saved yet;
 * - С2 КОГДА «Назад» ТОГДА the window goes, the editor stays with the line (nothing lost, nothing saved);
 * - С3 КОГДА «Готово» → «Сохранить» ТОГДА saved: the estimate's own screen opens;
 * - С4 ДАНО that saved estimate КОГДА «Отправить» ТОГДА the send sheet has the `warn` line «Смета в минус…» (`send-loss`), no window;
 * - С5 ДАНО it opened again, its name changed (the same loss) КОГДА «Готово» ТОГДА no window, saved at once;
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
    await tid("est-add-new").waitFor({ timeout: 8000 });
  };
  const addLine = async (price, cost) => {
    await tid("est-add-new").getByRole("button").click();
    const id = (await vis('[data-testid^="est-collapse-"]').first().getAttribute("data-testid")).replace("est-collapse-", "");
    await vis(`[data-testid="est-name-${id}"] input`).first().fill("Install gutters");
    await vis(`[data-testid="est-price-${id}"] input`).first().fill(String(price));
    await vis(`[data-testid="est-cost-${id}"] input`).first().fill(String(cost));
    await line.fold(h);
    return id;
  };

  // С1: in the red — the window, with the sum and the count
  await start();
  const a = await addLine(1000, 1200);
  await tid("ue-save").click();
  const askBox = tid("est-loss-ask");
  await askBox.waitFor({ timeout: 3000 });
  // the text comes with the window's entering — wait for the sum itself, not the box
  const body = askBox.getByText(/\$200/).first();
  await body.waitFor({ timeout: 3000 });
  const text = await body.textContent();
  h.expect(/−\$200(\.00)?(?!\d|\.\d)/.test(text) && /1/.test(text), `the window names the loss −$200 and the line: ${text}`);
  h.expect(/\/estimate\/new/.test(p.url()), "not saved while the window is up");
  await h.shot("ask");

  // С2: «Назад» — the editor stays, the line with it
  await tid("est-loss-back").click();
  await p.getByTestId("est-loss-ask").waitFor({ state: "detached", timeout: 3000 });
  h.expect(/\/estimate\/new/.test(p.url()), "«Назад»: still the editor");
  h.expect((await p.getByTestId(`est-line-${a}`).locator("visible=true").count()) >= 1, "«Назад»: the line is still there");

  // С3: «Сохранить» — saved, the estimate's screen
  await tid("ue-save").click();
  await tid("est-loss-go").waitFor({ timeout: 3000 });
  await tid("est-loss-go").click();
  await p.waitForURL(savedScreen, { timeout: 8000 });
  const id = new URL(p.url()).pathname.split("/").pop();

  // С4: «Отправить» — no window; the send sheet says it in a `warn` line
  await tid("est-send").click(); // the MainStep: its testID is on the button itself
  const note = tid("send-loss");
  await note.waitFor({ timeout: 3000 });
  h.expect(/−\$200/.test(await note.innerText()), `the send sheet: the loss line (${await note.innerText()})`);
  h.expect((await p.getByTestId("est-loss-ask").count()) === 0, "the send: no window");
  await h.shot("send");

  // С5: the same loss again (only the name changed) — «Готово» saves at once
  await h.go(`/estimate/new?id=${id}`);
  await tid("ue-save").waitFor({ timeout: 8000 });
  await vis('[data-testid="ue-title"] input').first().fill("Gutters (renamed)");
  await tid("ue-save").click();
  await p.waitForURL(savedScreen, { timeout: 8000 });
  h.expect((await p.getByTestId("est-loss-ask").count()) === 0, "the same loss: no window again");

  // С6: in profit — no window, saved at once
  await start();
  await addLine(1000, 600);
  await tid("ue-save").click();
  await p.waitForURL(savedScreen, { timeout: 8000 });
  h.expect((await p.getByTestId("est-loss-ask").count()) === 0, "in profit: no window");
};
