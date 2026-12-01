// A dollar account: its value follows the exchange rate, worked out from its own transfers. Each test states the arithmetic.
import { describe, expect, it } from 'vitest';
import { createApi } from '../src/core/api.js';
import { buildCategorySlots, validateAccounts } from '../src/core/categories.js';
import { fxPlan, rateFn } from '../src/core/fx.js';
import { TABS } from '../src/core/schema.js';

describe('the rate of a day', () => {
  const rate = rateFn({ '2026-11-30': 16000, '2026-12-01': 16100, '2026-12-04': 16400 });
  it('is the latest known rate on or before the day (a weekend keeps Friday\'s)', () => {
    expect(rate('2026-12-01')).toBe(16100);
    expect(rate('2026-12-02')).toBe(16100);
    expect(rate('2026-12-09')).toBe(16400);
  });
  it('a day before the first rate takes the first one; no rates at all is 0', () => {
    expect(rate('2026-01-01')).toBe(16000);
    expect(rateFn({})('2026-12-01')).toBe(0);
    expect(rateFn({ '2026-12-01': 0 })('2026-12-01')).toBe(0);
  });
});

describe('the plan of a dollar account', () => {
  const rates = { '2026-11-30': 16000, '2026-12-01': 16100, '2026-12-02': 16200 };
  // 30 Nov: 7,000,000 in = 437.5 dollars. 1 Dec: 7,000,000 in (434.78 dollars) and 4,000,000 out (248.45 dollars): 623.84 dollars, 10,000,000 in rupiah.
  const flows = [{ date: '2026-11-30', amount: 7000000 }, { date: '2026-12-01', amount: 7000000 }, { date: '2026-12-01', amount: -4000000 }];
  const units = 7000000 / 16000 + 3000000 / 16100;

  it('the day money goes in at the day\'s rate there is no difference; the day after, the dollars are worth more or less', () => {
    const p = fxPlan({ flows, rates, today: '2026-12-02' });
    // 1 Dec: 437.5 dollars bought at 16000 are worth 16100 now: +43,750. 2 Dec: all 623.84 dollars at 16200.
    expect(p.rows.map((r) => r.date)).toEqual(['2026-12-01', '2026-12-02']);
    expect(p.rows[0].amount).toBe(Math.round(437.5 * 16100 + 3000000 - 10000000));
    expect(p.rows[0].amount + p.rows[1].amount).toBe(Math.round(units * 16200 - 10000000));
    expect(p.value).toBe(Math.round(units * 16200));
    expect(p.units).toBeCloseTo(units, 6);
  });
  it('the balance every day is the dollars times that day\'s rate (the rows add up to it)', () => {
    const p = fxPlan({ flows, rates, today: '2026-12-02' });
    const upTo = (d) => p.rows.filter((r) => r.date <= d).reduce((s, r) => s + r.amount, 0);
    expect(10000000 + upTo('2026-12-02')).toBe(p.value);
    expect(7000000 + upTo('2026-11-30')).toBe(7000000); // the first day: bought at that day's rate, nothing yet
  });
  it('an unchanged rate makes no new row (a weekend)', () => {
    const p = fxPlan({ flows, rates: { ...rates, '2026-12-05': 16200 }, today: '2026-12-06' });
    expect(p.rows.map((r) => r.date)).toEqual(['2026-12-01', '2026-12-02']);
  });
  it('the same inputs give the same rows (running it again changes nothing)', () => {
    expect(fxPlan({ flows, rates, today: '2026-12-02' })).toEqual(fxPlan({ flows, rates, today: '2026-12-02' }));
  });
  it('an account with an opening balance counts it as bought at the first day\'s rate', () => {
    const p = fxPlan({ flows: [], opening: 1600000, rates: { '2026-12-01': 16000, '2026-12-02': 17000 }, today: '2026-12-02' });
    expect(p.rows).toEqual([]); // no flows: the plan starts today at today's rate, nothing to adjust yet
    const q = fxPlan({ flows: [{ date: '2026-12-01', amount: 100 }], opening: 1600000, rates: { '2026-12-01': 16000, '2026-12-02': 17000 }, today: '2026-12-02' });
    expect(q.value).toBe(Math.round((1600000 / 16000 + 100 / 16000) * 17000));
  });
  it('no rate known: no plan (nothing is changed on a guess)', () => {
    expect(fxPlan({ flows, rates: {}, today: '2026-12-02' })).toBeNull();
  });
  it('a rate that falls records a negative adjustment', () => {
    const p = fxPlan({ flows: [{ date: '2026-12-01', amount: 1600000 }], rates: { '2026-12-01': 16000, '2026-12-02': 15000 }, today: '2026-12-02' });
    expect(p.rows).toEqual([{ date: '2026-12-02', amount: -100000 }]);
  });
  it('transfers dated after today are ignored', () => {
    const p = fxPlan({ flows: [{ date: '2026-12-09', amount: 5000000 }], rates, today: '2026-12-02' });
    expect(p.rows).toEqual([]);
    expect(p.units).toBe(0);
  });
});

describe('the currency of an account', () => {
  const memoryStore = () => {
    const t = {
      [TABS.transactions]: [], [TABS.goals]: [], [TABS.budgets]: [], [TABS.rules]: [], [TABS.inboxLog]: [], [TABS.connections]: [], [TABS.plans]: [],
      [TABS.accounts]: [{ stream: 'BCA', type: 'Spending', owner: 'Me', opening_balance: 0 }, { stream: 'Jago USD', type: 'Saving', owner: 'Me', opening_balance: 0 }],
    };
    const cfg = { owner_name: 'Me', start_date: '2026-09-01', payday_day: 28 };
    const slots = buildCategorySlots({ income: ['Gaji'], expense: ['Makan'] }, ['Penyesuaian', 'Transfer ke Bank Lain']);
    return {
      t, cfg,
      read: (tab) => (t[tab] || []).map((r) => ({ ...r })), append: (tab, r) => { t[tab].push(...r.map((x) => ({ ...x }))); },
      update: () => {}, remove: () => {}, replace: (tab, r) => { t[tab] = r.map((x) => ({ ...x })); },
      config: (k) => cfg[k] ?? '', setConfig: (k, v) => { cfg[k] = v; }, slots: () => slots, setSlots() {},
    };
  };
  const api = (store) => createApi(store, { now: () => new Date(2026, 11, 2, 10, 0) });
  const rowsOf = (list) => list.map((a) => ({ stream: a.stream, type: a.type, owner: 'Me', institution: '', match_hint: '', opening_balance: 0, ...(a.currency ? { currency: a.currency } : {}) }));

  it('a dollar account is saved as USD, and comes back from the settings', () => {
    const store = memoryStore();
    api(store).saveAccounts({ accounts: rowsOf([{ stream: 'BCA', type: 'Spending' }, { stream: 'Jago USD', type: 'Saving', currency: 'USD' }]) });
    expect(store.t[TABS.accounts].find((a) => a.stream === 'Jago USD').currency).toBe('USD');
    expect('currency' in store.t[TABS.accounts].find((a) => a.stream === 'BCA')).toBe(false); // a rupiah account carries no currency field
    expect(api(store).settings().accounts.find((a) => a.stream === 'Jago USD').currency).toBe('USD');
  });
  it('turning it back to rupiah removes the field', () => {
    const store = memoryStore();
    api(store).saveAccounts({ accounts: rowsOf([{ stream: 'BCA', type: 'Spending' }, { stream: 'Jago USD', type: 'Saving', currency: 'USD' }]) });
    api(store).saveAccounts({ accounts: rowsOf([{ stream: 'BCA', type: 'Spending' }, { stream: 'Jago USD', type: 'Saving', currency: '' }]) });
    expect('currency' in store.t[TABS.accounts].find((a) => a.stream === 'Jago USD')).toBe(false);
  });
  it('any other currency is refused (only rupiah and USD exist)', () => {
    const store = memoryStore();
    expect(() => validateAccounts([{ stream: 'X', type: 'Saving', currency: 'EUR' }])).toThrow(/currency must be/);
    expect(() => validateAccounts([{ stream: 'X', type: 'Saving', currency: 'USD' }])).not.toThrow();
    expect(() => validateAccounts([{ stream: 'X', type: 'Saving', currency: '' }])).not.toThrow();
    expect(store.t[TABS.accounts]).toHaveLength(2);
  });
});
