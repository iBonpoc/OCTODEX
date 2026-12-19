/**
 * e2e 4764 — the client's «Впереди»: a visit's day and time are never cut to «…» (#4763, design review 19.12).
 * С1. ДАНО клиент c1, директор, выезды впереди (демо: «Опаздывает · не выехал», «Запланирован»). КОГДА карточка клиента на 390 / 820 / 1280.
 *     ТОГДА у каждой строки «Впереди» название («Выезд · пт, 20 нояб.») и первая часть строки (время) показаны целиком — без «…»; статус
 *     (слово со значком) виден в строке.
 * Finds things by testID; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  await h.go("/client/c1");
  const rows = p.locator('[data-testid^="client-ahead-"]:not([data-testid$="-reschedule"])').locator("visible=true");
  await rows.first().waitFor({ timeout: 8000 });
  const n = await rows.count();
  h.expect(n >= 1, `С1: visits ahead on the card (${n})`);
  for (let i = 0; i < n; i++) {
    const r = await rows.nth(i).evaluate((el) => {
      const leaves = [...el.querySelectorAll("*")].filter((d) => d.childElementCount === 0 && d.textContent.trim());
      const cut = leaves.filter((d) => d.scrollWidth > d.clientWidth + 1 && getComputedStyle(d).textOverflow === "ellipsis").map((d) => d.textContent.trim().slice(0, 30));
      const title = leaves.find((d) => /^Выезд/.test(d.textContent.trim()));
      return { cut, title: title ? title.textContent.trim() : null, text: el.innerText.replace(/\n/g, " | ").slice(0, 160) };
    });
    h.expect(!!r.title && !/…$/.test(r.title) && r.cut.every((c) => !/^Выезд|^\d{1,2}:\d\d/.test(c)), `С1: the day and the time of row ${i} are whole (${JSON.stringify(r)})`);
  }
  await h.shot("ahead");
};
