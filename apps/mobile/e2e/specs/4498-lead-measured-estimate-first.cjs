/**
 * e2e 4498 — a new lead already measured: «Сейчас» gives the estimate's step, not «Ответить» (founder 16.12, #4498; leadStepOf).
 * - the demo as the site shows it (#4533: its price list has the Gutters items — the founder's starting costs);
 * - a new lead: «Ответить» first (nothing made yet);
 * - «Замер gutter» → draw a run → «‹»: the draft of the measurement is on the lead and in «Деньги → Сметы», with a sum (#4533: was $0);
 * - the drawn measurement made the lead «На связи» (#4529: a talk was; the server does the same, db T718);
 * - back on the lead: the lead's first step is «Отправить смету», not «Ответить».
 * The empty draft ($0: never «Отправить смету»; the lead talked to is «Что дальше?» — #4529, manager 17.12 Б) is the unit
 * test's (leadWork.test.ts, leadRows.test.ts).
 * Finds things by testID; waits on what it checks.
 */
const { skipLength, savedOnce, enableGutters } = require("../gutters.cjs");
const DB_KEY = "octo.db.v5";
exports.moduleDemo = "on";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const db = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db, DB_KEY);
  const step = () => p.locator('[data-testid^="lead-next-"]').locator("visible=true").first().getAttribute("data-testid");
  // the main step is the one «lead-next-*» on the screen: wait for it, then check it is the only one
  const stepIs = async (id, what) => {
    await tid(id).waitFor({ timeout: 8000 });
    h.expect((await step()) === id, what);
  };
  const dbHas = (fn, arg) => p.waitForFunction(({ k, src, arg }) => {
    const d = (JSON.parse(localStorage.getItem(k) || "null") || {}).db;
    return !!d && new Function("d", "arg", `return (${src})(d, arg)`)(d, arg);
  }, { k: DB_KEY, src: fn.toString(), arg }, { timeout: 8000 });
  await h.go("/today");
  const lead = (await db()).leads.find((l) => l.status === "new" && (!l.lastInboundAt || l.lastInboundAt <= l.receivedAt));
  h.expect(!!lead, "the demo has a new lead the client wrote once");
  await h.go("/company/modules/gutters");
  await enableGutters(p);

  await h.go(`/lead/${lead.id}`);
  await tid("module-gutters-measure").waitFor({ timeout: 8000 });
  await stepIs("lead-next-book", "nothing made yet: «Book estimate visit» first");

  await tid("module-gutters-measure").getByRole("button").click();
  await p.waitForURL(/\/module\/gutters\/draw\?/, { timeout: 5000 });
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.42, a = b.x + b.width * 0.25, z = b.x + b.width * 0.7;
  await p.mouse.move(a, y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(a + ((z - a) * i) / 12, y);
  await p.mouse.up();
  await skipLength(p);
  await savedOnce(p);
  await tid("draw-back").getByRole("button").click();
  await p.waitForURL(new RegExp(`/lead/${lead.id}`), { timeout: 8000 });

  await dbHas((d, id) => d.estimates.some((e) => e.leadId === id && e.status === "draft"), lead.id);
  const draftOf = async () => (await db()).estimates.find((e) => e.leadId === lead.id && e.status === "draft");
  const draft = await draftOf();
  h.expect(draft.totalCents > 0, `#4533: the demo prices the gutter — the draft has a sum (${draft.totalCents})`);
  const l1 = (await db()).leads.find((l) => l.id === lead.id);
  h.expect(l1.status === "replied", `#4529: the drawn measurement made the lead «На связи»: ${l1.status}`);
  await h.go(`/lead/${lead.id}`);
  await stepIs("lead-next-send", "a new lead measured, a priced draft: «Отправить смету» first, not «Ответить»");
  h.expect((await tid("lead-next-reply").count()) === 0, "«Ответить» is not the step");
  await h.shot("lead");

  await h.go("/estimates");
  await p.getByText(lead.name).first().waitFor({ timeout: 8000 });
};
