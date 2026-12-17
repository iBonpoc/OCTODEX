/**
 * e2e 4297 (2) — after the Gutters trial no way in starts a drawing that will not be saved (the leader 17.12 on #4558, rule 6, rule 33).
 * Every view.
 * - in the trial: «Замер» on a new lead, in the client's «＋», «Замер желобов» in the home «＋» (the testIDs are the live ones);
 * - the trial ran out (the stored row as the founder's phone had it): none of the three is there;
 * - the canvas opened all the same — by a link, a draft, a lead's or an address's measurement, «Для кого замер?» → «Без клиента»: the
 *   Banner «Пробный период закончился · … Новое не сохранится …» with the way on («Написать нам», the director) — never a silent loss.
 * The stored state is changed on a page where the app does not run (h.seed); waits on what it checks, by testID.
 */
const { enableGutters } = require("../gutters.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const db = async () => (await p.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null"), KEY)).db;
  const menuShut = () => pressEscUntilClosed(p, p.getByTestId("menu-items").locator("visible=true").first());
  // the client's «＋» and the home «＋»: does the menu hold the item
  const clientHas = async (cid) => {
    await h.go(`/client/${cid}`);
    await tid("client-screen-create").waitFor({ timeout: 8000 });
    await tid("client-screen-create").getByRole("button").first().click();
    await tid("menu-items").first().waitFor({ timeout: 3000 });
    const n = await tid("client-measure").count();
    await menuShut();
    return n > 0;
  };
  const homeHas = async () => {
    await h.go("/today");
    await tid("today-create").getByRole("button").first().click();
    await tid("fab-lead").first().waitFor({ timeout: 5000 });
    const n = await tid("fab-module.gutters.here").count();
    await menuShut();
    return n > 0;
  };
  const leadHas = async (lid) => {
    await h.go(`/lead/${lid}`);
    await p.locator('[data-testid^="lead-next-"]').locator("visible=true").first().waitFor({ timeout: 8000 });
    return (await tid("module-gutters-measure").count()) > 0;
  };

  await h.go("/today");
  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  const d0 = await db();
  const lead = d0.leads.find((l) => l.status === "new");
  const client = d0.customers.find((c) => d0.properties.some((q) => q.customerId === c.id));
  const place = d0.properties.find((q) => q.customerId === client.id);
  h.expect(!!lead && !!client && !!place, "the demo has a new lead and a client with an address");

  // in the trial: every way in is there
  h.expect(await leadHas(lead.id), "in the trial: «Замер» on the lead");
  h.expect(await clientHas(client.id), "in the trial: «Замер» in the client's «＋»");
  h.expect(await homeHas(), "in the trial: «Замер желобов» in the home «＋»");

  // the trial ran out a week ago, no payment
  await h.seed("e2e.4297b.left", 1);
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const g = raw.db.company.modules.gutters;
  g.trialEndsAt = new Date(Date.now() - 7 * 86_400_000).toISOString();
  g.unlimited = false;
  delete g.paidUntil;
  await h.seed(KEY, raw);

  h.expect(!(await leadHas(lead.id)), "the trial is over: no «Замер» on the lead");
  h.expect(!(await clientHas(client.id)), "the trial is over: no «Замер» in the client's «＋»");
  h.expect(!(await homeHas()), "the trial is over: no «Замер желобов» in the home «＋»");

  // the canvas opened all the same: it says so, with the way on (rule 33)
  const canvasSays = async (url, what) => {
    await h.go(url);
    const b = tid("draw-not-saved-banner").first();
    await b.waitFor({ timeout: 8000 });
    const txt = await b.innerText();
    h.expect(/Пробный период закончился/.test(txt) && /Новое не сохранится/.test(txt), `${what}: «Пробный период закончился · Новое не сохранится» (${txt})`);
    h.expect((await tid("draw-not-saved-banner-action").getByRole("button").count()) === 1, `${what}: the way on — «Написать нам»`);
  };
  await canvasSays("/module/gutters/draw", "a link to the canvas");
  await h.shot("canvas");
  await canvasSays(`/module/gutters/draw?lead=${encodeURIComponent(lead.id)}`, "the lead's new measurement");
  await canvasSays(`/module/gutters/draw?property=${encodeURIComponent(place.id)}`, "the address's new measurement");
  // «＋ → Новый замер» by its old link: «Для кого замер?» → «Без клиента — черновик» → the canvas says it
  await h.go("/module/gutters/new");
  await tid("pick-draft").first().waitFor({ timeout: 8000 });
  await tid("pick-draft").first().click();
  await p.waitForURL((u) => u.pathname === "/module/gutters/draw", { timeout: 8000 });
  await tid("draw-not-saved-banner").first().waitFor({ timeout: 8000 });
  h.expect(/Новое не сохранится/.test(await tid("draw-not-saved-banner").first().innerText()), "«Для кого замер?» → the canvas says nothing will be saved");
};
