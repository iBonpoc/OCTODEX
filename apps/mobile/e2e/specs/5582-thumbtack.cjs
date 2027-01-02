/**
 * #5582: «Компания → Лиды → Thumbtack» (/company/intake/thumbtack, DS §8.14).
 * - in the demo: the row in the lead settings, the screen says it connects in a cloud account;
 * - the director: the link is made by the server and shown; «Скопировать и открыть Thumbtack» copies it and opens Thumbtack's page;
 *   «Ждём сигнал…», after two minutes what to check, «Работает» only by the server's mark, then «К лидам»;
 * - later: «Последний лид», a long time without one, «Новая ссылка», the link before that still works / has ended, something not understood;
 * - «Проверить» (#5663): GoRix asks itself and writes nothing, then Thumbtack's signal: only a newer one counts, «no signal» is a minute after the
 *   coming back (fake clock), a later one is shown; switched off, no answer, not theirs;
 * - the office is told the owner sees the state, the technician has no way here; no network — a line and «Повторить».
 * The keys (opening never changes one, an old Zapier key, a link of another device, switched off, a refusal) — 5588-thumbtack-keys.cjs.
 * The server is put in by the browser (page.route). The key here is invented.
 */
const LEAD = "1e582000-0000-4000-8000-000000000001";
const DAY = 86_400_000;
const { cloud, SRC, TOKEN } = require("../thumbtackServer.cjs");
exports.allowConsole = [/^console: Failed to load resource: net::ERR_INTERNET_DISCONNECTED$/, /^console: Failed to load resource: the server responded with a status of (503|404)/];

exports.run = async (h) => {
  const p = h.page;
  const seen = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();
  const none = async (ids, where) => {
    for (const id of ids) h.expect((await count(id)) === 0, `${where}: no ${id}`);
  };

  // the demo: the way in, and where it works
  await h.go("/company/leads");
  await seen("thumbtack-entry").click();
  await p.waitForURL(/\/company\/intake\/thumbtack$/, { timeout: 5000 });
  await seen("tt-cloud-only").waitFor({ timeout: 5000 });
  await h.shot("demo");

  // ---- a cloud account ----
  const { server, now, iso, signal, open, back } = await cloud(h);

  // 1. nothing yet: the link is made, the steps are pictures, one button
  await open();
  await seen("tt-link").waitFor({ timeout: 30000 });
  h.expect(server.made.length === 1 && server.made[0].p_source_id === SRC && server.made[0].p_kind === "webhook" && server.made[0].p_made_for === "thumbtack", `one link of the source «Thumbtack» (${JSON.stringify(server.made)})`);
  await h.expectText(/Новые лиды сами появятся в GoRix/, "what it is for");
  await h.expectText(/Это картинки\. Нажимать нужно/, "the steps are pictures");
  // #5633: the button is under the table of the webhooks' list and is called «Test your webhooks»; the green message says it went
  await h.expectText(/Нажмите Test your webhooks и вернитесь сюда/, "step 5 names the button as their page does");
  await h.expectText(/Кнопка внизу страницы, под таблицей/, "where the button is");
  h.expect((await p.getByLabel(/Test your webhooks под таблицей|Test lead sent successfully/).locator("visible=true").count()) === 2, "the button and the green message are shown");
  await none(["tt-working", "tt-to-leads", "tt-waiting"], "nothing has come");
  await h.shot("start");

  // the copy did not happen: no «Скопировано», the link with its own «Скопировать», Thumbtack one press away
  await p.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error("no"));
    document.execCommand = () => false;
  });
  await seen("tt-go").click();
  await seen("tt-nocopy").waitFor({ timeout: 5000 });
  h.expect(!/Скопировано/.test(await h.text()), "not said when nothing was copied");
  await h.shot("no-copy");
  await p.evaluate(() => {
    document.execCommand = () => true;
    navigator.clipboard.writeText = () => Promise.resolve();
  });
  await seen("tt-copy").click();
  await seen("tt-open").waitFor({ timeout: 5000 });
  await open();
  await seen("tt-link").waitFor({ timeout: 30000 });

  await seen("tt-go").click();
  await h.expectText(/Скопировано/, "said after the copy");
  await seen("tt-waiting").waitFor({ timeout: 5000 });
  const copied = await p.evaluate(() => navigator.clipboard.readText());
  h.expect(copied.endsWith(`/functions/v1/lead-intake/${TOKEN}`), "the whole link is on the clipboard");
  h.expect((await p.evaluate(() => window.__opened)).includes("https://www.thumbtack.com/pro/webhooks/create"), "Thumbtack's page is opened");
  await none(["tt-working"], "a press is not «Работает»");
  await h.shot("wait");

  // two minutes without anything
  await p.clock.fastForward("02:05");
  await seen("tt-why").waitFor({ timeout: 10000 });
  await seen("tt-late").waitFor({ timeout: 5000 });
  await seen("tt-go").waitFor({ timeout: 5000 });
  await h.expectText(/Нажата Create webhook/, "the create button is on the list");
  await h.shot("fail");

  // opened again: the same link
  await open();
  await seen("tt-link").waitFor({ timeout: 30000 });
  h.expect(server.made.length === 1 && server.rotated.length === 0, "the saved link is used, no new one");

  // opened once more, then the server's mark comes
  await p.locator('[data-testid="tt-go"], [data-testid="tt-open"]').first().click();
  await seen("tt-waiting").waitFor({ timeout: 5000 });
  await signal("other");
  await p.clock.runFor(5000);
  await seen("tt-working").waitFor({ timeout: 10000 });
  await h.expectText(/Thumbtack прислал проверку сегодня в/, "what came and when");
  await seen("tt-to-leads").waitFor({ timeout: 5000 });
  await h.expectText(/Старые лиды не переносятся/, "only new leads");
  await h.shot("ok");
  h.expect((await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("octo.tt.") && localStorage.getItem(k) !== "null").length)) === 0, "the link has left the phone");

  // 2. connected, opened later: the last lead and the rare steps
  await signal("lead", 3600_000);
  server.events = [{ id: "ev1", endpoint_id: server.endpoints[0].id, received_at: server.signals[0].at, status: "accepted", lead_id: LEAD, name: "Maria Lopez" }];
  await open();
  await seen("tt-working").waitFor({ timeout: 30000 });
  await h.expectText(/Maria Lopez/, "the last lead's name");
  await none(["tt-dock", "tt-steps", "tt-link"], "connected: nothing to do");
  await h.shot("connected");
  await seen("tt-show").click();
  await seen("tt-steps").waitFor({ timeout: 5000 });
  await seen("tt-open").waitFor({ timeout: 5000 });
  await none(["tt-link"], "the link is there already");
  await h.shot("steps-open");

  // one more profile: its own link
  await open();
  await seen("tt-add").click();
  await seen("tt-link").waitFor({ timeout: 10000 });
  h.expect(server.made.length === 2, `a second way in (${server.made.length})`);
  await seen("tt-go").waitFor({ timeout: 5000 });
  await seen("tt-add-cancel").waitFor({ timeout: 5000 });
  await none(["tt-working", "tt-menu"], "one more profile");
  await h.shot("add");

  // a long time without a lead
  await signal("lead", 23 * DAY);
  server.events[0].received_at = server.signals[0].at;
  await open();
  await seen("tt-stale").waitFor({ timeout: 30000 });
  await h.expectText(/Последний лид 23 дня назад/, "the number of days");
  await h.shot("stale");
  await seen("tt-check").waitFor({ timeout: 5000 });
  await none(["tt-dock", "tt-steps"], "a long time without a lead: «Проверить» is in the card");

  // 2а. «Проверить» (#5663)
  const LIST = "https://www.thumbtack.com/pro/webhooks/list";
  const clockOf = async () => p.evaluate(() => new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" }));
  const [, added] = server.endpoints; // one link: nothing to choose (two — 5588)
  server.endpoints = [server.endpoints[0]];
  await signal("other", 3600_000);
  server.events = [];
  await open();
  await seen("tt-working").waitFor({ timeout: 30000 });
  await h.expectText(/Проверить/, "the one button of the card");
  h.expect(!/Не приходят\?/.test(await h.text()), "the quiet link is gone"); // i18n-old: ok
  await h.shot("check-work");
  const was = JSON.stringify([server.signals, server.events, server.endpoints]);
  const wrote = () => server.made.length + server.rotated.length + server.set.length;
  const wroteBefore = wrote();

  // GoRix asks itself: the button is busy, «Работает» stays
  let release;
  server.hold = new Promise((r) => (release = r));
  await seen("tt-check").click();
  await p.locator('[data-testid="tt-check"][aria-busy="true"]').waitFor({ timeout: 5000 });
  await p.clock.runFor(1000);
  h.expect(/Проверяем GoRix/.test(await seen("tt-check").getAttribute("aria-label")), "the busy button says what goes on");
  h.expect((await count("tt-working")) === 1, "«Работает» of before is not touched");
  await h.shot("check-self");
  server.hold = null;
  release();
  await seen("tt-check-ready").waitFor({ timeout: 10000 });
  await h.expectText(/GoRix готов принимать/, "GoRix is ready");
  await h.expectText(/Вставлена ли она в Thumbtack, отсюда не видно/, "what is not known is said");
  h.expect((await p.getByLabel(/All my businesses вверху|Test your webhooks под таблицей/).locator("visible=true").count()) === 2, "two pictures: the business, the button");
  await none(["tt-working", "tt-waiting", "tt-check-none"], "ready: nothing is awaited yet");
  h.expect(server.checks.length === 1 && server.checks[0].id === server.endpoints[0].id && /^Bearer .+\..+\..+/.test(server.checks[0].auth), `asked once, with the person's own sign-in (${server.checks.length})`);
  h.expect(wrote() === wroteBefore && JSON.stringify([server.signals, server.events, server.endpoints]) === was, "nothing is written by the check");
  // the signal of before, asked for again and again, is not the answer
  await p.clock.runFor(9000);
  await seen("tt-check-ready").waitFor({ timeout: 5000 });
  await none(["tt-came", "tt-working"], "the first check is not taken for the second one");
  await h.shot("check-ready");

  // away on Thumbtack's page: the minute does not go
  await p.evaluate(() => (window.__opened = []));
  await seen("tt-open").click();
  await seen("tt-waiting").waitFor({ timeout: 5000 });
  h.expect((await p.evaluate(() => window.__opened)).join() === LIST, "the list of webhooks is opened");
  await h.shot("check-wait");
  await p.clock.fastForward("05:00");
  await p.clock.runFor(5000);
  await seen("tt-waiting").waitFor({ timeout: 5000 });
  await none(["tt-check-none"], "five minutes there are not «no signal»");
  // back: now it goes
  await back();
  await p.clock.runFor(50_000);
  await seen("tt-waiting").waitFor({ timeout: 5000 });
  await none(["tt-check-none"], "50 seconds after the coming back");
  await p.clock.runFor(15_000);
  await seen("tt-check-none").waitFor({ timeout: 10000 });
  await h.expectText(/Сигнала от Thumbtack нет/, "said in words");
  await h.expectText(/вверху выбран ваш бизнес/, "what to look at there");
  await seen("tt-new").waitFor({ timeout: 5000 });
  await none(["tt-waiting", "tt-came"], "a minute without a signal");
  await h.shot("check-none");
  // …a later one is shown all the same, with its own time
  await p.clock.runFor(30_000);
  await signal("other");
  const cameAt = await clockOf();
  await p.clock.runFor(5000);
  await seen("tt-came").waitFor({ timeout: 10000 });
  await seen("tt-working").waitFor({ timeout: 5000 });
  const line = (await seen("tt-came").innerText()).replace(/\s/g, " ");
  h.expect(line.includes(`Проверка от Thumbtack пришла сегодня в ${cameAt}`), `the time of this signal (${line}; ${cameAt})`);
  await none(["tt-dock", "tt-check-none", "tt-check-ready"], "came");
  await h.shot("check-came");

  // once more: the one that has just come is old already; another window, two minutes' return
  await seen("tt-check").click();
  await seen("tt-check-ready").waitFor({ timeout: 10000 });
  await seen("tt-open").click();
  await back("focus");
  await p.clock.runFor(9000);
  await seen("tt-waiting").waitFor({ timeout: 5000 });
  await none(["tt-came"], "the signal of the check before");
  // the server is silent: «no signal» is not known, so not said
  server.up = false;
  await p.clock.runFor(70_000);
  await seen("tt-offline").waitFor({ timeout: 10000 });
  await none(["tt-check-none"], "no connection is not «no signal»");
  server.up = true;
  await signal("lead");
  await p.clock.runFor(5000);
  await seen("tt-came").waitFor({ timeout: 10000 });
  await h.expectText(/Thumbtack прислал лид сегодня в/, "a real lead is an answer too");

  // no answer: not «Работает», nothing to change in Thumbtack
  for (const how of ["cut", "busy"]) {
    server.check = how;
    await open();
    await seen("tt-check").click();
    await seen("tt-check-down").waitFor({ timeout: 10000 });
    await h.expectText(/Проверить не получилось/, how);
    await h.expectText(/В Thumbtack ничего менять не нужно/, how);
    await none(["tt-working", "tt-check-ready"], `${how}: no answer`);
  }
  await h.shot("check-down");
  server.check = "";
  await seen("tt-check").click();
  await seen("tt-check-ready").waitFor({ timeout: 10000 });
  // the link is not there for this person any longer: said so, not as a broken connection
  server.check = "gone";
  await open();
  await seen("tt-check").click();
  await seen("tt-check-gone").waitFor({ timeout: 10000 });
  await none(["tt-working", "tt-check-down"], "gone");
  server.check = "";

  // switched off on another device meanwhile
  await open();
  await seen("tt-working").waitFor({ timeout: 30000 });
  server.endpoints[0].enabled = false;
  await seen("tt-check").click();
  await seen("tt-disabled").waitFor({ timeout: 10000 });
  await h.expectText(/GoRix сейчас не принимает/, "switched off");
  await none(["tt-working", "tt-check-ready", "tt-check"], "switched off");
  await h.shot("check-off");
  await seen("tt-enable").click();
  await seen("tt-working").waitFor({ timeout: 10000 });
  h.expect(server.endpoints[0].enabled && server.set.at(-1).p_endpoint_id === server.endpoints[0].id, "switched on by the press");
  server.events = [{ id: "ev1", endpoint_id: server.endpoints[0].id, received_at: server.signals[0].at, status: "accepted", lead_id: LEAD, name: "Maria Lopez" }];
  server.endpoints.push(added);

  // 3. «Новая ссылка»: asked first; the one before stops at once
  await signal("lead", 3600_000);
  server.events[0].received_at = server.signals[0].at;
  await open();
  await seen("tt-new").click();
  await seen(`tt-pick-${server.endpoints[0].id}`).click(); // two ways in by now: which one
  await seen("tt-new-ask").waitFor({ timeout: 5000 });
  await h.expectText(/Прежняя ссылка перестанет работать сейчас/, "asked first");
  h.expect(server.rotated.length === 0, "nothing before the yes");
  await h.shot("new-ask");
  await seen("tt-new-ask").getByRole("button", { name: "Создать", exact: true }).click();
  await seen("tt-replace").waitFor({ timeout: 10000 });
  // the webhook is there already: it is opened from the list and saved, not created
  await h.expectText(/Нажмите Save changes/, "another link in the same webhook");
  h.expect(!/Нажмите Create webhook/.test(await h.text()), "no second webhook");
  h.expect(server.rotated.length === 1 && server.rotated[0].p_stop_old !== false, `the old link stops (${JSON.stringify(server.rotated)})`);
  await seen("tt-link").waitFor({ timeout: 5000 });
  await seen("tt-go").waitFor({ timeout: 5000 });
  await none(["tt-working"], "the new link has brought nothing yet");
  await h.shot("new-link");

  // leads come by the link before
  await signal("lead", 0, { by_old_link: true });
  server.prev[server.endpoints[0].id] = iso((await now()) + 30 * DAY);
  await open();
  await seen("tt-note-viaOld").waitFor({ timeout: 30000 });
  await seen("tt-link").waitFor({ timeout: 5000 });
  await h.shot("via-old");

  // the link before has ended and nothing came by the new one
  await signal("lead", 31 * DAY);
  server.prev[server.endpoints[0].id] = iso((await now()) - DAY);
  await open();
  await seen("tt-note-dead").waitFor({ timeout: 30000 });
  await seen("tt-go").waitFor({ timeout: 5000 });
  await none(["tt-working", "tt-stale"], "not «Работает»");
  await h.shot("dead");

  // something that was not understood
  delete server.prev[server.endpoints[0].id];
  await signal("unknown");
  await open();
  await seen("tt-note-unreadable").waitFor({ timeout: 30000 });
  await seen("tt-open").waitFor({ timeout: 5000 });
  await none(["tt-working"], "not understood is not «Работает»");
  await h.shot("unreadable");

  // 4. no network: a line and «Повторить»
  server.endpoints[0].rotated_at = null;
  await signal("lead", 3600_000);
  await open();
  await seen("tt-working").waitFor({ timeout: 30000 });
  server.up = false;
  await seen("tt-show").click();
  await seen("tt-open").click();
  await seen("tt-offline").waitFor({ timeout: 10000 });
  await h.shot("offline-line");
  server.up = true;
  await seen("tt-retry").click();
  await seen("tt-offline").waitFor({ state: "detached", timeout: 10000 });

  // 5. the office: who sees the state, no marks of a way in it cannot read
  server.role = "office";
  await open();
  await seen("tt-office-state").waitFor({ timeout: 30000 });
  await h.expectText(/Состояние видит владелец/, "who sees");
  await none(["tt-dock", "tt-menu", "tt-link", "tt-steps", "tt-check", "tt-working"], "the office");
  await h.shot("office");

  // 6. the technician has no way here
  server.role = "tech";
  await open();
  await seen("tt-state").waitFor({ state: "detached", timeout: 30000 });
  await none(["tt-state", "tt-off", "tt-dock", "tt-link"], "the technician");
};
