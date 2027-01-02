/** Окна настроек и компании + витрина (/settings/design-system). */
const UID = "a9990000-0000-4000-8000-000000000001";
const ADM = "a9990000-0000-4000-8000-000000000002";
const CO = "c9990000-0000-4000-8000-000000000001";
const CO2 = "c9990000-0000-4000-8000-000000000002";
const GONE = "c9990000-0000-4000-8000-000000000003";
const SRC = "55999000-0000-4000-8000-000000000001";
const TOKEN = "gxk_demo-invented-not-a-key";

// Сервер подменён в браузере (page.route), как в e2e 135 и thumbtackServer.cjs; ключи и люди выдуманы.
async function cloud(h, o = {}) {
  const p = h.page;
  const user = { id: UID, email: "sam@e2e.test", aud: "authenticated", role: "authenticated" };
  const b64 = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 40 * 86400;
  const session = { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: UID, exp, role: "authenticated" })}.sig`, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "r999", user };
  const role = o.role || "owner";
  const mine = o.mine || [{ company_id: CO, role, status: "active", created_at: "2026-11-01T00:00:00Z", companies: { name: "Sunset Gutters" } }];
  const team = [{ company_id: CO, user_id: UID, role, status: "active", users: { full_name: "Sam Carter", email: "sam@e2e.test", locale: "ru" } }];
  if (o.admin) team.push({ company_id: CO, user_id: ADM, role: "admin", status: "active", users: { full_name: "Maria Lopez", email: "maria@e2e.test", locale: "ru" } });
  await h.seed("sb-kgiaxygsjkyiquhjbxdg-auth-token", session);
  await p.route("**/*.supabase.co/**", async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const json = (body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    const table = u.pathname.split("/").pop();
    if (u.pathname.startsWith("/auth/v1/token") || u.pathname === "/auth/v1/verify") return json(session);
    if (u.pathname === "/auth/v1/otp") return json({});
    if (u.pathname.startsWith("/auth/v1/")) return json(user);
    if (u.pathname.startsWith("/functions/")) return json({ ipSecret: true, captchaSecret: true, form: null });
    if (table === "legal_status") return json({ ok: true });
    if (table === "my_closed_companies") return json(o.closed || []);
    if (table === "invite_member") return json({ id: "inv-999", token: "demo-invite-token" });
    if (table === "intake_endpoint_create") return json({ id: "ee999000-0000-4000-8000-000000000002", token: TOKEN });
    if (u.pathname.startsWith("/rest/v1/rpc/")) return json(null);
    if (table === "users") return json({ deleted_at: null, full_name: "Sam Carter", locale: "ru" });
    if (table === "memberships" && /user_id=eq\./.test(u.search) && !/company_id=eq\./.test(u.search)) return json(mine);
    if (table === "memberships") return json(team);
    if (table === "companies") return json([{ id: CO, name: "Sunset Gutters", timezone: "America/Los_Angeles" }]);
    if (table === "lead_sources") return json([{ id: SRC, name: "Website", kind: "web", is_active: true, is_system: true, position: 1 }]);
    if (table === "intake_endpoints") return json(o.endpoints || []);
    if (table === "intake_events") return json(o.events || []);
    return json([]);
  });
}

const vis = (h, id) => h.page.getByTestId(id).locator("visible=true").first();
const press = async (h, id) => { const t = vis(h, id); await t.waitFor({ timeout: 10000 }); await t.click(); };
// нажать кнопку внутри обёртки с testID (или сам элемент, если он и есть кнопка)
const btnIn = async (h, id) => { const t = vis(h, id); await t.waitFor({ timeout: 10000 }); const b = t.getByRole("button"); if (await b.count()) await b.first().click(); else await t.click(); };
const byName = async (h, name) => { const b = h.page.getByRole("button", { name, exact: true }).locator("visible=true").last(); await b.waitFor({ timeout: 10000 }); await b.click(); };
const inSheet = async (h, id) => vis(h, id).waitFor({ timeout: 10000 });
const title = async (h, text) => h.sheet().getByText(text).first().waitFor({ timeout: 6000 });

const hookEp = { id: "ee999000-0000-4000-8000-000000000001", kind: "webhook", source_id: SRC, enabled: true, token_hint: "a1b2", sms_consent_enabled: false, captcha_required: false, daily_limit: 100, rotated_at: null, created_at: "2026-11-01T00:00:00Z", made_for: null };
const held = { id: "ev999", endpoint_id: hookEp.id, received_at: "2026-11-05T18:00:00Z", status: "held", reason: "no_captcha", lead_id: null, name: "Maria Lopez", phone: "(818) 555-0142", email: "maria@example.com", message: "Need new gutters on the back of the house." };

// ---- команда в демо ----
const teamDemo = async (h) => { await h.go("/team"); await h.page.getByRole("button", { name: "Пригласить", exact: true }).locator("visible=true").first().waitFor({ timeout: 10000 }); };
const card = (h, name) => h.page.locator('[data-testid="list-card"]:visible').filter({ hasText: name }).first();

// ---- витрина ----
const show = async (h, sec, id) => { await h.go(`/settings/design-system/${sec}`); await btnIn(h, id); };
const win = (name, ttl, line, run, extra = {}) => ({ name: `settings-ds-${name}`, title: `Витрина · ${ttl}`, kind: "sheet", keys: [`features/showcase/Windows.tsx:${line}`], run, tall: false, ...extra });
const row = (id) => async (h) => { await show(h, "windows", `showcase-sheet-${id}`); };

module.exports = [
  {
    name: "settings-checklist-services", title: "Шаблон чек-листа · окно выбора услуг", kind: "sheet", keys: ["app/company/checklist/[id].tsx:198"],
    run: async (h) => {
      await h.go("/company/checklist/tpl-job");
      await h.page.getByRole("button", { name: /услуг/i }).locator("visible=true").first().click();
    },
  },
  {
    name: "settings-intake-key", title: "Приём заявок · новый ключ (показывается один раз)", kind: "sheet", keys: ["app/company/intake.tsx:226"],
    run: async (h) => {
      await cloud(h);
      await h.go("/company/intake");
      await byName(h, "Создать ключ");
      await inSheet(h, "intake-key-sheet");
    },
  },
  {
    name: "settings-intake-newkey", title: "Приём заявок · вопрос «Новый ключ»", kind: "sheet", keys: ["app/company/intake.tsx:235"],
    run: async (h) => {
      await cloud(h, { endpoints: [hookEp] });
      await h.go("/company/intake");
      await btnIn(h, "intake-new-key");
      await inSheet(h, "intake-rotate-sheet");
    },
  },
  {
    name: "settings-intake-held", title: "Приём заявок · задержанная заявка", kind: "sheet", keys: ["app/company/intake.tsx:250"],
    run: async (h) => {
      await cloud(h, { endpoints: [hookEp], events: [held] });
      await h.go("/company/intake");
      await press(h, "intake-event-ev999");
      await inSheet(h, "intake-held-sheet");
    },
  },
  {
    name: "settings-delete-transfer", title: "Удалить учётную запись · «Передать компанию» (выбор админа)", kind: "sheet", keys: ["app/settings/delete-account.tsx:234"],
    run: async (h) => {
      await cloud(h, { admin: true });
      await h.go("/settings/delete-account");
      await byName(h, "Получить код");
      await h.page.getByPlaceholder(/код/i).locator("visible=true").last().fill("123456");
      await byName(h, "Проверить код");
      const b = h.page.getByTestId("acct-company").locator("visible=true").first().getByRole("button").first();
      await b.click();
      await h.sheet().getByText("Maria Lopez").waitFor({ timeout: 6000 });
    },
  },
  {
    name: "settings-delete-sure", title: "Удалить учётную запись · последний вопрос", kind: "sheet", keys: ["app/settings/delete-account.tsx:252"],
    run: async (h) => {
      await cloud(h);
      await h.go("/settings/delete-account");
      await byName(h, "Получить код");
      await h.page.getByPlaceholder(/код/i).locator("visible=true").last().fill("123456");
      await byName(h, "Проверить код");
      await h.page.getByTestId("acct-company").locator("visible=true").first().getByRole("switch").click();
      await h.page.getByPlaceholder("УДАЛИТЬ").locator("visible=true").last().fill("УДАЛИТЬ");
      await byName(h, "Удалить навсегда");
      await inSheet(h, "acct-delete-sure");
    },
  },
  {
    name: "settings-team-invite", title: "Команда · «Пригласить»", kind: "sheet", keys: ["app/team.tsx:138"],
    run: async (h) => { await teamDemo(h); await byName(h, "Пригласить"); await title(h, "Пригласить"); },
  },
  {
    name: "settings-team-link", title: "Команда · ссылка-приглашение", kind: "sheet", keys: ["app/team.tsx:180"],
    run: async (h) => {
      await cloud(h);
      await teamDemo(h);
      await byName(h, "Пригласить");
      const s = h.sheet();
      await s.getByPlaceholder("Имя").first().fill("Nina Invite");
      await s.getByPlaceholder(/mail/i).first().fill("nina@example.com");
      await s.getByRole("button", { name: /Пригласить|Отправить|Создать/ }).last().click();
      await inSheet(h, "invite-link");
    },
  },
  {
    name: "settings-team-pending", title: "Команда · ожидающее приглашение", kind: "sheet", keys: ["app/team.tsx:253"],
    run: async (h) => {
      await teamDemo(h);
      await byName(h, "Пригласить");
      const s = h.sheet();
      await s.getByPlaceholder("Имя").first().fill("Nina Invite");
      await s.getByPlaceholder(/mail/i).first().fill("nina@example.com");
      await s.getByRole("button", { name: /Пригласить|Отправить|Создать/ }).last().click();
      await h.page.waitForTimeout(5500);
      await card(h, "Nina Invite").click();
      await inSheet(h, "invite-sheet");
    },
  },
  {
    name: "settings-team-member", title: "Команда · окно сотрудника", kind: "sheet", keys: ["app/team.tsx:342"],
    run: async (h) => {
      await teamDemo(h);
      const db = await h.db();
      const who = db.members.find((m) => m.id !== db.me && !m.pending && !m.disabled && !m.deleted && m.roles.includes("tech"));
      await card(h, who.name).click();
      await title(h, who.name);
    },
  },
  {
    name: "settings-companies", title: "Переключатель компаний · «Компании»", kind: "sheet", keys: ["features/CompanySwitcher.tsx:137"],
    run: async (h) => {
      await cloud(h, { mine: [
        { company_id: CO, role: "owner", status: "active", created_at: "2026-11-01T00:00:00Z", companies: { name: "Sunset Gutters" } },
        { company_id: CO2, role: "admin", status: "active", created_at: "2026-11-02T00:00:00Z", companies: { name: "Valley Roofing" } },
      ] });
      await h.go("/today");
      await press(h, "company-switch");
      await inSheet(h, "company-sheet");
    },
  },
  {
    name: "settings-photo-source", title: "Откуда взять фото · «Снять фото / Из галереи» (лист телефона, из витрины)", kind: "sheet", keys: ["features/PhotoSourceSheet.tsx:15"], tall: false,
    run: async (h) => { await show(h, "windows", "showcase-photo-source"); await inSheet(h, "photo-source"); },
  },
  {
    name: "settings-service-edit", title: "Компания · Направления · правка направления", kind: "sheet", keys: ["features/ServiceCategoryPicker.tsx:207"],
    run: async (h) => {
      await h.go("/company/trades");
      await h.page.locator('[data-testid^="dir-"]:not([data-testid="dir-own"]):not([data-testid="dir-add"])').locator("visible=true").first().click();
    },
  },
  {
    name: "settings-camera-access", title: "Нужен доступ к камере (лист телефона, из витрины)", kind: "sheet", keys: ["features/cameraAccess.tsx:62"], tall: false,
    run: async (h) => { await show(h, "windows", "showcase-camera-access"); await inSheet(h, "camera-access"); },
  },
  {
    name: "settings-closed-company", title: "При запуске · компания закрыта владельцем", kind: "sheet", keys: ["nav/ClosedCompanyNotice.tsx:43"], tall: false,
    run: async (h) => {
      await cloud(h, { mine: [], closed: [{ company_id: CO, name: "Sunset Gutters", closed_at: "2026-11-05T18:00:00Z" }] });
      await h.go("/more");
      await inSheet(h, "closed-notice");
    },
  },
  {
    name: "settings-removed-company", title: "При запуске · убрали из компании, есть неотправленное", kind: "sheet", keys: ["nav/RemovedCompanyNotice.tsx:50"], tall: false,
    run: async (h) => {
      await cloud(h);
      const op = (id) => ({ id, op: { k: "lead.add" }, at: "2026-11-05T17:00:00Z", tries: 0, owner: { userId: UID, companyId: GONE } });
      await h.page.evaluate((v) => localStorage.setItem("octo.outbox.v1", JSON.stringify(v)), [op("o1"), op("o2")]);
      await h.go("/more");
      await inSheet(h, "removed-notice");
    },
  },
  {
    name: "settings-people-sheet", title: "Общий выбор человека · окно (из витрины, много людей — с поиском)", kind: "sheet", keys: ["ui/peopleField.tsx:224"], tall: false,
    run: async (h) => { await show(h, "choice", "showcase-people-big"); },
  },
  {
    name: "settings-status-sheet", title: "Общее меню статуса · окно (крупный текст телефона, из витрины)", kind: "sheet", keys: ["ui/statusMenu.tsx:122"], tall: false,
    run: async (h) => {
      // окном меню статуса открывается только при крупном тексте (или > 6 пунктов): ui/fontScale.ts
      await h.context.addInitScript(() => { globalThis.__octoFontScale = 1.5; });
      await show(h, "choice", "showcase-status-menu");
      await h.page.locator('[aria-modal="true"]').last().waitFor({ timeout: 6000 });
    },
  },
  {
    name: "settings-ds-choice-who", title: "Витрина · выбор «Кто» списком в окне", kind: "sheet", keys: ["features/showcase/ChoiceLists.tsx:183"], tall: false,
    run: async (h) => { await show(h, "choice", "showcase-choice-list-open"); await inSheet(h, "showcase-choice-sheet"); },
  },
  {
    name: "settings-ds-actions", title: "Витрина · список действий в окне", kind: "sheet", keys: ["features/showcase/ChoiceLists.tsx:186"], tall: false,
    run: async (h) => { await show(h, "choice", "showcase-action-list-open"); await inSheet(h, "showcase-action-sheet"); },
  },
  win("chain-c", "окно «Шаг 3» цепочки", 34, async (h) => { await row("chainA")(h); await btnIn(h, "showcase-chain-next-c"); await title(h, /Шаг 3/); }),
  win("delete", "окно записи с «⋯» (удаление)", 174, async (h) => { await show(h, "windows", "showcase-delete-open"); await inSheet(h, "showcase-delete-more"); }),
  win("self", "окно, которое владелец закрывает сам", 243, async (h) => {
    await h.go("/settings/design-system/windows");
    await h.page.getByTestId("showcase-sheet-self").getByRole("button").first().click();
    await inSheet(h, "showcase-self-body");
  }),
  win("chain-a", "окно «Шаг 1» цепочки", 250, async (h) => { await row("chainA")(h); await inSheet(h, "showcase-chain-next"); }),
  win("chain-b", "окно «Шаг 2» цепочки", 259, async (h) => { await row("chainA")(h); await btnIn(h, "showcase-chain-next"); await title(h, /Шаг 2/); }),
  win("empties", "окно, данные которого пустеют при закрытии", 263, async (h) => { await h.go("/settings/design-system/windows"); await h.page.getByTestId("showcase-sheet-empties").getByRole("button").first().click(); }),
  win("stuck", "окно, которое владелец не закрывает", 271, async (h) => { await row("stuck")(h); await inSheet(h, "showcase-stuck-done"); }),
  win("close-save", "окно «Закрыть | Сохранить»", 283, async (h) => { await row("closeSave")(h); await inSheet(h, "showcase-close-save-edit"); }),
  win("fit", "окно по содержимому", 296, async (h) => { await row("fit")(h); await inSheet(h, "showcase-sheet-card"); }),
  win("footer", "окно с нижней панелью", 305, async (h) => { await row("footer")(h); await inSheet(h, "showcase-sheet-sent"); }),
  win("medium", "окно половинное", 315, row("medium")),
  win("list", "длинный список в окне", 325, async (h) => { await row("list")(h); await inSheet(h, "showcase-sheet-list-scroll"); }),
  win("help", "окно с «?»", 333, async (h) => { await row("help")(h); await inSheet(h, "showcase-help-sheet-pick"); }),
  win("large", "окно большое", 345, row("large")),
  win("pages", "окно со страницами", 348, row("pages")),
];
