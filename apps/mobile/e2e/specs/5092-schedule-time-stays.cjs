/** #5092 п.5: after «Назначить» the form behind «Сообщить клиенту?» keeps the booked time — the same one the message names
 *  (it used to jump to the next free slot, so the master read «10:00» while the client was told 8:00). */
exports.run = async (h) => {
  await h.go("/job/schedule?jobId=j3");
  await h.page.getByTestId("vf-tech").getByText("Alex Petrov").click();
  const start = h.page.getByTestId("vf-start");
  const booked = (await start.innerText()).trim();
  await h.page.getByTestId("sch-save").getByRole("button").click();
  await h.page.getByTestId("vf-notify-channels").waitFor();
  const behind = (await start.innerText()).trim();
  h.expect(behind === booked, `the form keeps the booked time: ${booked} → ${behind}`);
  const hour = booked.match(/\d{1,2}:\d{2} [AP]M/)[0];
  h.expect((await h.sheet().innerText()).includes(hour), `the message names ${hour}`);
};
/** the same on «Новая работа» with «Назначить дату» */
const schedule = exports.run;
exports.run = async (h) => {
  await schedule(h);
  await h.go("/job/new?customerId=c1");
  await h.page.getByTestId("job-new-title").locator("visible=true").locator("input").last().fill("Gate latch");
  await h.page.getByRole("switch", { name: "Назначить дату" }).locator("visible=true").first().click();
  await h.page.getByTestId("vf-tech").locator("visible=true").getByText("Alex Petrov").click();
  const start = h.page.getByTestId("vf-start").locator("visible=true");
  const booked = (await start.innerText()).trim();
  await h.page.getByRole("button", { name: "Создать работу", exact: true }).last().click();
  await h.page.getByTestId("vf-notify-channels").waitFor();
  const behind = (await h.page.getByTestId("vf-start").first().innerText()).trim();
  h.expect(behind === booked, `«Новая работа» keeps the booked time: ${booked} → ${behind}`);
};
