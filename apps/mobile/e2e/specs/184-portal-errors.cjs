/**
 * The client page /p/ when something is wrong (review «Лиды и клиенты» №13, «Деньги и отчёты» №4), rule 7:
 * 1) a revoked link: «no longer valid» in the CLIENT's language (es here; the app is in Russian);
 * 2) no network (fetch fails): our words in the browser's language (en-US here) — never «TypeError: Failed to fetch».
 * 3) #3846: what such a link led to is not known (an estimate, extra work, an invoice) — the title is the company's name when the
 *    server gave it, «Document» otherwise; never «Estimate» (the founder opened a link to extra work and read «Смета»).
 * No network at all: the browser answers for the server (page.route / a failing fetch for portal_estimate only).
 */
exports.run = async (h) => {
  const p = h.page;
  await p.route("**/rest/v1/rpc/portal_estimate*", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "revoked", company: { name: "Sunset Gutters" }, doc_language: "es" }) }));
  await h.go("/p/tok_e2e184_revoked_0123456789");
  await h.expectText(/Este enlace ya no es válido/, "revoked: in the client's language");
  let text = await h.text();
  h.expect(!/больше не действует|no longer valid/.test(text), "not in the app's language, not in English");
  h.expect(/Sunset Gutters/.test(text) && !/Presupuesto|Смета|Estimate/.test(text), "#3846 revoked: the title is the company's name, not «Presupuesto»");

  // #3846: a link the server does not know at all (no company to name): «Documento» in the browser's language… here en-US
  await p.unroute("**/rest/v1/rpc/portal_estimate*");
  await p.route("**/rest/v1/rpc/portal_estimate*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "null" }));
  await h.go("/p/tok_e2e184_unknown_0123456789");
  await h.expectText(/(^| \| )Document( \| |$)/, "#3846 unknown: the title «Document»");
  text = await h.text();
  h.expect(!/Estimate|Смета/.test(text), "#3846 unknown: never «Estimate»");
  await h.shot("unknown");

  // no network: fetch of portal_estimate fails the way a browser offline does (no console error of a blocked request)
  await p.addInitScript(() => {
    const real = window.fetch.bind(window);
    window.fetch = (u, o) => (String(u && u.url ? u.url : u).includes("/rpc/portal_estimate") ? Promise.reject(new TypeError("Failed to fetch")) : real(u, o));
  });
  await h.go("/p/tok_e2e184_offline_0123456789");
  await h.expectText(/No connection\. Check the internet and reload the page/, "offline: our words, the browser's language");
  text = await h.text();
  h.expect(!/TypeError|Failed to fetch|Не получилось/.test(text), "no raw error, not the app's language");
  h.expect(!/Estimate|Смета/.test(text), "#3846 offline: the title is «Document», not «Estimate»");
  await h.shot("offline");
};
