/**
 * e2e cloud 1555 — С6 of spec 78: an error that happens without the network waits in the phone's own buffer and goes to
 * report_client_errors once the network is back; the server takes it; the buffer is empty after; «Не отправлено: N» never
 * counted it (the buffer is not the outbox, rule 6). The error's text never leaves the phone (the request body is read here).
 */
const { signIn } = require("../signIn.cjs");

const readBuffer = (p) =>
  p.evaluate(() => {
    try {
      const v = JSON.parse(localStorage.getItem("octo.errors.v1") || "null");
      return v && Array.isArray(v.items) ? v.items : [];
    } catch {
      return [];
    }
  });

exports.run = async (h, { seed, ctx }) => {
  const p = h.page;
  await signIn(h, seed.users.a1);
  await h.go("/today");
  await p.waitForTimeout(500);

  // no network: an uncaught error (dispatched as the browser hands it to the window — a real throw fails the runner)
  await ctx.setOffline(true);
  await p.waitForFunction(() => {
    try {
      const v = JSON.parse(localStorage.getItem("octo.errors.v1") || "null");
      if (v && Array.isArray(v.items) && v.items.some((x) => x.message === "TypeError")) return true;
    } catch {
      /* read again */
    }
    window.dispatchEvent(new ErrorEvent("error", { error: new TypeError("Cannot read Ann Smith ann@client.com") }));
    return false;
  }, null, { timeout: 10000, polling: 300 });
  h.expect((await readBuffer(p)).some((x) => x.kind === "js" && x.message === "TypeError"), "the error waits in the phone's buffer while offline");

  // the network is back: the batch goes out and the server takes it
  const sent = p.waitForResponse((r) => /\/rpc\/report_client_errors/.test(r.url()) && r.request().method() === "POST", { timeout: 30000 });
  await ctx.setOffline(false);
  const res = await sent;
  const body = res.request().postData() || "";
  h.expect(res.status() === 200, `the server answered ${res.status()}`);
  h.expect(Number(await res.json()) >= 1, "the server took the record");
  for (const bad of ["Ann", "Smith", "client.com"]) h.expect(!body.includes(bad), `no «${bad}» of the error's text in the request`);
  await p.waitForFunction(() => {
    try {
      const v = JSON.parse(localStorage.getItem("octo.errors.v1") || "null");
      return !!v && Array.isArray(v.items) && !v.items.some((x) => x.message === "TypeError");
    } catch {
      return false;
    }
  }, null, { timeout: 10000 });

  // the error never counted as an unsent change
  await h.go("/settings/profile");
  await h.expectText(/Всё отправлено в базу/, "«Не отправлено» does not count the error buffer");
};
// offline: every request fails, and the app logs the failed sends
exports.allowConsole = [/Failed to fetch|ERR_INTERNET_DISCONNECTED|net::/];
