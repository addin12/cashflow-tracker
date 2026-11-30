// Fixes from the November 2026 code review of the screens. Each test fails without its fix.
// Aku / Dia / Kita (whose numbers are shown) is remembered on the device; the household has two people with their own accounts.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { buildUiHtml } from '../scripts/ui-build.mjs';
import { createApi } from '../src/core/api.js';
import { TABS } from '../src/core/schema.js';
import { buildCategorySlots } from '../src/core/categories.js';

function memoryStore() {
  const mk = (id, date, amount, desc, owner = 'Me', stream = 'BCA') => ({ id, date, time: '09:00:00', owner, stream, direction: 'out', amount, category: 'fnb', description: desc, details: '', status: 'approved', gmail_id: '', updated_by: 'app' });
  const t = {
    [TABS.transactions]: [mk('a1', '2026-11-05', 25000, 'KOPI AAA'), mk('a2', '2026-11-06', 30000, 'MAKAN BBB'), mk('d1', '2026-11-07', 20000, 'DEWI BELANJA', 'Dewi', 'OVO'), mk('o1', '2026-10-05', 40000, 'OKTOBER CCC')],
    [TABS.accounts]: [
      { stream: 'BCA', type: 'Spending', owner: 'Me', institution: 'BCA', match_hint: '56', opening_balance: 1000000 },
      { stream: 'OVO', type: 'Spending', owner: 'Dewi', institution: 'OVO', match_hint: '', opening_balance: 0 },
    ],
    [TABS.rules]: [], [TABS.connections]: [{ gmail: 'you@gmail.com', last_sync: '2026-11-10T03:00:00.000Z', last_status: 'live ok' }],
    [TABS.inboxLog]: [], [TABS.budgets]: [], [TABS.goals]: [], [TABS.owed]: [], [TABS.plans]: [], [TABS.assets]: [],
  };
  const cfg = { owner_name: 'Me', partner_name: 'Dewi', partner_email: 'dewi@example.com', start_date: '2026-09-01', payday_day: 28, language: '' };
  const slots = buildCategorySlots({ income: ['gaji'], expense: ['fnb', 'Transport'] });
  return {
    t, cfg,
    read: (tab) => (t[tab] || []).map((r) => ({ ...r })),
    append: (tab, rows) => { t[tab].push(...rows.map((r) => ({ ...r }))); },
    update: (tab, updates) => updates.forEach(({ id, changes }) => Object.assign(t[tab].find((r) => r.id === id) || {}, changes)),
    remove: (tab, id) => { t[tab] = t[tab].filter((r) => r.id !== id); },
    replace: (tab, rows) => { t[tab] = rows.map((r) => ({ ...r })); },
    config: (k) => cfg[k] ?? '', setConfig: (k, v) => { cfg[k] = v; }, slots: () => slots, setSlots() {},
  };
}

let html; let dom; let doc;
const net = { failing: new Set() };
beforeAll(async () => { html = await buildUiHtml(); });
afterEach(() => { if (dom) dom.window.close(); dom = null; net.failing.clear(); });

async function until(fn, what, ms = 4000) {
  for (const end = Date.now() + ms; Date.now() < end;) { if (fn()) return; await new Promise((r) => setTimeout(r, 10)); }
  throw new Error(`timed out waiting for ${what}`);
}
const click = (el) => el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(who) {
  const store = memoryStore();
  const api = createApi(store, { now: () => new Date(2026, 10, 10, 10, 0, 0), sync: () => ({ added: 0 }), sheetUrl: 'https://example.invalid/sheet' });
  dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.invalid/',
    beforeParse(window) {
      window.confirm = () => true;
      if (who) window.localStorage.setItem('cashflow.view.v1', JSON.stringify({ who }));
      window.localStorage.setItem('cashflow.tour.v1', '1');
      window.fetch = async (url, init = {}) => {
        const name = String(url).replace('/api/', '');
        const args = JSON.parse(init.body || '{}');
        if (net.failing.has(name)) return { ok: false, status: 500, json: async () => ({ error: `${name} failed` }) };
        try { return { ok: true, status: 200, json: async () => ({ data: api[name](args) }) }; } catch (e) { return { ok: false, status: 500, json: async () => ({ error: e.message }) }; }
      };
      Object.defineProperty(window.navigator, 'language', { value: 'id-ID' });
    },
  });
  doc = dom.window.document;
  await until(() => doc.querySelector('.nav button[data-tab=dashboard]') && doc.querySelector('#view h1'), 'the app to start');
  await sleep(300);
  return store;
}
const toDashboard = async () => { click(doc.querySelector('.nav button[data-tab=dashboard]')); await until(() => doc.querySelector('.cat-row[data-category]'), 'the Summary'); await sleep(200); };
const fnbAmount = () => doc.querySelector('.cat-row[data-category=fnb] .amt').textContent;

describe('Summary after an edit', () => {
  for (const who of ['', 'me']) {
    it(`shows the new amount without leaving the screen (${who ? 'Aku' : 'Kita'} view)`, async () => {
      await open(who);
      await toDashboard();
      const row = [...doc.querySelectorAll('.lrow[data-action=edit]')].find((b) => b.textContent.includes('MAKAN BBB'));
      click(row);
      const form = doc.querySelector('form[data-form=edit]');
      form.querySelector('[name=amount]').value = '99000';
      form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
      await until(() => [...doc.querySelectorAll('.lrow')].some((b) => b.textContent.includes('MAKAN BBB') && /99\.000/.test(b.textContent)), 'the new amount on the Summary', 3000);
    }, 15000);
  }
});

describe('from the Summary to the list', () => {
  it('a category row keeps the person: Aku lists only my rows', async () => {
    await open('me');
    await toDashboard();
    click(doc.querySelector('.cat-row[data-category=fnb]'));
    await until(() => doc.querySelector('#txResults .trow'), 'the list');
    await sleep(200);
    const rows = [...doc.querySelectorAll('#txResults .trow .c-desc')].map((e) => e.textContent.trim());
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.join('|')).not.toContain('DEWI BELANJA');
  }, 15000);
});

describe('a question answered for everyone, opened from Aku', () => {
  it('the Summary then shows everyone\'s numbers, not the cached ones of Aku', async () => {
    await open('me');
    await toDashboard();
    const mine = fnbAmount();
    const b = doc.createElement('button');
    b.dataset.action = 'askdrill';
    b.dataset.f = JSON.stringify({ owner: '' });
    doc.querySelector('#view').appendChild(b);
    click(b);
    await until(() => doc.querySelector('#txResults .trow'), 'the list');
    click(doc.querySelector('.nav button[data-tab=dashboard]'));
    await until(() => doc.querySelector('.cat-row[data-category=fnb]'), 'the Summary again');
    await sleep(500);
    expect(fnbAmount()).not.toBe(mine); // 75.000 for both of us, 55.000 for Aku
  }, 15000);
});

describe('a Summary request that fails', () => {
  it('the yearly view shows an error card with Retry, not a grey skeleton for ever', async () => {
    await open('');
    click(doc.querySelector('.nav button[data-tab=dashboard]'));
    await until(() => doc.querySelector('[data-action=dashview][data-view=report]'), 'the Summary');
    click(doc.querySelector('[data-action=dashview][data-view=report]'));
    await sleep(300);
    net.failing.add('yearly');
    click(doc.querySelector('[data-action=reportmode][data-mode=year]'));
    await until(() => doc.querySelector('.card.empty.error'), 'the error card');
    expect(doc.querySelector('.skeleton')).toBeNull();
    expect(doc.querySelector('.card.empty.error [data-action=reload]')).not.toBeNull();
  }, 15000);
});

describe('deleting a transfer on screen', () => {
  it('both sides leave the list and the server (it used to remove one and leave the other)', async () => {
    const store = await open('');
    const leg = (id, direction, stream, description) => ({ id, date: '2026-11-08', time: '10:00:00', owner: 'Me', stream, direction, amount: 50000, category: 'fnb', description, details: '', status: 'approved', gmail_id: '', transfer_id: 'tx9', updated_by: 'app' });
    store.t[TABS.transactions].push(leg('x1', 'out', 'BCA', 'TRF KELUAR'), leg('x2', 'in', 'OVO', 'TRF MASUK'));
    click(doc.querySelector('.nav button[data-tab=transactions]'));
    const list = () => (doc.querySelector('#txResults') || { textContent: '' }).textContent;
    await until(() => list().includes('TRF KELUAR') && list().includes('TRF MASUK'), 'both sides in the list');
    click([...doc.querySelectorAll('#txResults [data-action=edit]')].find((b) => b.textContent.includes('TRF KELUAR')));
    await until(() => doc.querySelector('[data-action=delete]'), 'the editor');
    click(doc.querySelector('[data-action=delete]'));
    await until(() => !list().includes('TRF KELUAR') && !list().includes('TRF MASUK'), 'both sides gone from the list');
    await until(() => store.t[TABS.transactions].every((r) => r.transfer_id !== 'tx9'), 'both sides gone from the data');
  }, 15000);
});
