/**
 * #1555, spec 78 (PR-2): the app collects its own errors — on the web, an uncaught error and an unhandled rejection land in the
 * phone's own buffer `octo.errors.v1` as «js» records: the error's name only, never its text; the demo mode sends nothing;
 * the buffer is not the outbox («Не отправлено: N» never counts it). The phone's global handler (ErrorUtils) — rule 27, TestFlight.
 */
exports.run = async (h) => {
  const p = h.page;
  await h.seed("octo.role.v1", "director");
  await h.go("/today");
  const outboxBefore = await p.evaluate(() => localStorage.getItem("octo.outbox.v1"));
  // a TypeError with a client's words in its text and a rejection nobody caught — as the browser hands them to the window
  // (dispatched events: a real uncaught throw would fail the runner, which stops on any page error)
  // the handlers come with the app's first frame: the two events go again until both records are there
  await p.waitForFunction(() => {
    const read = () => {
      try {
        const v = JSON.parse(localStorage.getItem("octo.errors.v1") || "null");
        return v && Array.isArray(v.items) ? v.items : [];
      } catch {
        return [];
      }
    };
    if (read().length >= 2) return true;
    window.dispatchEvent(new ErrorEvent("error", { error: new TypeError("Cannot read Ann Smith ann@client.com (555) 123-4567") }));
    window.dispatchEvent(new PromiseRejectionEvent("unhandledrejection", { promise: Promise.resolve(), reason: new RangeError("José Иван 0e1a0000-0000-4000-8000-000000000001") }));
    return false;
  }, null, { timeout: 10000, polling: 300 });
  const raw = await p.evaluate(() => localStorage.getItem("octo.errors.v1"));
  const items = JSON.parse(raw).items;
  const messages = items.map((x) => `${x.kind}:${x.message}`).sort();
  h.expect(messages.includes("js:TypeError"), `the uncaught error, by its name: ${messages}`);
  h.expect(messages.includes("js:UnhandledRejection"), `the unhandled rejection, by its name: ${messages}`);
  for (const bad of ["Ann", "Smith", "client.com", "555", "123-4567", "José", "Иван", "0e1a0000"]) {
    h.expect(!raw.includes(bad), `no «${bad}» of the error's text in the buffer`);
  }
  h.expect(items.every((x) => x.route === null || /^\/[a-z0-9\-[\]()/+]*$/.test(x.route)), `the route is a template: ${items.map((x) => x.route)}`);
  // the demo mode sends nothing, and the buffer is not the outbox
  h.expect((await p.evaluate(() => localStorage.getItem("octo.outbox.v1"))) === outboxBefore, "the outbox is untouched");
  h.expect(JSON.parse(await p.evaluate(() => localStorage.getItem("octo.errors.v1"))).items.length >= 2, "the demo mode sent nothing (the records wait)");
};
