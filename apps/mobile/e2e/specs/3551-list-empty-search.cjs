/**
 * e2e 3551 — what an empty list says after a search (DS §13 12.3, #3388 «Встраивание компонентов»; one rule in the ListScreen
 * template, `templates/listEmpty.ts`): «Ничего не нашлось по „…“» instead of the list's own «nothing yet» (estimates said «Смет нет»);
 * under a filter chip other than «Все» — «В этом отборе ничего не нашлось…» with «Искать во всех», which switches to «Все»
 * (design-reviewer + crm-reviewer: a false «nothing» makes a duplicate client); the Search screen has no «＋» — it keeps its own
 * empty with «Создать клиента» (crm-reviewer: its only next step). By testID (rule 19).
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const Q = "zzzz-3551-nothing";
  const search = async (list) => {
    await tid(`${list}-search`).click();
    await tid(`${list}-search-field`).locator("input").first().fill(Q);
  };
  // estimates: segments are views, not filters — the plain «Ничего не нашлось»
  await h.go("/estimates");
  await tid("estimates-search").waitFor({ timeout: 10000 });
  await search("estimates");
  await tid("estimates-empty-search").waitFor({ timeout: 5000 });
  h.expect((await tid("estimates-empty-search").innerText()).includes(Q), "estimates: «Ничего не нашлось» names the search");
  await h.shot("estimates-empty-search");

  // clients: under «Должны» — «в этом отборе» + «Искать во всех» → «Все», then the plain «Ничего не нашлось»
  await h.go("/clients");
  await tid("clients-chips").waitFor({ timeout: 10000 });
  const chips = p.getByTestId("clients-chips").locator("visible=true").first().getByRole("radio");
  await chips.nth(1).click();
  await search("clients");
  await tid("clients-empty-search-filter").waitFor({ timeout: 5000 });
  await h.shot("clients-empty-search-filter");
  await tid("clients-empty-search-all").click();
  await tid("clients-empty-search").waitFor({ timeout: 5000 });
  h.expect((await chips.nth(0).getAttribute("aria-checked")) === "true", "«Искать во всех» switched the chip to «Все»");

  // the Search screen: no «＋» in its header — its own empty with its button stays
  await h.go("/search");
  await tid("search-search-field").waitFor({ timeout: 10000 });
  await tid("search-search-field").locator("input").first().fill(Q);
  await tid("search-empty").waitFor({ timeout: 5000 });
  h.expect((await p.getByTestId("search-empty-search").count()) === 0, "search: the template does not replace the screen's own empty");
};
