/**
 * e2e 5029 — view debts of the object's card (#5029).
 * С1. ДАНО карточка клиента. КОГДА любой вид. ТОГДА «?» на экране один и он у заголовка (не в адресной строке).
 * С2. ДАНО то же. ТОГДА рамка метки «?» видна на фоне страницы: контраст не меньше 3:1.
 * С3. ДАНО то же, клиент с тегом. КОГДА телефон (390). ТОГДА между строкой тега и первой карточкой один промежуток, не два.
 * С4. ДАНО «⌄» и «?» у заголовка (клиент, лид, месяц «Календаря»). ТОГДА вся видимая «⌄» нажимает раскрытие, вся видимая «?» —
 *     справку, граница зон посередине; по вертикали и во внешние стороны зона 44 (elementFromPoint).
 * Finds things by testID and the «?»'s name; waits on what it checks.
 */
const parts = (rgb) => rgb.match(/[\d.]+/g).map(Number);
/** a translucent colour as it is seen over an opaque ground */
const over = (top, ground) => {
  const [r, g, b, a = 1] = parts(top);
  const base = parts(ground);
  return [r, g, b].map((v, i) => v * a + base[i] * (1 - a));
};
const lum = (rgb) => {
  const [r, g, b] = rgb.map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const hitZones = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();

  for (const [path, screen] of [["/client/c1", "client-screen"], ["/lead/l1", "lead-screen"]]) {
    await h.go(path);
    await tid(screen).waitFor({ timeout: 8000 });
    const help = p.getByTestId("screen-head-big").locator("visible=true").first().getByRole("button", { name: /^Справка: / });
    await help.waitFor({ timeout: 5000 });
    const toggle = p.getByTestId("screen-head-big").locator("visible=true").first().locator('[data-testid$="-toggle"]');
    if (!(await toggle.count())) {
      // a lead's name has no «⌄»: its «?» keeps the whole 44, left side too
      h.expect(path !== "/client/c1", `${path}: the client's name has «⌄»`);
      const q = await help.boundingBox();
      const y = q.y + q.height / 2;
      const x = q.x + q.width / 2;
      const alone = await p.evaluate((pts) => pts.map(([px, py]) => !!document.elementFromPoint(px, py)?.closest('[role="button"][aria-label^="Справка: "]')), [[q.x - 12, y], [q.x + q.width + 12, y], [x, y - 21], [x, y + 21]]);
      h.expect(alone.every(Boolean), `${path}: «?» alone is 44 on every side (${alone.join()})`);
      console.log(`${path}: no «⌄»`);
      continue;
    }
    console.log(`${path}: has «⌄»`);
    const a = await toggle.boundingBox();
    const b = await help.boundingBox();
    const mid = (a.x + a.width + b.x) / 2;
    const cy = a.y + a.height / 2;
    const by = b.y + b.height / 2;
    const points = [
      // the visible «⌄»: its four edges and the right corners
      ["⌄", a.x + 1, cy], ["⌄", a.x + a.width - 1, cy], ["⌄", a.x + a.width / 2, a.y + 1], ["⌄", a.x + a.width / 2, a.y + a.height - 1],
      ["⌄", a.x + a.width - 1, a.y + 1], ["⌄", a.x + a.width - 1, a.y + a.height - 1],
      // the visible «?»
      ["?", b.x + 1, by], ["?", b.x + b.width - 1, by], ["?", b.x + b.width / 2, b.y + 1], ["?", b.x + b.width / 2, b.y + b.height - 1],
      // the border is in the middle of the gap
      ["⌄", mid - 1, cy], ["?", mid + 1, by],
      // up, down and outwards — 44
      ["⌄", a.x + a.width / 2, cy - 21], ["⌄", a.x + a.width / 2, cy + 21], ["⌄", a.x - 9, cy],
      ["?", b.x + b.width / 2, by - 21], ["?", b.x + b.width / 2, by + 21], ["?", b.x + b.width + 12, by],
    ];
    const got = await p.evaluate((pts) => pts.map(([, x, y]) => {
      let e = document.elementFromPoint(x, y);
      while (e && e.getAttribute("role") !== "button") e = e.parentElement;
      if (!e) return "-";
      if (/-toggle$/.test(e.getAttribute("data-testid") || "")) return "⌄";
      return /^Справка: /.test(e.getAttribute("aria-label") || "") ? "?" : "other";
    }), points);
    const wrong = points.map(([want, x, y], i) => (got[i] === want ? null : `#${i} ${want}→${got[i]} @${Math.round(x)},${Math.round(y)}`)).filter(Boolean);
    h.expect(!wrong.length, `${path}: every point presses its own button (${wrong.join("; ")})`);
    await h.shot(screen);
  }

  // the Calendar's «Декабрь ⌄» is one pressable title with «?» after it: the same border
  await h.go("/plan");
  const q = p.getByRole("button", { name: /^Справка: / }).locator("visible=true").first();
  await q.waitFor({ timeout: 8000 });
  const month = p.getByRole("button").filter({ has: p.getByTestId("screen-title") }).locator("visible=true").first();
  const a = await month.boundingBox();
  const b = await q.boundingBox();
  const cy = b.y + b.height / 2;
  const marks = await p.evaluate((pts) => pts.map(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[role="button"][aria-label^="Справка: "]')), [[a.x + a.width - 1, cy], [b.x + 1, cy], [b.x + b.width + 12, cy]]);
  h.expect(!marks[0] && marks[1] && marks[2], `/plan: the month's «⌄» is its own, «?» is «?» (${marks.join()})`);
};

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const help = p.getByRole("button", { name: "Справка: Sarah Mitchell", exact: true }).locator("visible=true");

  await h.go("/client/c1");
  await tid("client-now").waitFor({ timeout: 8000 });
  await help.first().waitFor({ timeout: 5000 });
  h.expect((await help.count()) === 1, `С1: one «?» (${await help.count()})`);
  const q = await help.first().boundingBox();
  const title = await tid("screen-title").boundingBox();
  h.expect(q.y + q.height / 2 > title.y && q.y + q.height / 2 < title.y + title.height, "С1: it stands on the title's line");

  const colors = await help.first().evaluate((el) => {
    const mark = [...el.querySelectorAll("div")].find((x) => getComputedStyle(x).borderTopWidth === "1px");
    let ground = el;
    while (ground && /rgba\(0, 0, 0, 0\)|transparent/.test(getComputedStyle(ground).backgroundColor)) ground = ground.parentElement;
    return { frame: getComputedStyle(mark).borderTopColor, ground: getComputedStyle(ground || document.body).backgroundColor };
  });
  const [a, b] = [lum(over(colors.frame, colors.ground)), lum(parts(colors.ground).slice(0, 3))].sort((x, y) => y - x);
  const ratio = (a + 0.05) / (b + 0.05);
  h.expect(ratio >= 3, `С2: the frame of «?» against the page ${ratio.toFixed(2)}:1 (${colors.frame} on ${colors.ground})`);

  if (h.layout.width < 820) {
    const tag = await tid("client-screen-subtitle").boundingBox();
    const card = await tid("client-now").boundingBox();
    const gap = card.y - (tag.y + tag.height);
    h.expect(gap <= 17, `С3: one gap between the tag's line and the first card (${Math.round(gap)})`);
  }
  await h.shot("card");
  await hitZones(h);
};
