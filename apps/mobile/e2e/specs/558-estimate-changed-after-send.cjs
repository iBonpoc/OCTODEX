/**
 * e2e 558 — an estimate that went out remembers it after an edit (#3058; map S6). Every view, the director, the sent EST-0006 (e6):
 * - edit it and press «Готово»: it is a draft again (the server's rule), yet its header says «Изменена после отправки» (not «Черновик»);
 * - its card's main step is «Отправить снова» with when it went out, never «Клиент её ещё не видел» (#3160);
 * - open the editor again: the main button is «Отправить снова», not «Отправить» (the client has the older version).
 * #5571: saved, it is a draft — its screen is the editor: the header says «Изменена после отправки», the main button «Отправить снова»,
 * the words over it that the client has the older version; the list panel of 1280 is still the card.
 * Before the fix the save wiped the moment it was sent: «Черновик» and «Отправить». By testID; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const est = async () => ((await h.db()).estimates || []).find((e) => e.id === "e6");

  await require("../estimateLine.cjs").open(h, "e6");
  await tid("ue-title").waitFor({ timeout: 8000 });
  h.expect((await est()).status === "sent", "EST-0006 is sent");
  await tid("ue-title").locator("input, textarea").first().fill("Carpet, railing, bulb, haul-away · 558");
  await require("../estimateLine.cjs").save(h);
  await p.waitForFunction(() => !/\/estimate\/new/.test(location.pathname), null, { timeout: 8000 });
  await p.waitForFunction(() => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.estimates ?? []).find((e) => e.id === "e6")?.status === "draft", null, { timeout: 8000 });
  const after = await est();
  h.expect(!!after.lastSentAt, `the moment it went out is kept (lastSentAt ${after.lastSentAt})`);

  await h.go("/estimate/e6");
  // the draft's own screen: the state line — in the header on a phone, over the title from 820
  await tid("est-bar-send").waitFor({ timeout: 8000 });
  await p.getByText(/Изменена после отправки/).locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect(!/Черновик ·|Черновик$/m.test(await h.text()), "the screen says «Изменена после отправки», not «Черновик»");
  // #3160: the main step and the words over it say the same
  const step = (await tid("est-bar-send").innerText()).trim();
  h.expect(step === "Отправить снова", `the main step: «Отправить снова» (${step})`);
  const why = await tid(h.layout.width < 820 ? "est-send-reason" : "ue-save-reason").innerText();
  h.expect(/прежн|Отправ|Смета обновляется/.test(why), `when it went out, or that the client has the older version (${why})`);
  h.expect(!/ещё не видел/.test(await tid("estimate-editor").innerText()), "never «Клиент её ещё не видел» to an estimate that went out");
  // 1280: the same estimate in the panel beside the list — its button says the same (the second look of the card)
  if (h.layout.width >= 1280) {
    await h.go("/estimates?open=e6");
    const panel = p.getByTestId("est-send").locator("visible=true").last();
    await panel.waitFor({ timeout: 8000 });
    h.expect((await panel.innerText()).trim().startsWith("Отправить снова"), `the list panel: «Отправить снова» (${(await panel.innerText()).trim()})`);
  }
  await h.shot("changed-after-send");

  // opened by the editor's old address: the same screen
  await require("../estimateLine.cjs").open(h, "e6");
  await tid("est-bar-send").waitFor({ timeout: 8000 });
  h.expect((await tid("est-bar-send").innerText()).trim() === "Отправить снова", `the editor: «Отправить снова» (${(await tid("est-bar-send").innerText()).trim()})`);
};
