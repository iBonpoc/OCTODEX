/**
 * #3847 — a sheet over the keyboard in a phone's browser (founder 03.12, Safari on iPhone: «Нажал доп работы и когда кнопку ставлю на
 * текстовое поле то блок опускается вниз и клавиатура закрывает контент»), every view. A phone's keyboard shrinks the browser's
 * VISUAL viewport, not the window (and Safari may pan it, `offsetTop`): the spec plays that with a stand-in `visualViewport` it moves
 * by hand (the app reads it, `ui/keyboard.ts`). The job's «＋ → Доп. работы», «Новая позиция»: its name field takes the focus; the
 * keyboard up — the sheet (its header, the field being typed in and the pinned «Добавить») stays inside what the keyboard leaves;
 * Safari pans the view — the sheet follows it; the keyboard down — the sheet is back at the window's bottom.
 * #3878 (DS Б1 «Клавиатура»; the lead's ruling on the design review): with the keyboard up the bar keeps a «why early» hint
 * («Добавьте строку…» over «Добавить») and drops only a «what will happen» one (`note`) — both checked on the showcase («Объект»):
 * the upper bar keeps «Сначала введите имя», the lower one loses «Клиент получит ссылку на подпись» until the keyboard goes down.
 * Rule 27: a browser's keyboard is not the iPhone's — the TestFlight batch checks the real one.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await p.addInitScript(() => {
    const t = new EventTarget();
    const vv = Object.assign(t, { scale: 1, offsetTop: 0, offsetLeft: 0, width: innerWidth, height: innerHeight, pageTop: 0, pageLeft: 0 });
    Object.defineProperty(window, "visualViewport", { value: vv, configurable: true });
    // px — the keyboard's height; top — how far Safari has panned the visual viewport down the layout one
    window.__kb = (px, top = 0) => {
      vv.height = innerHeight - px;
      vv.offsetTop = top;
      vv.dispatchEvent(new Event("resize"));
      vv.dispatchEvent(new Event("scroll"));
    };
  });
  await h.go("/job/j1");
  await tid("job-screen-create").waitFor({ timeout: 8000 });
  await tid("job-screen-create").getByRole("button").first().click();
  await tid("job-create-changeOrder").click();
  await tid("chg-sheet").waitFor({ timeout: 4000 });
  await tid("chg-new-line").click();
  await p.waitForFunction(() => ["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName), null, { timeout: 3000 });
  const frame = () => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

  // what of the sheet stands outside [top, top + height] (the part of the window the keyboard leaves)
  const outside = () =>
    p.evaluate(() => {
      const vv = window.visualViewport;
      const lo = vv.offsetTop - 1;
      const hi = vv.offsetTop + vv.height + 1;
      const panel = [...document.querySelectorAll('[data-testid="sheet-panel"]')].find((e) => e.getBoundingClientRect().height > 0);
      const box = (e) => e && e.getBoundingClientRect();
      const parts = {
        panel: box(panel),
        title: box(panel?.querySelector('[data-testid="sheet-title"]')),
        footer: box(panel?.querySelector('[data-testid="sheet-footer"]')),
        field: box(document.activeElement),
      };
      return Object.entries(parts)
        .filter(([, b]) => !b || b.top < lo || b.bottom > hi)
        .map(([k, b]) => `${k} ${b ? `${Math.round(b.top)}..${Math.round(b.bottom)}` : "missing"} of ${Math.round(lo + 1)}..${Math.round(hi - 1)}`);
    });
  // for the picture only: the keys drawn where the stand-in viewport says they are (a browser draws none), taps go through
  const keysShot = async (name) => {
    await p.evaluate(() => {
      const vv = window.visualViewport;
      const k = document.createElement("div");
      k.id = "e2e-keys";
      Object.assign(k.style, { position: "fixed", left: "0", right: "0", top: `${vv.offsetTop + vv.height}px`, bottom: "0", background: "#8e8e93", opacity: "0.92", zIndex: "2147483647", pointerEvents: "none", color: "#fff", font: "600 17px system-ui", display: "flex", alignItems: "center", justifyContent: "center" });
      k.textContent = "keyboard";
      document.body.appendChild(k);
    });
    await h.shot(name);
    await p.evaluate(() => document.getElementById("e2e-keys")?.remove());
  };
  const settled = async (what, shot) => {
    // the sheet follows the viewport within a frame or two; the field is brought into view by the body's scroll
    await p.waitForFunction(() => ["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName), null, { timeout: 2000 });
    for (let i = 0; i < 20; i++) {
      await frame();
      if ((await outside()).length === 0) break;
    }
    if (shot) await keysShot(shot);
    const out = await outside();
    h.expect(out.length === 0, `${what}: the sheet, its title, the field and «Добавить» are above the keyboard${out.length ? ` (out: ${out.join("; ")})` : ""}`);
  };

  // the keyboard up (a phone's: about 300 of the 844)
  await p.evaluate(() => window.__kb(300));
  await settled("keyboard up", "keyboard");
  // #3878: «why early» stays with the keyboard up (the new line has no name yet — «Добавьте строку…»)
  h.expect(await tid("chg-add-reason").isVisible(), "keyboard up: the «why early» hint over «Добавить» stays");
  // Safari pans the visual viewport down (the founder's «блок опускается вниз»): the sheet stays with what is seen
  await p.evaluate(() => window.__kb(300, 120));
  await settled("Safari panned the view");

  // the keyboard down: the sheet is back at the bottom of the window
  await p.evaluate(() => window.__kb(0, 0));
  await frame();
  h.expect(await tid("chg-add-reason").isVisible(), "keyboard down: the hint over «Добавить» is there");
  const vh = p.viewportSize().height;
  const pb = await tid("sheet-panel").boundingBox();
  if (h.layout.width < 820) h.expect(Math.abs(pb.y + pb.height - vh) <= 1, `no keyboard: the phone sheet stands on the window's bottom (${Math.round(pb.y + pb.height)} of ${vh})`);
  else h.expect(pb.y >= 0 && pb.y + pb.height <= vh + 1, "no keyboard: the centred window is whole in view");

  // #3878 — both kinds on the showcase («Объект»): «why early» stays, «what will happen» (`note`) steps aside while the keyboard is up
  await h.go("/settings/design-system/parts");
  const shown = (id) => p.evaluate((x) => [...document.querySelectorAll(`[data-testid="${x}"]`)].some((e) => e.getBoundingClientRect().height > 0), id);
  await tid("showcase-main-note-reason").waitFor({ timeout: 8000 });
  h.expect(await shown("showcase-main-hint-reason"), "showcase, no keyboard: «why early» is there");
  await p.evaluate(() => window.__kb(300));
  h.expect(await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="showcase-main-note-reason"]')].some((e) => e.getBoundingClientRect().height > 0), null, { timeout: 2000 }).then(() => true, () => false), "showcase, keyboard up: the «what will happen» hint steps aside");
  h.expect(await shown("showcase-main-hint-reason"), "showcase, keyboard up: the «why early» hint stays");
  await tid("showcase-bar-hint").scrollIntoViewIfNeeded();
  await h.shot("showcase-keyboard");
  await p.evaluate(() => window.__kb(0, 0));
  h.expect(await tid("showcase-main-note-reason").waitFor({ timeout: 2000 }).then(() => true, () => false), "showcase, keyboard down: the «what will happen» hint is back");
};
