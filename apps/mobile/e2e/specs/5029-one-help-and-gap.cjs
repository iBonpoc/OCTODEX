/**
 * e2e 5029 — view debts of the object's card (#5029).
 * С1. ДАНО карточка клиента. КОГДА любой вид. ТОГДА «?» на экране один и он у заголовка (не в адресной строке).
 * С2. ДАНО то же. ТОГДА рамка метки «?» видна на фоне страницы: контраст не меньше 3:1.
 * С3. ДАНО то же, клиент с тегом. КОГДА телефон (390). ТОГДА между строкой тега и первой карточкой один промежуток, не два.
 * С4. ДАНО «⌄» и «?» у заголовка (клиент, лид, месяц «Календаря»). ТОГДА вся видимая «⌄» нажимает раскрытие, вся видимая «?» —
 *     справку, граница зон посередине; по вертикали зона 44, по ширине каждая из двух ≥ 44 — срезанное у соседа отдано наружу
 *     (elementFromPoint по всей ширине, и у длинного имени у края экрана).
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

/** how wide the zone of `btn` is on its middle line, in px: walked from the middle of the visible mark while the point is its own */
const zoneWidth = async (btn) => {
  const bb = await btn.boundingBox();
  return btn.evaluate((el, [cx, cy]) => {
    const own = (x) => el.contains(document.elementFromPoint(x, cy));
    if (!own(cx)) return 0;
    let l = cx;
    let r = cx;
    while (l > cx - 200 && own(l - 0.25)) l -= 0.25;
    while (r < cx + 200 && own(r + 0.25)) r += 0.25;
    return Math.round((r - l) * 2) / 2;
  }, [bb.x + bb.width / 2, bb.y + bb.height / 2]);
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
      // up and down — 44; outwards — what the neighbour took (the outer edges: 16 left of «⌄», 22 right of «?»)
      ["⌄", a.x + a.width / 2, cy - 21], ["⌄", a.x + a.width / 2, cy + 21], ["⌄", a.x - 15, cy],
      ["?", b.x + b.width / 2, by - 21], ["?", b.x + b.width / 2, by + 21], ["?", b.x + b.width + 21, by],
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
    const widths = [await zoneWidth(toggle), await zoneWidth(help)];
    console.log(`${path} ${h.layout.width}: zones «⌄» ${widths[0]}, «?» ${widths[1]}`);
    h.expect(widths.every((w) => w >= 43.5), `${path}: both zones are 44 wide (${widths.join(" / ")})`);
    await h.shot(screen);
  }

  // a long name takes the whole line: the zones still 44 and inside the screen
  await h.go("/client/edit?id=c1");
  await p.locator("input").locator("visible=true").first().fill("Sarah-Alexandra Montgomery-Vandenberghe Thompson");
  await tid("client-save").click();
  await tid("client-sum").waitFor({ timeout: 8000 });
  const head = p.getByTestId("screen-head-big").locator("visible=true").first();
  await head.getByText(/Montgomery/).first().waitFor({ timeout: 8000 });
  // the title measures the new name a few frames later and the marks move with it: measure until they stand (poll, not a pause)
  const marks2 = [head.locator('[data-testid$="-toggle"]'), head.getByRole("button", { name: /^Справка: / })];
  let long = [0, 0];
  for (const until = performance.now() + 8000; ; ) {
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    long = [await zoneWidth(marks2[0]), await zoneWidth(marks2[1])];
    if (long.every((w) => w >= 43.5) || performance.now() > until) break;
  }
  console.log(`long name ${h.layout.width}: zones «⌄» ${long[0]}, «?» ${long[1]}`);
  h.expect(long.every((w) => w >= 43.5), `a long name: both zones are 44 wide (${long.join(" / ")})`);
  await h.shot("long-name");

  // the Calendar's «Декабрь ⌄» is one pressable title with «?» after it: the same border
  await h.go("/plan");
  const q = p.getByRole("button", { name: /^Справка: / }).locator("visible=true").first();
  await q.waitFor({ timeout: 8000 });
  const month = p.getByRole("button").filter({ has: p.getByTestId("screen-title") }).locator("visible=true").first();
  const a = await month.boundingBox();
  const b = await q.boundingBox();
  const cy = b.y + b.height / 2;
  const marks = await p.evaluate((pts) => pts.map(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[role="button"][aria-label^="Справка: "]')), [[a.x + a.width - 1, cy], [b.x + 1, cy], [b.x + b.width + 21, cy]]);
  h.expect(!marks[0] && marks[1] && marks[2], `/plan: the month's «⌄» is its own, «?» is «?» (${marks.join()})`);
  const wide = [await zoneWidth(month), await zoneWidth(q)];
  console.log(`/plan ${h.layout.width}: zones «⌄» ${wide[0]}, «?» ${wide[1]}`);
  h.expect(wide.every((w) => w >= 43.5), `/plan: both zones are 44 wide (${wide.join(" / ")})`);
};

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const help = p.getByRole("button", { name: "Справка: Sarah Mitchell", exact: true }).locator("visible=true");

  await h.go("/client/c1");
  await tid("client-sum").waitFor({ timeout: 8000 });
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
    // #5105: the row of actions stands between the status line and the money card
    const tag = await tid("client-screen-actions").boundingBox();
    // the card is the padded box around the sum's own testID
    const card = await tid("client-sum").locator("..").boundingBox();
    const gap = card.y - (tag.y + tag.height);
    h.expect(gap <= 17, `С3: one gap between the tag's line and the first card (${Math.round(gap)})`);
  }
  await h.shot("card");
  await hitZones(h);
};
