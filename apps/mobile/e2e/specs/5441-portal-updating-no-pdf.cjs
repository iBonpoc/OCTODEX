/**
 * e2e 5441 — the client's page while the estimate is being updated (#5381): «The estimate is being updated» and no «Download PDF», no name of the new version — opened by
 * the owner it printed the edits nobody sent. Every view; the same page of the sent estimate keeps its PDF.
 */
const DB = "octo.db.v5";
const TOKEN = "tok-5441-updating";
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const put = async (patch) => {
    const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB);
    st.db.estimates = st.db.estimates.map((e) => (e.id === "e6" ? { ...e, token: TOKEN, ...patch } : e));
    await h.seed(DB, st);
  };
  await h.go("/today");
  await put({ status: "sent" });
  await h.go(`/p/${TOKEN}`);
  await tid("portal-pdf").waitFor({ timeout: 8000 });

  await put({ status: "draft", title: "Unsent 5441", lastSentAt: new Date().toISOString() });
  await h.go(`/p/${TOKEN}`);
  await p.getByText(/The estimate is being updated/).locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("portal-pdf").count()) === 0, "being updated: no PDF of what was not sent");
  h.expect(!/Unsent 5441/.test(await h.text()), "being updated: the new name is not shown either");
  await h.shot("updating");
};
