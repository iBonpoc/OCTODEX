const { pressEscUntilClosed } = require("../sheet.cjs");
const { planMaster, planShowDone } = require("../planFilters.cjs");
const { addDays, atMinute, minuteOf, todayKey, weekday } = require("../companyTime.cjs");
/**
 * 6-3 (17-job §12.2) and 24 §B: «Неделя» and «Месяц» count what the Feed shows — a task with a time, an event, a day off,
 * not only visits — with the same «Показывать выполненные». The Week has a strip of 7 days (the Month's cell); a picked
 * person's day off is the word «выходной»; the picked day is not yellow (one yellow per screen). Counts are compared
 * before and after our own rows, so the demo's own plan does not matter.
 */
const { expectOneAccent } = require("../accent.cjs");
const { useFontScale } = require("../fontScale.cjs");
const ACC = "rgb(251, 255, 0)";
// design-tokens ink: #F2F3F5 dark, #15161A light
const INKS = ["rgb(242, 243, 245)", "rgb(21, 22, 26)"];

/**
 * #3655 (the bug «10:20 AM» cut to «10:…»; review of PR #3672: a larger system text ran the hour into the name): every hour of the
 * Week's rows that is two digits («10:00 AM», «12:00 PM» — the widest) stands inside its column — the digits and the AM/PM column
 * no wider than the column, nothing cut (scrollWidth ≤ clientWidth, no «…»), the column ending before the name begins.
 */
async function expectHoursFit(h, label) {
  const cells = await h.page.getByTestId("plan-week-list").locator("visible=true").first().getByTestId("row-time").evaluateAll((els) =>
    els.map((el) => {
      const col = el.parentElement;
      const body = col.nextElementSibling;
      const r = el.getBoundingClientRect();
      const c = col.getBoundingClientRect();
      const cut = [el, ...el.querySelectorAll("*")].some((x) => x.scrollWidth > x.clientWidth + 1);
      return { text: el.innerText.replace(/\s+/g, ""), w: r.width, right: r.right, colW: c.width, colRight: c.right, nameLeft: body ? body.getBoundingClientRect().left : Infinity, cut };
    }),
  );
  const wide = cells.filter((x) => /^1[0-2]:/.test(x.text));
  h.expect(wide.length > 0, `${label}: the Week has a «10:xx–12:xx» hour to measure (${cells.map((x) => x.text).join(", ")})`);
  for (const x of wide) {
    h.expect(x.w <= x.colW + 0.5 && x.right <= x.colRight + 0.5, `${label}: «${x.text}» is not wider than its column (${Math.round(x.w)} ≤ ${Math.round(x.colW)})`);
    h.expect(!x.cut && !x.text.includes("…"), `${label}: «${x.text}» is not cut`);
    h.expect(x.colRight <= x.nameLeft + 0.5, `${label}: the hour column ends before the name (${Math.round(x.colRight)} ≤ ${Math.round(x.nameLeft)})`);
  }
}

exports.run = async (h) => {
  const p = h.page;
  // the day (DS: the Week's pill `plan-strip-<k>` of the DayStrip, the Month's cell `plan-day-<k>`): its screen-reader label says
  // «В плане: N» (24 §B, review of #267)
  const dayCell = (k) => p.locator(`[data-testid="plan-strip-${k}"], [data-testid="plan-day-${k}"]`).locator("visible=true").first();
  const countOf = async (k) => Number((String(await dayCell(k).getAttribute("aria-label")).match(/В плане: (\d+)/) || [])[1]);
  const pills = () => p.getByTestId("plan-days").locator("visible=true").first().locator('[data-testid^="plan-strip-"]');
  const today = todayKey();
  // a day of this week other than today (the week runs Monday–Sunday: on a Sunday take Saturday)
  const tomorrow = weekday(today) === 0 ? addDays(today, -1) : addDays(today, 1);
  await h.go("/today");
  await p.evaluate(() => {
    localStorage.setItem("octo.planMode.v1", JSON.stringify("week"));
    localStorage.setItem("octo.planWho.v1", JSON.stringify("all"));
  });
  await h.go("/plan");
  await p.waitForTimeout(300);
  await p.getByTestId("plan-days").locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await pills().count()) === 7, `the Week has a strip of 7 days (${await pills().count()})`);
  const n0 = await countOf(today);

  // our rows: a task at 10, an event at 12, our own done visit today; Ivan is off the next day of the week
  await p.evaluate(([today0, at10, at1030, at12, at13, tm0, tm1]) => {
    const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
    const prop = raw.db.properties[0];
    raw.db.tasks = [...(raw.db.tasks || []), { id: "t109", subjectType: "job", subjectId: "j1", title: "T109 order gutters", startsAt: at10, endsAt: at1030, assigneeId: raw.db.me }];
    raw.db.calendarEvents = [...(raw.db.calendarEvents || []),
      { id: "ev109", kind: "event", title: "T109 safety meeting", startsAt: at12, endsAt: at13, allDay: false },
      { id: "off109", kind: "time_off", userId: "m-ivan", title: "", startsAt: tm0, endsAt: tm1, allDay: true }];
    raw.db.visits = [...raw.db.visits, { id: "v109", propertyId: prop.id, kind: "inspection", techId: raw.db.me, assigneeIds: [raw.db.me], start: at10, durationMin: 30, step: "done", closed: true, scope: [], checklist: [], photos: [], amountDueCents: 0 }];
    localStorage.setItem("octo.db.v5", JSON.stringify(raw));
  }, [today, atMinute(today, 10 * 60), atMinute(today, 10 * 60 + 30), atMinute(today, 12 * 60), atMinute(today, 13 * 60), atMinute(tomorrow, 0), atMinute(addDays(tomorrow, 1), 0)]);
  await h.go("/plan");
  await p.waitForTimeout(300);
  h.expect((await p.getByRole("button", { name: "Убрать фильтр: Выполненные" }).locator("visible=true").count()) === 0, "«Выполненные» is off");
  const n1 = await countOf(today);
  h.expect(n1 === n0 + 2, `the Week counts the task and the event, not the done visit (${n0} → ${n1})`);
  await h.expectText(/T109 order gutters/, "the task is in the Week's day");
  await h.expectText(/T109 safety meeting/, "the event is in the Week's day");
  await expectOneAccent(h, "the Week");
  await h.shot("week");
  await expectHoursFit(h, "the Week");

  // the same switch as the Feed: done ones counted when shown
  await planShowDone(p, true);
  h.expect((await countOf(today)) === n0 + 3, "«Выполненные»: the done visit counts too");
  await planShowDone(p, false);

  // Ivan's plan: tomorrow is his day off — said in a word, no colour
  await planMaster(p, "Ivan");
  // DS: the strip's pill «Пн / 23 / •» has no room for a word — the day off is said to a screen reader, no colour
  const tCell = p.getByTestId("plan-days").locator("visible=true").first().getByTestId(`plan-strip-${tomorrow}`);
  h.expect((await tCell.count()) === 1, "the strip has the day off");
  await h.shot("week-dayoff");
  h.expect(/выходной/.test(String(await tCell.getAttribute("aria-label"))), "Ivan's day off: the screen reader hears «выходной»");
  await planMaster(p, null);

  // the Month: the same count; the picked day is «Заливка» with a check (DS «Выделение выбранного»), not the accent, no ink frame
  await h.clickText("Месяц"); await p.waitForTimeout(300);
  h.expect((await countOf(today)) === n1, "the Month counts the same as the Week");
  const cell = dayCell(today);
  const look = await cell.evaluate((el) => {
    const all = [el, ...el.querySelectorAll("*")].map((x) => getComputedStyle(x));
    return { borders: all.map((st) => st.borderTopColor), shadow: all.some((st) => st.boxShadow && st.boxShadow !== "none") };
  });
  h.expect(!look.borders.includes(ACC), "the picked day is not yellow");
  h.expect(!look.borders.some((b) => INKS.includes(b)), "the picked day has no ink frame any more");
  h.expect(look.shadow, "the picked day is raised (the small shadow of «Заливка»)");
  h.expect((await cell.getByTestId("selected-check").count()) === 1, "the picked day carries the check");
  await expectOneAccent(h, "the Month");
  await h.shot("month");

  // DS: a day's «День ›» of the Week list → that Day (the strip's pill only picks the day)
  await h.clickText("Неделя"); await p.waitForTimeout(300);
  await p.getByTestId(`plan-week-day-${today}`).locator("visible=true").first().click();
  await p.waitForTimeout(300);
  h.expect((await p.getByTestId("plan-week-list").locator("visible=true").count()) === 0, "«День ›» leaves the Week");
  h.expect((await pills().count()) > 7, "… for the Day: its strip of four weeks");

  // «＋» of a free day (review of #267: it opened the form at a fixed 9:00): the form takes its own first free time on
  // that day — the company opens at 8:00 (demo hours), nobody is on a day 8 weeks ahead. v2: the free run of the Week is a quiet
  // line; «＋» of the header → «Выезд или осмотр» books on the picked day
  await h.clickText("Неделя"); await p.waitForTimeout(300);
  for (let i = 0; i < 8; i++) { await p.getByTestId("plan-month-next").locator("visible=true").first().click(); await p.waitForTimeout(150); }
  h.expect((await p.getByTestId("plan-free").locator("visible=true").count()) > 0, "8 weeks ahead: the free days are a quiet line");
  await p.getByTestId("plan-create").locator("visible=true").first().getByRole("button").first().click();
  await p.getByTestId("plan-create-visit").locator("visible=true").first().click(); await p.waitForTimeout(400);
  await h.sheet().getByText("Осмотр — выберите объект").waitFor();
  await h.sheet().locator('[role="button"]').filter({ hasText: /,/ }).first().click(); await p.waitForTimeout(400);
  const form = await h.sheet().innerText();
  h.expect(/ · 8:00 AM–8:45 AM/.test(form), "the form opens at the first free time of that day (8:00), not a fixed 9:00");
  h.expect((await p.getByRole("button", { name: "Записать на оценку" }).locator("visible=true").last().getAttribute("aria-disabled")) !== "true", "«Записать на оценку» is on");
  await pressEscUntilClosed(p);
  await h.go("/plan"); await p.waitForTimeout(300);

  // 24 §B, the cut names: a late visit's chip says only «Опаздывает» (the detail is a tag); a job number is a whole
  // fact of the card. Our own late visit: 40 minutes ago, not left (skipped in the company's first hour)
  if (minuteOf(Date.now()) >= 60) {
    await p.evaluate((start) => {
      const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
      const prop = raw.db.properties[0];
      raw.db.visits = [...raw.db.visits.filter((v) => v.id !== "v109late"), { id: "v109late", propertyId: prop.id, kind: "inspection", techId: raw.db.me, assigneeIds: [raw.db.me], start, durationMin: 60, step: "scheduled", scope: [], checklist: [], photos: [], amountDueCents: 0 }];
      localStorage.setItem("octo.db.v5", JSON.stringify(raw));
    }, new Date(Date.now() - 40 * 60_000).toISOString());
    await h.go("/plan"); await p.waitForTimeout(300);
    await h.clickText("Неделя"); await p.waitForTimeout(300);
    h.expect((await p.getByText("Опаздывает · не выехал", { exact: true }).locator("visible=true").count()) === 0, "no long «Опаздывает · не выехал» chip");
    // v2 GroupRow: the pill says «Опаздывает»; the row's line is «работа · мастер» only — the state is never glued into it (#2363 F10,
    // founder 21.11: «подпись слота — только работа · мастер, статус отдельной плашкой»)
    const late = p.getByTestId("plan-row-v109late").locator("visible=true").first();
    await late.waitFor({ timeout: 5000 });
    h.expect((await late.getByText("Опаздывает", { exact: true }).count()) > 0, "the chip says «Опаздывает»");
    h.expect(!/не выехал/.test(await late.innerText()), `the state is not in the row's line: ${await late.innerText()}`);
  }
  await h.clickText("Неделя"); await p.waitForTimeout(300);
  // v2 GroupRow of the Week: the hour, the client, «работа · мастер» — no job number (the visit holds it); nothing cut with «…»
  const feedText = await p.getByTestId("plan-week-list").locator("visible=true").first().innerText();
  h.expect(!feedText.includes("…"), "no «…» on the Week's rows");

  // the bigger system text (DS §4.3, iOS Dynamic Type one step, `e2e/fontScale.cjs`): the hour column grows, it is not cut and does
  // not run into the name (review of PR #3672)
  await useFontScale(p, 1.25);
  await h.go("/plan");
  await p.getByTestId("plan-week-list").locator("visible=true").first().waitFor({ timeout: 8000 });
  await expectHoursFit(h, "the Week, bigger text");
  await h.shot("week-big-text");

};
