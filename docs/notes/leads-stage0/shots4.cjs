const W = '/home/user/OCTODEX/.claude/worktrees/agent-aff65c77a0090c28c/';
const { chromium } = require(W + 'node_modules/playwright');
const { serveDist } = require(W + 'apps/mobile/e2e/serve.cjs');
const SCR = '/tmp/claude-0/-home-user-OCTODEX/dffaeca5-4cfc-5bfd-8d23-a55748e9f791/scratchpad/';
const [, , kind, only] = process.argv; // was | will ; optional comma list
const DIST = kind === 'was' ? SCR + 'dist-orig' : W + 'apps/mobile/dist';
const OUT = SCR + 'v4/' + kind + '/';
require('fs').mkdirSync(OUT, { recursive: true });
const want = (n) => !only || only.split(',').includes(n);
const WILL = kind === 'will';

// tomorrow 9:00 AM in Los Angeles (December: UTC-8)
function laAt(dayOff, h, m = 0) {
  const now = new Date();
  const la = new Date(now.toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }));
  const d = new Date(Date.UTC(la.getFullYear(), la.getMonth(), la.getDate() + dayOff, h + 8, m));
  return d.toISOString();
}

(async () => {
  const srv = await serveDist(DIST);
  const b = await chromium.launch();
  for (const theme of ['light', 'dark']) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'en-US', timezoneId: 'America/Los_Angeles', reducedMotion: 'reduce', colorScheme: theme });
    await ctx.addInitScript((th) => { if (localStorage.getItem('octo.lang.v1')) return; localStorage.setItem('octo.lang.v1', '"ru"'); localStorage.setItem('octo.role.v1', '"director"'); localStorage.setItem('octo.theme.v1', JSON.stringify(th)); localStorage.setItem('octo.hints.v1', JSON.stringify(["today", "company", "clients", "estimate-builder", "inbox", "triage", "money", "jobs", "team", "catalog", "plan", "visits", "leads", "integrations"])); }, theme);
    const p = await ctx.newPage(); p.setDefaultTimeout(6000);
    const W8 = (ms = 900) => p.waitForTimeout(ms);
    const shot = async (n, tall) => { if (!want(n)) return; if (tall) await p.setViewportSize({ width: 390, height: tall }); await W8(800); await p.screenshot({ path: OUT + `${n}-${theme}.jpg`, type: 'jpeg', quality: 88 }); if (tall) { await p.setViewportSize({ width: 390, height: 844 }); await W8(300); } };
    const go = async (u) => { await p.goto(srv.base + u); await W8(2300); };
    const tryClick = async (n, fn) => { try { await fn(); await W8(1100); } catch (e) { console.log(kind, theme, n, e.message.slice(0, 90)); } };
    const vis = (id) => p.getByTestId(id).locator('visible=true').first();
    const txt = (s) => p.getByText(s, { exact: true }).locator('visible=true').first();
    const step = async (n, url, fn, tall) => { if (!want(n)) return; await go(url); if (fn) await tryClick(n, fn); await shot(n, tall); };

    await go('/leads');
    const st = JSON.parse(await p.evaluate(() => localStorage.getItem('octo.db.v5')));
    const now = Date.now();
    const D = st.db;
    D.company.modules = Object.assign({}, D.company.modules, { gutters: { enabled: true, settings: {}, rowVersion: 1, unlimited: true } });
    D.serviceCategories.push({ id: 'cat-roofing', name: 'Roofing', position: 10 }, { id: 'cat-gutters', name: 'Gutters', position: 11 });
    // leads: Kevin (new 4 min, no address, Encino), Юрий (waits 3 d, Fence repair, estimate draft $2,400), Мария (Gutters, booked tomorrow 9 AM); keep Linda
    D.leads = D.leads.filter((x) => x.id === 'l1' || x.id === 'l5');
    const k = D.leads.find((x) => x.id === 'l1');
    Object.assign(k, { name: 'Kevin Brooks', address: undefined, city: 'Encino', state: 'CA', zip: undefined, receivedAt: new Date(now - 4 * 60e3).toISOString(), status: 'new', service: 'Water heater', serviceCategoryId: 'cat-plumbing', sourceId: 'src-yelp', message: 'Течёт водонагреватель в гараже, нужна замена на 50 галлонов.', firstResponseAt: undefined });
    D.leads.unshift(
      { id: 'l-yuri', number: 'LEA-0042', assigneeId: 'm-alex', name: 'Юрий Бонпок', phone: '(818) 555-0199', email: 'yuri@example.com', address: '12 Maple Ave', city: 'Glendale', state: 'CA', zip: '91203', sourceId: 'src-thumbtack', receivedAt: new Date(now - 3 * 864e5 - 3600e3).toISOString(), status: 'new', costCents: 5000, service: 'Fence repair', serviceCategoryId: 'cat-handyman', timeframe: 'this_week', budgetCents: 300000, message: 'Сломаны 3 секции забора после ветра, нужен ремонт до выходных.', customerId: undefined },
      { id: 'l-gut', number: 'LEA-0043', assigneeId: 'm-alex', name: 'Мария Гарсия', phone: '(818) 555-0142', address: '48 Oak St', city: 'Burbank', state: 'CA', zip: '91502', sourceId: 'src-google', receivedAt: new Date(now - 72 * 3600e3).toISOString(), firstResponseAt: new Date(now - 70 * 3600e3).toISOString(), status: 'booked', costCents: 0, service: 'Gutters', serviceCategoryId: 'cat-gutters', message: 'Нужны новые водостоки по всему дому.' });
    D.customers.push({ id: 'c-yuri', name: 'Юрий Бонпок', phone: '(818) 555-0199', sourceId: 'src-thumbtack', balanceCents: 0, status: 'prospect' });
    D.properties.push({ id: 'p-yuri', customerId: 'c-yuri', address: '12 Maple Ave', city: 'Glendale', stories: 1 });
    D.estimates.push(
      { id: 'e-y1', number: 'EST-0042', customerId: 'c-yuri', propertyId: 'p-yuri', leadId: 'l-yuri', title: 'Fence repair — 3 sections', totalCents: 240000, status: 'draft', savedAt: new Date(now - 864e5).toISOString() },
      { id: 'e-y2', number: 'EST-0043', customerId: 'c-yuri', propertyId: 'p-yuri', leadId: 'l-yuri', title: 'New fence — 24 ft cedar', totalCents: 465000, status: 'sent', sentAt: new Date(now - 2 * 864e5).toISOString() });
    D.visits.push({ id: 'v-gut', leadId: 'l-gut', kind: 'inspection', techId: 'm-alex', start: laAt(1, 9), durationMin: 60, step: 'scheduled', scope: [], checklist: [], photos: [], amountDueCents: 0 });
    // clients: David Kim — overdue 9 d, $1,840, INV-0102, Kitchen faucet; Sarah Mitchell — 3 addresses, a visit tomorrow 9 AM, 4 people
    const inv = D.invoices.find((x) => x.id === 'i1');
    Object.assign(inv, { number: 'INV-0102', dueDate: new Date(now - 9 * 864e5).toISOString(), totalCents: 184000, paidCents: 0 });
    const j2 = D.jobs.find((x) => x.id === inv.jobId); if (j2) j2.title = 'Kitchen faucet';
    const sarah = D.customers.find((x) => x.id === 'c1');
    sarah.people.push({ id: 'pp-c1-3', name: 'Anna Lee', role: 'property_manager', phones: [{ number: '(626) 555-0177', label: 'work', primary: true }], emails: [{ address: 'anna@oakgrove-pm.com' }] }, { id: 'pp-c1-4', name: 'Mike Ortiz', role: 'tenant', phones: [{ number: '(626) 555-0190', label: 'mobile', primary: true }], emails: [] });
    D.properties.push({ id: 'p1c', customerId: 'c1', address: '310 Glen Summer Rd', city: 'Pasadena, CA 91105', stories: 2, label: 'Rental' });
    const j1 = D.jobs.find((x) => x.id === 'j1');
    j1.status = 'scheduled';
    const v1 = D.visits.find((x) => x.jobId === 'j1'); if (v1) { v1.start = laAt(1, 9); v1.closed = false; }
    // estimates: Robert Chen $4,200 «Открыта клиентом · сегодня»
    const rc = D.estimates.find((x) => x.customerId === 'c4') ?? D.estimates.find((x) => x.status === 'sent');
    Object.assign(rc, { customerId: 'c4', totalCents: 420000, status: 'sent', sentAt: new Date(now - 864e5).toISOString(), viewedAt: new Date(now - 2 * 3600e3).toISOString(), title: rc.title || 'Water heater replacement' });
    if (!D.properties.some((x) => x.id === rc.propertyId && x.customerId === 'c4')) { const pc = D.properties.find((x) => x.customerId === 'c4'); if (pc) rc.propertyId = pc.id; }
    // invoice «Частично оплачен»
    const inv2 = D.invoices.find((x) => x.id !== 'i1' && x.customerId !== 'c2') ?? D.invoices[1];
    Object.assign(inv2, { number: 'INV-0104', paidCents: Math.round(inv2.totalCents / 2), dueDate: new Date(now + 10 * 864e5).toISOString(), sentAt: new Date(now - 3 * 864e5).toISOString() });
    // job «Запланирована · 12/05»
    if (v1) v1.start = laAt(1, 9);
    await p.goto(srv.base + '/favicon.ico');
    await p.evaluate((v) => localStorage.setItem('octo.db.v5', v), JSON.stringify(st));

    await step('01-leads', '/leads');
    await step('01b-clients', '/clients', null, 1500);
    await step('01c-estimates', '/estimates');
    await step('02-lead-top', '/lead/l1');
    await step('02s-lead-status-menu', '/lead/l1', () => vis('lead-header-status').click());
    await step('03-lead-overview', '/lead/l-yuri', null, 1300);
    await step('03d-lead-contacts', '/lead/l1', () => vis('lead-header-toggle').click());
    await step('03e-client-contacts', '/client/c1', () => vis('client-header-toggle').click());
    await step('03f-estimate-missing', '/lead/l1?tab=estimates', async () => { await vis('lead-new-estimate').click(); await W8(1500); });
    await step('04b-estimate-top', `/estimate/${rc.id}`);
    await step('04c-invoice-top', `/invoice/${inv2.id}`);
    await step('04d-job-top', '/job/j1');
    await step('08-task-when', '/lead/l-yuri?tab=tasks', async () => { await vis('lead-task-new').click(); await W8(900); }, 1000);
    await step('08c-task-when-time', '/lead/l-yuri?tab=tasks', async () => {
      await vis('lead-task-new').click(); await W8(900);
      if (WILL) {
        await vis('task-when').click(); await W8(600);
        await vis('task-when-time').click(); await W8(600);
        await p.getByText('11:00 AM', { exact: true }).locator('visible=true').last().click(); await W8(900);
      } else {
        await vis('task-plan-mode').click(); await W8(600);
        await p.getByRole('menuitem').filter({ hasText: /время|Со временем/i }).first().click(); await W8(600);
      }
    }, 1300);
    await step('09-lead-estimates', '/lead/l-yuri?tab=estimates');
    await ctx.close();
  }
  await b.close(); srv.close();
})();
