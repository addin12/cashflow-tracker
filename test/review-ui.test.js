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
const net = { failing: new Set(), once: new Set(), calls: [] };
beforeAll(async () => { html = await buildUiHtml(); });
afterEach(() => { if (dom) dom.window.close(); dom = null; net.failing.clear(); net.once.clear(); net.calls.length = 0; });

async function until(fn, what, ms = 4000) {
  for (const end = Date.now() + ms; Date.now() < end;) { if (fn()) return; await new Promise((r) => setTimeout(r, 10)); }
  throw new Error(`timed out waiting for ${what}`);
}
const click = (el) => el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(who, cfgExtra = {}, rowsExtra = [], storage = {}) {
  const store = memoryStore();
  Object.assign(store.cfg, cfgExtra);
  store.t[TABS.transactions].push(...rowsExtra);
  const api = createApi(store, { now: () => new Date(2026, 10, 10, 10, 0, 0), sync: () => ({ added: 0 }), sheetUrl: 'https://example.invalid/sheet' });
  dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.invalid/',
    beforeParse(window) {
      window.confirm = () => true;
      if (who) window.localStorage.setItem('cashflow.view.v1', JSON.stringify({ who }));
      window.localStorage.setItem('cashflow.tour.v1', '1'); window.localStorage.setItem('cashflow.news.v1', JSON.stringify({ seen: '9999' }));
      window.fetch = async (url, init = {}) => {
        const name = String(url).replace('/api/', '');
        const args = JSON.parse(init.body || '{}');
        net.calls.push(name);
        if (net.once.delete(name)) return { ok: false, status: 500, json: async () => ({ error: `${name} failed once` }) };
        if (net.failing.has(name)) return { ok: false, status: 500, json: async () => ({ error: `${name} failed` }) };
        try { return { ok: true, status: 200, json: async () => ({ data: api[name](args) }) }; } catch (e) { return { ok: false, status: 500, json: async () => ({ error: e.message }) }; }
      };
      for (const [k, v] of Object.entries(storage)) { if (v === null) window.localStorage.removeItem(k); else window.localStorage.setItem(k, v); } // a test can start from another state of the device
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

describe('a save that fails', () => {
  it('Add: what was typed goes back into the form (it was cleared first, and lost)', async () => {
    await open('');
    click(doc.querySelector('.nav [data-tab=add]'));
    await until(() => doc.querySelector('form[data-form=add] [name=amount]'), 'the Add form');
    const form = doc.querySelector('form[data-form=add]');
    form.querySelector('[name=amount]').value = '12000';
    form.querySelector('[name=description]').value = 'KOPI TEST';
    const cat = form.querySelector('[name=category]');
    cat.value = [...cat.options].find((o) => o.value).value;
    form.querySelector('[name=stream]').value = 'BCA';
    net.failing.add('add');
    form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
    await until(() => net.calls.includes('add'), 'the save');
    await until(() => form.querySelector('[name=amount]').value === '12000', 'the amount back in the form');
    expect(form.querySelector('[name=description]').value).toBe('KOPI TEST');
    expect(form.querySelector('[name=category]').value).toBe(cat.value);
  }, 15000);
});

describe('a number the browser cannot read', () => {
  it('is not saved as empty: the form says so and nothing is sent (it used to delete the value and say "saved")', async () => {
    await open('');
    click(doc.querySelector('.nav [data-tab=settings]'));
    await until(() => doc.querySelector('[data-action=setsection]'), 'the settings sections');
    for (let i = 0; i < doc.querySelectorAll('[data-action=setsection]').length && !doc.querySelector('form[data-form=config] [name=big_amount]'); i += 1) { click(doc.querySelectorAll('[data-action=setsection]')[i]); await sleep(200); } // the section with the preferences
    await until(() => doc.querySelector('form[data-form=config] [name=big_amount]'), 'the preferences form');
    const form = doc.querySelector('form[data-form=config]');
    const input = form.querySelector('[name=big_amount]');
    Object.defineProperty(input, 'validity', { value: { badInput: true } }); // what a browser reports for "1.500.000" typed into type=number
    net.calls.length = 0;
    form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
    await sleep(300);
    expect(net.calls).not.toContain('saveConfig');
    expect(form.querySelector('.state').textContent).toMatch(/angka/);
    expect(input.getAttribute('aria-invalid')).toBe('true');
  }, 15000);
});

describe('starting the app', () => {
  it('one of the first requests failing once does not stop the start (each is tried again)', async () => {
    net.once.add('bootstrap');
    await open('');
    expect(doc.querySelector('.card.empty.error')).toBeNull();
    expect(net.calls.filter((n) => n === 'bootstrap').length).toBeGreaterThanOrEqual(2);
  }, 15000);
});

describe('small things that used to lose work or mislead', () => {
  const row = (id, date, amount, description, more = {}) => ({ id, date, time: '09:00:00', owner: 'Me', stream: 'BCA', direction: 'out', amount, category: 'fnb', description, details: '', status: 'approved', gmail_id: '', updated_by: 'app', ...more });
  const rowEditor = async (text) => {
    await toDashboard();
    click([...doc.querySelectorAll('.lrow[data-action=edit]')].find((b) => b.textContent.includes(text)));
    await until(() => doc.querySelector('form[data-form=edit]'), 'the editor');
  };

  it('a claim chip changes the claim only: what was typed in the editor stays', async () => {
    await open('');
    await rowEditor('MAKAN BBB');
    const form = doc.querySelector('form[data-form=edit]');
    form.querySelector('[name=description]').value = 'TYPED BUT NOT SAVED';
    click(doc.querySelector('[data-action=claim][data-status=open]'));
    await sleep(300);
    expect(doc.querySelector('form[data-form=edit] [name=description]').value).toBe('TYPED BUT NOT SAVED');
    expect(net.calls).toContain('markClaim');
  }, 15000);

  it('the Hide toggle keeps what was chosen in a Review card', async () => {
    await open('', {}, [row('p1', '2026-11-09', 12000, 'WARUNG PENDING', { category: '', status: 'pending' })]);
    click(doc.querySelector('.nav button[data-tab=review]'));
    await until(() => doc.querySelector('.txcard[data-id=p1] [data-field=category]'), 'the Review card');
    doc.querySelector('.txcard[data-id=p1] [data-field=category]').value = 'fnb';
    click(doc.querySelector('[data-action=hide]'));
    await sleep(300);
    expect(doc.querySelector('.txcard[data-id=p1] [data-field=category]').value).toBe('fnb');
  }, 15000);

  it('the editor of a split row says it is split, also when the whole list has not been loaded yet', async () => {
    await open('', {}, [row('s1', '2026-11-09', 10000, 'SPLIT PARENT'), row('s1_s1', '2026-11-09', 20000, 'SPLIT PART', { ref_no: 'split:s1' })]);
    await rowEditor('SPLIT PARENT');
    await until(() => doc.querySelector('#splitBox [data-action=unsplit]'), 'the split box to know its parts', 3000);
  }, 15000);

  it('the owner sees a failing phone notification on the Summary (Config push_status)', async () => {
    await open('', { push_status: '2026-11-30 10:00 fcm.googleapis.com 403' });
    await toDashboard();
    expect(doc.querySelector('#view').textContent).toContain('Notifikasi HP gagal terkirim');
    expect(doc.querySelector('#view').textContent).toContain('fcm.googleapis.com 403');
  }, 15000);
});

describe('the currency of an account on the Settings screen', () => {
  it('can be set to US dollars and is saved with the account', async () => {
    const store = await open('');
    click(doc.querySelector('.nav button[data-tab=settings]'));
    await until(() => doc.querySelector('[data-action=setsection]'), 'the settings sections');
    for (let i = 0; i < doc.querySelectorAll('[data-action=setsection]').length && !doc.querySelector('form[data-form=accounts] select[data-a=currency]'); i += 1) { click(doc.querySelectorAll('[data-action=setsection]')[i]); await sleep(200); }
    await until(() => doc.querySelector('form[data-form=accounts] select[data-a=currency]'), 'the account form with its currency choice');
    const form = doc.querySelector('form[data-form=accounts]');
    expect([...form.querySelector('select[data-a=currency]').options].map((o) => o.value)).toEqual(['', 'USD']);
    form.querySelector('select[data-a=currency]').value = 'USD';
    form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
    await until(() => store.t[TABS.accounts].some((a) => a.currency === 'USD'), 'the saved account', 3000);
  }, 15000);
});

describe('"Yang baru": the pop-up with the big changes', () => {
  const NEWS_KEY = 'cashflow.news.v1';
  const popup = () => doc.querySelector('#modal .sheet.news');
  const seenKey = () => JSON.parse(dom.window.localStorage.getItem(NEWS_KEY) || 'null');
  const dashboard = async () => { click(doc.querySelector('.nav button[data-tab=dashboard]')); await sleep(400); };

  it('a person who already uses the app sees the entries once; "Mengerti" closes it and it does not come back', async () => {
    await open('', {}, [], { [NEWS_KEY]: null });
    await dashboard();
    await until(() => popup(), 'the pop-up');
    expect([...popup().querySelectorAll('.news-item h3')].map((h) => h.textContent)).toEqual(['Bisa dibuka tanpa sinyal', 'Pilih sendiri: langganan atau bukan', 'Langganan lebih tepat']); // the newest 3
    click(popup().querySelector('[data-action=newsok]'));
    await sleep(200);
    expect(popup()).toBeNull();
    expect(seenKey()).toEqual({ seen: '2026-12-02-1' });
    click(doc.querySelector('.nav button[data-tab=transactions]'));
    await sleep(200);
    await dashboard();
    expect(popup()).toBeNull();
  }, 20000);

  it('after an older visit only the newer entries are shown', async () => {
    await open('', {}, [], { [NEWS_KEY]: JSON.stringify({ seen: '2026-11-16-1' }) });
    await dashboard();
    await until(() => popup(), 'the pop-up');
    expect([...popup().querySelectorAll('.news-item h3')].map((h) => h.textContent)).toEqual(['Bisa dibuka tanpa sinyal', 'Pilih sendiri: langganan atau bukan', 'Langganan lebih tepat']);
  }, 20000);

  it('a first visit sees the tour, not the list, and the list counts as seen', async () => {
    await open('', {}, [], { [NEWS_KEY]: null, 'cashflow.tour.v1': null });
    await dashboard();
    await until(() => doc.querySelector('#modal .sheet.tour'), 'the tour');
    expect(popup()).toBeNull();
    expect(seenKey()).toEqual({ seen: '2026-12-02-1' });
  }, 20000);

  it('is in English when the app is', async () => {
    await open('', { language: 'en' }, [], { [NEWS_KEY]: null });
    await dashboard();
    await until(() => popup(), 'the pop-up');
    expect(popup().querySelector('.news-item h3').textContent).toBe('Opens without signal');
    expect(popup().querySelector('[data-action=newsok]').textContent).toBe('Got it');
  }, 20000);

  it('Settings can show the latest entries again', async () => {
    await open('');
    click(doc.querySelector('.nav button[data-tab=settings]'));
    await until(() => doc.querySelector('[data-action=setsection]'), 'the settings');
    for (let i = 0; i < doc.querySelectorAll('[data-action=setsection]').length && !doc.querySelector('[data-action=news]'); i += 1) { click(doc.querySelectorAll('[data-action=setsection]')[i]); await sleep(200); }
    await until(() => doc.querySelector('[data-action=news]'), 'the "Yang baru" row');
    click(doc.querySelector('[data-action=news]'));
    await until(() => popup(), 'the pop-up');
    expect(popup().querySelectorAll('.news-item')).toHaveLength(5); // the latest five
  }, 20000);
});
