/**
 * e2e 5402 (#5331) — лид без телефона и без источника: письмо. Every view, by testID.
 * С1 ДАНО лид только с email, без источника и сообщения; ТОГДА в списке нет голого «—».
 * С2 ДАНО он звонил и не дозвонился; КОГДА на карточке главный шаг ТОГДА он назван «Ответить», не «Перезвонить», и открывает письмо без «—»;
 *    «Отправить» открывает почту с темой.
 */
const KEY = "octo.db.v5";
const ID = "l-e2e-5402";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/today");
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db, KEY, { timeout: 8000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const at = new Date(Date.parse(st.db.leads[0].receivedAt) + 60_000).toISOString();
  st.db.leads.unshift({ id: ID, name: "Lena Letter", phone: "", email: "lena@example.com", city: "", sourceId: "", message: "", status: "new", receivedAt: at });
  st.db.activities.push({ id: "a-e2e-5402", subjectType: "lead", subjectId: ID, kind: "call", direction: "in", meta: { outcome: "no_answer" }, at, actorId: st.db.me });
  await h.seed(KEY, st);

  await h.go("/leads");
  await tid(`lead-row-${ID}`).waitFor({ timeout: 8000 });
  const row = await tid(`lead-row-${ID}`).innerText();
  h.expect(!row.split("\n").some((x) => x.trim() === "—"), `С1: no bare dash in the row (${row.replace(/\n/g, " | ")})`);

  await h.go(`/lead/${ID}`);
  const main = tid("lead-next-callback");
  await main.waitFor({ timeout: 8000 });
  h.expect((await main.innerText()).includes("Ответить"), `С2: the step is «Ответить» (${await main.innerText()})`);
  await p.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; }; });
  await main.click();
  await tid("lead-reply").waitFor({ timeout: 5000 });
  h.expect(!(await tid("lead-reply").innerText()).includes("—  ·") && !(await tid("lead-reply").innerText()).startsWith("—"), "С2: no dash for the source in the sheet");
  await h.shot("reply");
  await tid("lead-reply-send").getByRole("button").click();
  await p.waitForFunction(() => window.__opened?.some((u) => u.startsWith("mailto:lena@example.com?subject=")), null, { timeout: 5000 });
  h.expect(true, "С2: the letter opens with a subject");
};
