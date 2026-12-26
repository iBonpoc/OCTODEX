/**
 * e2e 5506 — #5381: the contractor does not forget a changed estimate. Every view.
 * С1 ДАНО отправленную смету изменили и не отправили. КОГДА открыта её карточка. ТОГДА у шага «Отправить изменения» — что клиент видит сейчас
 *    и что подписать не может, слова видны целиком; ссылка отозвана — этих слов нет (клиент не видит ничего).
 * С2 ДАНО с правки прошли сутки. ТОГДА в «Требует внимания» строка об этой смете, она открывает смету; отправили — строки нет.
 */
const DB = "octo.db.v5";
const SEES = /Клиент сейчас видит «Смета обновляется» и подписать не может/;

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const put = async (patch, hoursAgo) => {
    const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB);
    const now = await p.evaluate(() => Date.now());
    const at = (x) => new Date(now - x * 3600e3).toISOString();
    st.db.estimates = st.db.estimates.map((e) => (e.id === "e6"
      ? { ...e, token: "tok-5506", status: "draft", approval: undefined, linkRevokedAt: undefined, sentAt: undefined, lastSentAt: at(hoursAgo + 24), savedAt: at(hoursAgo), doc: { ...e.doc, savedAt: at(hoursAgo) }, ...patch }
      : e));
    await h.seed(DB, st);
  };
  await h.go("/today");
  await put({}, 30);

  // С1
  await h.go("/estimate/e6");
  const words = p.getByText(SEES).locator("visible=true").first();
  await words.waitFor({ timeout: 8000 });
  h.expect((await p.getByText(SEES).locator("visible=true").count()) === 1, "С1: said once");
  const cut = await words.evaluate((n) => n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1);
  h.expect(!cut, "С1: the words are not cut");
  await p.getByText("Отправить изменения").locator("visible=true").first().waitFor({ timeout: 5000 });
  await h.shot("card");
  await put({ linkRevokedAt: new Date().toISOString() }, 30);
  await h.go("/estimate/e6");
  await p.getByText("Отправить изменения").locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await p.getByText(SEES).locator("visible=true").count()) === 0, "С1: the link ended — the client sees nothing");

  // С2
  await put({}, 30);
  await h.go("/triage");
  const chip = p.getByText("Изменена, не отправлена").locator("visible=true").first();
  await chip.waitFor({ timeout: 8000 });
  await chip.scrollIntoViewIfNeeded();
  await h.shot("attention");
  await put({}, 2);
  await h.go("/triage");
  await p.getByTestId("screen-head").locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await p.getByText("Изменена, не отправлена").locator("visible=true").count()) === 0, "С2: two hours after the edit — nothing yet");
};
