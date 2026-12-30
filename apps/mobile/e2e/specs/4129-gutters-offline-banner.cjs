/**
 * e2e 4129 — no network on the canvas (#4129 B′ + #4125): the drawing of Kevin Brooks's lead waits on the phone (the test mode «без сети»,
 * something in the queue). С1 the shared banner under the header says it in words — «Нет сети — сохранено в телефоне» · «Отправится, когда
 * будет связь»; no round mark in the header row; С2 the lead's name is whole (not cut with «…», 390 too); С3 the network back — the banner
 * gone. Every view. Finds things by testID; waits on what it checks.
 */
const { skipLength, enableGutters, pickTool } = require("../gutters.cjs");
const KEY = "octo.db.v5";
const M = "e2e4129";
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  st.db.moduleData = st.db.moduleData || {};
  const g = st.db.moduleData.gutters || { measurements: [], elements: [] };
  g.measurements = [...(g.measurements || []).filter((x) => x.id !== M), { id: M, label: null, status: "draft", propertyId: null, leadId: "l1", accuracy: "tape", updatedAt: new Date().toISOString() }];
  g.elements = [...(g.elements || []).filter((e) => e.measurementId !== M), { id: `${M}-r1`, measurementId: M, kind: "run", geom: { a: [0, 0], b: [360, 0] }, attrs: {}, confidence: "drawn" }];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);
  await h.seed("octo.queue.v1", [{ id: "q-zz", label: "e2e", at: new Date().toISOString() }]);
  await h.go("/settings");
  await p.getByRole("switch", { name: "Проверка: режим без сети" }).locator("visible=true").first().click();
  await p.waitForFunction(() => [...document.querySelectorAll('[role="switch"]')].some((e) => e.getAttribute("aria-checked") === "true" && /режим без сети/.test(e.getAttribute("aria-label") || e.textContent || "")), null, { timeout: 5000 });
  await p.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const a = [b.x + b.width * 0.15, b.y + b.height * 0.3], c = [b.x + b.width * 0.45, b.y + b.height * 0.3];
  await pickTool(p, "line"); // a ready drawing opens for looking (#5521)
  await p.mouse.move(a[0], a[1]); await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((c[0] - a[0]) * i) / 12, a[1]);
  await p.mouse.up(); await skipLength(p);
  const ban = tid("draw-offline");
  await ban.waitFor({ timeout: 8000 });
  const said = (await ban.innerText()).replace(/\u00a0/g, " ");
  h.expect(/Нет сети — сохранено в телефоне/.test(said), `С1: the banner's title (${said})`);
  h.expect(/Отправится, когда будет связь/.test(said), `С1: the banner's hint (${said})`);
  const back = await tid("draw-back").boundingBox(), bb = await ban.boundingBox();
  h.expect(bb.y >= back.y + back.height - 1, "С1: under the header row, not in it");
  // С2: the lead's name whole — its words not cut («Kevin …» before #4129 at 390)
  const name = tid("draw-lead");
  await name.waitFor({ timeout: 8000 });
  h.expect(/Kevin Brooks/.test(await name.innerText()), "С2: the lead's name in the header");
  const cut = await name.evaluate((el) => [...el.querySelectorAll("div")].filter((x) => x.childElementCount === 0 && /Kevin/.test(x.textContent || "")).some((x) => x.scrollWidth > x.clientWidth + 1));
  h.expect(!cut, "С2: the name is whole, not cut with «…»");
  await h.shot("offline");

  // С3: the network back — nothing waits on the phone only: the banner is gone (the queue goes out; «sending» is not shown, #4125)
  await p.evaluate(() => { history.pushState({}, "", "/settings"); dispatchEvent(new PopStateEvent("popstate")); });
  const sw = p.getByRole("switch", { name: "Проверка: режим без сети" }).locator("visible=true").first();
  await sw.waitFor({ timeout: 8000 });
  await sw.click();
  await p.waitForFunction(() => [...document.querySelectorAll('[role="switch"]')].some((e) => e.getAttribute("aria-checked") === "false" && /режим без сети/.test(e.getAttribute("aria-label") || e.textContent || "")), null, { timeout: 5000 });
  await p.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await tid("draw-lead").waitFor({ timeout: 8000 });
  await p.getByTestId("draw-offline").locator("visible=true").waitFor({ state: "detached", timeout: 8000 });
  h.expect(true, "С3: the network back — no banner");
};
