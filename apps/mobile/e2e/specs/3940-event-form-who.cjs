/**
 * e2e 3940 — the event form (План → ＋ → Событие), находки design-reviewer #3772 (#3940). Every view. Found by testID / role.
 * 1. «Кто» is ONE people field (decision #3349), not a block of chips: an event starts on «Вся компания»; picking a person puts
 *    the name in the field and the saved event is that person's.
 * 2. «Весь день» is one switch (DS З23, as the visit form): on by default for a new event? — whatever it is, flipping it shows /
 *    hides the start «Начало»; no «Весь день / Со временем» chips.
 */
const { sheetGone } = require("../sheet.cjs");
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  await h.go("/plan");
  await tid("plan-create").first().getByRole("button").first().click();
  await tid("menu-items").first().waitFor({ timeout: 3000 });
  await tid("plan-create-event").first().click();
  await tid("ev-save").first().waitFor({ timeout: 5000 });

  // 1. «Кто»: a people field, «Вся компания» to start with
  const radios = await h.sheet().getByRole("radio").count();
  h.expect(radios === 0, `1 no chips (radios) in the form (${radios})`);
  const field = tid("ev-who-button").first();
  h.expect(/Вся компания/.test(await field.innerText()), "1 a new event — «Вся компания»");
  const person = (await h.db()).members.find((m) => !m.pending);
  await field.click();
  await p.locator(`[data-testid="ev-who-${person.id}"], [data-testid="ev-who-picker-${person.id}"]`).locator("visible=true").first().click();
  await p.waitForFunction(([n]) => [...document.querySelectorAll('[data-testid="ev-who-button"]')].some((e) => e.getClientRects().length && e.textContent.includes(n)), [person.name.split(" ")[0]], { timeout: 3000 });

  // 2. «Весь день» — one switch; it shows / hides «Начало»
  const sw = h.sheet().getByRole("switch", { name: "Весь день" });
  await sw.waitFor({ timeout: 3000 });
  const startShown = async () => (await tid("ev-start-button").count()) > 0;
  const was = await startShown();
  await sw.click();
  await p.waitForFunction((w) => [...document.querySelectorAll('[data-testid="ev-start-button"]')].some((e) => e.getClientRects().length) !== w, was, { timeout: 3000 });
  h.expect((await startShown()) !== was, "2 the switch shows / hides «Начало»");
  if (!(await startShown())) await sw.click();
  await tid("ev-start-button").first().waitFor({ timeout: 3000 });
  // DS §9б.2: the window has a row (day · start) — «Кто» is captioned above its field, not inside the frame
  const inside = await tid("ev-who-button").first().innerText();
  h.expect(!/Кто/.test(inside), `1 with a time «Кто» stands above the field (${inside})`);
  await h.shot("form");

  // saved as that person's event
  await h.sheet().getByRole("textbox").first().fill("T3940 standup");
  const before = ((await h.db()).calendarEvents || []).length;
  await tid("ev-save").first().click();
  await sheetGone(p);
  await p.waitForFunction(([k, n]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.calendarEvents || []).length === n, ["octo.db.v5", before + 1], { timeout: 5000 });
  const ev = ((await h.db()).calendarEvents || []).find((e) => e.title === "T3940 standup");
  h.expect(ev && ev.userId === person.id && !ev.allDay, `1 the event is the person's, with a time (${JSON.stringify(ev)})`);
};
