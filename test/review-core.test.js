// Fixes from the November 2026 code review of the shared money logic. Each test fails without its fix.
import { describe, expect, it } from 'vitest';
import { createApi } from '../src/core/api.js';
import { buildCategorySlots } from '../src/core/categories.js';
import { categoryFits } from '../src/core/app.js';
import { planSync } from '../src/core/plan.js';
import { matchRule } from '../src/core/rules.js';
import { daysUntilPayday, nextPayday } from '../src/core/payday.js';
import { currentPaydayMonth, paydayPeriod } from '../src/core/salary.js';
import { TABS } from '../src/core/schema.js';

const day = (y, m, d) => new Date(y, m - 1, d);
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function memoryStore() {
  const t = {
    [TABS.transactions]: [
      { id: 'g', date: '2026-09-28', time: '', direction: 'in', amount: 12000000, stream: 'BCA', category: 'Gaji', status: 'approved', description: 'Gaji' },
    ],
    [TABS.accounts]: [{ stream: 'BCA', type: 'Spending', owner: 'Me', opening_balance: 1000000 }],
    [TABS.goals]: [], [TABS.budgets]: [], [TABS.rules]: [], [TABS.inboxLog]: [], [TABS.connections]: [],
  };
  const cfg = { owner_name: 'Me', start_date: '2026-09-01', payday_day: 28, cat_transfer: 'Transfer ke Bank Lain', opening_checks: '{"BCA":"2026-10-06"}' };
  const slots = buildCategorySlots({ income: ['Gaji', 'Pemasukan Lainnya'], expense: ['Makan', 'Hobi', 'Biaya Admin'] }, ['Penyesuaian', 'Transfer ke Bank Lain']);
  return {
    t, cfg,
    read: (tab) => (t[tab] || []).map((r) => ({ ...r })),
    append: (tab, r) => { t[tab].push(...r.map((x) => ({ ...x }))); },
    update: (tab, list) => list.forEach(({ id, changes }) => Object.assign(t[tab].find((r) => r.id === id) || {}, changes)),
    remove: (tab, id) => { t[tab] = t[tab].filter((r) => r.id !== id); },
    replace: (tab, r) => { t[tab] = r.map((x) => ({ ...x })); },
    config: (k) => cfg[k] ?? '', setConfig: (k, v) => { cfg[k] = v; }, slots: () => slots, setSlots() {},
  };
}
const oct9 = () => new Date(2026, 9, 9, 16, 0);
const balance = (api) => api.dashboard({}).balances.find((b) => b.stream === 'BCA').balance;

describe('undoing an import', () => {
  it('takes the parts of a split row out too (they stayed behind as money that came from nowhere)', () => {
    const store = memoryStore();
    const api = createApi(store, { now: oct9 });
    const before = balance(api);
    const r = api.importStatement({ stream: 'BCA', file: 'm.csv', rows: [{ date: '2026-10-08', description: 'TOKO', amount: 300000, direction: 'out', category: 'Makan' }] });
    const id = store.t[TABS.transactions].find((x) => x.source === 'import').id;
    api.split({ id, parts: [{ amount: 100000, category: 'Makan' }, { amount: 200000, category: 'Hobi' }] });
    expect(store.t[TABS.transactions].filter((x) => x.source === 'split')).toHaveLength(1);
    api.undoImport({ batch: r.batch });
    expect(store.t[TABS.transactions].filter((x) => x.source === 'import' || x.source === 'split')).toEqual([]);
    expect(balance(api)).toBe(before);
  });
});

describe('payday that moves back before a weekend', () => {
  // 1 Nov 2026 is a Sunday: a payday on the 1st is paid on Friday 30 Oct.
  it('the next payday is never today or in the past (it was 0 days on 30 Oct, then -1)', () => {
    expect(ymd(nextPayday(day(2026, 10, 29), 1))).toBe('2026-10-30');
    expect(ymd(nextPayday(day(2026, 10, 30), 1))).toBe('2026-12-01'); // payday itself counts as paid
    expect(ymd(nextPayday(day(2026, 10, 31), 1))).toBe('2026-12-01');
    for (const d of [29, 30, 31]) expect(daysUntilPayday(day(2026, 10, d), 1)).toBeGreaterThan(0);
  });
  it('an ordinary payday is unchanged', () => {
    expect(ymd(nextPayday(day(2026, 10, 20), 28))).toBe('2026-10-28');
    expect(ymd(nextPayday(day(2026, 10, 28), 28))).toBe('2026-11-27'); // 28 Nov is a Saturday: paid on Friday 27 Nov
  });
  it('the payday period of today: on 30 Oct the new period (2026-12) has begun', () => {
    expect(currentPaydayMonth(day(2026, 10, 29), 1)).toBe('2026-11');
    expect(currentPaydayMonth(day(2026, 10, 30), 1)).toBe('2026-12');
    expect(currentPaydayMonth(day(2026, 11, 5), 1)).toBe('2026-12');
    const p = paydayPeriod(currentPaydayMonth(day(2026, 10, 31), 1), 1);
    expect(p.from <= '2026-10-31' && '2026-10-31' <= p.to).toBe(true); // today is inside the period it names
  });
});

describe('what the API refuses', () => {
  const seeded = () => { const store = memoryStore(); const api = createApi(store, { now: oct9 }); api.add({ kind: 'out', date: '2026-10-08', amount: 5000, stream: 'BCA', category: 'Makan', description: 'Kopi' }); return { store, api, id: store.t[TABS.transactions].find((x) => x.description === 'Kopi').id }; };

  it('a status that does not exist (the row would vanish from the totals and from Review)', () => {
    const { api, id } = seeded();
    expect(() => api.update({ id, fields: { status: 'oops' } })).toThrow(/status/);
    expect(() => api.update({ id, fields: { status: 'approved' } })).not.toThrow();
  });
  it('an amount that is not a finite number, and more than 2 decimals is rounded', () => {
    const { api, store, id } = seeded();
    expect(() => api.update({ id, fields: { amount: Infinity } })).toThrow(/amount/);
    expect(() => api.update({ id, fields: { amount: JSON.parse('1e999') } })).toThrow(/amount/);
    api.update({ id, fields: { amount: 100.126 } });
    expect(store.t[TABS.transactions].find((x) => x.id === id).amount).toBe(100.13);
  });
  it('a date that does not exist (2026-02-31), in an edit, an import and a balance check; garbage in a balance check', () => {
    const { api, id } = seeded();
    expect(() => api.update({ id, fields: { date: '2026-02-31' } })).toThrow(/date/);
    expect(() => api.importStatement({ stream: 'BCA', rows: [{ date: '2026-02-31', amount: 5, direction: 'in' }] })).toThrow(/date/);
    expect(() => api.balanceCheck({ stream: 'BCA', actual: 1000, date: '2026-02-31' })).toThrow(/date/);
    expect(() => api.balanceCheck({ stream: 'BCA', actual: 1000, date: 'garbage' })).toThrow(/date/);
    expect(() => api.update({ id, fields: { date: '2026-02-28' } })).not.toThrow();
  });
});

describe('a note e-mail sent between 00:00 and 07:00 Jakarta, read on a server in UTC', () => {
  it('is saved on the Jakarta day (6 Oct 03:00 WIB was saved as 5 Oct)', () => {
    const was = process.env.TZ;
    process.env.TZ = 'UTC';
    try {
      const store = memoryStore();
      const api = createApi(store, { now: oct9 });
      api.addNotes({ gmailId: 'm1', sentMs: Date.UTC(2026, 9, 5, 20, 0), notes: ['kopi 28rb bca'] });
      expect(store.t[TABS.transactions].find((x) => x.source === 'note').date).toBe('2026-10-06');
    } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; }
  });
});

describe('deleting a transfer', () => {
  const seededTransfer = () => {
    const store = memoryStore();
    store.t[TABS.accounts].push({ stream: 'Jago', type: 'Saving', owner: 'Me', opening_balance: 0 });
    const api = createApi(store, { now: oct9 });
    const bal = (s) => api.dashboard({}).balances.find((b) => b.stream === s).balance;
    return { store, api, bal, before: { BCA: bal('BCA'), Jago: bal('Jago') } };
  };
  const legs = (store, tid) => store.t[TABS.transactions].filter((r) => r.transfer_id === tid);

  it('deletes both sides (one side alone left money from nowhere)', () => {
    const { store, api, bal, before } = seededTransfer();
    api.add({ kind: 'transfer', date: '2026-10-08', amount: 300000, stream: 'BCA', toStream: 'Jago' });
    const out = store.t[TABS.transactions].find((r) => r.transfer_id && r.direction === 'out');
    expect(legs(store, out.transfer_id)).toHaveLength(2);
    expect(bal('BCA')).toBe(before.BCA - 300000);
    expect(bal('Jago')).toBe(before.Jago + 300000);
    const r = api.remove({ id: out.id });
    expect(r.alsoRemoved).toHaveLength(1);
    expect(legs(store, out.transfer_id)).toEqual([]);
    expect(bal('BCA')).toBe(before.BCA);
    expect(bal('Jago')).toBe(before.Jago);
  });
  it('sides that came from e-mail are ignored, both of them, not deleted (the sync must not add them again)', () => {
    const { store, api } = seededTransfer();
    const leg = (id, direction, stream, gmail_id) => ({ id, date: '2026-10-08', time: '', direction, amount: 50000, stream, category: 'Transfer ke Bank Lain', transfer_id: 'tx1', status: 'approved', description: id, gmail_id });
    store.t[TABS.transactions].push(leg('e1', 'out', 'BCA', 'g1'), leg('e2', 'in', 'Jago', 'g2'));
    api.remove({ id: 'e1' });
    expect(legs(store, 'tx1').map((r) => [r.id, r.status])).toEqual([['e1', 'ignored'], ['e2', 'ignored']]);
  });
  it('a row without a transfer id, and other transfers, are not touched', () => {
    const { store, api } = seededTransfer();
    api.add({ kind: 'transfer', date: '2026-10-08', amount: 1000, stream: 'BCA', toStream: 'Jago' });
    api.add({ kind: 'transfer', date: '2026-10-08', amount: 2000, stream: 'BCA', toStream: 'Jago' });
    const [first] = store.t[TABS.transactions].filter((r) => r.transfer_id && r.direction === 'out');
    const total = store.t[TABS.transactions].length;
    expect(api.remove({ id: 'g' }).alsoRemoved).toEqual([]); // the salary row
    api.remove({ id: first.id });
    expect(store.t[TABS.transactions]).toHaveLength(total - 3); // the salary and one transfer (2 sides)
    expect(store.t[TABS.transactions].filter((r) => r.transfer_id)).toHaveLength(2); // the other transfer is whole
  });
});

describe('ignoring and restoring a transfer', () => {
  const seeded = () => {
    const store = memoryStore();
    store.t[TABS.accounts].push({ stream: 'Jago', type: 'Saving', owner: 'Me', opening_balance: 0 });
    const api = createApi(store, { now: oct9 });
    const bal = (s) => api.dashboard({}).balances.find((b) => b.stream === s).balance;
    const before = { BCA: bal('BCA'), Jago: bal('Jago') };
    api.add({ kind: 'transfer', date: '2026-10-08', amount: 300000, stream: 'BCA', toStream: 'Jago' });
    const out = store.t[TABS.transactions].find((r) => r.transfer_id && r.direction === 'out');
    const statusOf = () => store.t[TABS.transactions].filter((r) => r.transfer_id === out.transfer_id).map((r) => r.status);
    return { store, api, bal, before, out, statusOf };
  };

  it('ignoring one side ignores both (the other side stayed and counted as money from nowhere)', () => {
    const { api, bal, before, out, statusOf } = seeded();
    const r = api.ignore({ id: out.id });
    expect(r.alsoIds).toHaveLength(1);
    expect(statusOf()).toEqual(['ignored', 'ignored']);
    expect(bal('BCA')).toBe(before.BCA);
    expect(bal('Jago')).toBe(before.Jago);
  });
  it('restoring one side brings both back to Review', () => {
    const { api, out, statusOf } = seeded();
    api.ignore({ id: out.id });
    api.restore({ id: out.id });
    expect(statusOf()).toEqual(['pending', 'pending']);
  });
  it('a row that is not a transfer, and other transfers, are not touched', () => {
    const { store, api, out } = seeded();
    api.add({ kind: 'transfer', date: '2026-10-08', amount: 1000, stream: 'BCA', toStream: 'Jago' });
    expect(api.ignore({ id: 'g' }).alsoIds).toEqual([]);
    api.ignore({ id: out.id });
    const others = store.t[TABS.transactions].filter((r) => r.transfer_id && r.transfer_id !== out.transfer_id);
    expect(others.map((r) => r.status)).toEqual(['approved', 'approved']);
  });
});

describe('a refund does not take the category of the purchase', () => {
  const lists = { income: ['Gaji', 'Pemasukan Lainnya'], expense: ['Makan', 'Belanja'] };
  const fits = (c, d) => categoryFits(lists, c, d);

  it('categoryFits: income categories for money in, expense ones for money out, fixed ones for both', () => {
    expect(categoryFits(lists, 'Belanja', 'out')).toBe(true);
    expect(categoryFits(lists, 'Belanja', 'in')).toBe(false);
    expect(categoryFits(lists, 'Gaji', 'in')).toBe(true);
    expect(categoryFits(lists, 'Gaji', 'out')).toBe(false);
    expect(categoryFits(lists, 'Penyesuaian', 'in')).toBe(true); // a fixed category
    expect(categoryFits(lists, '', 'in')).toBe(true);
  });
  it('a rule made from a purchase does not categorise the refund from the same shop', () => {
    const rules = [{ id: 'r1', field: 'description', pattern: 'SHOPEE', category: 'Belanja', auto_approve: true }];
    expect(matchRule({ description: 'SHOPEE', direction: 'out' }, rules, fits)).toMatchObject({ category: 'Belanja' });
    expect(matchRule({ description: 'SHOPEE REFUND', direction: 'in' }, rules, fits)).toBeNull();
    expect(matchRule({ description: 'SHOPEE REFUND', direction: 'in' }, rules)).toMatchObject({ category: 'Belanja' }); // without the check: the old behaviour
  });
  it('the sync planner: the refund e-mail waits in Review, the purchase is categorised', () => {
    const accounts = [{ stream: 'BCA', type: 'Spending', institution: 'BCA', match_hint: '1111222233', owner: 'Me' }];
    const config = { owner: 'Me', ownerNames: [], categories: { transfer: 'trf', fee: 'Biaya Admin', dividend: 'Dividen' }, fits };
    const rules = [{ id: 'r1', field: 'description', pattern: 'SHOPEE', category: 'Belanja', auto_approve: true }];
    const ev = (direction) => ({ type: 'payment', direction, date: '2026-11-05', time: '10:00:00', amount: 100000, fee: 0, account: { institution: 'BCA', hint: '2233' }, counterparty: { name: 'SHOPEE' }, description: 'SHOPEE', details: '', refNo: '' });
    const mail = (id, direction) => ({ id, from: 'bank@example.com', epochMs: Date.parse('2026-11-05T03:00:00Z'), gmail: 'me@example.com', result: { status: 'ok', parser: 't', events: [ev(direction)] } });
    const run = (direction) => planSync({ emails: [mail(`e-${direction}`, direction)], existing: [], accounts, rules, config, nowIso: '2026-11-10T00:00:00Z' }).add[0];
    expect(run('out')).toMatchObject({ category: 'Belanja', status: 'approved' });
    expect(run('in')).toMatchObject({ category: '', status: 'pending' });
  });
});

describe('what the API accepts for a category and an account', () => {
  const setup = () => {
    const store = memoryStore();
    store.t[TABS.accounts].push({ stream: 'OVO', type: 'Spending', owner: 'Dewi', opening_balance: 0 });
    store.t[TABS.transactions].push(
      { id: 'p1', date: '2026-10-08', time: '', direction: 'in', amount: 50000, stream: 'BCA', category: '', status: 'pending', description: 'REFUND TOKO' },
      { id: 'p2', date: '2026-10-08', time: '', direction: 'out', amount: 70000, stream: 'BCA', category: '', status: 'pending', description: 'SHOPEE A' },
      { id: 'p3', date: '2026-10-09', time: '', direction: 'in', amount: 20000, stream: 'BCA', category: '', status: 'pending', description: 'SHOPEE A' },
    );
    return { store, api: createApi(store, { now: oct9 }) };
  };
  const rowOf = (store, id) => store.t[TABS.transactions].find((r) => r.id === id);

  it('approving money in with an expense category is refused; an income category is fine', () => {
    const { api } = setup();
    expect(() => api.approve({ id: 'p1', category: 'Makan' })).toThrow(/not for money in/);
    expect(() => api.approve({ id: 'p1', category: 'Pemasukan Lainnya' })).not.toThrow();
  });
  it('an edit that makes the category not fit the direction is refused; both changed together is fine', () => {
    const { api } = setup();
    expect(() => api.update({ id: 'g', fields: { category: 'Makan' } })).toThrow(/not for money in/); // the salary row is money in
    expect(() => api.update({ id: 'g', fields: { direction: 'out', category: 'Makan' } })).not.toThrow();
  });
  it('"always" files only the other rows the category fits (a waiting refund is not swept into an expense category)', () => {
    const { store, api } = setup();
    const r = api.approve({ id: 'p2', category: 'Makan', always: true });
    expect(r.alsoIds).toEqual([]);
    expect(rowOf(store, 'p3')).toMatchObject({ status: 'pending', category: '' });
  });
  it('a statement row of money in keeps no expense category: it waits in Review', () => {
    const { store, api } = setup();
    api.importStatement({ stream: 'BCA', rows: [{ date: '2026-10-08', description: 'REFUND SHOPEE', amount: 50000, direction: 'in', category: 'Makan' }] });
    expect(store.t[TABS.transactions].find((r) => r.source === 'import')).toMatchObject({ status: 'pending', category: '' });
  });
  it('moving a row to another person\'s account makes it theirs (approving into it, and editing)', () => {
    const { store, api } = setup();
    api.update({ id: 'g', fields: { stream: 'OVO' } });
    expect(rowOf(store, 'g').owner).toBe('Dewi');
    api.approve({ id: 'p2', category: 'Makan', stream: 'OVO' });
    expect(rowOf(store, 'p2').owner).toBe('Dewi');
  });
});

describe('days counted back from "today" on a server in UTC', () => {
  // The Worker's "today" is a Date whose getters read Jakarta time (UTC+7): 6 Oct 22:00 UTC is 7 Oct 05:00 there.
  class Jakarta extends Date {
    #wall() { return new Date(this.getTime() + 7 * 3600000); }
    getFullYear() { return this.#wall().getUTCFullYear(); }
    getMonth() { return this.#wall().getUTCMonth(); }
    getDate() { return this.#wall().getUTCDate(); }
  }
  const early = () => new Jakarta(Date.UTC(2026, 9, 6, 22, 0));
  const inUtc = (fn) => { const was = process.env.TZ; process.env.TZ = 'UTC'; try { return fn(); } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; } };

  it('the Review "recently filed by a rule" window starts 7 Jakarta days back (30 Sep), not 29 Sep', async () => {
    const { reviewItems } = await import('../src/core/app.js');
    const auto = (id, date) => ({ id, date, time: '', status: 'approved', updated_by: 'sync', rule_id: 'r', description: id });
    const r = inUtc(() => reviewItems([auto('in', '2026-09-30'), auto('out', '2026-09-29')], [], { today: early() }));
    expect(r.recentAuto.map((x) => x.id)).toEqual(['in']);
  });
  it('the weekly summary covers the 7 Jakarta days before today', async () => {
    const { weeklySummary } = await import('../src/core/summary.js');
    const w = inUtc(() => weeklySummary({ rows: [], cats: { income: [], expense: [] }, budgets: [], recurring: { items: [] }, today: early() }));
    expect([w.from, w.to]).toEqual(['2026-09-30', '2026-10-06']);
  });
  it('the usual entries look back 90 Jakarta days (to 9 Jul)', async () => {
    const { usualEntries } = await import('../src/core/quick.js');
    const manual = (description, date) => ({ id: `${description}${date}`, description, date, status: 'approved', source: 'manual', direction: 'out', amount: 5000, stream: 'BCA', category: 'Makan' });
    const u = inUtc(() => usualEntries([manual('kopi lama', '2026-07-08'), { ...manual('kopi lama', '2026-07-08'), id: 'lama2' }, manual('kopi baru', '2026-07-09'), manual('kopi baru', '2026-07-20')], { today: early() }));
    expect(u.map((x) => x.description.toLowerCase())).toEqual(['kopi baru']);
  });
});

describe('a failing phone notification is shown to the owner', () => {
  it('the start data carries Config push_status for the owner, and nothing for the partner', () => {
    const store = memoryStore();
    store.cfg.push_status = '2026-11-30 10:00 fcm.googleapis.com 403';
    expect(createApi(store, { now: oct9 }).bootstrap().pushProblem).toBe('2026-11-30 10:00 fcm.googleapis.com 403');
    expect(createApi(store, { now: oct9, isOwner: false }).bootstrap().pushProblem).toBe('');
    store.cfg.push_status = '';
    expect(createApi(store, { now: oct9 }).bootstrap().pushProblem).toBe('');
  });
});
