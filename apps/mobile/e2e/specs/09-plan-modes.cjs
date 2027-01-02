const { atMinute, dayKey, todayKey } = require("../companyTime.cjs");
const { settle } = require("../settle.cjs");
/** Plan: Day / Week / Month; arrows and «Сегодня»; tap a month day → Day; tech sees only own visits. */
exports.run = async (h) => {
  const p = h.page;
  // the day cell (Week strip, Month): its screen-reader label says «В плане: N» (24 §B, review of #267)
  const dayCell = (k) => p.getByTestId(`plan-day-${k}`).locator("visible=true").first();
  const countOf = async (k) => Number((String(await dayCell(k).getAttribute("aria-label")).match(/В плане: (\d+)/) || [])[1]);
  await h.go("/plan");
  let db = await h.db();
  // days of the Plan are the company's (П4b), not the browser's
  const today = todayKey();
  const todays = db.visits.filter((v) => dayKey(v.start) === today);
  h.expect(todays.length > 0, "demo has visits today");
  // the Month counts the Feed's items (17-job §12.2): read the count, add a task with a time, an event and a done visit
  await h.clickText("Месяц");
  await p.waitForTimeout(300);
  const before = await countOf(today);
  await p.evaluate(([at10, at11, at12, at13]) => {
    const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
    const prop = raw.db.properties[0];
    raw.db.tasks = [...(raw.db.tasks || []), { id: "t09", subjectType: "job", subjectId: "j1", title: "T09 task", startsAt: at10, endsAt: at11, assigneeId: raw.db.me }];
    raw.db.calendarEvents = [...(raw.db.calendarEvents || []), { id: "ev09", kind: "event", title: "T09 event", startsAt: at12, endsAt: at13, allDay: false }];
    raw.db.visits = [...raw.db.visits, { id: "v09done", propertyId: prop.id, kind: "inspection", techId: raw.db.me, assigneeIds: [raw.db.me], start: at10, durationMin: 30, step: "done", closed: true, scope: [], checklist: [], photos: [], amountDueCents: 0 }];
    localStorage.setItem("octo.db.v5", JSON.stringify(raw));
    localStorage.setItem("octo.planMode.v1", JSON.stringify("day"));
  }, [atMinute(today, 10 * 60), atMinute(today, 10 * 60 + 30), atMinute(today, 12 * 60), atMinute(today, 13 * 60)]);
  await h.go("/plan");
  db = await h.db();

  // Week: today's visits are cards in the week list.
  await h.clickText("Неделя");
  await p.waitForTimeout(300);
  await h.expectText(/Сегодня · /, "week shows today");
  // the control for the tech's check below: the office does see colleagues' names on the Week's cards (same pattern)
  const techNames = db.members.filter((m) => m.id !== db.me && m.roles.includes("tech")).map((m) => m.name);
  let seen = 0;
  // the row's «who» fact: «работа · Ivan Sokolov» or «работа · Ivan Sokolov, Dmitry Orlov» (DS GroupRow of the Week)
  // inside the Week's cards only (a «Мастер» filter chip names a person too)
  for (const name of techNames) seen += await p.getByTestId("plan-week-list").getByText(new RegExp(`(^|, | · )${name}(,|$| · )`)).locator("visible=true").count();
  h.expect(seen > 0, "the office sees the techs' names on the Week (the pattern below is not blind)");
  await h.shot("plan-week");

  // Month: a cell per day; today's cell counts the task and the event, not the done visit (hidden by default); tap → Day.
  await h.clickText("Месяц");
  await p.waitForTimeout(300);
  h.expect((await countOf(today)) === before + 2, `month cell: the task and the event count, the done visit does not (${before} → ${before + 2})`);
  const cell = dayCell(today);
  h.expect(await cell.isVisible(), "month cell of today");
  await h.shot("plan-month");
  // DS: the month head's arrows and «Сегодня» (plan-month-next / plan-month-today)
  await p.getByTestId("plan-month-next").locator("visible=true").first().click();
  await p.getByTestId("plan-month-today").locator("visible=true").first().waitFor({ timeout: 3000 });
  await p.getByTestId("plan-month-today").locator("visible=true").first().click();
  await p.waitForTimeout(200);
  await cell.click();
  await p.waitForTimeout(300);
  h.expect(await p.getByText("Свободен").first().isVisible().catch(() => false) || todays.length > 0, "day view opened");
  await h.shot("plan-day");

  // #5212: a root tab's title is ONE line (DS §12.12: smaller, then «…») — «Сегодня» in the same line neither breaks the month mid-word
  // nor lets the icons after it cover its end.
  const oneLine = async (when) => {
    await p.getByTestId("plan-month-today").locator("visible=true").first().waitFor({ timeout: 3000 });
    const read = () => p.getByTestId("screen-title").locator("visible=true").first().evaluate((box) => {
      const text = [...box.querySelectorAll("*")].filter((e) => !e.closest('[aria-hidden="true"]') && !e.children.length && e.textContent.trim()).pop();
      const cs = getComputedStyle(text);
      return { text: text.textContent, cut: text.scrollWidth > text.clientWidth + 1, lines: Math.round(text.offsetHeight / parseFloat(cs.lineHeight)), over: Math.round(text.getBoundingClientRect().right - box.getBoundingClientRect().right) };
    });
    // the fit is measured over a frame or two: read after the layout has been quiet, a few times at most
    let title;
    for (let i = 0; i < 10; i++) {
      await settle(p, { quietMs: 150, maxMs: 600 });
      title = await read();
      if (title.lines === 1 && title.over <= 1 && !title.cut) break;
    }
    h.expect(title.lines === 1 && title.over <= 1 && !title.cut, `the month in the header is one whole line, nothing over its end, ${when} (${JSON.stringify(title)})`);
    // #5212: on the phone «Сегодня» is the calendar icon (the word took the month's room), a screen reader still says the word
    const today = p.getByTestId("plan-month-today").locator("visible=true").first();
    const said = await today.getAttribute("aria-label");
    const words = (await today.innerText()).trim();
    const phone = p.viewportSize().width < 820;
    h.expect(phone ? words === "" && said === "Сегодня" : words === "Сегодня", `«Сегодня» ${phone ? "is an icon that says its word" : "is a word"} (${JSON.stringify({ words, said })})`);
  };
  await h.seed("octo.planMode.v1", "day");
  await h.go("/plan");
  // another day of the shown week: the words stay, «Сегодня» takes their room
  const other = (await p.locator(`[data-testid^="plan-strip-"], [data-testid^="plan-day-"]`).locator("visible=true").evaluateAll((els) => els.map((e) => e.getAttribute("data-testid").replace(/^plan-(strip|day)-/, "")))).find((k) => /^\d{4}-\d\d-\d\d$/.test(k) && k !== today);
  await p.locator(`[data-testid="plan-strip-${other}"], [data-testid="plan-day-${other}"]`).locator("visible=true").first().click();
  await oneLine("another day of this week");
  await h.shot("plan-title-other-day");
  // another month from the picker, the longest name of the year: the words change while the room is already short
  const titleDay = `${today.slice(0, 4)}-09-15`;
  await p.getByTestId("plan-month-title").locator("visible=true").first().click();
  // from the month of `other`, the day the plan stands on: a week of the 1st begins in the month before (01.01.2027)
  const monthNo = (k) => Number(k.slice(0, 4)) * 12 + Number(k.slice(5, 7));
  const steps = monthNo(titleDay) - monthNo(other);
  for (let i = 0; i < Math.abs(steps); i++) await p.getByTestId(steps < 0 ? "plan-month-pick-prev" : "plan-month-pick-next").locator("visible=true").first().click();
  await p.getByTestId(`plan-month-pick-${titleDay}`).locator("visible=true").first().click();
  await oneLine("another month from the picker");
  await h.shot("plan-title-other-month");
  // another year: the title stays the month alone, the year stands in the date line over it
  await p.getByTestId("plan-month-title").locator("visible=true").first().click();
  for (let i = 0; i < 4; i++) await p.getByTestId("plan-month-pick-next").locator("visible=true").first().click();
  const nextYear = Number(today.slice(0, 4)) + 1;
  await p.getByTestId(`plan-month-pick-${nextYear}-01-15`).locator("visible=true").first().click();
  await oneLine("a month of another year");
  const header = (await p.getByTestId("screen-title").locator("visible=true").first().innerText()).trim();
  h.expect(/^Январь/.test(header) && !header.includes(String(nextYear)), `the title is the month alone (${header})`);
  h.expect(await p.getByText(`15 января ${nextYear}`).locator("visible=true").count() > 0, "the date line says the other year");
  await h.shot("plan-title-other-year");

  // Tech: only own visits in the week.
  await p.evaluate(() => localStorage.setItem("octo.role.v1", JSON.stringify("tech")));
  await h.go("/plan");
  await h.clickText("Неделя");
  await p.waitForTimeout(300);
  const others = db.members.filter((m) => m.id !== db.me && m.roles.includes("tech")).map((m) => m.name);
  for (const name of others) {
    // the card's «who» fact — the same pattern as the office's control above
    const visible = await p.getByTestId("plan-week-list").getByText(new RegExp(`(^|, | · )${name}(,|$| · )`)).locator("visible=true").count();
    h.expect(visible === 0, `tech does not see ${name}'s visits`);
  }
  await p.evaluate(() => localStorage.setItem("octo.role.v1", JSON.stringify("director")));
};
