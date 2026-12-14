/**
 * e2e 427 — the measurement's overview speaks in words, no zeros, no codes (#814, audit Q-04); since #4331 (founder 13.12) «Подробно» is gone:
 * the overview has «Что на доме», the crew's list is their PDF. Every view.
 * - a gutter and a corrugated downspout: «Что на доме» — the downspout's row by its supplier's name, its size «2×3» (DS §4.5, #1916), not
 *   «2x3» nor «2″ × 3″»; no row of it is a code (`snake_case`, `coil.…`, `dsstick.…`) or «0»; «Подробно» and the old cards are gone;
 * - the crew's PDF: its elbows by style, as the engine counts them — by default «A 75° × 3» (#1747); no «колен 0 · офсетов 0» (#814).
 * Finds things by testID; waits on what it checks.
 */
const { pickDsKind, skipLength, closeDsMenu, openView, canvasAt, enableGutters, crewPdf } = require("../gutters.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.4, x0 = b.x + b.width * 0.2, x1 = b.x + b.width * 0.6;
  await canvasAt(p, x0, y);
  await p.mouse.move(x0, y);
  await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(x0 + ((x1 - x0) * i) / 10, y);
  await p.mouse.up();
  await skipLength(p);
  await tid("draw-tool-ds").getByRole("button").click();
  await p.mouse.click((x0 + x1) / 2, y);
  // a corrugated one: its elbows by default are 3 × A (a plain one has none, #1776)
  await pickDsKind(p, "rectRibbed");
  await p.waitForFunction(() => ((JSON.parse(localStorage.getItem("octo.db.v5") || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => e.kind === "downspout" && e.attrs?.dsStyle === "corrugated"), null, { timeout: 5000 });
  await closeDsMenu(p);
  await tid("draw-done").waitFor({ timeout: 8000 });

  await openView(p);
  await tid("view-house-ds-0").waitFor({ timeout: 5000 });
  for (const id of ["view-details", "view-parts", "view-ds-1", "view-run-1"]) h.expect((await p.getByTestId(id).count()) === 0, `#4331 no ${id} any more`);

  // «Что на доме»: words, the size «2×3»
  const ds = (await tid("view-house-ds-0").innerText()).replace(/\s+/g, " ");
  h.expect(/\d×\d(?!″)/.test(ds) && !/\dx\d/.test(ds) && !/\d"/.test(ds) && !/\d″\s*×/.test(ds), `the size reads «2×3» (${ds})`);
  const rows = (await tid("view-house").innerText()).split("\n").map((x) => x.trim()).filter(Boolean);
  h.expect(rows.length > 2, `«Что на доме» is listed (${rows.join(" | ")})`);
  const codes = rows.filter((r) => /\b[a-z]+_[a-z_]+\b|\bcoil\.|\bdsstick\.|\bhidden\b|\bplain\b|\bcorrugated\b|\b\d+x\d+\b|^0$/.test(r));
  h.expect(codes.length === 0, `no row is a code or a zero (${codes.join(" | ")})`);
  await h.shot("details");

  // the crew's PDF: the downspout's elbows by default, no zero row
  const { text } = await crewPdf(p);
  const row = (text.split("\n").find((l) => /D1\b/.test(l) && /×/.test(l)) || "").replace(/\s+/g, " ");
  h.expect(/A 75° × 3/.test(row), `the crew's PDF: the default elbows «A 75° × 3» (${row || text.slice(0, 300)})`);
  h.expect(!/офсетов 0|колен 0/.test(text), `the crew's PDF: no zero row beside the downspout (${row})`); // i18n-old: ok — it checks the old zero row is gone
};
