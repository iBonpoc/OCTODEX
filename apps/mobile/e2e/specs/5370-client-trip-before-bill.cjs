/**
 * e2e 5370 — #5305 №4: the client whose billed job has a visit today, not started, for this person, shows the same main step
 * as the job's card — «Выезжаю», not «Выставить остаток» (demo c1 / j1).
 */
exports.run = async (h) => {
  const p = h.page;
  const seen = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/job/j1");
  await seen("job-next-start").waitFor({ timeout: 8000 });
  await h.go("/client/c1");
  await seen("client-next-trip").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("client-next-bill").count()) === 0, "one main step: «Выезжаю», no «Выставить остаток» beside it");
  h.expect(/Выезжаю/.test(await seen("client-next-trip").innerText()), "the word of the job's card");
  await h.shot("trip");
};
