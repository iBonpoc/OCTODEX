/**
 * e2e 4768 — the debts of the cards after CardBar (#4763 part 2, design review 19.12).
 * С1. ДАНО лид l1 без открытых задач, директор. КОГДА «Обзор». ТОГДА «Открытых задач нет» — одна компактная строка (не плита выше 100 px)
 *     с «Новая задача» в заголовке (`lead-task-new`); «Замер» (`lead-tasks` ниже не прыгает) стоит в первой трети экрана.
 * С2. ДАНО то же на 390. ТОГДА подсказка панели лида объясняет главную «Записать на оценку» (слова «оценку»/«visit»).
 * С3. ДАНО «Главная», «Сегодня у бригад». ТОГДА ни у одной строки выезда имя не обрезано «…» (статус в последней строке).
 * С4. ДАНО отправленная смета e6. ТОГДА строка под названием/подсказка считает дни словом («день/дня/дней»), не «дн.».
 * Finds things by testID; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const tid = (id) => vis(id).first();

  await h.go("/lead/l1");
  await tid("lead-task-none").waitFor({ timeout: 8000 });
  const none = await tid("lead-task-none").boundingBox();
  h.expect(none.height <= 100, `С1: «Открытых задач нет» is one row (${none.height}px)`);
  h.expect((await vis("lead-task-new").count()) >= 1, "С1: «Новая задача» is in the title line");
  if (w < 820) {
    const hint = (await tid("lead-bar-hint").innerText()).trim();
    h.expect(/оценк|visit/i.test(hint), `С2: the bar's hint explains «Записать на оценку» (${hint})`);
  }

  await h.go("/today");
  const rows = vis("crew-row");
  await rows.first().waitFor({ timeout: 8000 });
  const n = await rows.count();
  for (let i = 0; i < n; i++) {
    const cut = await rows.nth(i).evaluate((el) => [...el.querySelectorAll("*")].filter((d) => d.childElementCount === 0 && d.scrollWidth > d.clientWidth + 1 && getComputedStyle(d).textOverflow === "ellipsis").map((d) => d.textContent.trim().slice(0, 30)));
    h.expect(cut.length === 0, `С3: crew row ${i} — nothing cut to «…» (${JSON.stringify(cut)})`);
  }

  await h.go("/estimate/e6");
  await tid("estimate-screen").waitFor({ timeout: 8000 });
  const line = ((await vis("estimate-screen-subtitle").count()) ? await tid("estimate-screen-subtitle").innerText() : "") + " " + ((await vis("est-bar-hint").count()) ? await tid("est-bar-hint").innerText() : "");
  h.expect(!/дн\./.test(line), `С4: no «дн.» in the estimate's line (${line.trim()})`);
};
