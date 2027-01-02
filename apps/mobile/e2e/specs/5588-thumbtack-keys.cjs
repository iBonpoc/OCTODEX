/**
 * #5582: «Подключить Thumbtack» never changes a key by being opened.
 * - an old key made for Zapier with the source «Thumbtack» is not touched and stays in «Приём заявок»;
 * - a link made elsewhere (no saved link here, or another one): «Ссылка уже создана», a new one only by a confirmed press;
 * - switched off is not «Работает»; a refused link is named and not asked again by itself.
 * The server is put in by the browser (e2e/thumbtackServer.cjs). The keys here are invented.
 */
const { cloud, SRC } = require("../thumbtackServer.cjs");
const { settle } = require("../settle.cjs");
const DAY = 86_400_000;
exports.allowConsole = [/^console: Failed to load resource: the server responded with a status of 400/];

exports.run = async (h) => {
  const p = h.page;
  const seen = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();
  await h.go("/company/leads");
  const { server, now, iso, signal, open, back } = await cloud(h);
  const untouched = (where) => h.expect(server.rotated.length === 0, `${where}: no key was changed (${JSON.stringify(server.rotated)})`);
  const forget = () => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("octo.tt.")).forEach((k) => localStorage.removeItem(k)));
  const way = async (more = {}) => ({ id: "ee582000-0000-4000-8000-0000000000a1", kind: "webhook", source_id: SRC, enabled: true, token_hint: "abcd", sms_consent_enabled: false, made_for: "thumbtack", daily_limit: 100, rotated_at: null, created_at: iso((await now()) - 40 * DAY), ...more });

  // an old Zapier key with the source «Thumbtack», never used yet
  server.endpoints = [await way({ id: "ee582000-0000-4000-8000-0000000000f1", token_hint: "zap1", made_for: null })];
  await open();
  await seen("tt-link").waitFor({ timeout: 30000 });
  untouched("the Zapier key");
  h.expect(server.made.length === 1 && server.endpoints.length === 2, "the screen made its own link");
  h.expect(server.made[0].p_made_for === "thumbtack" && server.set.length === 0, "its mark is given when it is made, no switch is touched");
  await h.go("/company/intake");
  await seen("intake-hook-card").waitFor({ timeout: 30000 });
  await h.expectText(/zap1/, "the old key is in «Приём заявок»");
  await seen("intake-thumbtack").click();
  await p.waitForURL(/\/company\/intake\/thumbtack$/, { timeout: 5000 });

  // a second device: the way in is there, the link is not here
  for (const state of ["off", "renew", "viaOld"]) {
    server.endpoints = [await way(state === "off" ? {} : { rotated_at: iso((await now()) - 3600_000) })];
    server.made = [];
    server.signals = [];
    server.prev = {};
    if (state !== "off") {
      server.prev[server.endpoints[0].id] = iso((await now()) + 20 * DAY);
      await signal("lead", state === "renew" ? 2 * DAY : 60_000, { by_old_link: true });
    }
    await forget();
    await open();
    await seen("tt-made").waitFor({ timeout: 30000 });
    await seen("tt-steps").waitFor({ timeout: 5000 });
    h.expect((await count("tt-link")) === 0 && (await count("tt-go")) === 0, `${state}: no link to copy`);
    untouched(state);
    h.expect(server.made.length === 0, `${state}: no second way in`);
    await h.shot(`made-${state}`);
  }
  await h.expectText(/Ссылка уже создана/, "said with the date");
  await seen("tt-make-new").click();
  await seen("tt-new-ask").waitFor({ timeout: 5000 });
  untouched("before the yes");
  await seen("tt-new-ask").getByRole("button", { name: "Создать", exact: true }).click();
  await seen("tt-link").waitFor({ timeout: 10000 });
  h.expect(server.rotated.length === 1 && server.rotated[0].p_stop_old === false, `lost: the old link is kept (${JSON.stringify(server.rotated)})`);

  // the link on this phone is no longer the present one (made anew elsewhere)
  server.rotated = [];
  server.endpoints[0].token_hint = "zzzz";
  await open();
  await seen("tt-made").waitFor({ timeout: 30000 });
  h.expect((await count("tt-link")) === 0, "another link's key is not shown");
  untouched("the hint does not match");

  // switched off
  server.prev = {};
  server.endpoints = [await way({ enabled: false })];
  await signal("lead", 3600_000);
  await open();
  await seen("tt-disabled").waitFor({ timeout: 30000 });
  h.expect((await count("tt-working")) === 0, "switched off is not «Работает»");
  untouched("switched off");
  await h.shot("disabled");
  await seen("tt-enable").click();
  await seen("tt-working").waitFor({ timeout: 10000 });
  h.expect(server.set.at(-1).p_enabled === true, "switched on by the press");

  // only messages
  await signal("message", 3600_000);
  await open();
  await seen("tt-nolead").waitFor({ timeout: 30000 });
  h.expect((await count("tt-working")) === 0, "messages alone are not «Работает»");
  await h.shot("nolead");

  // «one more profile» on a second device: the way in made before and not used yet is taken, no second one
  server.endpoints = [await way(), await way({ id: "ee582000-0000-4000-8000-0000000000a2", token_hint: "bbbb" })];
  server.made = [];
  server.rotated = [];
  await signal("lead", 3600_000);
  await forget();
  await open();
  await seen("tt-add").click();
  await seen("tt-made").waitFor({ timeout: 10000 });
  await seen("tt-steps").waitFor({ timeout: 5000 });
  h.expect(server.made.length === 0 && (await count("tt-link")) === 0 && (await count("tt-go")) === 0, "no second way in, no link to copy");
  h.expect(!/Ссылка уже вставлена/.test(await h.text()), "not said that it is pasted");
  untouched("one more profile");
  await h.shot("add-made");
  await seen("tt-make-new").click();
  await seen("tt-new-ask").getByRole("button", { name: "Создать", exact: true }).click();
  await seen("tt-link").waitFor({ timeout: 10000 });
  await seen("tt-add-cancel").waitFor({ timeout: 5000 });
  h.expect(server.made.length === 0 && server.rotated.length === 1 && server.rotated[0].p_endpoint_id.endsWith("a2"), `the unused one is made anew, the working one is not touched (${JSON.stringify(server.rotated)})`);
  // …the first lead by it, seen on a device without the link
  await forget();
  await open();
  await seen("tt-add").click();
  await seen("tt-made").waitFor({ timeout: 10000 });
  server.signals = [...server.signals, { endpoint_id: server.endpoints[1].id, kind: "lead", at: iso(await now()), by_old_link: false }];
  await p.clock.runFor(5000);
  await seen("tt-working").waitFor({ timeout: 10000 });
  h.expect((await count("tt-made")) === 0 && server.made.length === 0, "the second profile is connected");
  server.rotated = [];

  // ---- several ways in, and what a new link stops ----
  const A1 = "ee582000-0000-4000-8000-0000000000a1";
  const A2 = "ee582000-0000-4000-8000-0000000000a2";
  const pair = async (one = {}, two = {}) => [await way({ id: A1, token_hint: "a1b2", ...one }), await way({ id: A2, token_hint: "c3d4", ...two })];
  const clean = async () => {
    Object.assign(server, { made: [], rotated: [], set: [], prev: {}, signals: [], events: [], refuse: "" });
    await forget();
  };
  const short = (ms) => new Intl.DateTimeFormat("en-US", { month: "numeric", day: "numeric", timeZone: "America/Los_Angeles" }).format(new Date(ms));
  /** the words of a part, «…» and the link's end together (linkEnd) */
  const words = async (id) => (await seen(id).innerText()).replace(/\u2060/g, "");
  /** a window that has come in */
  const shotIn = async (name) => (await p.clock.runFor(600), await settle(p), await h.shot(name));
  const mark = async (id, ago, more = {}) => ({ endpoint_id: id, kind: "lead", at: iso((await now()) - ago), by_old_link: false, ...more });

  // the link before is kept or over: a new one stops the present one at once, and the question says so
  for (const left of [20 * DAY, -DAY]) {
    await clean();
    server.endpoints = [await way({ rotated_at: iso((await now()) - 3600_000) })];
    server.prev[A1] = iso((await now()) + left);
    server.signals = [await mark(A1, 2 * DAY)];
    await open();
    await seen("tt-make-new").click();
    await seen("tt-new-ask").waitFor({ timeout: 5000 });
    const said = await words("tt-new-ask");
    h.expect(/она перестанет работать сейчас/.test(said) && !/будет работать, пока/.test(said), `what stops is said (${said})`);
    h.expect(/…abcd/.test(said), `which link (${said})`);
    await shotIn(left > 0 ? "ask-middle" : "ask-middle-over");
    untouched("before the yes");
  }
  // two ways in: «Новая ссылка» asks which one
  await clean();
  server.endpoints = await pair({}, { created_at: iso((await now()) - 10 * DAY) });
  server.signals = [await mark(A1, 60_000), await mark(A2, 3 * DAY)];
  server.events = [{ id: "ev1", endpoint_id: A1, received_at: server.signals[0].at, status: "accepted", lead_id: null, name: "Maria" }];
  await open();
  await seen("tt-new").click();
  await seen("tt-pick").waitFor({ timeout: 5000 });
  const list = await words("tt-pick");
  h.expect(list.includes("…a1b2") && /последний лид сегодня/.test(list) && list.includes("…c3d4") && list.includes(`создана ${short((await now()) - 10 * DAY)}`) && list.includes(`последний лид ${short((await now()) - 3 * DAY)}`), `each link by its end, its day and its last lead (${list})`);
  await shotIn("which");
  await seen(`tt-pick-${A2}`).click();
  await seen("tt-new-ask").waitFor({ timeout: 5000 });
  h.expect(/…c3d4/.test(await words("tt-new-ask")), "the question names the link");
  untouched("before the yes");
  await shotIn("which-ask");
  await seen("tt-new-ask").getByRole("button", { name: "Создать", exact: true }).click();
  await seen("tt-link").waitFor({ timeout: 10000 });
  h.expect(server.rotated.length === 1 && server.rotated[0].p_endpoint_id === A2, `the chosen one (${JSON.stringify(server.rotated)})`);
  // …one nothing has come by yet: its new link is shown though the other one works
  await clean();
  server.endpoints = await pair();
  server.signals = [await mark(A1, 60_000)];
  await open();
  await seen("tt-new").click();
  await seen(`tt-pick-${A2}`).click();
  await seen("tt-new-ask").getByRole("button", { name: "Создать", exact: true }).click();
  await seen("tt-link").waitFor({ timeout: 10000 });
  await seen("tt-replace").waitFor({ timeout: 5000 }); // its webhook may be there already: the link is replaced, no second one
  // …one way in: no list
  await clean();
  server.endpoints = [await way()];
  server.signals = [await mark(A1, 60_000)];
  await open();
  await seen("tt-new").click();
  await seen("tt-new-ask").waitFor({ timeout: 5000 });
  h.expect((await count("tt-pick")) === 0 && /…abcd/.test(await words("tt-new-ask")), "one link: the question at once");
  // the link before still works: until which day
  for (const state of ["renew", "viaOld"]) {
    await clean();
    server.endpoints = [await way({ rotated_at: iso((await now()) - 3600_000) })];
    server.prev[A1] = iso((await now()) + 29 * DAY);
    server.signals = [await mark(A1, state === "renew" ? 2 * DAY : 60_000, { by_old_link: state === "viaOld" })];
    await open();
    await seen(`tt-note-${state}`).waitFor({ timeout: 30000 });
    const note = await words(`tt-note-${state}`);
    h.expect(note.includes(`Прежняя работает до ${short((await now()) + 29 * DAY)}`), `${state}: the day (${note})`);
    await h.shot(`until-${state}`);
  }
  // «Новая ссылка» was refused, then «Проверить»: the button at the bottom is the check's own, not «Повторить» of the refusal (it would stop the link at once)
  await clean();
  server.endpoints = [await way()];
  server.signals = [await mark(A1, 60_000)];
  server.refuseNew = "boom";
  await open();
  await seen("tt-new").click();
  await seen("tt-new-ask").getByRole("button", { name: "Создать", exact: true }).click();
  await seen("tt-again").waitFor({ timeout: 10000 });
  server.refuseNew = "";
  await seen("tt-check").click();
  await seen("tt-check-ready").waitFor({ timeout: 10000 });
  await seen("tt-open").waitFor({ timeout: 5000 });
  h.expect((await count("tt-again")) === 0 && (await count("tt-refused")) === 0, "the refusal is over when the check begins");
  untouched("the check after a refusal");
  // two links, the checked one was switched off elsewhere: «Новая ссылка» is about it, never about the working one; on again elsewhere — said so
  await clean();
  server.endpoints = await pair();
  server.signals = [await mark(A1, 60_000), await mark(A2, 3600_000)];
  await open();
  await seen("tt-working").waitFor({ timeout: 30000 });
  server.endpoints[1].enabled = false;
  await seen("tt-check").click();
  await seen(`tt-pick-${A2}`).click();
  await seen("tt-disabled").waitFor({ timeout: 10000 });
  h.expect(/…c3d4/.test(await words("tt-disabled")), "which link is off");
  await shotIn("check-off-two");
  await seen("tt-new").click();
  await seen("tt-new-ask").waitFor({ timeout: 5000 });
  h.expect(/…c3d4/.test(await words("tt-new-ask")), `the new link is of the one that is off (${await words("tt-new-ask")})`);
  await seen("tt-new-ask").getByRole("button", { name: "Отмена", exact: true }).click();
  await p.clock.runFor(1000);
  untouched("the question alone");
  server.endpoints[1].enabled = true;
  await back();
  await seen("tt-disabled").waitFor({ state: "detached", timeout: 10000 });
  await seen("tt-working").waitFor({ timeout: 5000 });
  // one works, the other one brings nothing any longer: said under «Работает», «Исправить» opens it
  await clean();
  server.endpoints = await pair({}, { rotated_at: iso((await now()) - 31 * DAY) });
  server.prev[A2] = iso((await now()) - DAY);
  // the last lead of all came by the one that is over
  server.signals = [await mark(A1, 3 * DAY), await mark(A2, 2 * DAY)];
  server.events = [{ id: "ev1", endpoint_id: A1, received_at: server.signals[0].at, status: "accepted", lead_id: "1e582000-0000-4000-8000-000000000001", name: "Maria Lopez" }, { id: "ev2", endpoint_id: A2, received_at: server.signals[1].at, status: "accepted", lead_id: "1e582000-0000-4000-8000-000000000002", name: "Ann Lee" }];
  await open();
  await seen("tt-working").waitFor({ timeout: 30000 });
  await seen(`tt-broken-${A2}`).waitFor({ timeout: 5000 });
  h.expect((await count(`tt-broken-${A1}`)) === 0 && /…c3d4: прежняя больше не работает/.test(await words("tt-broken")), "the one that is over");
  await h.expectText(/Maria Lopez/, "the last lead of the link that works");
  await h.shot("beside-dead");
  await seen(`tt-fix-${A2}`).click();
  await seen("tt-note-dead").waitFor({ timeout: 5000 });
  await seen("tt-fixing").waitFor({ timeout: 5000 });
  h.expect((await count("tt-working")) === 0 && (await count("tt-broken")) === 0, "the screen is about that one");
  await h.shot("fix-dead");
  await seen("tt-fix-cancel").click();
  await seen("tt-working").waitFor({ timeout: 5000 });
  await seen(`tt-fix-${A2}`).click();
  await seen("tt-make-new").click();
  await seen("tt-new-ask").getByRole("button", { name: "Создать", exact: true }).click();
  await seen("tt-link").waitFor({ timeout: 10000 });
  h.expect(server.rotated.length === 1 && server.rotated[0].p_endpoint_id === A2, "the working one is not touched");
  // …the first lead by it: both work
  server.prev = {};
  server.signals = [await mark(A1, 60_000), await mark(A2, -1000)];
  await p.clock.runFor(5000);
  await seen("tt-working").waitFor({ timeout: 10000 });
  h.expect((await count("tt-fixing")) === 0 && (await count("tt-broken")) === 0, "put right");
  // …switched off
  await clean();
  server.endpoints = await pair({}, { enabled: false });
  server.signals = [await mark(A1, 60_000), await mark(A2, DAY)];
  await open();
  await seen(`tt-broken-${A2}`).waitFor({ timeout: 30000 });
  h.expect(/…c3d4 выключена/.test(await words("tt-broken")), "the one that is off");
  await h.shot("beside-off");
  await seen(`tt-fix-${A2}`).click();
  await seen("tt-enable").click();
  await seen("tt-working").waitFor({ timeout: 10000 });
  h.expect(server.set.length === 1 && server.set[0].p_endpoint_id === A2 && server.set[0].p_enabled === true && (await count("tt-broken")) === 0, "switched on again");
  await clean();

  // «Проверить» with two profiles (#5663): which link; the other one's signal is not its answer
  server.endpoints = await pair();
  server.signals = [await mark(A1, 60_000), await mark(A2, DAY)];
  server.checks = [];
  await open();
  await seen("tt-check").click();
  await seen("tt-pick").waitFor({ timeout: 5000 });
  await h.expectText(/Какую ссылку проверить/, "asked which one");
  h.expect(server.checks.length === 0, "nothing is asked before the choice");
  await shotIn("check-which");
  await seen(`tt-pick-${A2}`).click();
  await seen("tt-check-ready").waitFor({ timeout: 10000 });
  h.expect(server.checks.length === 1 && server.checks[0].id === A2 && /Ссылка …c3d4/.test(await words("tt-check-ready")), "the chosen one is asked about and named");
  await seen("tt-open").click();
  await back();
  server.signals = [await mark(A1, 0, { kind: "other" }), server.signals[1]];
  await p.clock.runFor(9000);
  await seen("tt-waiting").waitFor({ timeout: 5000 });
  h.expect((await count("tt-came")) === 0, "the other profile's signal is not this one's");
  server.signals = [server.signals[0], await mark(A2, 0, { kind: "other" })];
  await p.clock.runFor(5000);
  await seen("tt-came").waitFor({ timeout: 10000 });
  h.expect(/…c3d4/.test(await words("tt-came")), "which link it came by");
  await h.shot("check-came-which");
  untouched("the check");
  await clean();

  // the server refuses: named, asked once, again by a press
  server.endpoints = [];
  server.signals = [];
  server.made = [];
  server.refuse = "too many ways in";
  await forget();
  await open();
  await seen("tt-refused").waitFor({ timeout: 30000 });
  await p.clock.runFor(12_000);
  await h.expectText(/это предел/, "why");
  h.expect(server.made.length === 1, `asked once, not again by itself (${server.made.length})`);
  await h.shot("refused");
  server.refuse = "";
  await seen("tt-again").click();
  await seen("tt-link").waitFor({ timeout: 10000 });
  h.expect(server.made.length === 2, "asked again by the press");
  untouched("the refusal");
};
