// The UI review of 2026-12-02 (13 items): what a person sees when a call fails or the signal is gone, a shorter Transaksi start,
// a calmer month card, labelled counts, a rule that is ticked only for a place that repeats, and rows of chips that say they scroll.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { buildUiHtml } from '../scripts/ui-build.mjs';
import { createApi } from '../src/core/api.js';
import { TABS } from '../src/core/schema.js';
import { buildCategorySlots } from '../src/core/categories.js';
import { markScrollRows } from '../src/ui/fade.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 4000) {
  for (const end = Date.now() + ms; Date.now() < end;) { if (fn()) return; await sleep(5); }
  if (!fn()) throw new Error(`timed out waiting for ${what}`);
}
const tx = (id, date, amount, description, extra = {}) => ({ id, date, time: '09:00:00', owner: 'Me', stream: 'BCA', direction: 'out', amount, category: 'Makan', description, details: '', status: 'approved', source: 'email', ...extra });
function memoryStore() {
  const t = {
    [TABS.transactions]: [
      tx('a1', '2026-11-08', 20000, 'BAKSO PAK DE', { category: '', status: 'pending' }), tx('a2', '2026-11-09', 25000, 'BAKSO PAK DE', { category: '', status: 'pending' }),
      tx('b1', '2026-11-09', 54000, 'TOKO UNIK', { category: '', status: 'pending' }),
      tx('c1', '2026-11-05', 30000, 'WARUNG SEDERHANA'),
      tx('i1', '2026-11-03', 344963155, 'GAJI BESAR', { direction: 'in', category: 'gaji' }),
    ],
    [TABS.accounts]: [{ stream: 'BCA', type: 'Spending', owner: 'Me', institution: 'BCA', match_hint: '56', opening_balance: 5000000 }],
    [TABS.rules]: [], [TABS.connections]: [], [TABS.inboxLog]: [], [TABS.budgets]: [], [TABS.goals]: [], [TABS.owed]: [], [TABS.plans]: [], [TABS.assets]: [],
  };
  const cfg = { owner_name: 'Me', start_date: '2026-07-01', payday_day: 28, language: '' };
  const slots = buildCategorySlots({ income: ['gaji'], expense: ['Makan'] });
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

describe('the page, with data', () => {
  let dom; let doc; let win;
  const click = (el) => el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  beforeAll(async () => {
    const api = createApi(memoryStore(), { now: () => new Date(2026, 10, 10, 10, 0, 0), sync: () => ({ added: 0 }), sheetUrl: 'https://example.invalid/sheet', meName: 'Me' });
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
    win = dom.window;
    doc = win.document;
    await until(() => doc.querySelector('#view h1') && !doc.querySelector('#view .skeleton'), 'the first screen');
  }, 20000);
  afterAll(() => dom.window.close());

  it('the page area is not a live region (a screen reader would read the whole page at every update) and the hidden strip starts empty', () => {
    expect(doc.querySelector('#view').hasAttribute('aria-live')).toBe(false);
    expect(doc.querySelector('#toast').getAttribute('aria-live')).toBe('polite'); // the small messages are
    expect(doc.querySelector('#stale').textContent.trim()).toBe('');
  });

  it('no signal is said in a banner under the top bar, stays while the signal is gone, and goes when it is back', () => {
    const bar = doc.querySelector('#offline');
    expect(bar.hidden).toBe(true);
    win.dispatchEvent(new win.Event('offline'));
    expect(bar.hidden).toBe(false);
    expect(bar.textContent).toContain('Tidak ada sinyal');
    expect(bar.getAttribute('role')).toBe('status');
    win.dispatchEvent(new win.Event('online'));
    expect(bar.hidden).toBe(true);
    expect(bar.textContent).toBe(''); // a hidden banner keeps no words for a screen reader
  });

  it('Review: a rule is ticked for a place that repeats and left for one that appeared once', async () => {
    click(doc.querySelector('.nav [data-tab=review]'));
    await until(() => doc.querySelector('.txcard [data-field=always]'), 'the review cards');
    const box = (name) => [...doc.querySelectorAll('.txcard')].find((c) => c.querySelector('.name').textContent.includes(name)).querySelector('[data-field=always]');
    expect(box('BAKSO PAK DE').checked).toBe(true); // 2 rows wait: the other one follows
    expect(box('TOKO UNIK').checked).toBe(false);
  });

  it('Transaksi: the kinds fold into the filter panel (search and "Filter" share a row on a phone), the period chips stay out', async () => {
    click(doc.querySelector('.nav [data-tab=transactions]'));
    await until(() => doc.querySelector('.filters'), 'the filters');
    const filters = doc.querySelector('.filters');
    expect(filters.querySelector(':scope > .pchips.kind [data-action=kindchip]')).not.toBeNull();
    expect(filters.querySelector(':scope > .search')).not.toBeNull();
    expect(filters.querySelector(':scope > .filter-toggle')).not.toBeNull();
    expect(doc.querySelector('.pchips:not(.kind) [data-action=preset]')).not.toBeNull();
    expect(doc.querySelector('.page-head.tx-head')).not.toBeNull();
    // both rows of chips say when they scroll sideways
    expect([...doc.querySelectorAll('.pchips')].every((r) => r.classList.contains('hscroll'))).toBe(true);
  });

  it('Ringkasan: the tiles and the prose lines fold into "Rincian bulan ini", which stays as it was left after a refresh', async () => {
    click(doc.querySelector('.nav [data-tab=dashboard]'));
    await until(() => doc.querySelector('#view .monthcard'), 'the month card');
    const detail = () => doc.querySelector('#view .monthcard details.month-detail');
    expect(detail().querySelector('summary').textContent).toBe('Rincian bulan ini');
    expect(detail().querySelector('.tiles .tile')).not.toBeNull();
    expect(detail().hasAttribute('open')).toBe(false);
    detail().open = true;
    detail().dispatchEvent(new win.Event('toggle'));
    click(doc.querySelector('.nav [data-tab=transactions]'));
    await until(() => doc.querySelector('.filters'), 'the other screen');
    click(doc.querySelector('.nav [data-tab=dashboard]'));
    await until(() => detail(), 'the month card again');
    expect(detail().hasAttribute('open')).toBe(true);
  });

  it('after a save the "all saved" strip shows and then empties itself (a hidden strip keeps no words for a screen reader)', async () => {
    click(doc.querySelector('.nav [data-tab=review]'));
    await until(() => doc.querySelector('.txcard [data-action=ignore]'), 'a card to ignore');
    click(doc.querySelector('.txcard [data-action=ignore]'));
    await until(() => doc.querySelector('#stale').className.includes('show') && doc.querySelector('#stale').textContent.trim() !== '', 'the strip while saving');
    await until(() => doc.querySelector('#stale').textContent.trim() === '' && !doc.querySelector('#stale').className.includes('show'), 'the strip emptied after it faded', 6000);
  });

  it('a nine-digit number in a month tile is marked to shrink to fit; the usual numbers are not', async () => {
    click(doc.querySelector('.nav [data-tab=dashboard]'));
    await until(() => doc.querySelector('#view .monthcard .tile'), 'the month tiles');
    const tile = (text) => [...doc.querySelectorAll('#view .monthcard .tile b')].find((b) => b.textContent.includes(text));
    expect(tile('344.963.155').classList.contains('long')).toBe(true);
    const today = [...doc.querySelectorAll('#view .monthcard .tile')].find((t) => t.querySelector('.tl').textContent === 'Hari ini');
    expect(today.querySelector('b').classList.contains('long')).toBe(false);
  });

  it('the first stop of the keyboard is a "Lewati ke isi" button that moves the focus to the page (past the tab buttons and the top bar)', () => {
    const first = doc.querySelector('.shell').querySelector('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    expect(first.classList.contains('skip')).toBe(true);
    expect(first.textContent).toBe('Lewati ke isi');
    click(first);
    expect(doc.activeElement).toBe(doc.querySelector('#view'));
  });

  it('the tile that shows the cash left until payday is not called a budget (the budget line beside it has its own per-day number)', async () => {
    click(doc.querySelector('.nav [data-tab=dashboard]'));
    await until(() => doc.querySelector('#view .monthcard'), 'the month card');
    const labels = [...doc.querySelectorAll('#view .monthcard .tile .tl')].map((e) => e.textContent);
    expect(labels).toContain('Uang per hari');
    expect(labels).not.toContain('Budget per hari');
  });

  it('the service worker is not asked for inside Google (there is none there)', () => {
    expect(win.navigator.serviceWorker).toBeUndefined();
  });
});

describe('a start that cannot reach the server (outside Google, as on the Worker)', () => {
  let dom; let doc; let registered;
  beforeAll(async () => {
    registered = [];
    dom = new JSDOM(await buildUiHtml(), {
      runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.invalid/',
      beforeParse(window) {
        window.localStorage.setItem('cashflow.tour.v1', '1');
        window.fetch = async () => { throw new TypeError('Failed to fetch'); }; // no signal, or a network that blocks the site
        Object.defineProperty(window.navigator, 'serviceWorker', { value: { register: (url) => { registered.push(url); return Promise.resolve(); } } });
        Object.defineProperty(window.navigator, 'language', { value: 'id-ID' });
      },
    });
    doc = dom.window.document;
    await until(() => doc.querySelector('#view .error'), 'the error card');
  }, 20000);
  afterAll(() => dom.window.close());

  it('says what is wrong in plain words, what to do, and keeps the technical text small below, with a way to try again', () => {
    const card = doc.querySelector('#view .error');
    expect(card.textContent).toContain('Tidak bisa terhubung');
    expect(card.textContent).toContain('muat ulang halaman'); // if the signal is fine, the sign-in may have ended
    expect(card.querySelector('.detail:last-of-type').textContent).toBe('Failed to fetch');
    expect(card.querySelector('[data-action=reload]').textContent).toBe('Coba lagi');
  });

  it('asks the browser to keep the page for a start without signal', () => {
    expect(registered).toEqual(['/sw.js']);
  });
});

describe('rows of chips that scroll sideways', () => {
  const row = (scrollWidth, clientWidth, scrollLeft = 0) => {
    const dom = new JSDOM('<div class="hscroll"></div>');
    const el = dom.window.document.querySelector('.hscroll');
    Object.defineProperties(el, { scrollWidth: { value: scrollWidth }, clientWidth: { value: clientWidth }, scrollLeft: { value: scrollLeft } });
    markScrollRows(dom.window.document);
    return el;
  };
  it('fade at the edge while more is hidden, and not when everything fits or the end is reached', () => {
    expect(row(500, 360).classList.contains('more')).toBe(true);
    expect(row(360, 360).classList.contains('more')).toBe(false);
    expect(row(500, 360, 140).classList.contains('more')).toBe(false); // scrolled to the end
  });
});
