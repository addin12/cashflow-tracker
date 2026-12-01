// "Is it a subscription?": a choice per payee ("yes" always lists it, "no" never does), in the API and in the transaction editor.
import { beforeAll, describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { buildUiHtml } from '../scripts/ui-build.mjs';
import { createApi } from '../src/core/api.js';
import { TABS } from '../src/core/schema.js';
import { buildCategorySlots } from '../src/core/categories.js';

const tx = (id, date, amount, description, category = 'Langganan') => ({ id, date, time: '09:00:00', owner: 'Me', stream: 'BCA', direction: 'out', amount, category, description, details: '', status: 'approved', source: 'email' });
const monthly = (prefix, description, amount, category) => ['2026-08-10', '2026-09-10', '2026-10-10'].map((d, i) => tx(`${prefix}${i}`, d, amount, description, category));
function memoryStore() {
  const t = {
    [TABS.transactions]: [...monthly('n', 'NETFLIX', 54000), ...monthly('u', 'UMAR ZULKIFLI', 140000, 'Hobi'), ...monthly('m', 'mis kelapa jeruk', 12000, 'Hobi')],
    [TABS.accounts]: [{ stream: 'BCA', type: 'Spending', owner: 'Me', institution: 'BCA', match_hint: '56', opening_balance: 5000000 }],
    [TABS.rules]: [], [TABS.connections]: [], [TABS.inboxLog]: [], [TABS.budgets]: [], [TABS.goals]: [], [TABS.owed]: [], [TABS.plans]: [], [TABS.assets]: [],
  };
  const cfg = { owner_name: 'Me', start_date: '2026-07-01', payday_day: 28, language: '' };
  const slots = buildCategorySlots({ income: ['gaji'], expense: ['Langganan', 'Hobi'] });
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
const NOW = () => new Date(2026, 10, 10, 10, 0, 0);
const opts = { now: NOW, sync: () => ({ added: 0 }), sheetUrl: 'https://example.invalid/sheet', meName: 'Me' };

describe('setSubscription (API)', () => {
  const listed = (api) => api.dashboard({}).recurring.items.map((i) => i.name);

  it('"no" takes a payee out of the list, "yes" puts a payee in that the app would not list, and "" gives it back to the app', () => {
    const store = memoryStore();
    const api = createApi(store, opts);
    expect(listed(api).sort()).toEqual(['NETFLIX']); // a person's name and a small drink are not found by themselves
    expect(api.subscriptionMode({ name: 'netflix' })).toEqual({ mode: '' });

    api.setSubscription({ name: 'Netflix', mode: 'no' });
    expect(listed(api)).toEqual([]);
    expect(api.subscriptionMode({ name: 'NETFLIX' })).toEqual({ mode: 'no' });

    api.setSubscription({ name: 'UMAR ZULKIFLI', mode: 'yes' });
    api.setSubscription({ name: 'mis kelapa jeruk', mode: 'yes' });
    expect(listed(api).sort()).toEqual(['UMAR ZULKIFLI', 'mis kelapa jeruk']);
    expect(api.subscriptionMode({ name: 'umar zulkifli' })).toEqual({ mode: 'yes' });
    expect(store.cfg.recurring_forced.split('\n').sort()).toEqual(['mis kelapa jeruk', 'umar zulkifli']);

    api.setSubscription({ name: 'Netflix', mode: '' });
    api.setSubscription({ name: 'UMAR ZULKIFLI', mode: '' });
    expect(listed(api).sort()).toEqual(['NETFLIX', 'mis kelapa jeruk']);
    expect(store.cfg.recurring_hidden).toBe('');
  });

  it('the last choice wins: hiding a payee that was marked "yes" takes it off that list, and the old hide button does the same', () => {
    const store = memoryStore();
    const api = createApi(store, opts);
    api.setSubscription({ name: 'UMAR ZULKIFLI', mode: 'yes' });
    api.hideRecurring({ name: 'UMAR ZULKIFLI' });
    expect(api.subscriptionMode({ name: 'UMAR ZULKIFLI' })).toEqual({ mode: 'no' });
    expect(store.cfg.recurring_forced).toBe('');
    expect(listed(api)).toEqual(['NETFLIX']);
  });

  it('refuses a name with nothing in it and an unknown mode', () => {
    const api = createApi(memoryStore(), opts);
    expect(() => api.setSubscription({ name: '  ', mode: 'yes' })).toThrow(/nothing/);
    expect(() => api.setSubscription({ name: 'NETFLIX', mode: 'maybe' })).toThrow(/mode/);
    expect(() => api.hideRecurring({ name: '123' })).toThrow(/nothing to hide/);
  });
});

describe('the transaction editor', () => {
  let dom; let doc; let store; let id;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, what, ms = 4000) {
    for (const end = Date.now() + ms; Date.now() < end;) { if (fn()) return; await sleep(5); }
    if (!fn()) throw new Error(`timed out waiting for ${what}`);
  }
  const click = (el) => el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  const box = () => doc.querySelector('#modal #subBox');
  const chip = (mode) => box().querySelector(`[data-mode="${mode}"]`);
  const pressed = () => [...box().querySelectorAll('[aria-pressed=true]')].map((b) => b.dataset.mode);

  beforeAll(async () => {
    store = memoryStore();
    const api = createApi(store, opts);
    dom = new JSDOM(await buildUiHtml(), {
      runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.invalid/',
      beforeParse(window) {
        window.confirm = () => true;
        window.localStorage.setItem('cashflow.tour.v1', '1');
        window.localStorage.setItem('cashflow.news.v1', JSON.stringify({ seen: '9999' }));
        const runner = () => {
          let ok;
          const r = {
            withSuccessHandler(f) { ok = f; return r; }, withFailureHandler() { return r; },
            api(name, json) { setTimeout(() => { try { ok(JSON.stringify({ data: api[name](JSON.parse(json)) })); } catch (e) { ok(JSON.stringify({ error: e.message })); } }, 0); },
          };
          return r;
        };
        window.google = { script: { get run() { return runner(); } } };
        Object.defineProperty(window.navigator, 'language', { value: 'id-ID' });
      },
    });
    doc = dom.window.document;
    await until(() => doc.querySelector('#view h1') && !doc.querySelector('#view .skeleton'), 'the first screen');
    click(doc.querySelector('.nav [data-tab=dashboard]'));
    await until(() => doc.querySelector('#view [data-action=edit]'), 'a transaction on the Summary');
    const row = [...doc.querySelectorAll('#view [data-action=edit]')].find((el) => store.t[TABS.transactions].find((r) => r.id === el.dataset.id).description === 'NETFLIX');
    id = row.dataset.id;
    click(row);
    await until(() => box() && !chip('').disabled, 'the subscription box with its answer');
  }, 20000);

  it('shows the box with "Otomatis" chosen, and the buttons work once the answer is here', () => {
    expect(box().querySelector('h3').textContent).toBe('Langganan?');
    expect(pressed()).toEqual(['']);
  });

  it('"Bukan langganan" shows at once, is saved as hidden, and the card is read again without it', async () => {
    click(chip('no'));
    expect(pressed()).toEqual(['no']);
    await until(() => store.cfg.recurring_hidden === 'netflix', 'the choice saved');
    await until(() => !doc.querySelector('#view .sub-row[data-key=netflix]'), 'the card without it');
  });

  it('"Ya, langganan" replaces it, and "Otomatis" clears both', async () => {
    click(chip('yes'));
    expect(pressed()).toEqual(['yes']);
    await until(() => store.cfg.recurring_forced === 'netflix' && store.cfg.recurring_hidden === '', 'yes saved');
    click(chip(''));
    expect(pressed()).toEqual(['']);
    await until(() => store.cfg.recurring_forced === '', 'cleared');
  });

  it('the editor shows the saved choice the next time it opens', async () => {
    click(chip('no'));
    await until(() => store.cfg.recurring_hidden === 'netflix', 'saved');
    click(doc.querySelector('#modal [data-action=close]'));
    await until(() => !box(), 'the editor closed');
    const again = () => doc.querySelector(`#view [data-action=edit][data-id="${id}"]`);
    await until(again, 'the Summary read again');
    click(again());
    await until(() => box() && !chip('').disabled, 'the box again');
    expect(pressed()).toEqual(['no']);
  });
});
