/**
 * #5705, breaks of the look only: the steppers of «Длительность по умолчанию» stand in one column (a three-digit value does not
 * push its «−» aside); the newcomer hint's × is at its top, not at the middle of the block. «Пригласить» (44, rule 3) is
 * #5683's: one height of every yellow button.
 */
const box = async (loc) => {
  await loc.waitFor({ timeout: 8000 });
  return loc.boundingBox();
};

exports.run = async (h) => {
  const p = h.page;
  await h.go("/company/schedule");
  const minus = p.getByRole("button", { name: /^(Выезд на оценку|Работа|Сервис|Доделка) −15$/ }).locator("visible=true");
  await minus.first().waitFor({ timeout: 8000 });
  // the longest value a duration can have: 720 min (DURATION_RANGE.max)
  const plus = p.getByRole("button", { name: "Работа +15", exact: true }).locator("visible=true").first();
  for (let i = 0; i < 40; i++) await plus.click();
  await h.expectText(/720 \| мин|720 мин|720[\s\S]{0,3}мин/, "the job's duration at its maximum");
  const xs = [];
  for (const b of await minus.all()) xs.push(Math.round((await b.boundingBox()).x));
  h.expect(xs.length === 4 && new Set(xs).size === 1, `the four «−» of the durations stand in one column: ${xs}`);
  // the column's room must not break the longest name of a row into two lines
  const name = await box(p.getByText("Выезд на оценку", { exact: true }).locator("visible=true").first());
  const short = await box(p.getByText("Сервис", { exact: true }).locator("visible=true").first());
  h.expect(name.height === short.height, `«Выезд на оценку» stays on one line: ${name.height} / ${short.height}`);

  // the runner starts every spec with the hints dismissed: here «Команда» shows its own
  await h.seed("octo.hints.v1", []);
  await h.go("/team");
  const close = p.getByRole("button", { name: "Понятно", exact: true }).locator("visible=true").first();
  const x = await box(close);
  const hint = await box(close.locator("xpath=.."));
  // a hint of one or two lines has no middle to speak of: this one is several lines on a phone, two and more on the wide ones
  const topGap = x.y - hint.y;
  const bottomGap = hint.y + hint.height - (x.y + x.height);
  h.expect(topGap <= 4.5 && (hint.height <= x.height + 8 || bottomGap > topGap), `the hint's × stands at its top: ${Math.round(topGap)} above, ${Math.round(bottomGap)} below`);
};
