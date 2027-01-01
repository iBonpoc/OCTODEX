/**
 * #5582: «Подключить Thumbtack» never changes a key by being opened.
 * - an old key made for Zapier with the source «Thumbtack» is not touched and stays in «Приём заявок»;
 * - a link made elsewhere (no saved link here, or another one): «Ссылка уже создана», a new one only by a confirmed press;
 * - switched off is not «Работает»; a refused link is named and not asked again by itself.
 * The server is put in by the browser (e2e/thumbtackServer.cjs). The keys here are invented.
 */
const { cloud, SRC } = require("../thumbtackServer.cjs");
const DAY = 86_400_000;
exports.allowConsole = [/^console: Failed to load resource: the server responded with a status of 400/];

exports.run = async (h) => {
  const p = h.page;
  const seen = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();
  await h.go("/company/leads");
  const { server, now, iso, signal, open } = await cloud(h);
  const untouched = (where) => h.expect(server.rotated.length === 0, `${where}: no key was changed (${JSON.stringify(server.rotated)})`);
  const forget = () => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("octo.tt.")).forEach((k) => localStorage.removeItem(k)));
  const way = async (more = {}) => ({ id: "ee582000-0000-4000-8000-0000000000a1", kind: "webhook", source_id: SRC, enabled: true, token_hint: "abcd", sms_consent_enabled: true, daily_limit: 100, rotated_at: null, created_at: iso((await now()) - 40 * DAY), ...more });

  // an old Zapier key with the source «Thumbtack», never used yet
  server.endpoints = [await way({ id: "ee582000-0000-4000-8000-0000000000f1", token_hint: "zap1", sms_consent_enabled: false })];
  await open();
  await seen("tt-link").waitFor({ timeout: 30000 });
  untouched("the Zapier key");
  h.expect(server.made.length === 1 && server.endpoints.length === 2, "the screen made its own link");
  h.expect(server.set.every((x) => x.p_endpoint_id !== server.endpoints[0].id), "the old key is not set");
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
