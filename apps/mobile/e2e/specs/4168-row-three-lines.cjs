const { objMore } = require("../objectScreen.cjs");

/**
 * e2e 4168 — a list row never holds more than 3 lines of text (DS §8 «Сколько строк у имени и подзаголовка»; #4168: `wrap` gave the
 * name 2 lines AND the subtitle 2 lines — up to 4). Every view.
 * - the showcase's `wrap` row: the name at most 2 lines, the subtitle 1 line (a long «работа · адрес · выезды» is cut, not wrapped);
 * - the showcase's `subtitleLines={2}` row: the name 1 line, the long hint whole on at most 2 lines;
 * - the reports' row «Кто должен»: the name 1 line, the line with the sum at most 2 (`subtitleLines={2}`, the sum is never cut);
 * - the client's line look, «Идут»: the job's line is one line now — the sum stands first, so «…» never takes it (crm-review #4168).
 * Finds things by testID; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  // a text of the row: its lines and whether the clamp cut it
  const text = (id, s) =>
    tid(id).evaluate((el, s) => {
      const a = [...el.querySelectorAll("*")].find((d) => d.childElementCount === 0 && d.textContent.trim() === s);
      if (!a) return null;
      const lh = parseFloat(getComputedStyle(a).lineHeight) || 16;
      return { lines: Math.round(a.getBoundingClientRect().height / lh), cut: a.scrollHeight > a.clientHeight + 1 || a.scrollWidth > a.clientWidth + 1 };
    }, s);
  // every text leaf of the row's words column (the name and the subtitle): their lines added up
  const words = (id) =>
    tid(id).evaluate((el) =>
      [...el.querySelectorAll("*")]
        .filter((d) => d.childElementCount === 0 && d.textContent.trim() && !/^[$\d,.\s]+$/.test(d.textContent.trim()))
        .map((d) => Math.round(d.getBoundingClientRect().height / (parseFloat(getComputedStyle(d).lineHeight) || 16)))
    );

  await h.go("/settings/design-system/parts");
  await tid("showcase-row-wrap").waitFor({ timeout: 8000 });
  await p.waitForFunction(() => document.fonts.status === "loaded");
  const wName = await text("showcase-row-wrap", "Просрочен счёт · Maria Rodriguez");
  const wSub = await text("showcase-row-wrap", "Roof repair · 88 Pine Ave · 2 выезда · следующий вс, 29 нояб.");
  h.expect(wName && wName.lines <= 2, `wrap: the name at most 2 lines (${JSON.stringify(wName)})`);
  h.expect(wSub && wSub.lines === 1, `wrap: the subtitle one line, never 2 + 2 (${JSON.stringify(wSub)})`);
  h.expect(wName && wSub && wName.lines + wSub.lines <= 3, "wrap: 3 lines of text at most");

  const sName = await text("showcase-row-sub2", "Скопировать код для сайта");
  const sSub = await text("showcase-row-sub2", "Код — кнопка-ссылка: на сайте она открывает форму в новой вкладке.");
  h.expect(sName && sName.lines === 1, `subtitleLines 2: the name one line (${JSON.stringify(sName)})`);
  h.expect(sSub && !sSub.cut && sSub.lines <= 2, `subtitleLines 2: the hint whole, at most 2 lines (${JSON.stringify(sSub)})`);
  await h.shot("showcase");

  await h.go("/reports");
  await tid("rpt-row-owed").waitFor({ timeout: 8000 });
  const r = await words("rpt-row-owed");
  h.expect(r.length >= 1 && r[0] === 1, `reports: the name one line (${JSON.stringify(r)})`);
  h.expect(r.reduce((a, b) => a + b, 0) <= 3, `reports: 3 lines of text at most (${JSON.stringify(r)})`);

  await h.go("/client/c1");
  await tid("client-screen").waitFor({ timeout: 8000 });
  await objMore(p, "client-screen", "client-look-line"); // «⋯ → Вид: линия работы», as e2e 3124
  await tid("client-line-job-j1").waitFor({ timeout: 8000 });
  const line = await tid("client-line-job-j1").evaluate((el) => [...el.querySelectorAll("*")].filter((d) => d.childElementCount === 0).map((d) => d.textContent.trim()).find((x) => / · /.test(x) && /\$/.test(x)) ?? "");
  h.expect(/^\$[\d,.]+ · /.test(line), `client line: the job's sum first in its line («${line}»)`);
};
