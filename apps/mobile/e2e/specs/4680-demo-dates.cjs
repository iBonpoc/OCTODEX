/** #4680: the demo opened a month later reads as today — the untouched lead waits minutes, not 30 days; the person's own stays. */
exports.run = async (h) => {
  await h.go("/");
  const DAY = 86_400_000;
  const ageOf = async (id) => h.page.evaluate((x) => (Date.now() - Date.parse(JSON.parse(localStorage.getItem("octo.db.v5")).db.leads.find((l) => l.id === x).receivedAt)), id);
  await h.page.waitForFunction(() => !!localStorage.getItem("octo.db.v5"));
  h.expect((await ageOf("l2")) < DAY, "a fresh demo");
  await h.page.clock.setSystemTime(Date.now() + 30 * DAY);
  await h.go("/");
  await h.page.waitForFunction(() => Date.now() - Date.parse(JSON.parse(localStorage.getItem("octo.db.v5")).db.leads.find((l) => l.id === "l2").receivedAt) < 3_600_000);
  h.expect(!/(29|30|31) дн/.test(await h.text()), "no «30 days» on Home");
};
