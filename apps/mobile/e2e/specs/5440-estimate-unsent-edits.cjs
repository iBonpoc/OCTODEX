/**
 * e2e 5440 — a sent estimate edited and left without «Готово» (#5381): the edits are on this phone, the client has the old price and may
 * sign it. Every view, the director, the sent EST-0006 (e6, the lead l5), by testID:
 * - untouched: neither card says anything, the editor says when it was saved;
 * - edited: the editor's state line (a phone) says «сохранено на телефоне» (never «сохранено 12:00») and, beside it, that the client can sign the old price;
 * - the app closed: the estimate's card and the lead's say «Есть неотправленные правки»; «Продолжить» opens the editor with the edits;
 * - «Отменить изменения» in the editor: back on the card the words are gone without a reload.
 */
exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();
  const title = () => tid("ue-title").locator("input, textarea").first();
  // the header's state line has no testID of its own (and stands beside the editor's body, not in it)
  const seen = async () => (await p.getByText(/сохранено/).locator("visible=true").allInnerTexts()).join(" | ");

  await h.go("/estimate/e6");
  await tid("estimate-head-status").waitFor({ timeout: 8000 });
  h.expect((await count("est-unsent")) === 0, "untouched: the card says nothing");

  await h.go("/estimate/new?id=e6");
  await tid("ue-title").waitFor({ timeout: 8000 });
  h.expect(!/сохранено на телефоне/.test(await seen()) && (await count("ue-client-can-sign")) === 0, "untouched: the editor says neither");
  await title().fill("Правка 5440");
  await tid("ue-client-can-sign").waitFor({ timeout: 5000 });
  const said = await seen();
  // the state line is the phone's header; from 820 the page's head has none (it says no hour either)
  if (h.layout.width < 820) h.expect(/сохранено на телефоне/.test(said), `the state line: «сохранено на телефоне» (${said})`);
  h.expect(!/сохранено (\d|вчера|пн|вт|ср|чт|пт|сб|вс)/.test(said), "never the hour of the last save");
  h.expect(/старой цене/.test(await tid("ue-client-can-sign").innerText()), "beside it: the client can sign at the old price");
  await p.waitForFunction(() => (localStorage.getItem("octo.drafts.v1.demo") || "").includes("Правка 5440"), null, { timeout: 5000 });
  await h.shot("editor");

  // the app closed without «Готово»: the lead's card
  await h.go("/lead/l5");
  await tid("est-unsent").waitFor({ timeout: 8000 });
  const lead = await tid("est-unsent").innerText();
  h.expect(/EST-0006/.test(lead) && /Есть неотправленные правки/.test(lead) && /старой цене/.test(lead), `the lead's card says which estimate and what it means (${lead.replace(/\n/g, " | ")})`);
  await h.shot("lead");
  await tid("est-unsent-action").getByRole("button").click();
  await tid("ue-title").waitFor({ timeout: 8000 });
  h.expect((await title().inputValue()) === "Правка 5440", "«Продолжить» on the lead: the editor with the edits");

  // …and the estimate's
  await h.go("/estimate/e6");
  await tid("est-unsent").waitFor({ timeout: 8000 });
  h.expect(/Есть неотправленные правки/.test(await tid("est-unsent").innerText()), "the estimate's card says it");
  await h.shot("card");
  if (h.layout.width >= 1280) {
    await h.go("/estimates?open=e6");
    await tid("est-unsent").waitFor({ timeout: 8000 });
    await h.go("/estimate/e6");
    await tid("est-unsent").waitFor({ timeout: 8000 });
  }
  await tid("est-unsent-action").getByRole("button").click();
  await tid("ue-title").waitFor({ timeout: 8000 });
  h.expect((await title().inputValue()) === "Правка 5440", "«Продолжить» on the card: the editor with the edits");

  // signed at the old price meanwhile (by the client, then by both): the card still says there are edits; who may not take the
  // signature off (a salesman) is not offered it, the copy is
  const DB = "octo.db.v5";
  const status = async (s) => {
    const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB);
    st.db.estimates = st.db.estimates.map((e) => (e.id === "e6" ? { ...e, status: s } : e));
    await h.seed(DB, st);
  };
  const role = (r) => h.seed("octo.role.v1", r);
  const ask = async () => {
    await h.go("/estimate/new?id=e6");
    await tid("k1-open-copy").waitFor({ timeout: 8000 });
    return count("k1-open-unsign");
  };
  await status("approved");
  await h.go("/estimate/e6");
  await tid("est-unsent").waitFor({ timeout: 8000 });
  h.expect(/уже подписал/.test(await tid("est-unsent").innerText()), "signed: the edits are still said");
  await tid("est-unsent-action").getByRole("button").click();
  await tid("k1-open-copy").waitFor({ timeout: 8000 });
  await status("awaiting_countersign");
  h.expect((await ask()) === 1, "the director: «Сохранить и снять подпись» is offered");
  await role("sales");
  h.expect((await ask()) === 0, "a salesman: only the copy");
  await role("director");
  await status("sent");
  await h.go("/estimate/e6");
  await tid("est-unsent-action").getByRole("button").click();
  await tid("ue-title").waitFor({ timeout: 8000 });

  // the edits taken back: the card, still open under the editor, stops saying it
  await line.editorMenu(h, "k1-cancel");
  await tid("k1-cancel-yes").getByRole("button").click();
  await p.getByTestId("ue-title").waitFor({ state: "detached", timeout: 5000 });
  await tid("estimate-head-status").waitFor({ timeout: 5000 });
  await p.waitForFunction(() => !document.querySelector('[data-testid="est-unsent"]'), null, { timeout: 5000 });
};
