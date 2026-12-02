const { chromium } = require('playwright');
const { serveDist } = require('/home/user/OCTODEX/apps/mobile/e2e/serve.cjs');
const SCR = '/tmp/claude-0/-home-user-OCTODEX/4a9dd013-da51-5ef3-9a77-1f1661cc1891/scratchpad/';
const [, , kind, only] = process.argv; // was | will ; optional comma list of shot names
const DIST = kind === 'was' ? SCR + 'dist-orig' : '/home/user/OCTODEX/apps/mobile/dist';
const OUT = SCR + 'v3-' + kind + '/';
require('fs').mkdirSync(OUT, { recursive: true });
const want = (n) => !only || only.split(',').includes(n);
(async () => {
  const srv = await serveDist(DIST);
  const b = await chromium.launch();
  for (const theme of ['light', 'dark']) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US', reducedMotion: 'reduce', colorScheme: theme });
    await ctx.addInitScript((th) => { if (localStorage.getItem('octo.lang.v1')) return; localStorage.setItem('octo.lang.v1', '"ru"'); localStorage.setItem('octo.role.v1', '"director"'); localStorage.setItem('octo.theme.v1', JSON.stringify(th)); localStorage.setItem('octo.hints.v1', JSON.stringify(["today", "company", "clients", "estimate-builder", "inbox", "triage", "money", "jobs", "team", "catalog", "plan", "visits", "leads", "integrations"])); }, theme);
    const p = await ctx.newPage(); p.setDefaultTimeout(6000);
    const W = (ms = 900) => p.waitForTimeout(ms);
    const shot = async (n, tall) => { if (!want(n)) return; if (tall) await p.setViewportSize({ width: 390, height: tall }); await W(700); await p.screenshot({ path: OUT + `${n}-${theme}.png` }); if (tall) { await p.setViewportSize({ width: 390, height: 844 }); await W(300); } };
    const go = async (u) => { await p.goto(srv.base + u); await W(2300); };
    const tryClick = async (n, fn) => { try { await fn(); await W(1100); } catch (e) { console.log(kind, theme, n, e.message.slice(0, 60)); } };
    const vis = (id) => p.getByTestId(id).locator('visible=true').first();
    const step = async (n, url, fn, tall) => { if (!want(n)) return; await go(url); if (fn) await tryClick(n, fn); await shot(n, tall); };
    await go('/leads');
    const st = JSON.parse(await p.evaluate(() => localStorage.getItem('octo.db.v5')));
    const now = Date.now();
    st.db.company.modules = Object.assign({}, st.db.company.modules, { gutters: { enabled: true, settings: {}, rowVersion: 1, unlimited: true } });
    st.db.serviceCategories.push({ id: 'cat-roofing', name: 'Roofing', position: 10 }, { id: 'cat-gutters', name: 'Gutters', position: 11 });
    const cats = { l1: 'cat-plumbing', l2: 'cat-handyman', l3: 'cat-painting', l4: 'cat-electrical', l5: 'cat-handyman' };
    st.db.leads.forEach((x) => { if (cats[x.id] && !x.serviceCategoryId) x.serviceCategoryId = cats[x.id]; });
    st.db.leads.unshift(
      { id: 'l-yuri', number: 'LEA-0042', assigneeId: 'm-alex', name: 'Юрий Бонпок', phone: '(818) 555-0199', email: 'yuri@example.com', address: '12 Maple Ave', city: 'Glendale', state: 'CA', zip: '91203', sourceId: 'src-thumbtack', receivedAt: new Date(now - 18 * 3600e3).toISOString(), status: 'new', costCents: 5000, service: 'Roofing', serviceCategoryId: 'cat-roofing', timeframe: 'asap', budgetCents: 100000, message: 'Протекает крыша над гаражом, нужна оценка и ремонт.' },
      { id: 'l-gut', number: 'LEA-0043', assigneeId: 'm-alex', name: 'Мария Гарсия', phone: '(818) 555-0142', address: '48 Oak St', city: 'Burbank', state: 'CA', zip: '91502', sourceId: 'src-google', receivedAt: new Date(now - 72 * 3600e3).toISOString(), firstResponseAt: new Date(now - 70 * 3600e3).toISOString(), status: 'booked', costCents: 0, service: 'Новые водостоки', serviceCategoryId: 'cat-gutters', message: 'Нужны новые водостоки по всему дому.' });
    await p.goto(srv.base + '/favicon.ico');
    await p.evaluate((v) => localStorage.setItem('octo.db.v5', v), JSON.stringify(st));
    const D = st.db;
    const cl = D.customers[0], est = D.estimates.find((e) => e.status === 'sent') ?? D.estimates[0], inv = D.invoices[0], job = D.jobs.find((j) => j.status === 'scheduled') ?? D.jobs[0];
    const l5 = D.leads.find((x) => x.status === 'estimate_sent');
    await step('01-leads', '/leads');
    await step('01b-clients', '/clients');
    await step('01c-estimates', '/estimates');
    await step('02-lead-top', '/lead/l-yuri');
    await step('03-lead-overview', '/lead/l-yuri', null, 1700);
    await step('03b-client-overview', `/client/${cl.id}`, null, 1700);
    await step('03c-job-overview', `/job/${job.id}`, null, 1300);
    await step('03d-lead-contacts', '/lead/l-yuri', () => vis('lead-header-toggle').click(), 1100);
    await step('03e-client-contacts', `/client/${cl.id}`, () => vis('client-header-toggle').click(), 1100);
    await step('04-lead-stages', '/lead/l-yuri', kind === 'will' ? () => vis('lead-screen-stages').click() : () => p.getByText('Новый', { exact: true }).locator('visible=true').first().click());
    await step('04b-estimate-top', `/estimate/${est.id}`);
    await step('04c-invoice-top', `/invoice/${inv.id}`);
    await step('04d-job-top', `/job/${job.id}`);
    await step('04e-client-top', `/client/${cl.id}`);
    await step('05-lead-gutter', '/lead/l-gut', null, 1000);
    await step('06-lead-messages', kind === 'will' ? '/lead/l-yuri?tab=messages' : '/lead/l-yuri?tab=history');
    await step('06b-integrations', '/integrations');
    await step('07-lead-history', '/lead/l-yuri?tab=history');
    await step('07b-client-history', `/client/${cl.id}?tab=log`, null, 1100);
    await step('08-task-when', '/lead/l-yuri?tab=tasks', async () => { await vis('lead-task-new').click(); await W(900); if (kind !== 'will') await vis('task-when').click(); }, 1100);
    await step('08b-book', '/lead/l-yuri', () => vis('lead-next-reply').isVisible().then(() => p.getByRole('button', { name: /Создать|＋|\+/ }).locator('visible=true').first().click()).then(() => W(600)).then(() => p.getByText(kind === 'will' ? 'Оценка' : 'Записать на оценку', { exact: true }).locator('visible=true').last().click()), 1300);
    await step('09-lead-estimates', `/lead/${l5.id}?tab=estimates`);
    await step('09b-client-estimates', `/client/${cl.id}?tab=estimates`);
    await ctx.close();
  }
  await b.close(); srv.close();
})();
