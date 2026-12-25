/**
 * e2e 5381 — the send sheet's «Как увидит клиент» (founder 25.12: it said «The estimate is being updated»): it opens the client's page
 * over the screen with the estimate as it stands now (`ClientView`), not `/p/<token>`, which shows nobody an estimate changed and not
 * sent again. Red before: it went to `/p/`.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/today");
  const db = await h.db();
  const e = db.estimates.find((x) => x.status === "sent" && x.token && x.doc?.options?.[0]?.lines?.length);
  h.expect(!!e, "the demo has a sent estimate with a link");
  await h.go(`/estimate/${e.id}?send=1`);
  await tid("send-look-look").waitFor({ timeout: 8000 });
  await tid("send-look-look").click();
  const view = tid("est-client-view");
  await view.waitFor({ timeout: 8000 });
  h.expect(p.url().includes(`/estimate/${e.id}`), `the screen stays on the estimate (${p.url()})`);
  const line = e.doc.options[0].lines.find((l) => l.name && l.clientVisible !== false);
  h.expect((await view.innerText()).includes(line.name), "the estimate's own lines are on the page");
  await h.shot("look");
  await pressEscUntilClosed(p, view);
};
